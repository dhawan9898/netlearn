import { describe, expect, it } from 'vitest';
import { checksum } from './packets';
import { SCENARIOS } from './scenarios';
import { crc32 } from './packets2';
import { MODULES } from '../content';

const all = SCENARIOS.flatMap((s) => s.steps.map((st) => ({ id: `${s.id}: ${st.title}`, p: st.packet })));

describe('generated packets', () => {
  it('known checksum vector (RFC 1071 example)', () => {
    expect(checksum([0x00, 0x01, 0xf2, 0x03, 0xf4, 0xf5, 0xf6, 0xf7])).toBe(~0xddf2 & 0xffff);
  });

  it('known CRC-32 vector', () => {
    expect(crc32(Array.from('123456789', (c) => c.charCodeAt(0)))).toBe(0xcbf43926);
  });

  for (const { id, p } of all) {
    it(`${id} is well formed`, () => {
      // layers tile the packet exactly
      let off = 0;
      for (const l of p.layers) {
        expect(l.start).toBe(off);
        off += l.length;
        for (const f of l.fields) {
          expect(f.start).toBeGreaterThanOrEqual(l.start);
          expect(f.start + f.length).toBeLessThanOrEqual(l.start + l.length);
        }
      }
      expect(off).toBe(p.bytes.length);
      const b = Array.from(p.bytes);
      const ip = p.layers.find((l) => l.proto === 'ipv4');
      if (ip) {
        const hdr = b.slice(ip.start, ip.start + 20);
        expect(checksum(hdr)).toBe(0); // a correct header sums to zero
        const total = (hdr[2] << 8) | hdr[3];
        expect(total).toBe(p.bytes.length - ip.start);
        // TCP and UDP checksums over the pseudo-header must also verify
        const proto = hdr[9];
        if (proto === 6 || proto === 17) {
          const seg = b.slice(ip.start + 20);
          const pseudo = [...hdr.slice(12, 20), 0, proto, (seg.length >> 8) & 255, seg.length & 255];
          expect(checksum([...pseudo, ...seg])).toBe(0);
        }
      }
      if (p.layers[0].proto === 'eth') {
        // Ethernet frames carry at least 42 bytes; tiny ones would be padded on the wire.
        expect(p.bytes.length).toBeGreaterThanOrEqual(42);
      }
      if (p.layers[0].proto === 'wifi') {
        const fcs = b.slice(-4);
        const crc = crc32(b.slice(0, -4));
        expect(fcs).toEqual([crc & 255, (crc >>> 8) & 255, (crc >>> 16) & 255, crc >>> 24]);
      }
    });
  }
});

describe('scenarios', () => {
  const lessons = new Set(MODULES.flatMap((m) => m.lessons.map((l) => l.id)));
  it('have unique ids', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });
  for (const s of SCENARIOS) {
    it(`${s.id}: paths use known nodes and lessons exist`, () => {
      const nodes = new Set(s.nodes.map((n) => n.id));
      const linked = new Set(s.links.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
      for (const [a, b] of s.links) {
        expect(nodes.has(a) && nodes.has(b)).toBe(true);
      }
      s.steps.slice(1).forEach((st, i) => expect(st.time, `${st.title} is earlier than the step before`).toBeGreaterThanOrEqual(s.steps[i].time));
      for (const st of s.steps) {
        for (const path of st.paths) {
          for (const n of path) expect(nodes.has(n), `${st.title}: ${n}`).toBe(true);
          path.slice(1).forEach((n, i) => expect(linked.has(`${path[i]}|${n}`), `${st.title}: ${path[i]} → ${n} has no link`).toBe(true));
        }
        if (st.lesson) expect(lessons.has(st.lesson), `${st.title}: ${st.lesson}`).toBe(true);
        if (st.drop !== undefined) expect(st.drop > 0 && st.drop < 1).toBe(true);
      }
    });
  }
});
