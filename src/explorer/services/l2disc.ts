// Link-layer housekeeping between switches: LLDP (IEEE 802.1AB) and LACP (IEEE 802.1AX).
import { assemble, type Packet } from '../packets';
import { Seg, ascii, be16, be32, ethernetType, ip4, macBytes, split } from '../advanced/util';

export const LLDP_MAC = '01:80:c2:00:00:0e';
export const SLOW_MAC = '01:80:c2:00:00:02';

export interface LldpInfo {
  chassisMac: string;
  srcMac: string;
  port: string;
  portDesc: string;
  sysName: string;
  mgmtIp: string;
  ifIndex: number;
}

const tlvHdr = (type: number, len: number) => be16((type << 9) | len);

export function lldpPacket(o: LldpInfo): Packet {
  const s = new Seg('lldp', 'Link Layer Discovery Protocol', `Chassis ${o.chassisMac}, port ${o.port}, ${o.sysName}`);
  const add = (type: number, name: string, body: number[], shown: string, desc: string | undefined, parts?: [string, string, number, string?][]) => {
    s.raw([...tlvHdr(type, body.length), ...body], name, shown, desc);
    split(s, [['TLV type / length', `${type} / ${body.length}`, 2, 'Type in the top 7 bits, length in the low 9.'], ...(parts ?? [['Value', shown, body.length]])]);
  };
  add(1, 'Chassis Subtype = MAC address', [4, ...macBytes(o.chassisMac)], o.chassisMac, 'Identifies the whole switch. Mandatory, always first.', [['Subtype', 'MAC address (4)', 1], ['Chassis ID', o.chassisMac, 6]]);
  add(2, 'Port Subtype = Interface name', [5, ...ascii(o.port)], o.port, 'Which port this frame left from. The neighbour stores it, so `show lldp neighbors` can say "SW1, port Te1/0/49".', [['Subtype', 'Interface name (5)', 1], ['Port ID', o.port, o.port.length]]);
  add(3, 'Time To Live', be16(120), '120 sec', 'Forget this neighbour if nothing new arrives within 120 s. LLDP frames are sent every 30 s.');
  add(4, 'Port Description', ascii(o.portDesc), o.portDesc, undefined);
  add(5, 'System Name', ascii(o.sysName), o.sysName, 'Usually the hostname. This is how network maps and cable checks find out what is plugged into what.');
  add(7, 'Capabilities', [...be16(0x0014), ...be16(0x0014)], 'Bridge, Router (both enabled)', 'What the device can do, and what is turned on. IP phones use LLDP-MED to learn their voice VLAN the same way.', [
    ['System capabilities', '0x0014 (Bridge, Router)', 2],
    ['Enabled capabilities', '0x0014 (Bridge, Router)', 2],
  ]);
  add(8, 'Management Address', [5, 1, ...ip4(o.mgmtIp), 2, ...be32(o.ifIndex), 0], o.mgmtIp, 'Where to reach the device for SSH or SNMP.', [
    ['Address string length', '5', 1],
    ['Address subtype', 'IPv4 (1)', 1],
    ['Management address', o.mgmtIp, 4],
    ['Interface subtype', 'ifIndex (2)', 1],
    ['Interface number', String(o.ifIndex), 4],
    ['OID string length', '0', 1],
  ]);
  s.raw([0, 0], 'End of LLDPDU', '', 'A zero-length TLV of type 0 ends the list.');
  const e = ethernetType(o.srcMac, LLDP_MAC, 0x88cc, '802.1 Link Layer Discovery Protocol (LLDP)');
  e.fields[0].value = `${LLDP_MAC} (LLDP_Multicast)`;
  e.fields[0].desc = 'Nearest-bridge group address. Switches never forward it, so LLDP only ever reaches the device on the other end of the cable.';
  return assemble([e, s], { label: 'LLDP', info: `${o.sysName} → port ${o.port}, TTL 120`, src: o.srcMac, dst: 'LLDP_Multicast' });
}

/* ---------------- LACP ---------------- */

export interface LacpEnd {
  prio: number;
  mac: string;
  key: number;
  portPrio: number;
  port: number;
  state: number;
}

const STATE_BITS: [number, string, string][] = [
  [0x01, 'LACP Activity', 'Active: send LACPDUs even if the partner does not.'],
  [0x02, 'LACP Timeout', 'Short: expect a PDU every second (otherwise every 30 s).'],
  [0x04, 'Aggregation', 'This link may be bundled with others.'],
  [0x08, 'Synchronization', 'This end agrees the link belongs to the right bundle.'],
  [0x10, 'Collecting', 'Accepting frames on this link.'],
  [0x20, 'Distributing', 'Sending frames on this link.'],
  [0x40, 'Defaulted', 'Has not heard from the partner yet: the partner fields are defaults.'],
  [0x80, 'Expired', 'The partner timed out.'],
];
export const stateNames = (st: number) => STATE_BITS.filter(([b]) => st & b).map(([, n]) => n.replace('LACP ', '')).join(', ') || 'none';

const ZERO_END: LacpEnd = { prio: 0, mac: '00:00:00:00:00:00', key: 0, portPrio: 0, port: 0, state: 0 };

export function lacpPacket(srcMac: string, actor: LacpEnd, partner: LacpEnd = ZERO_END): Packet {
  const s = new Seg('lacp', 'Link Aggregation Control Protocol', `Actor port ${actor.port} [${stateNames(actor.state)}]`);
  s.u8(1, 'Slow protocols subtype', 'LACP (0x01)', 'EtherType 0x8809 is shared by "slow protocols"; this byte says which one.');
  s.u8(1, 'LACP version', '0x01');
  const end = (type: number, label: string, x: LacpEnd, desc: string) => {
    const body = [type, 20, ...be16(x.prio), ...macBytes(x.mac), ...be16(x.key), ...be16(x.portPrio), ...be16(x.port), x.state, 0, 0, 0];
    s.raw(body, `${label} information`, `${x.mac}, key ${x.key}, port ${x.port}`, desc);
    const f = s.fields[s.fields.length - 1];
    let off = f.start;
    const kid = (name: string, value: string, length: number, d?: string) => {
      const c = { name, value, start: off, length, desc: d };
      off += length;
      return c;
    };
    f.children = [
      kid('TLV type', `${label} Information (0x0${type})`, 1),
      kid('TLV length', '20', 1),
      kid('System priority', String(x.prio), 2, 'With the system MAC, identifies the switch. The lower one decides which links become active when there are more than can be bundled.'),
      kid('System', x.mac, 6),
      kid('Key', String(x.key), 2, 'Ports with the same key on the same switch can be bundled together (the port-channel number, roughly).'),
      kid('Port priority', String(x.portPrio), 2),
      kid('Port', String(x.port), 2),
      { name: 'State', value: `0x${x.state.toString(16).padStart(2, '0')} (${stateNames(x.state)})`, start: off, length: 1, desc: 'The flags that drive the state machine: a link only carries traffic once both ends are in sync, collecting and distributing.' },
      { name: 'Reserved', value: '000000', start: off + 1, length: 3 },
    ];
    for (const [bit, name, d] of STATE_BITS) f.children.splice(f.children.length - 1, 0, { name: `  ${name}`, value: x.state & bit ? 'Yes' : 'No', start: off, length: 1, desc: d });
  };
  end(1, 'Actor', actor, 'Actor = me, the sender.');
  end(2, 'Partner', partner, partner.mac === ZERO_END.mac ? 'Partner = what I know about the other end. All zero: nothing heard yet.' : 'Partner = what I last heard from the other end, echoed back so it can check we agree.');
  s.raw([3, 16, 0, 0, ...Array(12).fill(0)], 'Collector information', 'max delay 0', undefined);
  s.raw([0, 0, ...Array(50).fill(0)], 'Terminator', '50 reserved bytes', 'Fixed size: every LACPDU is exactly 110 bytes.');
  const e = ethernetType(srcMac, SLOW_MAC, 0x8809, 'Slow-Protocols');
  e.fields[0].value = `${SLOW_MAC} (Slow-Protocols)`;
  return assemble([e, s], { label: 'LACP', info: `Actor port ${actor.port} [${stateNames(actor.state)}]`, src: srcMac, dst: 'Slow-Protocols' });
}
