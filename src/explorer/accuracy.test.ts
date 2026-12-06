import { describe, expect, it } from 'vitest';
import { scenarioById } from './scenarios';
import type { Packet } from './packets';

const layer = (p: Packet, proto: string) => {
  const l = p.layers.find((x) => x.proto === proto);
  if (!l) throw new Error(`no ${proto} layer`);
  return Array.from(p.bytes.slice(l.start, l.start + l.length));
};

/** Extension types in a TLS ClientHello record. */
function helloExtensions(rec: number[]): number[] {
  let o = 5 + 4 + 2 + 32; // record header, handshake header, legacy version, random
  o += 1 + rec[o]; // session id
  o += 2 + ((rec[o] << 8) | rec[o + 1]); // cipher suites
  o += 1 + rec[o]; // compression methods
  const end = o + 2 + ((rec[o] << 8) | rec[o + 1]);
  const types: number[] = [];
  for (o += 2; o < end; ) {
    types.push((rec[o] << 8) | rec[o + 1]);
    o += 4 + ((rec[o + 2] << 8) | rec[o + 3]);
  }
  expect(o).toBe(end);
  return types;
}

describe('protocol accuracy', () => {
  it('WireGuard transport data pads the inner packet to 16 bytes and adds a 16-byte tag', () => {
    const vpn = scenarioById('vpn')!;
    const inner = vpn.steps.find((s) => s.capture?.startsWith('wg0'))!.packet;
    const data = vpn.steps.find((s) => s.title === 'On the café network')!.packet;
    const wg = layer(data, 'wg');
    const encrypted = wg.length - 16; // type, receiver index, counter
    expect(encrypted).toBe(Math.ceil(inner.bytes.length / 16) * 16 + 16);
    const keepalive = layer(vpn.steps.find((s) => s.title === 'Keepalive')!.packet, 'wg');
    expect(keepalive.length).toBe(32);
  });

  it('browsers offer ALPN in the Client Hello, SMTP STARTTLS does not', () => {
    const web = scenarioById('web')!.steps.find((s) => s.title === 'TLS Client Hello')!.packet;
    expect(helloExtensions(layer(web, 'tls'))).toContain(0x0010);
    const smtp = scenarioById('smtp')!.steps.find((s) => s.title === 'TLS Client Hello')!.packet;
    const exts = helloExtensions(layer(smtp, 'tls'));
    expect(exts).toContain(0x0000); // SNI is still sent
    expect(exts).not.toContain(0x0010);
  });
});
