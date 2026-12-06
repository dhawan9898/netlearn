// OSPFv2 adjacency: Database Description, Link State Request, Update and Acknowledgment,
// with real Router-LSAs and their Fletcher checksums.
import { ipv4 } from '../packets';
import { Seg, assemble, be16, be32, checksum, ethernet, fletcher, hex4, ip4, split, type Packet } from './util';

export interface RouterLink {
  type: 1 | 3; // 1 = point-to-point to another router, 3 = stub network
  id: string;
  data: string;
  metric: number;
}

export interface Lsa {
  age: number;
  advRouter: string;
  seq: number;
  links: RouterLink[];
}

/** Encode a Router-LSA (type 1) with a correct Fletcher checksum. */
export function routerLsa(l: Lsa): number[] {
  const body = [0, 0, ...be16(l.links.length), ...l.links.flatMap((k) => [...ip4(k.id), ...ip4(k.data), k.type, 0, ...be16(k.metric)])];
  const len = 20 + body.length;
  const lsa = [...be16(l.age), 0x02, 1, ...ip4(l.advRouter), ...ip4(l.advRouter), ...be32(l.seq), 0, 0, ...be16(len), ...body];
  const [x, y] = fletcher(lsa.slice(2), 14);
  lsa[16] = x;
  lsa[17] = y;
  return lsa;
}

const lsaHeaderParts = (lsa: number[], l: Lsa): [string, string, number, string?][] => [
  ['LS age', `${l.age} s`, 2, 'Seconds since the LSA was originated. It is refreshed every 30 minutes and expires at 1 hour.'],
  ['Options', '0x02 (E)', 1],
  ['LS type', 'Router-LSA (1)', 1, 'Every router floods one Router-LSA describing its own links.'],
  ['Link state ID', l.advRouter, 4],
  ['Advertising router', l.advRouter, 4],
  ['Sequence number', `0x${(l.seq >>> 0).toString(16)}`, 4, 'Starts at 0x80000001. A higher number means a newer copy of the LSA.'],
  ['Checksum', `0x${((lsa[16] << 8) | lsa[17]).toString(16).padStart(4, '0')} (Fletcher, correct)`, 2, 'A Fletcher checksum, not the Internet checksum. It covers everything except LS age, so the age can tick without recomputing it.'],
  ['Length', String((lsa[18] << 8) | lsa[19]), 2],
];

function addLsaHeader(s: Seg, lsa: number[], l: Lsa) {
  s.raw(lsa.slice(0, 20), 'LSA header', `Router-LSA ${l.advRouter}, seq 0x${(l.seq >>> 0).toString(16)}`, 'Just the 20-byte header: enough to tell whether the neighbour has a newer copy.');
  split(s, lsaHeaderParts(lsa, l));
}

function addFullLsa(s: Seg, lsa: number[], l: Lsa) {
  s.raw(lsa, 'Router-LSA', `${l.advRouter}, ${l.links.length} links`, 'The full LSA. Every router in the area ends up with an identical copy of every LSA, then runs Dijkstra on the result.');
  const parts: [string, string, number, string?][] = [...lsaHeaderParts(lsa, l), ['Flags', '0x00 (not ABR or ASBR)', 2], ['Number of links', String(l.links.length), 2]];
  for (const k of l.links) {
    parts.push([
      k.type === 1 ? 'Link: point-to-point' : 'Link: stub network',
      k.type === 1 ? `to router ${k.id} via ${k.data}, metric ${k.metric}` : `${k.id} mask ${k.data}, metric ${k.metric}`,
      12,
      k.type === 1 ? 'A link to a neighbouring router. Link data is this router’s own interface address.' : 'A network with no other OSPF routers on it. Link data is the mask.',
    ]);
  }
  split(s, parts);
}

type OspfType = 2 | 3 | 4 | 5;
const TYPE_NAME: Record<OspfType, string> = { 2: 'DB Description', 3: 'LS Request', 4: 'LS Update', 5: 'LS Acknowledge' };

function ospfPacket(type: OspfType, routerId: string, body: (s: Seg) => void, summary: string): Seg {
  const s = new Seg('ospf', 'Open Shortest Path First', summary);
  s.u8(2, 'Version', '2');
  s.u8(type, 'Message type', `${TYPE_NAME[type]} (${type})`);
  const lenF = s.u16(0, 'Packet length', '');
  s.raw(ip4(routerId), 'Router ID', routerId);
  s.raw([0, 0, 0, 0], 'Area ID', '0.0.0.0 (backbone)');
  const ck = s.u16(0, 'Checksum', '');
  s.u16(0, 'Auth type', 'Null (0)');
  s.raw(Array(8).fill(0), 'Authentication', 'none', 'Production networks should use HMAC-SHA authentication (RFC 5709) here.');
  body(s);
  s.set16(lenF.start, s.bytes.length);
  lenF.value = String(s.bytes.length);
  // The checksum covers the whole packet except the 8-byte authentication field (zeros here, so they add nothing).
  const sum = checksum(s.bytes);
  s.set16(ck.start, sum);
  ck.value = `${hex4(sum)} (correct)`;
  ck.desc = 'Internet checksum over the OSPF packet, excluding the authentication field.';
  return s;
}

interface Iface {
  mac: string;
  ip: string;
  routerId: string;
}

function wrap(from: Iface, to: { mac: string; ip: string }, o: Seg, info: string): Packet {
  const ip = ipv4({ src: from.ip, dst: to.ip, proto: 'ospf', ttl: 1, dscp: 48, id: 0x2300 + o.bytes.length, df: false }, o.bytes.length);
  return assemble([ethernet(from.mac, to.mac, 'ipv4'), ip, o], { label: 'OSPF', info, src: from.ip, dst: to.ip === '224.0.0.5' ? '224.0.0.5 (AllSPFRouters)' : to.ip });
}

export function dbd(from: Iface, to: { mac: string; ip: string }, o: { init?: boolean; more?: boolean; master?: boolean; seq: number; lsas?: { lsa: number[]; l: Lsa }[] }): Packet {
  const flags = (o.init ? 4 : 0) | (o.more ? 2 : 0) | (o.master ? 1 : 0);
  const names = [o.init && 'I', o.more && 'M', o.master && 'MS'].filter(Boolean).join(', ') || 'none';
  const seg = ospfPacket(2, from.routerId, (s) => {
    s.u16(1500, 'Interface MTU', '1500', 'Must match the neighbour’s MTU, or the adjacency gets stuck in ExStart. A classic misconfiguration.');
    s.u8(0x02, 'Options', '0x02 (E)');
    s.packed([flags], 'DB description flags', `0x${flags.toString(16).padStart(2, '0')} (${names})`, [
      { name: 'Init (I)', value: o.init ? 'Set' : 'Not set', desc: 'First packet of the exchange.' },
      { name: 'More (M)', value: o.more ? 'Set' : 'Not set', desc: 'More DBD packets follow.' },
      { name: 'Master (MS)', value: o.master ? 'Set' : 'Not set', desc: 'Both routers start by claiming to be master; the higher router ID wins and drives the sequence numbers.' },
    ]);
    s.u32(o.seq, 'DD sequence', String(o.seq), 'The master picks it and increments it each round; the slave echoes it back as an acknowledgment.');
    for (const x of o.lsas ?? []) addLsaHeader(s, x.lsa, x.l);
  }, `DB Description, ${names}, seq ${o.seq}`);
  return wrap(from, to, seg, `DB Description${o.lsas?.length ? ` with ${o.lsas.length} LSA header` : ''} [${names}] seq=${o.seq}`);
}

export function lsr(from: Iface, to: { mac: string; ip: string }, advRouter: string): Packet {
  const seg = ospfPacket(3, from.routerId, (s) => {
    s.raw([...be32(1), ...ip4(advRouter), ...ip4(advRouter)], 'Requested LSA', `Router-LSA from ${advRouter}`, 'Asks for the full copy of each LSA that the neighbour has and this router lacks (or has an older copy of).');
    split(s, [['LS type', 'Router-LSA (1)', 4], ['Link state ID', advRouter, 4], ['Advertising router', advRouter, 4]]);
  }, `LS Request for ${advRouter}`);
  return wrap(from, to, seg, `LS Request, Router-LSA ${advRouter}`);
}

export function lsu(from: Iface, to: { mac: string; ip: string }, lsas: { lsa: number[]; l: Lsa }[]): Packet {
  const seg = ospfPacket(4, from.routerId, (s) => {
    s.u32(lsas.length, 'Number of LSAs', String(lsas.length));
    for (const x of lsas) addFullLsa(s, x.lsa, x.l);
  }, `LS Update, ${lsas.length} LSA`);
  return wrap(from, to, seg, `LS Update, ${lsas.map((x) => `Router-LSA ${x.l.advRouter}`).join(', ')}`);
}

export function lsack(from: Iface, to: { mac: string; ip: string }, lsas: { lsa: number[]; l: Lsa }[]): Packet {
  const seg = ospfPacket(5, from.routerId, (s) => {
    for (const x of lsas) addLsaHeader(s, x.lsa, x.l);
  }, 'LS Acknowledge');
  return wrap(from, to, seg, `LS Acknowledge, Router-LSA ${lsas.map((x) => x.l.advRouter).join(', ')}`);
}
