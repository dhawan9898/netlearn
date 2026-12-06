import { describe, expect, it } from 'vitest';
import { checksum } from '../packets';
import { crc32 } from '../packets2';
import { ADVANCED_SCENARIOS } from './scenarios';
import { fletcher, sha256 } from './util';
import { DS_DIGEST, KSK, keyTag, nameWire } from './dnssec';
import { routerLsa } from './ospf';

const byId = (id: string) => ADVANCED_SCENARIOS.find((s) => s.id === id)!;
const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (t: string) => Array.from(t).map((c) => c.charCodeAt(0));

describe('advanced helpers', () => {
  it('sha256 matches the FIPS 180-2 test vectors', () => {
    expect(hex(sha256([]))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hex(sha256(bytes('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hex(sha256(bytes('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  it('DS digest is SHA-256 of owner name + KSK RDATA', () => {
    expect(DS_DIGEST).toEqual(sha256([...nameWire('example.com'), ...KSK]));
  });

  it('key tag matches the RFC 4034 appendix B algorithm on a known key', () => {
    // Root zone KSK-2017 (key tag 20326): flags 257, protocol 3, algorithm 8, followed by its public key.
    const b64 =
      'AwEAAaz/tAm8yTn4Mfeh5eyI96WSVexTBAvkMgJzkKTOiW1vkIbzxeF3+/4RgWOq7HrxRixHlFlExOLAJr5emLvN7SWXgnLh4+B5xQlNVz8Og8kvArMtNROxVQuCaSnIDdD5LKyWbRd2n9WGe2R8PzgCmr3EgVLrjyBxWezF0jLHwVN8efS3rCj/EWgvIWgb9tarpVUDK/b58Da+sqqls3eNbuv7pr+eoZG+SrDK6nWeL3c6H5Apxz7LjVc1uTIdsIXxuOLYA4/ilBmSVIzuDWfdRUfhHdY6+cn8HFRm+2hM8AnXGXws9555KrUB5qihylGa8subX2Nn6UwNR1AkUTV74bU=';
    const key = bytes(atob(b64));
    expect(keyTag([1, 1, 3, 8, ...key])).toBe(20326);
  });

  it('Fletcher checksum makes both running sums zero', () => {
    const lsa = routerLsa({ age: 1, advRouter: '10.255.0.9', seq: 0x80000001, links: [{ type: 3, id: '10.9.0.0', data: '255.255.255.0', metric: 1 }] });
    let c0 = 0;
    let c1 = 0;
    for (const b of lsa.slice(2)) {
      c0 = (c0 + b) % 255;
      c1 = (c1 + c0) % 255;
    }
    expect([c0, c1]).toEqual([0, 0]);
    expect(fletcher(lsa.slice(2), 14)).toEqual([lsa[16], lsa[17]]);
  });
});

describe('advanced scenarios', () => {
  it('every OSPF packet has a valid checksum and length', () => {
    for (const st of byId('ospf-adjacency').steps) {
      const l = st.packet.layers.find((x) => x.proto === 'ospf')!;
      const b = Array.from(st.packet.bytes.slice(l.start, l.start + l.length));
      expect(checksum(b)).toBe(0);
      expect((b[2] << 8) | b[3]).toBe(l.length);
    }
  });

  it('802.1Q tag sits after the source MAC with TPID 0x8100', () => {
    const p = byId('stp-vlan').steps[3].packet;
    expect([p.bytes[12], p.bytes[13]]).toEqual([0x81, 0x00]);
    expect(((p.bytes[14] << 8) | p.bytes[15]) & 0xfff).toBe(10);
    expect([p.bytes[16], p.bytes[17]]).toEqual([0x08, 0x06]);
  });

  it('BPDU frames are padded to 60 bytes and use the 802.3 length field', () => {
    for (const st of byId('stp-vlan').steps.filter((s) => s.packet.label === 'STP')) {
      expect(st.packet.bytes.length).toBe(60);
      expect((st.packet.bytes[12] << 8) | st.packet.bytes[13]).toBeLessThanOrEqual(1500);
    }
  });

  it('ESP encrypted payload length keeps 4-byte alignment', () => {
    for (const st of byId('ipsec').steps.filter((s) => s.packet.label === 'ESP')) {
      const l = st.packet.layers.find((x) => x.proto === 'esp')!;
      const enc = l.length - 4 - 4 - 8 - 16;
      expect(enc % 4).toBe(0);
    }
  });

  it('IKE length field matches the message', () => {
    for (const st of byId('ipsec').steps.filter((s) => s.packet.label === 'IKEv2')) {
      const l = st.packet.layers.find((x) => x.proto === 'ike')!;
      const b = st.packet.bytes;
      const len = (b[l.start + 24] << 24) | (b[l.start + 25] << 16) | (b[l.start + 26] << 8) | b[l.start + 27];
      expect(len).toBe(l.length);
    }
  });

  it('802.11 frames end with a correct FCS', () => {
    for (const st of byId('wpa3').steps) {
      const b = Array.from(st.packet.bytes);
      const fcs = crc32(b.slice(0, -4));
      expect(b.slice(-4)).toEqual([fcs & 255, (fcs >>> 8) & 255, (fcs >>> 16) & 255, fcs >>> 24]);
    }
  });

  it('DNS answers carry the matching key tags', () => {
    const steps = byId('secure-dns').steps;
    const dnskey = steps[6].packet;
    expect(dnskey.layers.at(-1)!.fields.some((f) => f.name === 'Answer: DNSKEY' && f.value.includes(String(keyTag(KSK))))).toBe(true);
  });
});
