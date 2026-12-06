import { describe, expect, it } from 'vitest';
import { h2Seg, H2_PREFACE, tlsResumeClientHello } from './packets3';

const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join('');

describe('HTTP/2 encoder', () => {
  it('matches the RFC 7541 C.3.1 HPACK example', () => {
    const s = h2Seg([
      {
        type: 'HEADERS',
        stream: 1,
        flags: ['END_STREAM', 'END_HEADERS'],
        headers: [
          { kind: 'indexed', index: 2, header: ':method: GET' },
          { kind: 'indexed', index: 6, header: ':scheme: http' },
          { kind: 'indexed', index: 4, header: ':path: /' },
          { kind: 'literal-indexed', nameIndex: 1, name: ':authority', value: 'www.example.com' },
        ],
      },
    ]);
    // 9-byte frame header: length 20, type HEADERS, flags END_STREAM|END_HEADERS, stream 1
    expect(hex(s.bytes.slice(0, 9))).toBe('000014010500000001');
    expect(hex(s.bytes.slice(9))).toBe('828684410f7777772e6578616d706c652e636f6d');
  });

  it('starts with the 24-byte preface and encodes SETTINGS entries', () => {
    const s = h2Seg([{ type: 'SETTINGS', stream: 0, settings: [[3, 100]] }], true);
    expect(H2_PREFACE.length).toBe(24);
    expect(hex(s.bytes.slice(24))).toBe('000006040000000000' + '000300000064');
  });
});

describe('TLS resumption ClientHello', () => {
  it('has consistent record, handshake and extension lengths, with pre_shared_key last', () => {
    const b = tlsResumeClientHello('www.example.com', Array(192).fill(7), 1000, 5).bytes;
    expect((b[3] << 8) | b[4]).toBe(b.length - 5);
    expect((b[6] << 16) | (b[7] << 8) | b[8]).toBe(b.length - 9);
    // walk the extensions
    let off = 9 + 2 + 32;
    off += 1 + b[off]; // session id
    off += 2 + ((b[off] << 8) | b[off + 1]); // ciphers
    off += 1 + b[off]; // compression
    const extEnd = off + 2 + ((b[off] << 8) | b[off + 1]);
    expect(extEnd).toBe(b.length);
    off += 2;
    let last = -1;
    while (off < extEnd) {
      last = (b[off] << 8) | b[off + 1];
      off += 4 + ((b[off + 2] << 8) | b[off + 3]);
    }
    expect(off).toBe(extEnd);
    expect(last).toBe(0x29);
  });
});
