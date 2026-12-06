// 802.1Q VLAN tags and 802.1D spanning tree BPDUs.
import { P, type Host } from '../packets';
import { Seg, assemble, be16, be32, ethernetType, macBytes, segFromLayer, split, type Packet } from './util';

export interface Bridge {
  priority: number;
  mac: string;
}
const bridgeBytes = (b: Bridge) => [...be16(b.priority), ...macBytes(b.mac)];
const bridgeStr = (b: Bridge) => `${b.priority} / ${b.mac}`;
const STP_MAC = '01:80:c2:00:00:00';

/** IEEE 802.3 header (length instead of EtherType) plus the LLC header STP uses. */
function dot3(src: string, len: number): [Seg, Seg] {
  const e = new Seg('eth', 'IEEE 802.3 Ethernet', `${src} → ${STP_MAC}`);
  e.raw(macBytes(STP_MAC), 'Destination', `${STP_MAC} (Spanning-tree, for bridges)`, 'A reserved multicast address. Switches consume these frames and never forward them.');
  e.raw(macBytes(src), 'Source', src, 'The MAC of the sending switch port.');
  e.u16(len, 'Length', String(len), 'A value of 1500 or less here is a length, not an EtherType: this is the original 802.3 frame format, followed by an LLC header.');
  const l = new Seg('llc', 'Logical-Link Control', 'DSAP STP, SSAP STP');
  l.u8(0x42, 'DSAP', 'Spanning Tree BPDU (0x42)');
  l.u8(0x42, 'SSAP', 'Spanning Tree BPDU (0x42)');
  l.u8(0x03, 'Control', 'Unnumbered information (0x03)');
  return [e, l];
}

export function configBpdu(o: { srcMac: string; root: Bridge; cost: number; bridge: Bridge; port: number; age?: number; tc?: boolean; tca?: boolean }): Packet {
  const s = new Seg('stp', 'Spanning Tree Protocol', `Conf. Root = ${bridgeStr(o.root)}  Cost = ${o.cost}  Port = 0x${o.port.toString(16)}`);
  s.u16(0, 'Protocol identifier', 'Spanning Tree Protocol (0x0000)');
  s.u8(0, 'Protocol version', 'Spanning Tree (0)', 'Rapid STP (802.1w) uses version 2 and adds proposal/agreement flags for sub-second convergence.');
  s.u8(0, 'BPDU type', 'Configuration (0x00)');
  const flags = (o.tc ? 0x01 : 0) | (o.tca ? 0x80 : 0);
  s.packed([flags], 'Flags', `0x${flags.toString(16).padStart(2, '0')}`, [
    { name: 'Topology Change Acknowledgment', value: o.tca ? 'Yes' : 'No' },
    { name: 'Topology Change', value: o.tc ? 'Yes' : 'No', desc: 'While set, switches age out MAC table entries after 15 s instead of 300 s, so stale paths are forgotten quickly.' },
  ]);
  s.raw(bridgeBytes(o.root), 'Root identifier', bridgeStr(o.root), 'The bridge this switch believes is the root: lowest priority wins, then lowest MAC.');
  split(s, [['Root bridge priority', String(o.root.priority), 2, 'Configurable in steps of 4096. The default is 32768.'], ['Root bridge MAC', o.root.mac, 6]]);
  s.raw(be32(o.cost), 'Root path cost', String(o.cost), 'Total cost from the sender to the root. A 1 Gbit/s link costs 4, 100 Mbit/s costs 19.');
  s.raw(bridgeBytes(o.bridge), 'Bridge identifier', bridgeStr(o.bridge), 'The switch sending this BPDU. Used as the tie-breaker when two paths to the root cost the same.');
  split(s, [['Bridge priority', String(o.bridge.priority), 2], ['Bridge MAC', o.bridge.mac, 6]]);
  s.u16(o.port, 'Port identifier', `0x${o.port.toString(16)}`, 'Port priority (0x80 = 128) and port number. The last tie-breaker.');
  const age = o.age ?? 0;
  s.u16(age * 256, 'Message age', `${age} s`, 'Hops from the root, roughly: each switch adds 1. Times are in 1/256 second units.');
  s.u16(20 * 256, 'Max age', '20 s', 'If no BPDU arrives for this long, the stored root information is discarded.');
  s.u16(2 * 256, 'Hello time', '2 s', 'The root sends a BPDU every 2 seconds; other switches relay it.');
  s.u16(15 * 256, 'Forward delay', '15 s', 'Time spent in each of the Listening and Learning states before a port forwards.');
  s.raw(Array(8).fill(0), 'Padding', '8 bytes', 'Ethernet frames must be at least 60 bytes (64 with the FCS), so short frames are padded.');
  const [e, l] = dot3(o.srcMac, 3 + 35);
  return assemble([e, l, s], { label: 'STP', info: s.summary, src: o.srcMac, dst: 'Spanning-tree-(for-bridges)_00' });
}

export function tcnBpdu(srcMac: string): Packet {
  const s = new Seg('stp', 'Spanning Tree Protocol', 'Topology Change Notification');
  s.u16(0, 'Protocol identifier', 'Spanning Tree Protocol (0x0000)');
  s.u8(0, 'Protocol version', 'Spanning Tree (0)');
  s.u8(0x80, 'BPDU type', 'Topology Change Notification (0x80)', 'Sent out the root port towards the root. Each upstream switch acknowledges it and passes it on, until the root announces the change to everyone.');
  s.raw(Array(39).fill(0), 'Padding', '39 bytes');
  const [e, l] = dot3(srcMac, 3 + 4);
  return assemble([e, l, s], { label: 'STP', info: 'Topology Change Notification', src: srcMac, dst: 'Spanning-tree-(for-bridges)_00' });
}

/** Insert an 802.1Q tag into an existing untagged Ethernet II frame, the way a trunk port does. */
export function tagged(frame: Packet, vlan: number, pcp = 0): Packet {
  const innerType = (frame.bytes[12] << 8) | frame.bytes[13];
  const typeName = innerType === 0x0806 ? 'ARP' : innerType === 0x0800 ? 'IPv4' : 'IPv6';
  const dst = Array.from(frame.bytes.slice(0, 6)).map((b) => b.toString(16).padStart(2, '0')).join(':');
  const src = Array.from(frame.bytes.slice(6, 12)).map((b) => b.toString(16).padStart(2, '0')).join(':');
  const e = ethernetType(src, dst, 0x8100, '802.1Q Virtual LAN', 'TPID 0x8100 takes the place of the EtherType and says "a 4-byte VLAN tag follows". The real EtherType moves after the tag.');
  const v = new Seg('vlan', '802.1Q Virtual LAN', `PRI: ${pcp}, DEI: 0, ID: ${vlan}`);
  const tci = (pcp << 13) | vlan;
  v.packed(be16(tci), 'Tag control information', `0x${tci.toString(16).padStart(4, '0')}`, [
    { name: 'Priority (PCP)', value: `${pcp} (best effort)`, desc: '3 bits of 802.1p class of service. Voice is usually 5.' },
    { name: 'Drop eligible (DEI)', value: '0' },
    { name: 'VLAN ID', value: String(vlan), desc: '12 bits, so 4094 usable VLANs (0 and 4095 are reserved).' },
  ]);
  v.u16(innerType, 'Type', `${typeName} (0x${innerType.toString(16).padStart(4, '0')})`, 'The original EtherType of the frame.');
  const rest = frame.layers.slice(1).map((_, i) => segFromLayer(frame, i + 1));
  return assemble([e, v, ...rest], { label: frame.label, info: `${frame.info} (VLAN ${vlan})`, src: frame.src, dst: frame.dst });
}

export const arpRequest = (from: Host, ip: string) => P.arpRequest(from, ip);
export const arpReply = (from: Host, to: Host) => P.arpReply(from, to);
