// DNSSEC records (RFC 4034) and DNS over HTTPS (RFC 8484).
// Keys and signatures are illustrative random bytes, but key tags and the DS digest are computed for real,
// so the chain from the parent's DS record to the child's key-signing key checks out.
import { TLS, ipv4, pseudoRandom, tcp, udp, type Packet } from '../packets';
import { Seg, assemble, be16, be32, ethernet, hex4, hexStr, ip4, sha256, split } from './util';

export function nameWire(name: string): number[] {
  const out: number[] = [];
  for (const label of name.split('.').filter(Boolean)) out.push(label.length, ...Array.from(label).map((c) => c.charCodeAt(0)));
  out.push(0);
  return out;
}

/** RFC 4034 appendix B key tag. */
export function keyTag(rdata: number[]): number {
  let ac = 0;
  rdata.forEach((b, i) => (ac += i & 1 ? b : b << 8));
  ac += (ac >> 16) & 0xffff;
  return ac & 0xffff;
}

export const dnskeyRdata = (flags: number, key: number[]) => [...be16(flags), 3, 13, ...key];

export const ZONE = 'example.com';
export const ZSK = dnskeyRdata(256, pseudoRandom(0x2001, 64));
export const KSK = dnskeyRdata(257, pseudoRandom(0x2002, 64));
const COM_ZSK = dnskeyRdata(256, pseudoRandom(0x2003, 64));
export const ZSK_TAG = keyTag(ZSK);
export const KSK_TAG = keyTag(KSK);
const COM_TAG = keyTag(COM_ZSK);
/** DS digest = SHA-256(owner name in wire format | DNSKEY RDATA). */
export const DS_DIGEST = sha256([...nameWire(ZONE), ...KSK]);

const INCEPTION = Date.UTC(2026, 10, 29) / 1000;
const EXPIRATION = Date.UTC(2026, 11, 20) / 1000;
const ts = (t: number) => new Date(t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14);

type Part = [string, string, number, string?];
interface RR {
  name: string;
  type: number;
  ttl: number;
  rdata: number[];
  title: string;
  value: string;
  desc?: string;
  parts: Part[];
}

const TYPE: Record<number, string> = { 1: 'A', 2: 'NS', 41: 'OPT', 43: 'DS', 46: 'RRSIG', 48: 'DNSKEY' };

export const rr = {
  a: (name: string, ip: string, ttl = 3600): RR => ({ name, type: 1, ttl, rdata: ip4(ip), title: 'A', value: ip, parts: [['Address', ip, 4]] }),
  ns: (name: string, host: string, ttl = 172800): RR => ({ name, type: 2, ttl, rdata: nameWire(host), title: 'NS', value: host, parts: [['Name server', host, nameWire(host).length]] }),
  dnskey: (name: string, rdata: number[], ttl = 3600): RR => {
    const ksk = rdata[1] === 1;
    return {
      name,
      type: 48,
      ttl,
      rdata,
      title: 'DNSKEY',
      value: `${ksk ? 'KSK' : 'ZSK'}, flags ${ksk ? 257 : 256}, algorithm 13, key tag ${keyTag(rdata)}`,
      desc: ksk ? 'Key-signing key: signs only the DNSKEY set. Its hash is published in the parent zone as a DS record.' : 'Zone-signing key: signs the ordinary records in the zone. It can be rolled without involving the parent.',
      parts: [
        ['Flags', `${ksk ? 257 : 256} (Zone Key${ksk ? ', Secure Entry Point' : ''})`, 2],
        ['Protocol', '3 (always 3)', 1],
        ['Algorithm', 'ECDSA P-256 with SHA-256 (13)', 1, 'The most widely used algorithm today: small keys and signatures.'],
        ['Public key', '64 bytes (x and y of a P-256 point)', 64, `The key tag, ${keyTag(rdata)}, is a 16-bit checksum of this whole RDATA. Signatures name the key they were made with by its tag.`],
      ],
    };
  },
  ds: (name: string, ttl = 86400): RR => ({
    name,
    type: 43,
    ttl,
    rdata: [...be16(KSK_TAG), 13, 2, ...DS_DIGEST],
    title: 'DS',
    value: `key tag ${KSK_TAG}, algorithm 13, SHA-256 digest`,
    desc: 'Delegation Signer: published and signed by the parent (.com). It is the link in the chain of trust from parent to child.',
    parts: [
      ['Key tag', String(KSK_TAG), 2, 'Points at the child’s key-signing key.'],
      ['Algorithm', 'ECDSA P-256 with SHA-256 (13)', 1],
      ['Digest type', 'SHA-256 (2)', 1],
      ['Digest', hexStr(DS_DIGEST), 32, 'SHA-256 of the owner name example.com in wire format followed by the KSK’s DNSKEY RDATA. This digest is computed for real: hash the KSK in the later DNSKEY response and you get exactly these bytes.'],
    ],
  }),
  rrsig: (name: string, covered: number, labels: number, signer: string, tag: number, seed: number, ttl = 3600): RR => {
    const sig = pseudoRandom(seed, 64);
    const sw = nameWire(signer);
    return {
      name,
      type: 46,
      ttl,
      rdata: [...be16(covered), 13, labels, ...be32(ttl), ...be32(EXPIRATION), ...be32(INCEPTION), ...be16(tag), ...sw, ...sig],
      title: 'RRSIG',
      value: `covers ${TYPE[covered]}, signed by ${signer} key ${tag}`,
      desc: 'A signature over the whole set of records of one type at this name.',
      parts: [
        ['Type covered', `${TYPE[covered]} (${covered})`, 2],
        ['Algorithm', 'ECDSA P-256 with SHA-256 (13)', 1],
        ['Labels', String(labels), 1, 'Number of labels in the owner name. Lets a validator detect records synthesised from a wildcard.'],
        ['Original TTL', `${ttl}`, 4],
        ['Signature expiration', ts(EXPIRATION), 4, 'Signatures expire. A zone that stops re-signing goes dark for validating resolvers: a common DNSSEC outage.'],
        ['Signature inception', ts(INCEPTION), 4],
        ['Key tag', String(tag), 2, 'Which DNSKEY made the signature.'],
        ['Signer’s name', signer, sw.length],
        ['Signature', '64 bytes (illustrative)', 64, 'An ECDSA signature (r and s). Here it is random bytes, since the private key is imaginary.'],
      ],
    };
  },
};

function encodeRR(s: Seg, section: string, r: RR) {
  const nw = nameWire(r.name);
  s.raw([...nw, ...be16(r.type), 0, 1, ...be32(r.ttl), ...be16(r.rdata.length), ...r.rdata], `${section}: ${r.title}`, `${r.name}: ${r.value}`, r.desc);
  split(s, [['Name', r.name, nw.length], ['Type', `${TYPE[r.type]} (${r.type})`, 2], ['Class', 'IN (1)', 2], ['Time to live', `${r.ttl} s`, 4], ['Data length', String(r.rdata.length), 2], ...r.parts]);
}

function opt(s: Seg) {
  s.raw([0, 0, 41, ...be16(1232), 0, 0, 0x80, 0, 0, 0], 'Additional: OPT (EDNS0)', 'UDP size 1232, DO bit set', 'Not a real record: EDNS(0) extensions. The DO ("DNSSEC OK") bit asks the server to include signatures.');
  split(s, [
    ['Name', '<Root>', 1],
    ['Type', 'OPT (41)', 2],
    ['UDP payload size', '1232', 2, 'Large enough for signed answers, small enough to avoid IP fragmentation.'],
    ['Extended RCODE / version', '0 / 0', 2],
    ['Flags', '0x8000: DO (DNSSEC OK)', 2],
    ['Data length', '0', 2],
  ]);
}

export interface DnsMsg {
  id: number;
  response?: { aa?: boolean; ad?: boolean };
  qname: string;
  qtype: number;
  answers?: RR[];
  authority?: RR[];
  additional?: RR[];
}

export function dnsMessage(m: DnsMsg): Seg {
  const r = m.response;
  const an = m.answers ?? [];
  const ns = m.authority ?? [];
  const ar = m.additional ?? [];
  const s = new Seg('dns', 'Domain Name System', r ? `Response ${an.length ? an.map((x) => x.title).join(', ') : 'referral'}` : `Query ${TYPE[m.qtype]} ${m.qname}`);
  s.u16(m.id, 'Transaction ID', hex4(m.id));
  const flags = r ? 0x8000 | (r.aa ? 0x0400 : 0) | (r.ad ? 0x0020 : 0) : 0x0000;
  s.packed(be16(flags), 'Flags', `${hex4(flags)} ${r ? (r.aa ? 'Authoritative response' : 'Response (referral)') : 'Iterative query (recursion not desired)'}`, [
    { name: 'Response', value: r ? 'Message is a response' : 'Message is a query' },
    ...(r ? [{ name: 'Authoritative', value: r.aa ? 'Yes: this server owns the zone' : 'No' }] : [{ name: 'Recursion desired', value: 'No', desc: 'A recursive resolver asks authoritative servers iteratively.' }]),
    ...(r?.ad ? [{ name: 'Authenticated data', value: 'Yes', desc: 'Set by a validating resolver when every signature in the chain checked out.' }] : []),
  ]);
  s.u16(1, 'Questions', '1');
  s.u16(an.length, 'Answer RRs', String(an.length));
  s.u16(ns.length, 'Authority RRs', String(ns.length));
  s.u16(ar.length + 1, 'Additional RRs', String(ar.length + 1), 'Includes the EDNS0 OPT pseudo-record.');
  const q = nameWire(m.qname);
  s.raw([...q, ...be16(m.qtype), 0, 1], 'Query', `${m.qname}: type ${TYPE[m.qtype]}, class IN`);
  split(s, [['Name', m.qname, q.length], ['Type', `${TYPE[m.qtype]} (${m.qtype})`, 2], ['Class', 'IN (1)', 2]]);
  an.forEach((x) => encodeRR(s, 'Answer', x));
  ns.forEach((x) => encodeRR(s, 'Authority', x));
  ar.forEach((x) => encodeRR(s, 'Additional', x));
  opt(s);
  return s;
}

export interface Node4 {
  mac: string;
  ip: string;
}

export function dnsUdp(from: Node4, to: Node4, m: DnsMsg, sport: number, dport: number, ttl = 64): Packet {
  const d = dnsMessage(m);
  const u = udp(sport, dport, d.bytes, { src: from.ip, dst: to.ip }, [sport === 53 ? 'domain' : '', dport === 53 ? 'domain' : '']);
  const ip = ipv4({ src: from.ip, dst: to.ip, proto: 'udp', ttl, id: 0x5300 + (m.id & 0xff), df: false }, u.bytes.length + d.bytes.length);
  const info = m.response
    ? `Standard query response ${hex4(m.id)} ${TYPE[m.qtype]} ${m.qname} ${[...(m.answers ?? []), ...(m.authority ?? [])].map((x) => x.title).join(' ')}`
    : `Standard query ${hex4(m.id)} ${TYPE[m.qtype]} ${m.qname} OPT`;
  return assemble([ethernet(from.mac, to.mac, 'ipv4'), ip, u, d], { label: 'DNS', info, src: from.ip, dst: to.ip });
}

/** A DNS message carried in an HTTP/2 stream inside TLS: on the wire it is just encrypted application data. */
export function dohPacket(o: { srcMac: string; dstMac: string; src: string; dst: string; sport: number; dport: number; seq: number; ack: number; ttl?: number; size: number; seed: number; what: string }): Packet {
  const app = TLS.appData(o.seed, o.size, o.what);
  const t = tcp({ sport: o.sport, dport: o.dport, seq: o.seq, ack: o.ack, flags: ['PSH', 'ACK'], window: 501 }, app.bytes, o, [o.sport === 443 ? 'https' : '', o.dport === 443 ? 'https' : '']);
  const ip = ipv4({ src: o.src, dst: o.dst, proto: 'tcp', ttl: o.ttl, id: 0x0d00 + o.seed }, t.bytes.length + app.bytes.length);
  return assemble([ethernet(o.srcMac, o.dstMac, 'ipv4'), ip, t, app], { label: 'DoH', info: `Application Data (${o.what})`, src: o.src, dst: o.dst });
}

export const DNS_TYPE = { A: 1, NS: 2, DS: 43, DNSKEY: 48 } as const;
export { COM_TAG };
