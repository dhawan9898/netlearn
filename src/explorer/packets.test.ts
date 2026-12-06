import { describe, expect, it } from 'vitest';
import { checksum } from './packets';
import { SCENARIOS } from './scenarios';

const all = SCENARIOS.flatMap((s) => s.steps.map((st) => ({ id: `${s.id}: ${st.title}`, p: st.packet })));

describe('generated packets', () => {
  it('known checksum vector (RFC 1071 example)', () => {
    expect(checksum([0x00, 0x01, 0xf2, 0x03, 0xf4, 0xf5, 0xf6, 0xf7])).toBe(~0xddf2 & 0xffff);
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
      const ip = p.layers.find((l) => l.proto === 'ipv4');
      if (ip) {
        const hdr = Array.from(p.bytes.slice(ip.start, ip.start + 20));
        expect(checksum(hdr)).toBe(0); // a correct header sums to zero
        expect((hdr[2] << 8) | hdr[3]).toBe(p.bytes.length - 14);
      }
      // Ethernet frames carry at least 42 bytes; tiny ones would be padded on the wire.
      expect(p.bytes.length).toBeGreaterThanOrEqual(42);
    });
  }
});
