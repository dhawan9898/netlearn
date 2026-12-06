// IPsec: IKEv2 (RFC 7296) to agree keys, then ESP (RFC 4303) tunnel mode to carry traffic.
import { ipv4, pseudoRandom, udp, type Packet } from '../packets';
import { Seg, assemble, be16, ethernet, ipv4Raw, split } from './util';

export interface Gw {
  mac: string;
  ip: string;
}

const SPI_I = [0x8f, 0x3a, 0x51, 0xc2, 0x07, 0xde, 0x44, 0x19];
const SPI_R = [0x2b, 0x90, 0xe6, 0x7d, 0x11, 0xa4, 0xc3, 0x58];
const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join('');

const EXCH: Record<number, string> = { 34: 'IKE_SA_INIT', 35: 'IKE_AUTH' };
const PAYLOAD: Record<number, string> = { 0: 'None', 33: 'Security Association', 34: 'Key Exchange', 35: 'Identification - Initiator', 40: 'Nonce', 46: 'Encrypted and Authenticated' };

function ikeHeader(s: Seg, o: { response: boolean; exch: number; msgId: number; next: number; len: number }) {
  s.raw(SPI_I, 'Initiator SPI', hex(SPI_I), 'Chosen by the initiator. Together with the responder SPI it names this IKE security association.');
  const r = o.response || o.exch !== 34 ? SPI_R : Array(8).fill(0);
  s.raw(r, 'Responder SPI', hex(r), o.exch === 34 && !o.response ? 'Zero: the responder has not picked one yet.' : 'Chosen by the responder.');
  s.u8(o.next, 'Next payload', `${PAYLOAD[o.next]} (${o.next})`, 'IKE payloads form a chain: each one names the type of the next.');
  s.packed([0x20], 'Version', '2.0', [{ name: 'Major version', value: '2' }, { name: 'Minor version', value: '0' }]);
  s.u8(o.exch, 'Exchange type', `${EXCH[o.exch]} (${o.exch})`);
  const flags = o.response ? 0x20 : 0x08;
  s.packed([flags], 'Flags', `0x${flags.toString(16).padStart(2, '0')} (${o.response ? 'Response' : 'Initiator, Request'})`, [
    { name: 'Response', value: o.response ? 'Set' : 'Not set' },
    { name: 'Initiator', value: o.response ? 'Not set' : 'Set', desc: 'Set by the side that started the IKE SA.' },
  ]);
  s.u32(o.msgId, 'Message ID', String(o.msgId), 'Matches requests to responses, and protects against replays.');
  s.u32(o.len, 'Length', String(o.len));
}

function saPayload(response: boolean): { bytes: number[]; parts: [string, string, number, string?][] } {
  const encr = [3, 0, 0, 12, 1, 0, ...be16(20), 0x80, 0x0e, ...be16(256)];
  const prf = [3, 0, 0, 8, 2, 0, ...be16(5)];
  const dh = [0, 0, 0, 8, 4, 0, ...be16(19)];
  const transforms = [...encr, ...prf, ...dh];
  const proposal = [0, 0, ...be16(8 + transforms.length), 1, 1, 0, 3, ...transforms];
  const bytes = [34, 0, ...be16(4 + proposal.length), ...proposal];
  return {
    bytes,
    parts: [
      ['Payload header', 'next: Key Exchange (34), length ' + bytes.length, 4],
      ['Proposal 1', `IKE, 3 transforms${response ? ' (the one the responder picked)' : ''}`, 8, 'An initiator usually offers several proposals; the responder picks exactly one and sends it back.'],
      ['Transform: Encryption', 'ENCR_AES_GCM_16, key length 256', encr.length, 'AES in Galois/Counter Mode: encryption and integrity in one step (AEAD), so no separate integrity transform is needed.'],
      ['Transform: PRF', 'PRF_HMAC_SHA2_256', prf.length, 'Used to derive all the keys from the Diffie-Hellman secret and the nonces.'],
      ['Transform: Diffie-Hellman group', '19 (256-bit random ECP group, NIST P-256)', dh.length],
    ],
  };
}

function ikeSaInit(response: boolean): Seg {
  const sa = saPayload(response);
  const keyData = pseudoRandom(response ? 0x51 : 0x41, 64);
  const ke = [40, 0, ...be16(8 + 64), ...be16(19), 0, 0, ...keyData];
  const nonce = pseudoRandom(response ? 0x52 : 0x42, 32);
  const np = [0, 0, ...be16(4 + 32), ...nonce];
  const len = 28 + sa.bytes.length + ke.length + np.length;
  const s = new Seg('ike', 'Internet Security Association and Key Management Protocol', `IKE_SA_INIT ${response ? 'response' : 'request'}`);
  ikeHeader(s, { response, exch: 34, msgId: 0, next: 33, len });
  s.raw(sa.bytes, 'Payload: Security Association', response ? 'chosen: AES-GCM-256, HMAC-SHA256, P-256' : 'offers AES-GCM-256, HMAC-SHA256, P-256');
  split(s, sa.parts);
  s.raw(ke, 'Payload: Key Exchange', 'DH group 19, 64-byte public value', 'This side’s half of an elliptic-curve Diffie-Hellman exchange. After both halves cross, each gateway computes the same shared secret, which never appears on the wire.');
  split(s, [['Payload header', 'next: Nonce (40)', 4], ['DH group', '19', 2], ['Reserved', '0', 2], ['Key exchange data', 'x and y coordinates of a P-256 point', 64]]);
  s.raw(np, 'Payload: Nonce', '32 random bytes', 'Fresh randomness mixed into the keys, so every IKE SA gets new keys even with the same DH values.');
  return s;
}

function ikeAuth(response: boolean): Seg {
  const encLen = response ? 192 : 224;
  const iv = pseudoRandom(response ? 0x62 : 0x61, 8);
  const enc = pseudoRandom(response ? 0x64 : 0x63, encLen);
  const icv = pseudoRandom(response ? 0x66 : 0x65, 16);
  const skLen = 4 + iv.length + enc.length + icv.length;
  const len = 28 + skLen;
  const s = new Seg('ike', 'Internet Security Association and Key Management Protocol', `IKE_AUTH ${response ? 'response' : 'request'} (encrypted)`);
  ikeHeader(s, { response, exch: 35, msgId: 1, next: 46, len });
  s.raw([35, 0, ...be16(skLen), ...iv, ...enc, ...icv], 'Payload: Encrypted and Authenticated', `${enc.length} encrypted bytes`, 'Everything inside is protected by the keys from IKE_SA_INIT.');
  split(s, [
    ['Payload header', `first inner payload: ${response ? 'Identification - Responder (36)' : 'Identification - Initiator (35)'}`, 4],
    ['Initialization vector', '8 bytes', 8, 'AES-GCM needs a unique IV for every message under the same key.'],
    [
      'Encrypted payloads',
      response ? 'IDr, AUTH, SAr2, TSi, TSr' : 'IDi, AUTH, SAi2, TSi, TSr',
      enc.length,
      response
        ? 'The responder proves its identity, accepts the child SA for ESP, and confirms which traffic goes through the tunnel.'
        : 'Identity (e.g. branch.example.com), AUTH (a signature or pre-shared-key proof over the first exchange), the proposal for the ESP child SA, and traffic selectors: 10.1.0.0/24 ↔ 10.2.0.0/24.',
    ],
    ['Integrity checksum (ICV)', '16 bytes (GCM tag)', 16, 'Any change to the message makes this tag fail to verify.'],
  ]);
  return s;
}

export function ikePacket(from: Gw, to: Gw, kind: 'init-req' | 'init-resp' | 'auth-req' | 'auth-resp', ttl = 64): Packet {
  const response = kind.endsWith('resp');
  const ike = kind.startsWith('init') ? ikeSaInit(response) : ikeAuth(response);
  const u = udp(500, 500, ike.bytes, { src: from.ip, dst: to.ip }, ['isakmp', 'isakmp']);
  const ip = ipv4({ src: from.ip, dst: to.ip, proto: 'udp', ttl, id: 0x4e00 + ike.bytes.length, df: false }, u.bytes.length + ike.bytes.length);
  return assemble([ethernet(from.mac, to.mac, 'ipv4'), ip, u, ike], { label: 'IKEv2', info: `${ike.summary.replace(' (encrypted)', '')} MID=${kind.startsWith('init') ? 0 : 1} ${response ? 'Responder' : 'Initiator'} ${response ? 'Response' : 'Request'}`, src: from.ip, dst: to.ip });
}

export function espPacket(from: Gw, to: Gw, o: { spi: number; seq: number; inner: Packet; ttl?: number }): Packet {
  // In tunnel mode ESP wraps the whole inner IP packet (no Ethernet header).
  const innerLen = o.inner.bytes.length - 14;
  const padLen = (4 - ((innerLen + 2) % 4)) % 4;
  const encLen = innerLen + padLen + 2;
  const s = new Seg('esp', 'Encapsulating Security Payload', `ESP (SPI=0x${o.spi.toString(16).padStart(8, '0')})`);
  s.u32(o.spi, 'SPI', `0x${o.spi.toString(16).padStart(8, '0')}`, 'Security Parameters Index: tells the receiver which child SA (and so which key) to use. Each direction has its own SA and SPI.');
  s.u32(o.seq, 'Sequence', String(o.seq), 'Increments with every packet. The receiver keeps a window and drops duplicates, so captured packets cannot be replayed.');
  s.raw(pseudoRandom(o.spi ^ o.seq, 8), 'Initialization vector', '8 bytes');
  s.raw(pseudoRandom((o.spi + o.seq) * 7, encLen), 'Encrypted payload', `${encLen} bytes`, 'Only the gateways can decrypt this.');
  split(s, [
    ['Inner IP packet', `${innerLen} bytes: ${o.inner.info.split(' id=')[0]} ${o.inner.src} → ${o.inner.dst}`, innerLen, 'The original packet, private addresses and all. On the Internet, only the two gateway addresses are visible.'],
    ['Padding', `${padLen} bytes`, padLen],
    ['Pad length', String(padLen), 1],
    ['Next header', 'IPv4 (4): tunnel mode', 1, 'Says what is inside. 4 means a whole IPv4 packet (tunnel mode); transport mode would say TCP (6) or UDP (17) instead.'],
  ]);
  s.raw(pseudoRandom(o.seq * 31 + 5, 16), 'Integrity check value', '16 bytes (AES-GCM tag)', 'Authenticates the SPI, sequence number and encrypted data.');
  const ip = ipv4Raw({ src: from.ip, dst: to.ip, proto: 50, protoName: 'ESP', ttl: o.ttl, id: 0x6100 + o.seq }, s.bytes.length);
  return assemble([ethernet(from.mac, to.mac, 'ipv4'), ip, s], { label: 'ESP', info: `ESP (SPI=0x${o.spi.toString(16).padStart(8, '0')}) seq=${o.seq}`, src: from.ip, dst: to.ip });
}

