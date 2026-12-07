// Builds real, byte-accurate packets and records which bytes belong to which field,
// so the inspector can link the decoded tree to the hex dump.

export type Proto =
  | 'eth' | 'arp' | 'ipv4' | 'ipv6' | 'icmp' | 'icmpv6' | 'udp' | 'tcp' | 'dns' | 'dhcp' | 'tls'
  | 'quic' | 'http2' | 'bgp' | 'ospf' | 'ssh' | 'smtp' | 'wifi' | 'llc' | 'eapol' | 'wg' | 'data'
  | 'stp' | 'vlan' | 'ike' | 'esp'
  | 'vxlan' | 'mpls' | 'eap' | 'radius' | 'lldp' | 'lacp' | 'ntp' | 'snmp' | 'syslog' | 'mqtt' | 'http' | 'ws' | 'sip' | 'rtp';

export interface Field {
  name: string;
  value: string;
  start: number; // byte offset within the whole packet
  length: number; // bytes covered (sub-byte fields cover their containing bytes)
  desc?: string;
  children?: Field[];
}

export interface Layer {
  proto: Proto;
  name: string;
  summary: string;
  start: number;
  length: number;
  fields: Field[];
}

export interface Packet {
  bytes: Uint8Array;
  layers: Layer[];
  /** Short protocol label for lists, e.g. "DNS" */
  label: string;
  /** One-line info, Wireshark style */
  info: string;
  src: string;
  dst: string;
}

/* ---------- byte helpers ---------- */

export function macBytes(mac: string): number[] {
  return mac.split(':').map((h) => parseInt(h, 16));
}
export function ipBytes(ip: string): number[] {
  return ip.split('.').map(Number);
}
const hex2 = (n: number) => n.toString(16).padStart(2, '0');
const hex4 = (n: number) => '0x' + n.toString(16).padStart(4, '0');

/** Internet checksum (RFC 1071). */
export function checksum(data: number[]): number {
  let sum = 0;
  for (let i = 0; i < data.length; i += 2) {
    sum += (data[i] << 8) + (i + 1 < data.length ? data[i + 1] : 0);
  }
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  return ~sum & 0xffff;
}

/** A layer under construction: bytes plus fields with offsets relative to the layer. */
export class Seg {
  bytes: number[] = [];
  fields: Field[] = [];
  proto: Proto;
  name: string;
  summary: string;
  constructor(proto: Proto, name: string, summary = '') {
    this.proto = proto;
    this.name = name;
    this.summary = summary;
  }

  private push(vals: number[], name: string, value: string, desc?: string, children?: Field[]): Field {
    const f: Field = { name, value, start: this.bytes.length, length: vals.length, desc, children };
    this.bytes.push(...vals);
    this.fields.push(f);
    return f;
  }
  u8(n: number, name: string, value = String(n), desc?: string) {
    return this.push([n & 255], name, value, desc);
  }
  u16(n: number, name: string, value = String(n), desc?: string) {
    return this.push([(n >> 8) & 255, n & 255], name, value, desc);
  }
  u32(n: number, name: string, value = String(n >>> 0), desc?: string) {
    return this.push([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], name, value, desc);
  }
  raw(vals: number[], name: string, value: string, desc?: string, children?: Field[]) {
    return this.push(vals, name, value, desc, children);
  }
  /** Several named fields packed into the same bytes (for bit fields). */
  packed(vals: number[], name: string, value: string, parts: { name: string; value: string; desc?: string }[], desc?: string) {
    const start = this.bytes.length;
    const children = parts.map((p) => ({ ...p, start, length: vals.length }));
    return this.push(vals, name, value, desc, children);
  }
  set16(offset: number, n: number) {
    this.bytes[offset] = (n >> 8) & 255;
    this.bytes[offset + 1] = n & 255;
  }
}

export function shift(fields: Field[], by: number): Field[] {
  return fields.map((f) => ({ ...f, start: f.start + by, children: f.children ? shift(f.children, by) : undefined }));
}

export function assemble(segs: Seg[], meta: { label: string; info: string; src: string; dst: string }): Packet {
  const layers: Layer[] = [];
  const bytes: number[] = [];
  for (const s of segs) {
    layers.push({ proto: s.proto, name: s.name, summary: s.summary, start: bytes.length, length: s.bytes.length, fields: shift(s.fields, bytes.length) });
    bytes.push(...s.bytes);
  }
  return { bytes: Uint8Array.from(bytes), layers, ...meta };
}

/* ---------- layer builders ---------- */

const ETHERTYPE: Record<string, [number, string]> = {
  ipv4: [0x0800, 'IPv4'],
  arp: [0x0806, 'ARP'],
  ipv6: [0x86dd, 'IPv6'],
};

export function ethernet(src: string, dst: string, type: 'ipv4' | 'arp' | 'ipv6'): Seg {
  const [code, name] = ETHERTYPE[type];
  const s = new Seg('eth', 'Ethernet II', `${src} → ${dst}`);
  s.raw(macBytes(dst), 'Destination', dst === 'ff:ff:ff:ff:ff:ff' ? `${dst} (broadcast)` : dst, 'The next device on this link. Rewritten at every router hop.');
  s.raw(macBytes(src), 'Source', src, 'The sending interface. Switches learn this address.');
  s.u16(code, 'Type', `${name} (${hex4(code)})`, 'EtherType: which protocol is inside.');
  return s;
}

export interface IpOpts {
  src: string;
  dst: string;
  ttl?: number;
  id?: number;
  df?: boolean;
  proto: 'icmp' | 'udp' | 'tcp' | 'ospf';
  dscp?: number;
}
const IPPROTO = { icmp: [1, 'ICMP'], tcp: [6, 'TCP'], udp: [17, 'UDP'], ospf: [89, 'OSPF'] } as const;

export function ipv4(o: IpOpts, payloadLen: number): Seg {
  const ttl = o.ttl ?? 64;
  const id = o.id ?? 0x1c46;
  const [pnum, pname] = IPPROTO[o.proto];
  const total = 20 + payloadLen;
  const s = new Seg('ipv4', 'Internet Protocol Version 4', `${o.src} → ${o.dst}`);
  s.packed([0x45], 'Version / IHL', '4 / 20 bytes', [
    { name: 'Version', value: '4' },
    { name: 'Header length', value: '20 bytes (5 × 32-bit words)' },
  ]);
  const tos = (o.dscp ?? 0) << 2;
  s.u8(tos, 'DSCP / ECN', o.dscp ? `0x${tos.toString(16)} (DSCP ${o.dscp}, CS6 network control)` : '0x00 (best effort)', 'Quality-of-service marking and congestion notification.');
  s.u16(total, 'Total length', `${total} bytes`, 'IP header plus everything inside it.');
  s.u16(id, 'Identification', hex4(id), 'Groups fragments of one datagram.');
  const flags = o.df === false ? 0 : 0x4000;
  s.packed([flags >> 8, flags & 255], 'Flags / fragment offset', o.df === false ? '0x0000' : "0x4000, Don't Fragment", [
    { name: "Don't Fragment", value: o.df === false ? 'Not set' : 'Set', desc: 'Routers must not fragment; Path MTU Discovery relies on this.' },
    { name: 'More Fragments', value: 'Not set' },
    { name: 'Fragment offset', value: '0' },
  ]);
  s.u8(ttl, 'Time to live', String(ttl), 'Every router subtracts 1. At 0 the packet is dropped and ICMP Time Exceeded is returned.');
  s.u8(pnum, 'Protocol', `${pname} (${pnum})`);
  const ck = s.u16(0, 'Header checksum', '');
  s.raw(ipBytes(o.src), 'Source address', o.src);
  s.raw(ipBytes(o.dst), 'Destination address', o.dst);
  const sum = checksum(s.bytes);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  ck.desc = 'One’s-complement sum of the header. Recomputed by every router because TTL changes.';
  return s;
}

export function pseudoHeader(src: string, dst: string, proto: number, len: number) {
  return [...ipBytes(src), ...ipBytes(dst), 0, proto, (len >> 8) & 255, len & 255];
}

export function udp(sport: number, dport: number, payload: number[], ip: { src: string; dst: string }, names: [string, string] = ['', '']): Seg {
  const len = 8 + payload.length;
  const s = new Seg('udp', 'User Datagram Protocol', `${sport} → ${dport}`);
  s.u16(sport, 'Source port', names[0] ? `${sport} (${names[0]})` : String(sport));
  s.u16(dport, 'Destination port', names[1] ? `${dport} (${names[1]})` : String(dport));
  s.u16(len, 'Length', `${len} bytes`);
  const ck = s.u16(0, 'Checksum', '');
  const sum = checksum([...pseudoHeader(ip.src, ip.dst, 17, len), ...s.bytes, ...payload]);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  ck.desc = 'Covers a pseudo-header of the IP addresses, the UDP header and the data.';
  return s;
}

export type TcpFlag = 'FIN' | 'SYN' | 'RST' | 'PSH' | 'ACK';
const FLAG_BITS: Record<TcpFlag, number> = { FIN: 1, SYN: 2, RST: 4, PSH: 8, ACK: 16 };

export interface TcpOpts {
  sport: number;
  dport: number;
  seq: number;
  ack: number;
  flags: TcpFlag[];
  window?: number;
  mss?: number; // adds MSS + SACK-permitted + window-scale options (SYN segments)
  sack?: [number, number]; // one SACK block (left edge, right edge)
}

export function tcp(o: TcpOpts, payload: number[], ip: { src: string; dst: string }, portNames: [string, string] = ['', '']): Seg {
  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const opts: number[] = o.mss
    ? [2, 4, (o.mss >> 8) & 255, o.mss & 255, 1, 3, 3, 7, 4, 2, 0, 0]
    : o.sack
      ? [1, 1, 5, 10, ...be32(o.sack[0]), ...be32(o.sack[1])]
      : [];
  const hlen = 20 + opts.length;
  const flagNames = (['SYN', 'FIN', 'RST', 'PSH', 'ACK'] as TcpFlag[]).filter((f) => o.flags.includes(f));
  const s = new Seg('tcp', 'Transmission Control Protocol', `${o.sport} → ${o.dport} [${flagNames.join(', ')}]`);
  s.u16(o.sport, 'Source port', portNames[0] ? `${o.sport} (${portNames[0]})` : String(o.sport));
  s.u16(o.dport, 'Destination port', portNames[1] ? `${o.dport} (${portNames[1]})` : String(o.dport));
  s.u32(o.seq, 'Sequence number', String(o.seq >>> 0), 'Number of the first byte in this segment (SYN and FIN each use one number).');
  s.u32(o.ack, 'Acknowledgment number', o.flags.includes('ACK') ? String(o.ack >>> 0) : '0 (ACK not set)', 'The next byte expected from the other side.');
  const flagBits = o.flags.reduce((a, f) => a | FLAG_BITS[f], 0);
  s.packed([(hlen / 4) << 4, flagBits], 'Header length / flags', `${hlen} bytes / ${flagNames.join(', ')}`, [
    { name: 'Header length', value: `${hlen} bytes` },
    ...(['ACK', 'PSH', 'RST', 'SYN', 'FIN'] as TcpFlag[]).map((f) => ({ name: f, value: o.flags.includes(f) ? 'Set' : 'Not set' })),
  ]);
  const win = o.window ?? 64240;
  s.u16(win, 'Window', String(win), 'How many more bytes the receiver can accept (flow control).');
  const ck = s.u16(0, 'Checksum', '');
  s.u16(0, 'Urgent pointer', '0');
  if (opts.length) {
    if (o.mss) s.raw(opts, 'Options', `MSS ${o.mss}, SACK permitted, window scale ×128`, 'Negotiated only in SYN segments.');
    else if (o.sack) s.raw(opts, 'Options', `NOP, NOP, SACK ${o.sack[0]}-${o.sack[1]}`, 'Selective ACK: "I also have these bytes", so the sender only resends the gap.');
  }
  const len = s.bytes.length + payload.length;
  const sum = checksum([...pseudoHeader(ip.src, ip.dst, 6, len), ...s.bytes, ...payload]);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  return s;
}

/* ---------- application layers ---------- */

function dnsName(name: string): number[] {
  const out: number[] = [];
  for (const label of name.split('.')) {
    out.push(label.length, ...Array.from(label).map((c) => c.charCodeAt(0)));
  }
  out.push(0);
  return out;
}

function dns(opts: { id: number; query: string; answer?: string; ttl?: number }): Seg {
  const isResp = !!opts.answer;
  const s = new Seg('dns', 'Domain Name System', isResp ? `Response A ${opts.answer}` : `Query A ${opts.query}`);
  s.u16(opts.id, 'Transaction ID', hex4(opts.id), 'Matches the response to its query.');
  const flags = isResp ? 0x8180 : 0x0100;
  s.packed([flags >> 8, flags & 255], 'Flags', isResp ? '0x8180 Standard response, no error' : '0x0100 Standard query', [
    { name: 'Response', value: isResp ? 'Message is a response' : 'Message is a query' },
    { name: 'Recursion desired', value: 'Yes' },
    ...(isResp ? [{ name: 'Recursion available', value: 'Yes' }, { name: 'Reply code', value: 'No error (0)' }] : []),
  ]);
  s.u16(1, 'Questions', '1');
  s.u16(isResp ? 1 : 0, 'Answer RRs', isResp ? '1' : '0');
  s.u16(0, 'Authority RRs', '0');
  s.u16(0, 'Additional RRs', '0');
  const qname = dnsName(opts.query);
  s.raw([...qname, 0, 1, 0, 1], 'Query', `${opts.query}: type A, class IN`, 'Names are encoded as length-prefixed labels: 3 www 7 example 3 com 0.');
  // fix child offset relative to segment
  const q = s.fields[s.fields.length - 1];
  q.children = [{ name: 'Name', value: opts.query, start: q.start, length: qname.length }, { name: 'Type', value: 'A (1)', start: q.start + qname.length, length: 2 }, { name: 'Class', value: 'IN (1)', start: q.start + qname.length + 2, length: 2 }];
  if (isResp) {
    const ttl = opts.ttl ?? 300;
    s.raw(
      [0xc0, 0x0c, 0, 1, 0, 1, (ttl >>> 24) & 255, (ttl >>> 16) & 255, (ttl >>> 8) & 255, ttl & 255, 0, 4, ...ipBytes(opts.answer!)],
      'Answer',
      `${opts.query}: type A, class IN, addr ${opts.answer}`,
      'The name is a 2-byte pointer (0xc00c) back to the question, a compression trick.',
    );
    const a = s.fields[s.fields.length - 1];
    a.children = [
      { name: 'Name', value: `pointer to offset 12 (${opts.query})`, start: a.start, length: 2 },
      { name: 'Type / class', value: 'A, IN', start: a.start + 2, length: 4 },
      { name: 'Time to live', value: `${ttl} seconds`, start: a.start + 6, length: 4 },
      { name: 'Data length', value: '4', start: a.start + 10, length: 2 },
      { name: 'Address', value: opts.answer!, start: a.start + 12, length: 4 },
    ];
  }
  return s;
}

function arp(op: 'request' | 'reply', senderMac: string, senderIp: string, targetMac: string, targetIp: string): Seg {
  const s = new Seg('arp', 'Address Resolution Protocol', op === 'request' ? `Who has ${targetIp}? Tell ${senderIp}` : `${senderIp} is at ${senderMac}`);
  s.u16(1, 'Hardware type', 'Ethernet (1)');
  s.u16(0x0800, 'Protocol type', 'IPv4 (0x0800)');
  s.u8(6, 'Hardware size', '6');
  s.u8(4, 'Protocol size', '4');
  s.u16(op === 'request' ? 1 : 2, 'Opcode', op === 'request' ? 'request (1)' : 'reply (2)');
  s.raw(macBytes(senderMac), 'Sender MAC', senderMac);
  s.raw(ipBytes(senderIp), 'Sender IP', senderIp);
  s.raw(macBytes(targetMac), 'Target MAC', op === 'request' ? `${targetMac} (unknown, that is the question)` : targetMac);
  s.raw(ipBytes(targetIp), 'Target IP', targetIp);
  return s;
}

function icmp(type: 'echo-request' | 'echo-reply' | 'time-exceeded', id: number, seq: number, quoted: number[] = []): Seg {
  const s = new Seg('icmp', 'Internet Control Message Protocol');
  const t = type === 'echo-request' ? 8 : type === 'echo-reply' ? 0 : 11;
  const label = type === 'echo-request' ? 'Echo (ping) request' : type === 'echo-reply' ? 'Echo (ping) reply' : 'Time-to-live exceeded';
  s.summary = label;
  s.u8(t, 'Type', `${t} (${label})`);
  s.u8(0, 'Code', type === 'time-exceeded' ? '0 (TTL expired in transit)' : '0');
  const ck = s.u16(0, 'Checksum', '');
  let body: number[];
  if (type === 'time-exceeded') {
    s.u32(0, 'Unused', '0');
    s.raw(quoted, 'Original datagram', `${quoted.length} bytes: the IP header and first 8 bytes of the packet that expired`, 'Lets the sender match the error to the probe it sent.');
    body = quoted;
  } else {
    s.u16(id, 'Identifier', hex4(id));
    s.u16(seq, 'Sequence number', String(seq));
    body = Array.from({ length: 32 }, (_, i) => 0x61 + (i % 23));
    s.raw(body, 'Data', '32 bytes (abcdefghijklmnopqrstuvwabcdefghi)', 'Windows ping sends this alphabet (Linux ping sends a timestamp and counting bytes instead). The reply echoes it back unchanged.');
  }
  const sum = checksum(s.bytes);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  void body;
  return s;
}

const DHCP_TYPES = { discover: 1, offer: 2, request: 3, ack: 5 } as const;

function dhcp(kind: keyof typeof DHCP_TYPES, o: { xid: number; clientMac: string; yiaddr?: string; server?: string; router?: string; dns?: string; requested?: string }): Seg {
  const isReply = kind === 'offer' || kind === 'ack';
  const name = kind[0].toUpperCase() + kind.slice(1);
  const s = new Seg('dhcp', 'Dynamic Host Configuration Protocol', `DHCP ${name}`);
  s.u8(isReply ? 2 : 1, 'Message type', isReply ? 'Boot reply (2)' : 'Boot request (1)');
  s.u8(1, 'Hardware type', 'Ethernet (1)');
  s.u8(6, 'Hardware address length', '6');
  s.u8(0, 'Hops', '0');
  s.u32(o.xid, 'Transaction ID', '0x' + o.xid.toString(16).padStart(8, '0'), 'Chosen by the client; ties the four messages together.');
  s.u16(0, 'Seconds elapsed', '0');
  s.u16(0x8000, 'Flags', '0x8000 (broadcast)', 'Asks the server to broadcast replies, since the client has no IP yet.');
  s.raw([0, 0, 0, 0], 'Client IP address', '0.0.0.0');
  s.raw(ipBytes(o.yiaddr ?? '0.0.0.0'), 'Your (client) IP address', o.yiaddr ?? '0.0.0.0', 'The address being offered.');
  s.raw([0, 0, 0, 0], 'Next server IP', '0.0.0.0');
  s.raw([0, 0, 0, 0], 'Relay agent IP', '0.0.0.0');
  s.raw([...macBytes(o.clientMac), ...Array(10).fill(0)], 'Client hardware address', o.clientMac);
  s.raw(Array(64 + 128).fill(0), 'Server name and boot file', 'not given (192 zero bytes, a BOOTP leftover)');
  s.raw([99, 130, 83, 99], 'Magic cookie', 'DHCP (0x63825363)', 'Marks the start of DHCP options.');
  const opt = (code: number, data: number[], label: string, value: string) => s.raw([code, data.length, ...data], `Option ${code}: ${label}`, value);
  opt(53, [DHCP_TYPES[kind]], 'Message type', name);
  if (o.requested) opt(50, ipBytes(o.requested), 'Requested IP address', o.requested);
  if (o.server) opt(54, ipBytes(o.server), 'Server identifier', o.server);
  if (isReply) {
    opt(51, [0, 1, 0x51, 0x80], 'Lease time', '86400 s (1 day)');
    opt(1, [255, 255, 255, 0], 'Subnet mask', '255.255.255.0');
    opt(3, ipBytes(o.router!), 'Router', o.router!);
    opt(6, ipBytes(o.dns!), 'Domain name server', o.dns!);
  } else {
    opt(55, [1, 3, 6, 15], 'Parameter request list', 'mask, router, DNS, domain name');
  }
  s.u8(255, 'Option 255: End', 'End');
  return s;
}

/* ---------- TLS (structurally real TLS 1.3 records, abbreviated extensions) ---------- */

export function pseudoRandom(seed: number, n: number): number[] {
  const out: number[] = [];
  let x = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    out.push(x & 255);
  }
  return out;
}

function tlsClientHello(sni: string, alpn: string[] = ['h2', 'http/1.1']): Seg {
  const s = new Seg('tls', 'Transport Layer Security', `Client Hello (SNI=${sni})`);
  const sniBytes = Array.from(sni).map((c) => c.charCodeAt(0));
  const extSni = [0, 0, 0, sniBytes.length + 5, 0, sniBytes.length + 3, 0, 0, sniBytes.length, ...sniBytes];
  const extVersions = [0, 0x2b, 0, 3, 2, 3, 4];
  const keyShare = pseudoRandom(7, 32);
  const extKeyShare = [0, 0x33, 0, 38, 0, 36, 0, 0x1d, 0, 32, ...keyShare];
  const extGroups = [0, 0x0a, 0, 4, 0, 2, 0, 0x1d];
  const extSig = [0, 0x0d, 0, 8, 0, 6, 0x04, 0x03, 0x08, 0x04, 0x04, 0x01];
  // ALPN is only sent when the application has protocols to offer (browsers do; SMTP over STARTTLS does not).
  const alpnList = alpn.flatMap((p) => [p.length, ...Array.from(p).map((c) => c.charCodeAt(0))]);
  const extAlpn = alpn.length ? [0, 0x10, 0, alpnList.length + 2, 0, alpnList.length, ...alpnList] : [];
  const exts = [...extSni, ...extVersions, ...extGroups, ...extSig, ...extKeyShare, ...extAlpn];
  const ciphers = [0x13, 0x01, 0x13, 0x02, 0x13, 0x03];
  const random = pseudoRandom(42, 32);
  const sessionId = pseudoRandom(99, 32);
  const body = [3, 3, ...random, 32, ...sessionId, 0, ciphers.length, ...ciphers, 1, 0, (exts.length >> 8) & 255, exts.length & 255, ...exts];
  const hs = [1, 0, (body.length >> 8) & 255, body.length & 255, ...body];

  s.u8(22, 'Content type', 'Handshake (22)');
  s.u16(0x0301, 'Record version', 'TLS 1.0 (0x0301)', 'Legacy value kept for middlebox compatibility; the real version is negotiated in an extension.');
  s.u16(hs.length, 'Length', String(hs.length));
  s.u8(1, 'Handshake type', 'Client Hello (1)');
  s.raw([0, (body.length >> 8) & 255, body.length & 255], 'Handshake length', String(body.length));
  s.u16(0x0303, 'Legacy version', 'TLS 1.2 (0x0303)');
  s.raw(random, 'Random', '32 random bytes', 'Fresh randomness mixed into the keys.');
  s.raw([32, ...sessionId], 'Session ID', '32 bytes (compatibility mode)');
  s.raw([0, ciphers.length, ...ciphers], 'Cipher suites', 'TLS_AES_128_GCM_SHA256, TLS_AES_256_GCM_SHA384, TLS_CHACHA20_POLY1305_SHA256');
  s.raw([1, 0], 'Compression methods', 'null');
  const extStart = s.bytes.length;
  s.raw([(exts.length >> 8) & 255, exts.length & 255, ...exts], 'Extensions', `${exts.length} bytes`);
  const e = s.fields[s.fields.length - 1];
  let off = extStart + 2;
  const kids: Field[] = [];
  const add = (len: number, name: string, value: string, desc?: string) => {
    kids.push({ name, value, start: off, length: len, desc });
    off += len;
  };
  add(extSni.length, 'server_name', sni, 'SNI: tells the server which site you want. Sent in clear text (Encrypted Client Hello fixes that).');
  add(extVersions.length, 'supported_versions', 'TLS 1.3 (0x0304)');
  add(extGroups.length, 'supported_groups', 'x25519');
  add(extSig.length, 'signature_algorithms', 'ecdsa_secp256r1_sha256, rsa_pss_rsae_sha256, rsa_pkcs1_sha256', 'Which signatures the client accepts on the server’s certificate and handshake.');
  add(extKeyShare.length, 'key_share', 'x25519 public key (32 bytes)', 'The client’s half of the Diffie-Hellman exchange. This is why TLS 1.3 needs only one round trip.');
  if (extAlpn.length) add(extAlpn.length, 'application_layer_protocol_negotiation', alpn.join(', '), 'Which application protocol to speak inside TLS, agreed during the handshake.');
  e.children = kids;
  return s;
}

function tlsServerHello(): Seg {
  const s = new Seg('tls', 'Transport Layer Security', 'Server Hello, Change Cipher Spec, Application Data');
  const keyShare = pseudoRandom(13, 32);
  const exts = [0, 0x2b, 0, 2, 3, 4, 0, 0x33, 0, 36, 0, 0x1d, 0, 32, ...keyShare];
  const random = pseudoRandom(77, 32);
  const sessionId = pseudoRandom(99, 32);
  const body = [3, 3, ...random, 32, ...sessionId, 0x13, 0x01, 0, 0, exts.length, ...exts];
  const hs = [2, 0, 0, body.length, ...body];
  s.u8(22, 'Content type', 'Handshake (22)');
  s.u16(0x0303, 'Record version', 'TLS 1.2 (0x0303)');
  s.u16(hs.length, 'Length', String(hs.length));
  s.u8(2, 'Handshake type', 'Server Hello (2)');
  s.raw([0, 0, body.length], 'Handshake length', String(body.length));
  s.u16(0x0303, 'Legacy version', 'TLS 1.2 (0x0303)');
  s.raw(random, 'Random', '32 random bytes');
  s.raw([32, ...sessionId], 'Session ID', 'echoes the client’s');
  s.u16(0x1301, 'Cipher suite', 'TLS_AES_128_GCM_SHA256 (0x1301)', 'The server picks one of the client’s offers.');
  s.u8(0, 'Compression', 'null');
  s.raw([0, exts.length, ...exts], 'Extensions', 'supported_versions = TLS 1.3, key_share = x25519', 'With both key shares, each side can now compute the same secret.');
  s.raw([20, 3, 3, 0, 1, 1], 'Change Cipher Spec record', 'compatibility only, ignored by TLS 1.3');
  const enc = pseudoRandom(5, 64);
  s.raw([23, 3, 3, 0, enc.length, ...enc], 'Encrypted record', 'EncryptedExtensions, Certificate, CertificateVerify, Finished (64 bytes shown)', 'From here on everything is encrypted. The certificate itself travels inside this record. The record type says "application data" (23) to hide what it really is.');
  return s;
}

function tlsAppData(seed: number, n: number, what: string): Seg {
  const s = new Seg('tls', 'Transport Layer Security', `Application Data (${what})`);
  const enc = pseudoRandom(seed, n);
  s.u8(23, 'Content type', 'Application Data (23)');
  s.u16(0x0303, 'Version', 'TLS 1.2 (0x0303)');
  s.u16(n, 'Length', String(n));
  s.raw(enc, 'Encrypted data', `${n} bytes`, `Your ${what} is in here, encrypted with AES-GCM. Nobody on the path can read or change it; only the size and timing are visible.`);
  return s;
}

/* ---------- public packet factories ---------- */

export interface Host {
  mac: string;
  ip: string;
  name: string;
}

export const P = {
  arpRequest(from: Host, targetIp: string): Packet {
    const segs = [ethernet(from.mac, 'ff:ff:ff:ff:ff:ff', 'arp'), arp('request', from.mac, from.ip, '00:00:00:00:00:00', targetIp)];
    return assemble(segs, { label: 'ARP', info: `Who has ${targetIp}? Tell ${from.ip}`, src: from.mac, dst: 'Broadcast' });
  },
  arpReply(from: Host, to: Host): Packet {
    const segs = [ethernet(from.mac, to.mac, 'arp'), arp('reply', from.mac, from.ip, to.mac, to.ip)];
    return assemble(segs, { label: 'ARP', info: `${from.ip} is at ${from.mac}`, src: from.mac, dst: to.mac });
  },
  dnsQuery(from: Host, gwMac: string, resolver: string, name: string, id: number, sport: number): Packet {
    const d = dns({ id, query: name });
    const u = udp(sport, 53, d.bytes, { src: from.ip, dst: resolver }, ['', 'domain']);
    const ip = ipv4({ src: from.ip, dst: resolver, proto: 'udp', id: 0x3d1a, df: false }, u.bytes.length + d.bytes.length);
    return assemble([ethernet(from.mac, gwMac, 'ipv4'), ip, u, d], { label: 'DNS', info: `Standard query ${hex4(id)} A ${name}`, src: from.ip, dst: resolver });
  },
  dnsResponse(to: Host, gwMac: string, resolver: string, name: string, answer: string, id: number, dport: number, ttl = 58): Packet {
    const d = dns({ id, query: name, answer });
    const u = udp(53, dport, d.bytes, { src: resolver, dst: to.ip }, ['domain', '']);
    const ip = ipv4({ src: resolver, dst: to.ip, proto: 'udp', ttl, id: 0x7f02, df: false }, u.bytes.length + d.bytes.length);
    return assemble([ethernet(gwMac, to.mac, 'ipv4'), ip, u, d], { label: 'DNS', info: `Standard query response ${hex4(id)} A ${name} A ${answer}`, src: resolver, dst: to.ip });
  },
  tcp(o: { srcMac: string; dstMac: string; src: string; dst: string; ttl?: number; id?: number } & TcpOpts, app?: Seg): Packet {
    const payload = app ? app.bytes : [];
    const names: [string, string] = [o.sport === 443 ? 'https' : '', o.dport === 443 ? 'https' : ''];
    const t = tcp(o, payload, o, names);
    const ip = ipv4({ src: o.src, dst: o.dst, proto: 'tcp', ttl: o.ttl, id: o.id }, t.bytes.length + payload.length);
    const segs = [ethernet(o.srcMac, o.dstMac, 'ipv4'), ip, t, ...(app ? [app] : [])];
    const flags = (['SYN', 'FIN', 'RST', 'PSH', 'ACK'] as TcpFlag[]).filter((f) => o.flags.includes(f)).join(', ');
    const label = app ? 'TLS' : 'TCP';
    const info = app ? app.summary : `${o.sport} → ${o.dport} [${flags}] Seq=${o.seq >>> 0}${o.flags.includes('ACK') ? ` Ack=${o.ack >>> 0}` : ''} Len=${payload.length}`;
    return assemble(segs, { label, info, src: o.src, dst: o.dst });
  },
  ping(o: { srcMac: string; dstMac: string; src: string; dst: string; ttl: number; seq: number; reply?: boolean }): Packet {
    const i = icmp(o.reply ? 'echo-reply' : 'echo-request', 0x0001, o.seq);
    const ip = ipv4({ src: o.src, dst: o.dst, proto: 'icmp', ttl: o.ttl, id: 0x5a00 + o.seq, df: false }, i.bytes.length);
    return assemble([ethernet(o.srcMac, o.dstMac, 'ipv4'), ip, i], {
      label: 'ICMP',
      info: `${o.reply ? 'Echo (ping) reply' : 'Echo (ping) request'} id=0x0001, seq=${o.seq}, ttl=${o.ttl}`,
      src: o.src,
      dst: o.dst,
    });
  },
  timeExceeded(o: { srcMac: string; dstMac: string; router: string; to: string; ttl: number; probeTtl: number; probeDst: string; seq: number }): Packet {
    // Quote the expired probe's IP header (TTL now 1→0 seen as 1 on arrival) + first 8 bytes of ICMP.
    const probeIcmp = icmp('echo-request', 0x0001, o.seq);
    const probeIp = ipv4({ src: o.to, dst: o.probeDst, proto: 'icmp', ttl: 1, id: 0x5a00 + o.seq, df: false }, probeIcmp.bytes.length);
    const quoted = [...probeIp.bytes, ...probeIcmp.bytes.slice(0, 8)];
    const i = icmp('time-exceeded', 0, 0, quoted);
    const ip = ipv4({ src: o.router, dst: o.to, proto: 'icmp', ttl: o.ttl, id: 0x0b00 + o.seq, df: false }, i.bytes.length);
    return assemble([ethernet(o.srcMac, o.dstMac, 'ipv4'), ip, i], { label: 'ICMP', info: `Time-to-live exceeded (TTL expired in transit) from ${o.router}`, src: o.router, dst: o.to });
  },
  dhcp(kind: keyof typeof DHCP_TYPES, o: { clientMac: string; serverMac: string; server: string; offered: string; router: string; dns: string; xid: number }): Packet {
    const fromClient = kind === 'discover' || kind === 'request';
    const d = dhcp(kind, {
      xid: o.xid,
      clientMac: o.clientMac,
      yiaddr: fromClient ? undefined : o.offered,
      server: kind === 'discover' ? undefined : o.server,
      requested: kind === 'request' ? o.offered : undefined,
      router: o.router,
      dns: o.dns,
    });
    const src = fromClient ? '0.0.0.0' : o.server;
    const dst = '255.255.255.255';
    const u = udp(fromClient ? 68 : 67, fromClient ? 67 : 68, d.bytes, { src, dst }, fromClient ? ['bootpc', 'bootps'] : ['bootps', 'bootpc']);
    const ip = ipv4({ src, dst, proto: 'udp', ttl: fromClient ? 64 : 128, id: 0x0100 + DHCP_TYPES[kind], df: false }, u.bytes.length + d.bytes.length);
    const eth = ethernet(fromClient ? o.clientMac : o.serverMac, 'ff:ff:ff:ff:ff:ff', 'ipv4');
    const name = kind[0].toUpperCase() + kind.slice(1);
    return assemble([eth, ip, u, d], { label: 'DHCP', info: `DHCP ${name} - Transaction ID 0x${o.xid.toString(16)}`, src, dst });
  },
};

export { hex4 };
export const TLS = { clientHello: tlsClientHello, serverHello: tlsServerHello, appData: tlsAppData };

export function toHex(n: number) {
  return hex2(n);
}
