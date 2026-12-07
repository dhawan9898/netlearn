import { describe, expect, it } from 'vitest';
import { SERVICE_SCENARIOS } from './scenarios';
import { base64, berInt, berOid, hmacMd5, md5, sha1 } from './net';
import { wsAccept } from './apps';
import { REQ_AUTH_9, RADIUS_SECRET } from './nac';
import { ntpTimestamp } from './mgmt';
import type { Field } from '../packets';
import { SCENARIOS } from '../scenarios';
import { lessonById } from '../../content';

const hex = (b: ArrayLike<number>) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (t: string) => Array.from(t).map((c) => c.charCodeAt(0));
const byId = (id: string) => SERVICE_SCENARIOS.find((s) => s.id === id)!;
const layerBytes = (p: { bytes: Uint8Array; layers: { proto: string; start: number; length: number }[] }, proto: string, nth = 0) => {
  const l = p.layers.filter((x) => x.proto === proto)[nth];
  return Array.from(p.bytes.slice(l.start, l.start + l.length));
};

describe('hash helpers', () => {
  it('md5 matches RFC 1321 test vectors', () => {
    expect(hex(md5([]))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(hex(md5(bytes('abc')))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(hex(md5(bytes('12345678901234567890123456789012345678901234567890123456789012345678901234567890')))).toBe('57edf4a22be3c955ac49da2e2107b67a');
  });
  it('hmac-md5 matches RFC 2202 test case 2', () => {
    expect(hex(hmacMd5(bytes('Jefe'), bytes('what do ya want for nothing?')))).toBe('750c783e6ab0b503eaa86e310a5db738');
  });
  it('sha1 and base64 match known vectors', () => {
    expect(hex(sha1(bytes('abc')))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(hex(sha1([]))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(base64(bytes('Ma'))).toBe('TWE=');
  });
  it('WebSocket accept key matches the RFC 6455 example', () => {
    expect(wsAccept('dGhlIHNhbXBsZSBub25jZQ==')).toBe('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  });
  it('BER encodes OIDs and unsigned values', () => {
    expect(hex(berOid('1.3.6.1.2.1.1.3.0'))).toBe('06082b06010201010300');
    expect(hex(berOid('1.3.6.1.4.1.9.2.1.58.0'))).toBe('060a2b060104010902013a00');
    expect(hex(berOid('1.3.6.1.4.1.311.1'))).toBe('06082b06010401823701');
    expect(hex(berInt(3456789012, 0x41))).toBe('410500ce0a6a14');
    expect(hex(berInt(0))).toBe('020100');
  });
});

describe('services scenarios', () => {
  it('every layer is tiled exactly by its top-level fields, and children stay inside their parent', () => {
    const inside = (f: Field, lo: number, hi: number, where: string) => {
      expect(f.start, where).toBeGreaterThanOrEqual(lo);
      expect(f.start + f.length, where).toBeLessThanOrEqual(hi);
      for (const c of f.children ?? []) inside(c, f.start, f.start + f.length, `${where} > ${c.name}`);
    };
    for (const s of SERVICE_SCENARIOS) {
      for (const st of s.steps) {
        const p = st.packet;
        expect(p.layers.reduce((n, l) => n + l.length, 0), `${s.id}: ${st.title}`).toBe(p.bytes.length);
        for (const l of p.layers) {
          let off = l.start;
          for (const f of l.fields) {
            const where = `${s.id}: ${st.title} / ${l.name} / ${f.name}`;
            expect(f.start, where).toBe(off);
            inside(f, l.start, l.start + l.length, where);
            off += f.length;
          }
          expect(off, `${s.id}: ${st.title} / ${l.name}`).toBe(l.start + l.length);
        }
      }
    }
  });

  it('VXLAN puts the whole inner frame after an 8-byte header on UDP 4789', () => {
    const st = byId('vxlan').steps[1];
    const u = layerBytes(st.packet, 'udp');
    expect((u[2] << 8) | u[3]).toBe(4789);
    const v = layerBytes(st.packet, 'vxlan');
    expect(v[0]).toBe(0x08);
    expect((v[4] << 16) | (v[5] << 8) | v[6]).toBe(5010);
    const inner = byId('vxlan').steps[0].packet.bytes;
    expect(hex(st.packet.bytes.slice(-inner.length))).toBe(hex(inner));
  });

  it('MPLS label stack entries decode to the right label, S bit and TTL', () => {
    const p = byId('mpls').steps[1].packet;
    expect([p.bytes[12], p.bytes[13]]).toEqual([0x88, 0x47]);
    const word = (i: number) => ((p.bytes[14 + i * 4] << 24) | (p.bytes[15 + i * 4] << 16) | (p.bytes[16 + i * 4] << 8) | p.bytes[17 + i * 4]) >>> 0;
    expect([word(0) >>> 12, (word(0) >> 8) & 1, word(0) & 255]).toEqual([24005, 0, 63]);
    expect([word(1) >>> 12, (word(1) >> 8) & 1, word(1) & 255]).toEqual([30, 1, 63]);
    expect(p.bytes[22] >> 4).toBe(4); // IPv4 follows the bottom label
  });

  it('RADIUS Access-Accept has a valid Response Authenticator and Message-Authenticator', () => {
    const st = byId('dot1x').steps.find((x) => x.title.startsWith('RADIUS Access-Accept'))!;
    const r = layerBytes(st.packet, 'radius');
    const auth = r.slice(4, 20);
    const withReq = [...r.slice(0, 4), ...REQ_AUTH_9, ...r.slice(20)];
    expect(hex(md5([...withReq, ...bytes(RADIUS_SECRET)]))).toBe(hex(auth));
    let i = 20;
    while (r[i] !== 80) i += r[i + 1];
    const zeroed = withReq.slice();
    zeroed.splice(i + 2, 16, ...Array(16).fill(0));
    expect(hex(hmacMd5(bytes(RADIUS_SECRET), zeroed))).toBe(hex(r.slice(i + 2, i + 18)));
  });

  it('LACPDUs are exactly 110 bytes', () => {
    for (const st of byId('link-mgmt').steps.filter((x) => x.packet.label === 'LACP')) expect(layerBytes(st.packet, 'lacp').length).toBe(110);
  });

  it('NTP timestamps give the offset and delay in the narration', () => {
    const steps = byId('netops').steps;
    const ts = (p: typeof steps[0]['packet'], off: number) => {
      const n = layerBytes(p, 'ntp');
      const secs = ((n[off] << 24) | (n[off + 1] << 16) | (n[off + 2] << 8) | n[off + 3]) >>> 0;
      const frac = ((n[off + 4] << 24) | (n[off + 5] << 16) | (n[off + 6] << 8) | n[off + 7]) >>> 0;
      return secs + frac / 2 ** 32;
    };
    const t1 = ts(steps[0].packet, 40);
    expect(ts(steps[1].packet, 24)).toBe(t1);
    const t2 = ts(steps[1].packet, 32);
    const t3 = ts(steps[1].packet, 40);
    const t4 = t1 + 0.0201;
    expect(((t2 - t1 + (t3 - t4)) / 2)).toBeCloseTo(0.25, 4);
    expect(t4 - t1 - (t3 - t2)).toBeCloseTo(0.02, 4);
    expect(ntpTimestamp(0)).toEqual(Array(8).fill(0));
  });

  it('TCP sequence numbers advance by the payload length in each direction', () => {
    for (const id of ['mqtt', 'websocket']) {
      const next = new Map<string, number>();
      for (const st of byId(id).steps) {
        const p = st.packet;
        const t = p.layers.find((l) => l.proto === 'tcp')!;
        const b = p.bytes;
        const key = `${p.src}>${p.dst}:${(b[t.start] << 8) | b[t.start + 1]}`;
        const seq = ((b[t.start + 4] << 24) | (b[t.start + 5] << 16) | (b[t.start + 6] << 8) | b[t.start + 7]) >>> 0;
        if (next.has(key)) expect(seq, `${id}: ${st.title}`).toBe(next.get(key));
        next.set(key, (seq + b.length - t.start - t.length) >>> 0);
      }
    }
  });

  it('WebSocket client frames are masked and unmask to the shown text', () => {
    const p = byId('websocket').steps[2].packet;
    const w = layerBytes(p, 'ws');
    expect(w[1] & 0x80).toBe(0x80);
    const key = w.slice(2, 6);
    const text = String.fromCharCode(...w.slice(6).map((x, i) => x ^ key[i % 4]));
    expect(JSON.parse(text).text).toBe('Hi Bob!');
  });

  it('SIP Content-Length matches the SDP body', () => {
    for (const st of byId('voip').steps.filter((x) => x.packet.label.startsWith('SIP'))) {
      const text = String.fromCharCode(...layerBytes(st.packet, 'sip'));
      const [head, body] = text.split('\r\n\r\n');
      expect(Number(/Content-Length: (\d+)/.exec(head)![1]), st.title).toBe(body.length);
    }
  });

  it('has unique scenario ids and every step links to a real lesson', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SERVICE_SCENARIOS) for (const st of s.steps) if (st.lesson) expect(lessonById(st.lesson), `${s.id}: ${st.title}`).toBeDefined();
  });
});
