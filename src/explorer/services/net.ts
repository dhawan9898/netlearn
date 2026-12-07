// Shared helpers for the services scenarios (VXLAN, MPLS, 802.1X, LLDP/LACP, NTP/SNMP, MQTT, WebSocket, SIP/RTP).
import { assemble, ethernet, ipv4, tcp, udp, type Packet, type Seg, type TcpFlag } from '../packets';
import { be32 } from '../advanced/util';

export interface Nic {
  mac: string;
  ip: string;
}

export interface L3Hop {
  from: Nic;
  to: Nic;
  /** MAC addresses on this link, if they differ from the endpoints (a router in between). */
  srcMac?: string;
  dstMac?: string;
  ttl?: number;
  id?: number;
}

export function overUdp(h: L3Hop, sport: number, dport: number, app: Seg, label: string, names: [string, string] = ['', ''], info = app.summary): Packet {
  const u = udp(sport, dport, app.bytes, { src: h.from.ip, dst: h.to.ip }, names);
  const ip = ipv4({ src: h.from.ip, dst: h.to.ip, proto: 'udp', ttl: h.ttl, id: h.id, df: false }, u.bytes.length + app.bytes.length);
  return assemble([ethernet(h.srcMac ?? h.from.mac, h.dstMac ?? h.to.mac, 'ipv4'), ip, u, app], { label, info, src: h.from.ip, dst: h.to.ip });
}

/**
 * One TCP connection whose sequence numbers advance correctly as segments are sent.
 * Starts after the handshake: both sides have already used their SYN.
 */
export class TcpFlow {
  private seqC: number;
  private seqS: number;
  private idC = 0x3a00;
  private idS = 0x9100;
  private client: Nic;
  private server: Nic;
  private cport: number;
  private sport: number;
  private names: [string, string];
  private link: { clientSide: string; serverSide: string } | null;
  private ttl: { c: number; s: number };
  constructor(
    client: Nic,
    server: Nic,
    cport: number,
    sport: number,
    isnC: number,
    isnS: number,
    names: [string, string],
    link: { clientSide: string; serverSide: string } | null = null,
    ttl: { c: number; s: number } = { c: 64, s: 64 },
  ) {
    this.client = client;
    this.server = server;
    this.cport = cport;
    this.sport = sport;
    this.names = names;
    this.link = link;
    this.ttl = ttl;
    this.seqC = (isnC + 1) >>> 0;
    this.seqS = (isnS + 1) >>> 0;
  }

  /** Send from client (true) or server (false). App segment optional; label/info for the packet list. */
  send(fromClient: boolean, app: Seg | null, label: string, info?: string, flags: TcpFlag[] = app ? ['PSH', 'ACK'] : ['ACK']): Packet {
    const payload = app ? app.bytes : [];
    const src = fromClient ? this.client : this.server;
    const dst = fromClient ? this.server : this.client;
    const o = {
      sport: fromClient ? this.cport : this.sport,
      dport: fromClient ? this.sport : this.cport,
      seq: fromClient ? this.seqC : this.seqS,
      ack: fromClient ? this.seqS : this.seqC,
      flags,
      window: 502,
    };
    const names: [string, string] = fromClient ? this.names : [this.names[1], this.names[0]];
    const t = tcp(o, payload, { src: src.ip, dst: dst.ip }, names);
    const id = fromClient ? this.idC++ : this.idS++;
    const ip = ipv4({ src: src.ip, dst: dst.ip, proto: 'tcp', ttl: fromClient ? this.ttl.c : this.ttl.s, id }, t.bytes.length + payload.length);
    const srcMac = this.link ? (fromClient ? src.mac : this.link.serverSide) : src.mac;
    const dstMac = this.link ? (fromClient ? this.link.clientSide : dst.mac) : dst.mac;
    const used = payload.length + (flags.includes('FIN') ? 1 : 0);
    if (fromClient) this.seqC = (this.seqC + used) >>> 0;
    else this.seqS = (this.seqS + used) >>> 0;
    const segs = [ethernet(srcMac, dstMac, 'ipv4'), ip, t, ...(app ? [app] : [])];
    return assemble(segs, { label, info: info ?? app?.summary ?? t.summary, src: src.ip, dst: dst.ip });
  }
}

/* ---------------- hashes (small, synchronous, for real authenticators) ---------------- */

/** MD5 (RFC 1321). RADIUS authenticators still use it. */
export function md5(msg: number[]): number[] {
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
  const bitLen = msg.length * 8;
  const m = [...msg, 0x80];
  while (m.length % 64 !== 56) m.push(0);
  for (let i = 0; i < 8; i++) m.push(i < 4 ? (bitLen >>> (8 * i)) & 255 : 0);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476;
  for (let off = 0; off < m.length; off += 64) {
    const M = Array.from({ length: 16 }, (_, j) => m[off + 4 * j] | (m[off + 4 * j + 1] << 8) | (m[off + 4 * j + 2] << 16) | (m[off + 4 * j + 3] << 24));
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const t = (a + f + K[i] + M[g]) | 0;
      a = d; d = c; c = b;
      b = (b + ((t << S[i]) | (t >>> (32 - S[i])))) | 0;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  return [a0, b0, c0, d0].flatMap((x) => [x & 255, (x >>> 8) & 255, (x >>> 16) & 255, (x >>> 24) & 255]);
}

export function hmacMd5(key: number[], msg: number[]): number[] {
  const k = key.length > 64 ? md5(key) : key;
  const pad = (x: number) => Array.from({ length: 64 }, (_, i) => (k[i] ?? 0) ^ x);
  return md5([...pad(0x5c), ...md5([...pad(0x36), ...msg])]);
}

/** SHA-1 (FIPS 180-4), for the WebSocket accept key. */
export function sha1(msg: number[]): number[] {
  const bitLen = msg.length * 8;
  const m = [...msg, 0x80];
  while (m.length % 64 !== 56) m.push(0);
  m.push(0, 0, 0, 0, ...be32(bitLen));
  const H = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0];
  const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  const w = new Array<number>(80);
  for (let off = 0; off < m.length; off += 64) {
    for (let t = 0; t < 16; t++) w[t] = (m[off + 4 * t] << 24) | (m[off + 4 * t + 1] << 16) | (m[off + 4 * t + 2] << 8) | m[off + 4 * t + 3];
    for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
    let [a, b, c, d, e] = H;
    for (let t = 0; t < 80; t++) {
      const [f, k] = t < 20 ? [(b & c) | (~b & d), 0x5a827999] : t < 40 ? [b ^ c ^ d, 0x6ed9eba1] : t < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc | 0] : [b ^ c ^ d, 0xca62c1d6 | 0];
      const tmp = (rotl(a, 5) + f + e + k + w[t]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = tmp;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0;
  }
  return H.flatMap(be32);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(b: number[]): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return out;
}

/* ---------------- ASN.1 BER (for SNMP) ---------------- */

export function berLen(n: number): number[] {
  if (n < 128) return [n];
  if (n < 256) return [0x81, n];
  return [0x82, (n >> 8) & 255, n & 255];
}
export const tlv = (tag: number, body: number[]) => [tag, ...berLen(body.length), ...body];
export function berInt(n: number, tag = 0x02): number[] {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    out.unshift(v & 255);
    v = Math.floor(v / 256);
  } while (v > 0);
  if (out[0] & 0x80) out.unshift(0);
  return tlv(tag, out);
}
export function berOid(oid: string): number[] {
  const parts = oid.split('.').map(Number);
  const out = [parts[0] * 40 + parts[1]];
  for (const p of parts.slice(2)) {
    const enc = [p & 0x7f];
    let v = p >>> 7;
    while (v > 0) {
      enc.unshift((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(...enc);
  }
  return tlv(0x06, out);
}
