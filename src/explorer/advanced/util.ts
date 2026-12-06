// Small byte helpers shared by the advanced scenarios (VLAN/STP, OSPF adjacency, IPsec, DNSSEC, WPA3).
import { Seg, assemble, checksum, ethernet, hex4, macBytes, type Field, type Packet } from '../packets';

export const be16 = (n: number) => [(n >> 8) & 255, n & 255];
export const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
export const le16 = (n: number) => [n & 255, (n >> 8) & 255];
export const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
export const ip4 = (ip: string) => ip.split('.').map(Number);
export const ascii = (t: string) => Array.from(t).map((c) => c.charCodeAt(0));
export const hexStr = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join('');

export { Seg, assemble, checksum, ethernet, hex4, macBytes };
export type { Field, Packet };

/** Turn one layer of an already-built packet back into a Seg, so it can be re-wrapped (e.g. tagged with a VLAN). */
export function segFromLayer(p: Packet, index: number): Seg {
  const l = p.layers[index];
  const s = new Seg(l.proto, l.name, l.summary);
  s.bytes = Array.from(p.bytes.slice(l.start, l.start + l.length));
  const shiftBack = (fs: Field[]): Field[] => fs.map((f) => ({ ...f, start: f.start - l.start, children: f.children ? shiftBack(f.children) : undefined }));
  s.fields = shiftBack(l.fields);
  return s;
}

/** Add children to the field just pushed, given [name, value, length, desc?] parts laid out in order. */
export function split(s: Seg, parts: [string, string, number, string?][]) {
  const f = s.fields[s.fields.length - 1];
  let off = f.start;
  f.children = parts.map(([name, value, length, desc]) => {
    const c: Field = { name, value, start: off, length, desc };
    off += length;
    return c;
  });
}

/**
 * Fletcher checksum as used by OSPF LSAs and IS-IS (ISO 8473 / RFC 905 annex B).
 * `data` is the LSA without its 2-byte age; `offset` is where the 2 checksum bytes sit in `data`.
 * A correct result makes both running sums of the data zero modulo 255.
 */
export function fletcher(data: number[], offset: number): [number, number] {
  const buf = data.slice();
  buf[offset] = 0;
  buf[offset + 1] = 0;
  let c0 = 0;
  let c1 = 0;
  for (const b of buf) {
    c0 = (c0 + b) % 255;
    c1 = (c1 + c0) % 255;
  }
  const k = buf.length - offset;
  const mod = (n: number) => ((n % 255) + 255) % 255;
  const x = mod((k - 1) * c0 - c1) || 255;
  const y = mod(c1 - k * c0) || 255;
  return [x, y];
}

/** Synchronous SHA-256 (FIPS 180-4), small enough to compute a real DNSSEC DS digest in the browser. */
export function sha256(msg: number[]): number[] {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bitLen = msg.length * 8;
  const m = [...msg, 0x80];
  while (m.length % 64 !== 56) m.push(0);
  m.push(0, 0, 0, 0, ...be32(bitLen));
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const w = new Array<number>(64);
  for (let i = 0; i < m.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = (m[i + 4 * t] << 24) | (m[i + 4 * t + 1] << 16) | (m[i + 4 * t + 2] << 8) | m[i + 4 * t + 3];
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.flatMap(be32);
}

/** A generic IPv4 header for protocol numbers the shared builder does not know (ESP is 50). */
export function ipv4Raw(o: { src: string; dst: string; proto: number; protoName: string; ttl?: number; id?: number }, payloadLen: number): Seg {
  const total = 20 + payloadLen;
  const ttl = o.ttl ?? 64;
  const s = new Seg('ipv4', 'Internet Protocol Version 4', `${o.src} → ${o.dst}`);
  s.packed([0x45], 'Version / IHL', '4 / 20 bytes', [
    { name: 'Version', value: '4' },
    { name: 'Header length', value: '20 bytes (5 × 32-bit words)' },
  ]);
  s.u8(0, 'DSCP / ECN', '0x00 (best effort)');
  s.u16(total, 'Total length', `${total} bytes`);
  s.u16(o.id ?? 0x2b11, 'Identification', hex4(o.id ?? 0x2b11));
  s.packed([0x40, 0], 'Flags / fragment offset', "0x4000, Don't Fragment", [{ name: "Don't Fragment", value: 'Set' }]);
  s.u8(ttl, 'Time to live', String(ttl));
  s.u8(o.proto, 'Protocol', `${o.protoName} (${o.proto})`);
  const ck = s.u16(0, 'Header checksum', '');
  s.raw(ip4(o.src), 'Source address', o.src);
  s.raw(ip4(o.dst), 'Destination address', o.dst);
  const sum = checksum(s.bytes);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  return s;
}

/** Ethernet II header with an arbitrary EtherType (for 802.1Q tags). */
export function ethernetType(src: string, dst: string, type: number, typeName: string, desc?: string): Seg {
  const s = new Seg('eth', 'Ethernet II', `${src} → ${dst}`);
  s.raw(macBytes(dst), 'Destination', dst === 'ff:ff:ff:ff:ff:ff' ? `${dst} (broadcast)` : dst);
  s.raw(macBytes(src), 'Source', src);
  s.u16(type, 'Type', `${typeName} (${hex4(type)})`, desc);
  return s;
}
