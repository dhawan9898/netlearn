// Overlays: VXLAN (RFC 7348) carries Ethernet frames over UDP; MPLS (RFC 3032) forwards on labels instead of IP addresses.
import { assemble, ethernet, ipv4, udp, type Packet } from '../packets';
import { Seg, ethernetType, segFromLayer } from '../advanced/util';
import type { Nic } from './net';

export const VXLAN_PORT = 4789;

/** Wrap a whole Ethernet frame in VXLAN/UDP/IP between two VTEPs. */
export function vxlanPacket(o: { from: Nic; to: Nic; srcMac: string; dstMac: string; vni: number; sport: number; inner: Packet; ttl?: number; id?: number }): Packet {
  const v = new Seg('vxlan', 'Virtual eXtensible Local Area Network', `VNI: ${o.vni}`);
  v.packed([0x08, 0x00], 'Flags', '0x0800, VXLAN Network ID (VNI)', [
    { name: 'I flag', value: 'Set: the VNI field is valid', desc: 'The only flag VXLAN defines. Every other bit is reserved and must be zero.' },
    { name: 'Reserved', value: '0' },
  ]);
  v.raw([0, 0], 'Group policy ID', '0', 'Reserved in RFC 7348. Some vendors carry a security group tag here (VXLAN-GBP).');
  v.raw([(o.vni >> 16) & 255, (o.vni >> 8) & 255, o.vni & 255], 'VXLAN network identifier (VNI)', String(o.vni), '24 bits, so about 16 million isolated layer-2 segments, versus 4094 VLANs. Each tenant or network gets its own VNI.');
  v.u8(0, 'Reserved', '0');
  const inner = o.inner.layers.map((_, i) => segFromLayer(o.inner, i));
  inner[0].name = 'Ethernet II (inner frame)';
  const payload = [...v.bytes, ...o.inner.bytes];
  const u = udp(o.sport, VXLAN_PORT, payload, { src: o.from.ip, dst: o.to.ip }, ['', 'vxlan']);
  u.fields[0].desc = 'Derived from a hash of the inner frame’s addresses and ports, so different flows take different equal-cost paths through the underlay (ECMP).';
  u.fields[1].desc = 'IANA port for VXLAN. The receiving VTEP strips everything up to and including the VXLAN header.';
  const ip = ipv4({ src: o.from.ip, dst: o.to.ip, proto: 'udp', ttl: o.ttl ?? 64, id: o.id ?? 0x7a00, df: true }, u.bytes.length + payload.length);
  return assemble([ethernet(o.srcMac, o.dstMac, 'ipv4'), ip, u, v, ...inner], { label: o.inner.label, info: `${o.inner.info} (VXLAN VNI ${o.vni})`, src: o.inner.src, dst: o.inner.dst });
}

export interface Label {
  label: number;
  ttl: number;
  tc?: number;
  /** What this label means, for the inspector. */
  meaning: string;
}

/** An IP packet (taken from an Ethernet frame) carried under an MPLS label stack. */
export function mplsPacket(o: { srcMac: string; dstMac: string; labels: Label[]; inner: Packet; info: string }): Packet {
  const e = ethernetType(o.srcMac, o.dstMac, 0x8847, 'MPLS label switched packet', 'EtherType 0x8847 means "a label stack follows" instead of an IP header.');
  const segs = o.labels.map((l, i) => {
    const bottom = i === o.labels.length - 1;
    const tc = l.tc ?? 0;
    const word = ((l.label << 12) | (tc << 9) | (bottom ? 0x100 : 0) | l.ttl) >>> 0;
    const s = new Seg('mpls', 'MultiProtocol Label Switching Header', `Label: ${l.label}, Exp: ${tc}, S: ${bottom ? 1 : 0}, TTL: ${l.ttl}`);
    s.packed(
      [(word >>> 24) & 255, (word >>> 16) & 255, (word >>> 8) & 255, word & 255],
      'Label stack entry',
      `0x${word.toString(16).padStart(8, '0')}`,
      [
        { name: 'MPLS Label', value: `${l.label} (${l.meaning})`, desc: '20 bits. Only meaningful to the router that receives it: each router assigns its own labels and tells its neighbours (with LDP, RSVP-TE or segment routing).' },
        { name: 'Traffic class', value: String(tc), desc: '3 bits for quality of service, copied from DSCP at the edge.' },
        { name: 'Bottom of stack', value: bottom ? '1: last label, an IP packet follows' : '0: another label follows', desc: 'Labels stack. The outer label gets the packet across the core; an inner label often says which customer VPN it belongs to.' },
        { name: 'TTL', value: String(l.ttl), desc: 'Decremented at every label switch, like IP TTL, so loops still die out.' },
      ],
    );
    return s;
  });
  const inner = o.inner.layers.slice(1).map((_, i) => segFromLayer(o.inner, i + 1));
  return assemble([e, ...segs, ...inner], { label: o.labels.length ? 'MPLS' : o.inner.label, info: o.info, src: o.inner.src, dst: o.inner.dst });
}

/** Rewrite the MACs of a frame (what a router does on each hop) without touching the rest. */
export function reframe(p: Packet, srcMac: string, dstMac: string): Packet {
  const type = (p.bytes[12] << 8) | p.bytes[13];
  const e = ethernetType(srcMac, dstMac, type, type === 0x0800 ? 'IPv4' : type === 0x0806 ? 'ARP' : '0x' + type.toString(16));
  const rest = p.layers.slice(1).map((_, i) => segFromLayer(p, i + 1));
  return assemble([e, ...rest], { label: p.label, info: p.info, src: p.src, dst: p.dst });
}

