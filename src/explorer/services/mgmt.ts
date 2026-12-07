// Network management: NTP (RFC 5905), SNMPv2c (RFC 3416, BER-encoded) and syslog (RFC 5424).
import type { Packet } from '../packets';
import { Seg, ascii, be32, split } from '../advanced/util';
import { berInt, berLen, berOid, overUdp, tlv, type L3Hop } from './net';

/* ---------------- NTP ---------------- */

const NTP_EPOCH = 2208988800; // seconds from 1900 to 1970
/** Base time for the scenario: 6 Dec 2026 08:00:00 UTC. */
export const T0 = Date.UTC(2026, 11, 6, 8, 0, 0) / 1000;

export function ntpTimestamp(unix: number): number[] {
  if (unix === 0) return Array(8).fill(0);
  const secs = Math.floor(unix);
  const frac = Math.round((unix - secs) * 2 ** 32);
  return [...be32(secs + NTP_EPOCH), ...be32(frac)];
}
const showTs = (unix: number) => (unix === 0 ? '(0) not set' : new Date(unix * 1000).toISOString().replace('T', ' ').replace('Z', '') + ' UTC');

export interface NtpTimes {
  origin: number;
  receive: number;
  transmit: number;
}

export function ntpSeg(server: boolean, t: NtpTimes): Seg {
  const s = new Seg('ntp', 'Network Time Protocol', server ? 'NTP Version 4, server' : 'NTP Version 4, client');
  const first = server ? 0x24 : 0x23;
  s.packed([first], 'Flags', `0x${first.toString(16)}, NTP Version 4, ${server ? 'Server' : 'Client'}`, [
    { name: 'Leap indicator', value: 'no warning (0)', desc: 'Warns of a leap second at the end of the day.' },
    { name: 'Version', value: '4' },
    { name: 'Mode', value: server ? 'server (4)' : 'client (3)' },
  ]);
  s.u8(server ? 1 : 0, 'Peer clock stratum', server ? 'primary reference (1)' : 'unspecified (0)', 'Distance from a reference clock. Stratum 1 is wired to GPS or an atomic clock; a device syncing from it becomes stratum 2, and so on.');
  s.u8(6, 'Peer polling interval', '6 (64 seconds)', 'Log2 of the seconds between polls. Grows towards 1024 s once the clock is stable.');
  s.u8(server ? 0xe7 : 0xec, 'Peer clock precision', server ? '-25 (0.03 µs)' : '-20 (0.95 µs)');
  s.raw(server ? [0, 0, 0, 0] : [0, 1, 0, 0], 'Root delay', server ? '0 seconds' : '1.0 seconds', 'Round-trip delay to the reference clock.');
  s.raw(server ? [0, 0, 0, 0x0a] : [0, 1, 0, 0], 'Root dispersion', server ? '0.000153 seconds' : '1.0 seconds', 'Error bound accumulated so far.');
  s.raw(server ? ascii('GPS\0') : [0, 0, 0, 0], 'Reference ID', server ? 'GPS (Global Positioning System)' : 'NULL', 'For stratum 1, a 4-letter code for the reference clock. For higher strata, the IPv4 address of the upstream server.');
  s.raw(ntpTimestamp(server ? T0 - 12 : 0), 'Reference timestamp', showTs(server ? T0 - 12 : 0), 'When this clock was last set. NTP timestamps count seconds since 1 Jan 1900, with 32 bits of fraction (about 0.2 ns).');
  s.raw(ntpTimestamp(t.origin), 'Origin timestamp', showTs(t.origin), server ? 'T1: copied from the client’s Transmit timestamp, so the client can match this reply to its request.' : undefined);
  s.raw(ntpTimestamp(t.receive), 'Receive timestamp', showTs(t.receive), server ? 'T2: when the request arrived, by the server’s clock.' : undefined);
  s.raw(ntpTimestamp(t.transmit), 'Transmit timestamp', showTs(t.transmit), server ? 'T3: when this reply left, by the server’s clock.' : 'T1: when this request left, by the client’s clock (modern clients put a random value here to stop spoofed replies).');
  return s;
}

export const ntpPacket = (h: L3Hop, server: boolean, t: NtpTimes, info: string) =>
  overUdp(h, server ? 123 : 47823, server ? 47823 : 123, ntpSeg(server, t), 'NTP', server ? ['ntp', ''] : ['', 'ntp'], info);

/* ---------------- SNMP ---------------- */

export type SnmpValue = { t: 'null' } | { t: 'int'; v: number; shown?: string } | { t: 'ticks'; v: number } | { t: 'counter'; v: number } | { t: 'oid'; v: string; shown: string };
export interface VarBind {
  oid: string;
  name: string;
  value: SnmpValue;
  desc?: string;
}

function encValue(v: SnmpValue): number[] {
  switch (v.t) {
    case 'null':
      return [0x05, 0];
    case 'int':
      return berInt(v.v);
    case 'ticks':
      return berInt(v.v, 0x43);
    case 'counter':
      return berInt(v.v, 0x41);
    case 'oid':
      return berOid(v.v);
  }
}
function showValue(v: SnmpValue): string {
  switch (v.t) {
    case 'null':
      return 'NULL (value requested)';
    case 'int':
      return v.shown ?? String(v.v);
    case 'ticks': {
      const s = Math.floor(v.v / 100);
      return `Timeticks: ${v.v} (${Math.floor(s / 86400)} days ${Math.floor((s % 86400) / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')})`;
    }
    case 'counter':
      return `Counter32: ${v.v}`;
    case 'oid':
      return v.shown;
  }
}

const PDU: Record<string, [number, string, string]> = {
  get: [0xa0, 'get-request', 'GetRequest'],
  response: [0xa2, 'get-response', 'Response'],
  trap: [0xa7, 'snmpV2-trap', 'SNMPv2-Trap'],
};

export function snmpSeg(kind: keyof typeof PDU, reqId: number, binds: VarBind[], community = 'public'): Seg {
  const [tag, name, title] = PDU[kind];
  const vbs = binds.map((b) => {
    const oid = berOid(b.oid);
    const val = encValue(b.value);
    return { b, oid, val, bytes: tlv(0x30, [...oid, ...val]) };
  });
  const vbList = vbs.flatMap((x) => x.bytes);
  const ver = berInt(1);
  const comm = tlv(0x04, ascii(community));
  const rid = berInt(reqId);
  const errS = berInt(0);
  const errI = berInt(0);
  const pduBody = [...rid, ...errS, ...errI, ...tlv(0x30, vbList)];
  const pduHdr = [tag, ...berLen(pduBody.length)];
  const msgBody = [...ver, ...comm, ...pduHdr, ...pduBody];
  const s = new Seg('snmp', 'Simple Network Management Protocol', `${name} ${binds.map((b) => b.name).join(' ')}`);
  s.raw([0x30, ...berLen(msgBody.length)], 'Message', `SEQUENCE, ${msgBody.length} bytes`, 'SNMP is encoded in ASN.1 BER: every value is Tag, Length, Value. 0x30 is a SEQUENCE (a structure).');
  s.raw(ver, 'version', 'v2c (1)', 'v2c sends the community string in clear text. SNMPv3 adds real authentication and encryption and is what you should use on a production network.');
  s.raw(comm, 'community', community, 'A shared password, here the infamous default "public". Read-only communities let a poller read; read-write ones can change configuration.');
  split(s, [['Tag', 'OCTET STRING (0x04)', 1], ['Length', String(community.length), 1], ['Value', community, community.length]]);
  s.raw(pduHdr, 'data', `${name} (${tag.toString(16).toUpperCase()}), ${pduBody.length} bytes`, `The PDU type is a context tag: ${title}.`);
  s.raw(rid, 'request-id', String(reqId), kind === 'trap' ? 'Traps are not answered, so this is just a counter.' : 'The response carries the same id, so a poller can have many requests outstanding.');
  s.raw(errS, 'error-status', 'noError (0)');
  s.raw(errI, 'error-index', '0');
  s.raw(tlv(0x30, vbList).slice(0, tlv(0x30, vbList).length - vbList.length), 'variable-bindings', `${binds.length} item${binds.length > 1 ? 's' : ''}`, 'A list of (OID, value) pairs. In a request the values are NULL placeholders.');
  for (const x of vbs) {
    s.raw(x.bytes, `${x.b.oid} (${x.b.name})`, showValue(x.b.value), x.b.desc);
    split(s, [
      ['SEQUENCE header', `${x.bytes.length - 2} bytes`, x.bytes.length - x.oid.length - x.val.length],
      ['Object name', `${x.b.oid} (${x.b.name})`, x.oid.length, 'An OID: a path in the global MIB tree. 1.3.6.1.2.1 is mib-2, the standard objects every device supports.'],
      ['Value', showValue(x.b.value), x.val.length],
    ]);
  }
  return s;
}

export function snmpPacket(h: L3Hop, kind: keyof typeof PDU, reqId: number, binds: VarBind[], info: string): Packet {
  const s = snmpSeg(kind, reqId, binds);
  const [sp, dp, names]: [number, number, [string, string]] = kind === 'get' ? [51734, 161, ['', 'snmp']] : kind === 'response' ? [161, 51734, ['snmp', '']] : [61215, 162, ['', 'snmptrap']];
  return overUdp(h, sp, dp, s, 'SNMP', names, info);
}

/* ---------------- syslog ---------------- */

export function syslogPacket(h: L3Hop, o: { facility: number; severity: number; time: string; host: string; app: string; msg: string }): Packet {
  const pri = o.facility * 8 + o.severity;
  const header = `<${pri}>1 ${o.time} ${o.host} ${o.app} - - - `;
  const s = new Seg('syslog', 'Syslog message', `LOCAL${o.facility - 16}.ERR: ${o.msg}`);
  const priStr = `<${pri}>`;
  s.raw(ascii(priStr), 'Priority', `${priStr}: facility local${o.facility - 16} (${o.facility}), severity error (${o.severity})`, 'PRI = facility × 8 + severity. Severity runs from 0 (emergency) to 7 (debug); network gear typically logs to local7.');
  s.raw(ascii(header.slice(priStr.length)), 'Header', `version 1, ${o.time}, host ${o.host}, app ${o.app}`, 'RFC 5424 header. The timestamp is only trustworthy because NTP set the clock: that is why the time sync comes first.');
  s.raw(ascii(o.msg), 'Message', o.msg, 'Free text. On UDP there is no acknowledgement, so a lost log line is simply gone; syslog over TLS (TCP 6514) fixes that.');
  return overUdp(h, 514, 514, s, 'Syslog', ['syslog', 'syslog'], `LOCAL${o.facility - 16}.ERR: ${o.msg}`);
}
