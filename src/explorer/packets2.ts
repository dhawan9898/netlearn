// More protocols: IPv6/ICMPv6, QUIC, BGP, OSPF, SSH, SMTP, 802.11 + EAPOL, WireGuard.
import { Seg, assemble, checksum, ethernet, hex4, ipv4, pseudoRandom, tcp, udp, type Packet, type TcpOpts } from './packets';

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, (n >> 8) & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const ascii = (t: string) => Array.from(t).map((c) => c.charCodeAt(0));
const macB = (m: string) => m.split(':').map((h) => parseInt(h, 16));

/* ---------------- IPv6 ---------------- */

export function ip6Bytes(addr: string): number[] {
  const [head, tail] = addr.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail !== '' ? tail.split(':') : [];
  const fill = tail !== undefined ? Array(8 - h.length - t.length).fill('0') : [];
  return [...h, ...fill, ...t].flatMap((g) => {
    const v = parseInt(g, 16);
    return [(v >> 8) & 255, v & 255];
  });
}

/** Solicited-node multicast address and MAC for an IPv6 address. */
export function solicitedNode(addr: string) {
  const b = ip6Bytes(addr).slice(13);
  const hex = b.map((x) => x.toString(16).padStart(2, '0'));
  return { ip: `ff02::1:ff${hex[0]}:${hex[1]}${hex[2]}`, mac: `33:33:ff:${hex.join(':')}` };
}

function ipv6(src: string, dst: string, payloadLen: number, hopLimit: number, nh = 58): Seg {
  const s = new Seg('ipv6', 'Internet Protocol Version 6', `${src} → ${dst}`);
  s.packed([0x60, 0, 0, 0], 'Version / traffic class / flow label', '6 / 0x00 / 0x00000', [
    { name: 'Version', value: '6' },
    { name: 'Traffic class', value: '0x00' },
    { name: 'Flow label', value: '0x00000', desc: 'Lets routers keep one flow on one path without reading deeper headers.' },
  ]);
  s.u16(payloadLen, 'Payload length', `${payloadLen} bytes`, 'Unlike IPv4, this excludes the fixed 40-byte header.');
  s.u8(nh, 'Next header', nh === 58 ? 'ICMPv6 (58)' : String(nh));
  s.u8(hopLimit, 'Hop limit', String(hopLimit), hopLimit === 255 ? 'Neighbor Discovery requires 255: a received value of 255 proves the sender is on this link, since no router has decremented it.' : 'IPv6’s name for TTL.');
  s.raw(ip6Bytes(src), 'Source address', src);
  s.raw(ip6Bytes(dst), 'Destination address', dst);
  return s;
}

type Icmp6Kind = 'rs' | 'ra' | 'ns' | 'na' | 'echo-req' | 'echo-rep';

function icmpv6(kind: Icmp6Kind, src: string, dst: string, o: { mac?: string; target?: string; prefix?: string; seq?: number }): Seg {
  const names: Record<Icmp6Kind, [number, string]> = {
    rs: [133, 'Router Solicitation'],
    ra: [134, 'Router Advertisement'],
    ns: [135, 'Neighbor Solicitation'],
    na: [136, 'Neighbor Advertisement'],
    'echo-req': [128, 'Echo (ping) request'],
    'echo-rep': [129, 'Echo (ping) reply'],
  };
  const [type, label] = names[kind];
  const s = new Seg('icmpv6', 'Internet Control Message Protocol v6', kind === 'ns' ? `${label} for ${o.target}` : kind === 'na' ? `${label}: ${o.target} is at ${o.mac}` : label);
  s.u8(type, 'Type', `${label} (${type})`);
  s.u8(0, 'Code', '0');
  const ck = s.u16(0, 'Checksum', '');
  const lla = (code: number, name: string) => s.raw([code, 1, ...macB(o.mac!)], `Option: ${name}`, o.mac!, 'Saves the receiver a separate lookup to reply.');
  if (kind === 'rs') {
    s.u32(0, 'Reserved', '0');
    lla(1, 'Source link-layer address');
  } else if (kind === 'ra') {
    s.u8(64, 'Cur hop limit', '64', 'Hop limit hosts should use.');
    s.u8(0, 'Flags', '0x00 (M=0, O=0: use SLAAC, no DHCPv6)', 'M and O flags tell hosts whether to use DHCPv6.');
    s.u16(1800, 'Router lifetime', '1800 s', 'Non-zero means "use me as a default router".');
    s.u32(0, 'Reachable time', '0');
    s.u32(0, 'Retrans timer', '0');
    lla(1, 'Source link-layer address');
    s.raw([3, 4, 64, 0xc0, ...be32(2592000), ...be32(604800), 0, 0, 0, 0, ...ip6Bytes(o.prefix!)], 'Option: Prefix information', `${o.prefix}/64, on-link, autonomous`, 'The A (autonomous) flag tells hosts to build their own address from this prefix: SLAAC.');
    const pf = s.fields[s.fields.length - 1];
    pf.children = [
      { name: 'Prefix length', value: '64', start: pf.start + 2, length: 1 },
      { name: 'Flags', value: 'L (on-link) and A (autonomous address config)', start: pf.start + 3, length: 1 },
      { name: 'Valid lifetime', value: '2592000 s (30 days)', start: pf.start + 4, length: 4 },
      { name: 'Preferred lifetime', value: '604800 s (7 days)', start: pf.start + 8, length: 4 },
      { name: 'Prefix', value: o.prefix!, start: pf.start + 16, length: 16 },
    ];
  } else if (kind === 'ns') {
    s.u32(0, 'Reserved', '0');
    s.raw(ip6Bytes(o.target!), 'Target address', o.target!, 'The address whose MAC we want.');
    lla(1, 'Source link-layer address');
  } else if (kind === 'na') {
    s.packed([0xe0, 0, 0, 0], 'Flags', '0xe0000000: Router, Solicited, Override', [
      { name: 'Router', value: 'Set' },
      { name: 'Solicited', value: 'Set (this answers an NS)' },
      { name: 'Override', value: 'Set (replace cached entries)' },
    ]);
    s.raw(ip6Bytes(o.target!), 'Target address', o.target!);
    lla(2, 'Target link-layer address');
  } else {
    s.u16(0x0001, 'Identifier', '0x0001');
    s.u16(o.seq ?? 1, 'Sequence', String(o.seq ?? 1));
    s.raw(Array.from({ length: 32 }, (_, i) => 0x61 + (i % 23)), 'Data', '32 bytes');
  }
  const len = s.bytes.length;
  const pseudo = [...ip6Bytes(src), ...ip6Bytes(dst), ...be32(len), 0, 0, 0, 58];
  const sum = checksum([...pseudo, ...s.bytes]);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  ck.desc = 'Mandatory in IPv6. Covers an IPv6 pseudo-header (both addresses) plus the message.';
  return s;
}

export function icmp6Packet(kind: Icmp6Kind, o: { srcMac: string; dstMac: string; src: string; dst: string; hop?: number; mac?: string; target?: string; prefix?: string; seq?: number }): Packet {
  const ic = icmpv6(kind, o.src, o.dst, o);
  const hop = o.hop ?? (kind.startsWith('echo') ? 64 : 255);
  const ip = ipv6(o.src, o.dst, ic.bytes.length, hop);
  return assemble([ethernet(o.srcMac, o.dstMac, 'ipv6'), ip, ic], { label: 'ICMPv6', info: ic.summary, src: o.src, dst: o.dst });
}

/* ---------------- shared IPv4 + transport helper ---------------- */

interface L3 { srcMac: string; dstMac: string; src: string; dst: string; ttl?: number; id?: number }

function overTcp(l: L3 & TcpOpts, app: Seg | null, label: string, info?: string, portNames: [string, string] = ['', '']): Packet {
  const payload = app ? app.bytes : [];
  const t = tcp(l, payload, l, portNames);
  const ip = ipv4({ src: l.src, dst: l.dst, proto: 'tcp', ttl: l.ttl, id: l.id }, t.bytes.length + payload.length);
  return assemble([ethernet(l.srcMac, l.dstMac, 'ipv4'), ip, t, ...(app ? [app] : [])], { label, info: info ?? app?.summary ?? t.summary, src: l.src, dst: l.dst });
}

function overUdp(l: L3 & { sport: number; dport: number }, app: Seg, label: string, names: [string, string] = ['', '']): Packet {
  const u = udp(l.sport, l.dport, app.bytes, l, names);
  const ip = ipv4({ src: l.src, dst: l.dst, proto: 'udp', ttl: l.ttl, id: l.id, df: true }, u.bytes.length + app.bytes.length);
  return assemble([ethernet(l.srcMac, l.dstMac, 'ipv4'), ip, u, app], { label, info: app.summary, src: l.src, dst: l.dst });
}

/** Plain TCP segment (with optional opaque payload). */
export function tcpPacket(l: L3 & TcpOpts, payloadLen = 0, label = 'TCP', info?: string): Packet {
  if (!payloadLen) return overTcp(l, null, label, info);
  const d = new Seg('data', 'Data', `${payloadLen} bytes`);
  d.raw(pseudoRandom(l.seq, payloadLen), 'Payload', `${payloadLen} bytes`, 'Application bytes (here, part of a downloaded file).');
  return overTcp(l, d, label, info);
}

/* ---------------- QUIC ---------------- */

function varint2(n: number) {
  return [0x40 | ((n >> 8) & 0x3f), n & 255];
}

function quicLong(type: 'Initial' | 'Handshake', dcid: number[], scid: number[], pn: number, payloadLen: number, seed: number, frames: string): { bytes: number[]; fields: { name: string; value: string; len: number; desc?: string }[] } {
  const typeBits = type === 'Initial' ? 0 : 2;
  const first = 0xc0 | (typeBits << 4) | 0x03;
  const tokenPart = type === 'Initial' ? [0] : [];
  const len = 4 + payloadLen;
  const parts: { name: string; value: string; bytes: number[]; desc?: string }[] = [
    { name: 'Header form / type', value: `Long header, ${type} (0x${first.toString(16)})`, bytes: [first], desc: 'High bit 1 = long header. On the wire the low 4 bits are masked by header protection; shown unmasked here.' },
    { name: 'Version', value: 'QUIC v1 (0x00000001)', bytes: [0, 0, 0, 1] },
    { name: 'Destination connection ID', value: `${dcid.length} bytes`, bytes: [dcid.length, ...dcid], desc: 'Connection IDs, not the 4-tuple, identify a QUIC connection, so it survives a change of IP address (e.g. Wi-Fi to mobile).' },
    { name: 'Source connection ID', value: `${scid.length} bytes`, bytes: [scid.length, ...scid] },
    ...(type === 'Initial' ? [{ name: 'Token length', value: '0', bytes: tokenPart }] : []),
    { name: 'Length', value: `${len} (2-byte varint)`, bytes: varint2(len), desc: 'Variable-length integer: the top 2 bits give the size.' },
    { name: 'Packet number', value: `${pn} (protected)`, bytes: be32(pn), desc: 'Encrypted by header protection, so middleboxes cannot track it.' },
    { name: 'Encrypted payload', value: `${payloadLen} bytes: ${frames}`, bytes: pseudoRandom(seed, payloadLen), desc: 'AEAD-encrypted frames. Even Initial packets are encrypted, with keys derived from the connection ID, which hides their contents from casual inspection.' },
  ];
  return { bytes: parts.flatMap((p) => p.bytes), fields: parts.map((p) => ({ name: p.name, value: p.value, len: p.bytes.length, desc: p.desc })) };
}

function quicSeg(summary: string, packets: { title: string; built: ReturnType<typeof quicLong> }[]): Seg {
  const s = new Seg('quic', 'QUIC IETF', summary);
  for (const p of packets) {
    const start = s.bytes.length;
    let off = start;
    const children = p.built.fields.map((f) => {
      const c = { name: f.name, value: f.value, start: off, length: f.len, desc: f.desc };
      off += f.len;
      return c;
    });
    s.raw(p.built.bytes, p.title, `${p.built.bytes.length} bytes`, undefined, children);
  }
  return s;
}

export function quicPacket(l: L3 & { sport: number; dport: number }, kind: 'client-initial' | 'server-initial' | 'client-finish' | 'server-data'): Packet {
  const cdcid = pseudoRandom(3, 8);
  const scid = pseudoRandom(4, 8);
  let seg: Seg;
  if (kind === 'client-initial') {
    const b = quicLong('Initial', cdcid, pseudoRandom(5, 8), 0, 1200 - 1 - 4 - 9 - 9 - 1 - 2 - 4, 21, 'CRYPTO (TLS ClientHello) + PADDING');
    seg = quicSeg('Initial, DCID=' + cdcid.map((x) => x.toString(16).padStart(2, '0')).join(''), [{ title: 'QUIC Initial packet', built: b }]);
  } else if (kind === 'server-initial') {
    const a = quicLong('Initial', pseudoRandom(5, 8), scid, 0, 120, 31, 'ACK + CRYPTO (TLS ServerHello)');
    const h = quicLong('Handshake', pseudoRandom(5, 8), scid, 0, 900, 32, 'CRYPTO (EncryptedExtensions, Certificate, CertificateVerify, Finished)');
    seg = quicSeg('Initial + Handshake (coalesced)', [{ title: 'QUIC Initial packet', built: a }, { title: 'QUIC Handshake packet', built: h }]);
  } else {
    // 1-RTT short header
    const s = new Seg('quic', 'QUIC IETF', kind === 'client-finish' ? 'Handshake (Finished) + 1-RTT (HTTP/3 GET)' : '1-RTT: HTTP/3 response');
    if (kind === 'client-finish') {
      const h = quicLong('Handshake', scid, pseudoRandom(5, 8), 0, 60, 41, 'ACK + CRYPTO (TLS Finished)');
      let off = 0;
      s.raw(h.bytes, 'QUIC Handshake packet', `${h.bytes.length} bytes`, undefined, h.fields.map((f) => { const c = { name: f.name, value: f.value, start: off, length: f.len, desc: f.desc }; off += f.len; return c; }));
    }
    const start = s.bytes.length;
    const body = pseudoRandom(kind === 'client-finish' ? 51 : 52, kind === 'client-finish' ? 90 : 700);
    const short = [0x43, ...(kind === 'client-finish' ? scid : pseudoRandom(5, 8)), 0, 0, 0, 1, ...body];
    s.raw(short, 'QUIC 1-RTT packet (short header)', `${short.length} bytes`, undefined, [
      { name: 'Header form', value: 'Short header (0x43)', start, length: 1, desc: 'High bit 0 = short header, used once the handshake is done. Only the destination connection ID is visible.' },
      { name: 'Destination connection ID', value: '8 bytes', start: start + 1, length: 8 },
      { name: 'Packet number', value: '1 (protected)', start: start + 9, length: 4 },
      { name: 'Encrypted payload', value: kind === 'client-finish' ? 'STREAM 0: HTTP/3 HEADERS (GET /)' : 'STREAM 0: HTTP/3 HEADERS (200) + DATA', start: start + 13, length: body.length, desc: 'HTTP/3 maps each request to its own QUIC stream, so a lost packet only stalls that one stream.' },
    ]);
    seg = s;
  }
  return overUdp(l, seg, 'QUIC', l.dport === 443 ? ['', 'https'] : ['https', '']);
}

/* ---------------- BGP ---------------- */

function bgpHeader(s: Seg, len: number, type: number, name: string) {
  s.raw(Array(16).fill(0xff), 'Marker', '16 × 0xff', 'A fixed marker for synchronisation, all ones.');
  s.u16(len, 'Length', String(len));
  s.u8(type, 'Type', `${name} (${type})`);
}

export function bgpMessage(kind: 'open' | 'keepalive' | 'update', o: { as?: number; id?: string; prefix?: string; prefixLen?: number; nextHop?: string; asPath?: number[] }): Seg {
  if (kind === 'keepalive') {
    const s = new Seg('bgp', 'Border Gateway Protocol', 'KEEPALIVE');
    bgpHeader(s, 19, 4, 'KEEPALIVE');
    s.summary = 'KEEPALIVE';
    return s;
  }
  if (kind === 'open') {
    const caps = [2, 6, 1, 4, 0, 1, 0, 1, 2, 6, 65, 4, ...be32(o.as!)];
    const s = new Seg('bgp', 'Border Gateway Protocol', `OPEN AS${o.as}`);
    bgpHeader(s, 19 + 10 + caps.length, 1, 'OPEN');
    s.u8(4, 'Version', '4');
    s.u16(o.as! > 65535 ? 23456 : o.as!, 'My AS', `AS${o.as}`);
    s.u16(90, 'Hold time', '90 s', 'If no message arrives for this long, the session is torn down. Keepalives are sent every 30 s.');
    s.raw(o.id!.split('.').map(Number), 'BGP identifier', o.id!);
    s.u8(caps.length, 'Optional parameters length', String(caps.length));
    s.raw(caps, 'Capabilities', 'Multiprotocol IPv4 unicast, 4-octet AS numbers', 'Capabilities are negotiated in OPEN; both sides use what they have in common.');
    return s;
  }
  const path = o.asPath ?? [o.as!];
  const attrs = [
    0x40, 1, 1, 0,
    0x40, 2, 2 + 4 * path.length, 2, path.length, ...path.flatMap(be32),
    0x40, 3, 4, ...o.nextHop!.split('.').map(Number),
  ];
  const nlri = [o.prefixLen!, ...o.prefix!.split('.').map(Number).slice(0, Math.ceil(o.prefixLen! / 8))];
  const s = new Seg('bgp', 'Border Gateway Protocol', `UPDATE ${o.prefix}/${o.prefixLen} AS_PATH ${path.join(' ')}`);
  bgpHeader(s, 19 + 2 + 2 + attrs.length + nlri.length, 2, 'UPDATE');
  s.u16(0, 'Withdrawn routes length', '0');
  s.u16(attrs.length, 'Total path attribute length', String(attrs.length));
  s.raw(attrs.slice(0, 4), 'ORIGIN', 'IGP', 'Where the route came from originally.');
  s.raw(attrs.slice(4, 4 + 3 + 2 + 4 * path.length), 'AS_PATH', `AS_SEQUENCE ${path.join(' ')}`, 'Every AS the route passed through. A router rejects routes containing its own AS, which prevents loops. Shorter paths are preferred.');
  s.raw(attrs.slice(attrs.length - 7), 'NEXT_HOP', o.nextHop!, 'Send traffic for this prefix to this address.');
  s.raw(nlri, 'NLRI', `${o.prefix}/${o.prefixLen}`, 'Network Layer Reachability Information: the prefix being announced.');
  return s;
}

export function bgpPacket(l: L3 & TcpOpts, msgs: Seg[]): Packet {
  const seg = new Seg('bgp', 'Border Gateway Protocol', msgs.map((m) => m.summary).join(', '));
  for (const m of msgs) {
    const off = seg.bytes.length;
    seg.bytes.push(...m.bytes);
    seg.fields.push({ name: m.summary.split(' ')[0] + ' message', value: `${m.bytes.length} bytes`, start: off, length: m.bytes.length, children: m.fields.map((f) => ({ ...f, start: f.start + off })) });
  }
  return overTcp({ ...l, ttl: l.ttl ?? 1 }, seg, 'BGP', seg.summary, l.dport === 179 ? ['', 'bgp'] : ['bgp', '']);
}

/* ---------------- OSPF ---------------- */

export function ospfHello(o: { srcMac: string; src: string; routerId: string; mask: string; neighbors: string[]; dr?: string }): Packet {
  const s = new Seg('ospf', 'Open Shortest Path First', `Hello from ${o.routerId}${o.neighbors.length ? `, sees ${o.neighbors.join(', ')}` : ''}`);
  const ipb = (x: string) => x.split('.').map(Number);
  const len = 24 + 20 + 4 * o.neighbors.length;
  s.u8(2, 'Version', '2');
  s.u8(1, 'Message type', 'Hello (1)');
  s.u16(len, 'Packet length', String(len));
  s.raw(ipb(o.routerId), 'Router ID', o.routerId);
  s.raw([0, 0, 0, 0], 'Area ID', '0.0.0.0 (backbone)');
  const ck = s.u16(0, 'Checksum', '');
  s.u16(0, 'Auth type', 'Null (0)');
  s.raw(Array(8).fill(0), 'Authentication', 'none');
  s.raw(ipb(o.mask), 'Network mask', o.mask, 'Must match on both ends or no adjacency forms.');
  s.u16(10, 'Hello interval', '10 s');
  s.u8(0x02, 'Options', '0x02 (E: external routes)');
  s.u8(1, 'Router priority', '1');
  s.u32(40, 'Dead interval', '40 s', 'Miss hellos for this long and the neighbour is declared down.');
  s.raw(ipb(o.dr ?? '0.0.0.0'), 'Designated router', o.dr ?? '0.0.0.0');
  s.raw([0, 0, 0, 0], 'Backup designated router', '0.0.0.0');
  o.neighbors.forEach((n) => s.raw(ipb(n), 'Active neighbor', n, 'Seeing its own router ID here tells the neighbour the link works both ways (2-Way state).'));
  const sum = checksum(s.bytes);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  const ip = ipv4({ src: o.src, dst: '224.0.0.5', proto: 'ospf', ttl: 1, dscp: 48, id: 0x2200, df: false }, s.bytes.length);
  return assemble([ethernet(o.srcMac, '01:00:5e:00:00:05', 'ipv4'), ip, s], { label: 'OSPF', info: `Hello Packet (Router ID ${o.routerId})`, src: o.src, dst: '224.0.0.5 (AllSPFRouters)' });
}

/* ---------------- SSH ---------------- */

const sshString = (b: number[]) => [...be32(b.length), ...b];

function sshBinary(summary: string, payload: number[], payloadFields: { name: string; value: string; len: number; desc?: string }[], seed: number): Seg {
  // padding so that 4+1+payload+pad is a multiple of 8, pad >= 4
  let pad = 8 - ((5 + payload.length) % 8);
  if (pad < 4) pad += 8;
  const s = new Seg('ssh', 'SSH Protocol', summary);
  s.u32(1 + payload.length + pad, 'Packet length', String(1 + payload.length + pad));
  s.u8(pad, 'Padding length', String(pad));
  let off = s.bytes.length;
  const children = payloadFields.map((f) => { const c = { name: f.name, value: f.value, start: off, length: f.len, desc: f.desc }; off += f.len; return c; });
  s.raw(payload, 'Payload', summary, undefined, children);
  s.raw(pseudoRandom(seed, pad), 'Padding', `${pad} random bytes`, 'Random padding makes the packet length a multiple of the cipher block size and hides exact lengths.');
  return s;
}

export function sshMessage(kind: 'banner-c' | 'banner-s' | 'kexinit' | 'ecdh-init' | 'ecdh-reply' | 'newkeys' | 'encrypted', seed = 1): Seg {
  if (kind === 'banner-c' || kind === 'banner-s') {
    const text = kind === 'banner-c' ? 'SSH-2.0-OpenSSH_9.6\r\n' : 'SSH-2.0-OpenSSH_9.6p1 Ubuntu-3\r\n';
    const s = new Seg('ssh', 'SSH Protocol', `Protocol (${text.trim()})`);
    s.raw(ascii(text), 'Protocol version exchange', text.trim(), 'The only plain-text line in SSH: protocol version 2.0 and software name.');
    return s;
  }
  if (kind === 'kexinit') {
    const lists: [string, string][] = [
      ['kex_algorithms', 'curve25519-sha256,ecdh-sha2-nistp256'],
      ['server_host_key_algorithms', 'ssh-ed25519,rsa-sha2-512'],
      ['encryption_algorithms_client_to_server', 'chacha20-poly1305@openssh.com,aes256-gcm@openssh.com'],
      ['encryption_algorithms_server_to_client', 'chacha20-poly1305@openssh.com,aes256-gcm@openssh.com'],
      ['mac_algorithms_client_to_server', 'hmac-sha2-256-etm@openssh.com'],
      ['mac_algorithms_server_to_client', 'hmac-sha2-256-etm@openssh.com'],
      ['compression_algorithms_client_to_server', 'none'],
      ['compression_algorithms_server_to_client', 'none'],
      ['languages_client_to_server', ''],
      ['languages_server_to_client', ''],
    ];
    const cookie = pseudoRandom(seed, 16);
    const payload = [20, ...cookie, ...lists.flatMap(([, v]) => sshString(ascii(v))), 0, 0, 0, 0, 0];
    const fields = [
      { name: 'Message code', value: 'Key Exchange Init (20)', len: 1 },
      { name: 'Cookie', value: '16 random bytes', len: 16 },
      ...lists.map(([k, v]) => ({ name: k, value: v || '(empty)', len: 4 + v.length, desc: 'Each side lists algorithms in preference order; the first client choice the server also supports wins.' })),
      { name: 'first_kex_packet_follows', value: 'false', len: 1 },
      { name: 'Reserved', value: '0', len: 4 },
    ];
    return sshBinary('Key Exchange Init', payload, fields, seed + 1);
  }
  if (kind === 'ecdh-init') {
    const q = pseudoRandom(seed, 32);
    return sshBinary('Elliptic Curve Diffie-Hellman Key Exchange Init', [30, ...sshString(q)], [
      { name: 'Message code', value: 'ECDH Key Exchange Init (30)', len: 1 },
      { name: 'Client ephemeral public key (Q_C)', value: '32 bytes (curve25519)', len: 36, desc: 'The client’s half of the key exchange.' },
    ], seed + 1);
  }
  if (kind === 'ecdh-reply') {
    const hostKey = [...sshString(ascii('ssh-ed25519')), ...sshString(pseudoRandom(seed, 32))];
    const q = pseudoRandom(seed + 1, 32);
    const sig = [...sshString(ascii('ssh-ed25519')), ...sshString(pseudoRandom(seed + 2, 64))];
    return sshBinary('Elliptic Curve Diffie-Hellman Key Exchange Reply', [31, ...sshString(hostKey), ...sshString(q), ...sshString(sig)], [
      { name: 'Message code', value: 'ECDH Key Exchange Reply (31)', len: 1 },
      { name: 'Server host key', value: 'ssh-ed25519, 32-byte public key', len: 4 + hostKey.length, desc: 'This is the key your client checks against ~/.ssh/known_hosts. A mismatch triggers the famous "REMOTE HOST IDENTIFICATION HAS CHANGED" warning.' },
      { name: 'Server ephemeral public key (Q_S)', value: '32 bytes', len: 36 },
      { name: 'Signature', value: 'ssh-ed25519, 64 bytes', len: 4 + sig.length, desc: 'Signs the exchange hash with the host key, proving the server owns it.' },
    ], seed + 3);
  }
  if (kind === 'newkeys') {
    return sshBinary('New Keys', [21], [{ name: 'Message code', value: 'New Keys (21)', len: 1, desc: 'Every packet after this one is encrypted with the new keys.' }], seed);
  }
  const s = new Seg('ssh', 'SSH Protocol', 'Encrypted packet');
  const n = 68;
  s.raw(pseudoRandom(seed, n), 'Encrypted packet', `${n} bytes (chacha20-poly1305)`, 'Including the length field: OpenSSH’s chacha20-poly1305 encrypts the length too. Username, password or key auth all happen in here.');
  return s;
}

export function sshPacket(l: L3 & TcpOpts, msg: Seg | Seg[]): Packet {
  const list = Array.isArray(msg) ? msg : [msg];
  if (list.length === 1) return overTcp(l, list[0], 'SSH', list[0].summary, l.dport === 22 ? ['', 'ssh'] : ['ssh', '']);
  const seg = new Seg('ssh', 'SSH Protocol', list.map((m) => m.summary).join(', '));
  for (const m of list) {
    const off = seg.bytes.length;
    seg.bytes.push(...m.bytes);
    seg.fields.push({ name: m.summary, value: `${m.bytes.length} bytes`, start: off, length: m.bytes.length, children: m.fields.map((f) => ({ ...f, start: f.start + off })) });
  }
  return overTcp(l, seg, 'SSH', seg.summary, l.dport === 22 ? ['', 'ssh'] : ['ssh', '']);
}

/* ---------------- SMTP ---------------- */

export function smtpPacket(l: L3 & TcpOpts, lines: string[], fromServer: boolean): Packet {
  const s = new Seg('smtp', 'Simple Mail Transfer Protocol', fromServer ? `S: ${lines[lines.length - 1]}` : `C: ${lines[0]}`);
  for (const line of lines) {
    const code = line.slice(0, 3);
    const desc = fromServer
      ? /^2/.test(code) ? '2xx: success.' : /^3/.test(code) ? '3xx: go ahead and send more.' : /^4|^5/.test(code) ? '4xx temporary / 5xx permanent failure.' : undefined
      : 'Commands are plain ASCII lines ending in CRLF.';
    s.raw(ascii(line + '\r\n'), fromServer ? 'Response' : 'Command', line, desc);
  }
  return overTcp(l, s, 'SMTP', s.summary.slice(3), fromServer ? ['smtp', ''] : ['', 'smtp']);
}

/* ---------------- WireGuard ---------------- */

export function wgPacket(l: L3 & { sport: number; dport: number }, kind: 'init' | 'resp' | 'data', o: { sender?: number; receiver?: number; counter?: number; inner?: number }): Packet {
  const s = new Seg('wg', 'WireGuard Protocol', '');
  if (kind === 'init') {
    s.summary = `Handshake Initiation, sender=0x${o.sender!.toString(16)}`;
    s.raw([1, 0, 0, 0], 'Type', 'Handshake Initiation (1)');
    s.raw(le32(o.sender!), 'Sender index', `0x${o.sender!.toString(16)}`, 'A random handle the peer will use to address replies; WireGuard never puts identities in clear text.');
    s.raw(pseudoRandom(61, 32), 'Unencrypted ephemeral', '32 bytes (Curve25519 public key)', 'Fresh key for this handshake: Noise IK pattern.');
    s.raw(pseudoRandom(62, 48), 'Encrypted static', '48 bytes', 'The initiator’s long-term public key, encrypted, so observers cannot tell who is connecting.');
    s.raw(pseudoRandom(63, 28), 'Encrypted timestamp', '28 bytes (TAI64N)', 'Prevents replay of old handshakes.');
    s.raw(pseudoRandom(64, 16), 'mac1', '16 bytes', 'Keyed with the responder’s public key. Without the right key, the server stays completely silent: WireGuard is invisible to port scans.');
    s.raw(Array(16).fill(0), 'mac2', 'zeros (no cookie)', 'Only used under load, after a cookie reply.');
  } else if (kind === 'resp') {
    s.summary = `Handshake Response, sender=0x${o.sender!.toString(16)}, receiver=0x${o.receiver!.toString(16)}`;
    s.raw([2, 0, 0, 0], 'Type', 'Handshake Response (2)');
    s.raw(le32(o.sender!), 'Sender index', `0x${o.sender!.toString(16)}`);
    s.raw(le32(o.receiver!), 'Receiver index', `0x${o.receiver!.toString(16)}`);
    s.raw(pseudoRandom(71, 32), 'Unencrypted ephemeral', '32 bytes');
    s.raw(pseudoRandom(72, 16), 'Encrypted nothing', '16 bytes (auth tag only)', 'Proves the responder derived the same keys.');
    s.raw(pseudoRandom(73, 16), 'mac1', '16 bytes');
    s.raw(Array(16).fill(0), 'mac2', 'zeros');
  } else {
    const n = o.inner ?? 0;
    // The plaintext is zero-padded to a multiple of 16 bytes before encryption, then a 16-byte tag is added.
    const padded = Math.ceil(n / 16) * 16;
    s.summary = n ? `Transport Data, receiver=0x${o.receiver!.toString(16)}, counter=${o.counter}, ${padded + 16} bytes` : `Keepalive, receiver=0x${o.receiver!.toString(16)}`;
    s.raw([4, 0, 0, 0], 'Type', 'Transport Data (4)');
    s.raw(le32(o.receiver!), 'Receiver index', `0x${o.receiver!.toString(16)}`);
    s.raw([...le32(o.counter!), 0, 0, 0, 0], 'Counter', String(o.counter), 'Nonce for ChaCha20-Poly1305, also used to reject replays.');
    s.raw(pseudoRandom(80 + o.counter!, padded + 16), 'Encrypted packet', n ? `${n}-byte IP packet, padded to ${padded} + 16-byte tag` : '16-byte tag only (keepalive)', 'The whole inner IP packet, including its addresses, is encrypted. Padding to a multiple of 16 bytes hides the exact size.');
  }
  return overUdp(l, s, 'WireGuard', ['', '']);
}

/** The decrypted inner packet as seen on the wg0 tunnel interface (raw IP, no Ethernet). */
export function tunnelInner(o: { src: string; dst: string } & TcpOpts): Packet {
  const t = tcp(o, [], o, ['', o.dport === 443 ? 'https' : '']);
  const ip = ipv4({ src: o.src, dst: o.dst, proto: 'tcp', ttl: 64 }, t.bytes.length);
  return assemble([ip, t], { label: 'TCP', info: `${t.summary} (inside the tunnel)`, src: o.src, dst: o.dst });
}

/* ---------------- 802.11 + EAPOL ---------------- */

let CRC_TABLE: number[] | null = null;
export function crc32(data: number[]): number {
  if (!CRC_TABLE) {
    CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
  }
  let crc = 0xffffffff;
  for (const b of data) crc = CRC_TABLE[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const RSN_IE = [48, 20, 1, 0, 0, 0x0f, 0xac, 4, 1, 0, 0, 0x0f, 0xac, 4, 1, 0, 0, 0x0f, 0xac, 2, 0, 0];
const RATES_IE = [1, 8, 0x82, 0x84, 0x8b, 0x96, 0x0c, 0x12, 0x18, 0x24];

type WifiKind = 'beacon' | 'auth-req' | 'auth-resp' | 'assoc-req' | 'assoc-resp' | 'eapol';

export function wifiFrame(kind: WifiKind, o: { ap: string; sta: string; ssid: string; seq: number; eapol?: 1 | 2 | 3 | 4 }): Packet {
  const s = new Seg('wifi', 'IEEE 802.11', '');
  const toAp = kind === 'auth-req' || kind === 'assoc-req' || (kind === 'eapol' && (o.eapol === 2 || o.eapol === 4));
  const sub: Record<WifiKind, [number, number, string]> = {
    beacon: [0, 8, 'Beacon'],
    'auth-req': [0, 11, 'Authentication'],
    'auth-resp': [0, 11, 'Authentication'],
    'assoc-req': [0, 0, 'Association Request'],
    'assoc-resp': [0, 1, 'Association Response'],
    eapol: [2, 0, 'Data'],
  };
  const [type, subtype, name] = sub[kind];
  const flags = kind === 'eapol' ? (toAp ? 0x01 : 0x02) : 0;
  s.summary = kind === 'eapol' ? `Data, ${toAp ? 'To DS' : 'From DS'}` : name;
  s.packed([(subtype << 4) | (type << 2), flags], 'Frame control', `${name} (type ${type}, subtype ${subtype})${flags === 1 ? ', To DS' : flags === 2 ? ', From DS' : ''}`, [
    { name: 'Type', value: type === 0 ? 'Management (0)' : 'Data (2)' },
    { name: 'Subtype', value: `${name} (${subtype})` },
    { name: 'Flags', value: flags === 1 ? 'To DS (station → AP)' : flags === 2 ? 'From DS (AP → station)' : 'none' },
  ], 'Fields in 802.11 are little-endian, unlike Ethernet and IP.');
  s.raw(le16(kind === 'beacon' ? 0 : 314), 'Duration', kind === 'beacon' ? '0' : '314 µs', 'Reserves the air for the ACK that follows, so other stations stay quiet.');
  const bcast = 'ff:ff:ff:ff:ff:ff';
  const a1 = kind === 'beacon' ? bcast : toAp ? o.ap : o.sta;
  const a2 = kind === 'beacon' ? o.ap : toAp ? o.sta : o.ap;
  const a3 = o.ap;
  s.raw(macB(a1), 'Receiver address (addr1)', a1 === bcast ? `${a1} (broadcast)` : a1, '802.11 frames have three or four addresses. addr1 is always the radio that should receive it.');
  s.raw(macB(a2), 'Transmitter address (addr2)', a2);
  s.raw(macB(a3), 'BSSID (addr3)', a3, 'The access point’s MAC, identifying the network (BSS).');
  s.raw(le16(o.seq << 4), 'Sequence control', `sequence ${o.seq}, fragment 0`);
  const fcsStart = s.bytes.length;
  if (kind === 'beacon') {
    s.raw([0x00, 0x5c, 0x3e, 0x91, 0x2c, 0x00, 0x00, 0x00], 'Timestamp', '190 s since the AP started (µs counter)', 'Stations sync their clocks to this.');
    s.raw(le16(100), 'Beacon interval', '100 TU (102.4 ms)', 'APs announce themselves about 10 times a second.');
    s.raw(le16(0x0431), 'Capabilities', 'ESS, Privacy, Short preamble, Short slot time');
  } else if (kind === 'auth-req' || kind === 'auth-resp') {
    s.raw(le16(0), 'Authentication algorithm', 'Open System (0)', 'Legacy step: with WPA2/WPA3-Personal, real authentication happens later in the 4-way handshake (or SAE for WPA3).');
    s.raw(le16(kind === 'auth-req' ? 1 : 2), 'Authentication sequence', kind === 'auth-req' ? '1' : '2');
    s.raw(le16(0), 'Status code', 'Successful (0)');
  } else if (kind === 'assoc-req') {
    s.raw(le16(0x0431), 'Capabilities', 'ESS, Privacy, Short preamble, Short slot time');
    s.raw(le16(10), 'Listen interval', '10 beacons', 'How often a sleeping device wakes to check for buffered traffic.');
  } else if (kind === 'assoc-resp') {
    s.raw(le16(0x0431), 'Capabilities', 'ESS, Privacy, Short preamble, Short slot time');
    s.raw(le16(0), 'Status code', 'Successful (0)');
    s.raw(le16(0xc001), 'Association ID', '1', 'The station’s slot number in this AP.');
  }
  if (kind === 'beacon' || kind === 'assoc-req') {
    s.raw([0, o.ssid.length, ...ascii(o.ssid)], 'Tag: SSID', o.ssid, 'The network name. Hidden networks send it empty, but it still leaks in probe and association requests.');
  }
  if (kind !== 'auth-req' && kind !== 'auth-resp' && kind !== 'eapol') s.raw(RATES_IE, 'Tag: Supported rates', '1(B), 2(B), 5.5(B), 11(B), 6, 9, 12, 18 Mbit/s');
  if (kind === 'beacon') s.raw([3, 1, 6], 'Tag: DS parameter set', 'Channel 6 (2.437 GHz)');
  if (kind === 'beacon' || kind === 'assoc-req') {
    s.raw(RSN_IE, 'Tag: RSN information', 'WPA2: CCMP (AES), PSK', 'Robust Security Network element: the cipher (CCMP/AES) and key management (PSK = a Wi-Fi password).');
  }

  const segs: Seg[] = [s];
  if (kind === 'eapol') {
    const llc = new Seg('llc', 'Logical-Link Control', 'SNAP, EAPOL');
    llc.raw([0xaa, 0xaa, 0x03], 'DSAP / SSAP / control', 'SNAP (0xaa, 0xaa, 0x03)');
    llc.raw([0, 0, 0], 'Organization code', 'Encapsulated Ethernet (00:00:00)');
    llc.u16(0x888e, 'Type', '802.1X Authentication (0x888e)', 'Same value as the Ethernet EtherType: 802.11 carries upper protocols this way.');
    segs.push(llc);
    const m = o.eapol!;
    const keyInfo = { 1: 0x008a, 2: 0x010a, 3: 0x13ca, 4: 0x030a }[m];
    const keyData = m === 2 ? RSN_IE : m === 3 ? pseudoRandom(93, 56) : [];
    const nonce = m === 1 ? pseudoRandom(91, 32) : m === 2 ? pseudoRandom(92, 32) : m === 3 ? pseudoRandom(91, 32) : Array(32).fill(0);
    const mic = m === 1 ? Array(16).fill(0) : pseudoRandom(100 + m, 16);
    const replay = m <= 2 ? 1 : 2;
    const bodyLen = 95 + keyData.length;
    const e = new Seg('eapol', '802.1X Authentication', `Key (Message ${m} of 4)`);
    e.u8(2, 'Version', '802.1X-2004 (2)');
    e.u8(3, 'Type', 'Key (3)');
    e.u16(bodyLen, 'Length', String(bodyLen));
    e.u8(2, 'Key descriptor type', 'EAPOL RSN Key (2)');
    const infoDesc: Record<number, string> = {
      1: 'Pairwise, ACK. The AP sends its random ANonce. Nothing secret yet.',
      2: 'Pairwise, MIC. The station sends its SNonce. Both sides can now derive the session key (PTK) from the password, both nonces and both MACs. The MIC proves the station knows the password.',
      3: 'Install, ACK, MIC, Secure, Encrypted key data. The AP proves it knows the password too and sends the group key (GTK), encrypted.',
      4: 'MIC, Secure. The station confirms. Both install keys and all further data frames are encrypted with CCMP.',
    };
    e.u16(keyInfo, 'Key information', `0x${keyInfo.toString(16).padStart(4, '0')}`, infoDesc[m]);
    e.u16(m === 2 || m === 4 ? 0 : 16, 'Key length', m === 2 || m === 4 ? '0' : '16');
    e.raw([0, 0, 0, 0, 0, 0, 0, replay], 'Replay counter', String(replay), 'Increases with each message from the AP; replays are rejected.');
    e.raw(nonce, 'Key nonce', m === 1 ? 'ANonce (32 random bytes)' : m === 2 ? 'SNonce (32 random bytes)' : m === 3 ? 'ANonce (repeated)' : 'zeros');
    e.raw(Array(16).fill(0), 'Key IV', 'zeros');
    e.raw(Array(8).fill(0), 'Key RSC', '0');
    e.raw(Array(8).fill(0), 'Key ID', '0 (reserved)');
    e.raw(mic, 'Key MIC', m === 1 ? 'none (no key yet)' : '16 bytes (HMAC-SHA1)', 'An attacker who captures messages 1 and 2 can try password guesses offline against this MIC, which is why weak Wi-Fi passwords fall quickly. WPA3 (SAE) prevents that.');
    e.u16(keyData.length, 'Key data length', String(keyData.length));
    if (keyData.length) e.raw(keyData, 'Key data', m === 2 ? 'RSN information element' : 'Encrypted: GTK and RSN element (56 bytes)');
    segs.push(e);
  }
  // FCS over everything after... (computed over the whole MAC frame)
  const all = segs.flatMap((x) => x.bytes);
  const fcs = crc32(all);
  const tail = segs[segs.length - 1];
  tail.raw(le32(fcs), 'Frame check sequence', `0x${fcs.toString(16).padStart(8, '0')} (correct)`, 'CRC-32 over the whole frame. Unlike wired Ethernet, every unicast Wi-Fi frame is acknowledged and retried if lost.');
  void fcsStart;
  const info = kind === 'eapol' ? `Key (Message ${o.eapol} of 4)` : kind === 'beacon' ? `Beacon frame, SSID="${o.ssid}"` : name + (kind.endsWith('resp') ? ' (response)' : '');
  return assemble(segs, { label: kind === 'eapol' ? 'EAPOL' : '802.11', info, src: a2, dst: a1 === bcast ? 'Broadcast' : a1 });
}
