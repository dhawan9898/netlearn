// Port-based network access control: 802.1X (EAPOL + EAP, RFC 3748) on the wire, RADIUS (RFC 2865/3579) to the server.
import { assemble, pseudoRandom, type Packet } from '../packets';
import { Seg, ascii, be16, be32, ethernetType, ip4, macBytes, split } from '../advanced/util';
import { hmacMd5, md5, overUdp, type L3Hop } from './net';

export const PAE_GROUP = '01:80:c2:00:00:03';
const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join('');

/* ---------------- EAP over LAN ---------------- */

export type EapMsg =
  | { kind: 'start' }
  | { kind: 'req-identity'; id: number }
  | { kind: 'resp-identity'; id: number; identity: string }
  | { kind: 'peap-start'; id: number }
  | { kind: 'success'; id: number };

/** The EAP packet itself (also carried inside RADIUS EAP-Message attributes). */
export function eapBytes(m: Exclude<EapMsg, { kind: 'start' }>): number[] {
  switch (m.kind) {
    case 'req-identity':
      return [1, m.id, ...be16(5), 1];
    case 'resp-identity':
      return [2, m.id, ...be16(5 + m.identity.length), 1, ...ascii(m.identity)];
    case 'peap-start':
      return [1, m.id, ...be16(6), 25, 0x21];
    case 'success':
      return [3, m.id, ...be16(4)];
  }
}

const EAP_CODE: Record<number, string> = { 1: 'Request', 2: 'Response', 3: 'Success', 4: 'Failure' };
const EAP_TYPE: Record<number, string> = { 1: 'Identity', 25: 'Protected EAP (EAP-PEAP)' };

function eapSeg(b: number[]): Seg {
  const code = EAP_CODE[b[0]];
  const type = b.length > 4 ? EAP_TYPE[b[4]] : '';
  const s = new Seg('eap', 'Extensible Authentication Protocol', `${code}${type ? ', ' + type : ''}`);
  s.u8(b[0], 'Code', `${code} (${b[0]})`, 'Requests always come from the authenticator side, responses from the device. Success and Failure end the conversation.');
  s.u8(b[1], 'Id', String(b[1]), 'Pairs each response with its request. A new request gets a new id.');
  s.u16(b.length, 'Length', String(b.length));
  if (b.length > 4) {
    s.u8(b[4], 'Type', `${type} (${b[4]})`, b[4] === 25 ? 'PEAP builds a TLS tunnel to the RADIUS server first (the device checks the server certificate), then runs a password method such as MSCHAPv2 inside it.' : 'Identity: "who are you?" The answer is sent in clear, so many clients send an anonymous outer identity such as anonymous@example.com.');
    if (b[4] === 1 && b.length > 5) s.raw(b.slice(5), 'Identity', String.fromCharCode(...b.slice(5)));
    if (b[4] === 25)
      s.packed([b[5]], 'EAP-TLS flags', '0x21 (Start, PEAP version 1)', [
        { name: 'Start', value: 'Set', desc: 'The server is ready: the device should now send a TLS ClientHello.' },
        { name: 'Version', value: '1' },
      ]);
  }
  return s;
}

export function eapolPacket(m: EapMsg, o: { src: string; dst: string; info: string }): Packet {
  const body = m.kind === 'start' ? [] : eapBytes(m);
  const e = ethernetType(o.src, o.dst, 0x888e, '802.1X Authentication', 'EtherType 0x888e: EAP over LAN. Until authentication succeeds, the switch port drops every other EtherType.');
  if (o.dst === PAE_GROUP) e.fields[0].value = `${PAE_GROUP} (Nearest-non-TPMR-bridge)`;
  const l = new Seg('eapol', '802.1X Authentication', m.kind === 'start' ? 'Start' : 'EAP Packet');
  l.u8(3, 'Version', '802.1X-2010 (3)');
  l.u8(m.kind === 'start' ? 1 : 0, 'Type', m.kind === 'start' ? 'Start (1)' : 'EAP Packet (0)', m.kind === 'start' ? 'The device says "I am here, please authenticate me" instead of waiting for the switch to ask.' : 'EAPOL just carries EAP across the link. The switch relays it to RADIUS without understanding the method inside.');
  l.u16(body.length, 'Length', String(body.length));
  const segs = [e, l];
  if (body.length) segs.push(eapSeg(body));
  const len = segs.reduce((n, x) => n + x.bytes.length, 0);
  if (len < 60) {
    const pad = new Seg('eth', 'Ethernet padding', `${60 - len} bytes`);
    pad.raw(Array(60 - len).fill(0), 'Padding', `${60 - len} zero bytes`, 'Ethernet frames must be at least 64 bytes including the 4-byte FCS, so the sender pads short frames. The EAPOL length field tells the receiver where the real data ends.');
    segs.push(pad);
  }
  return assemble(segs, { label: m.kind === 'start' ? 'EAPOL' : 'EAP', info: o.info, src: o.src, dst: o.dst === PAE_GROUP ? 'Nearest-non-TPMR-bridge' : o.dst });
}

/* ---------------- RADIUS ---------------- */

export const RADIUS_SECRET = 'testing123';
const CODE: Record<number, string> = { 1: 'Access-Request', 2: 'Access-Accept', 3: 'Access-Reject', 11: 'Access-Challenge' };

type Attr = { type: number; name: string; value: number[]; shown: string; desc?: string };
const a = (type: number, name: string, value: number[], shown: string, desc?: string): Attr => ({ type, name, value, shown, desc });

export const attr = {
  userName: (u: string) => a(1, 'User-Name', ascii(u), u),
  nasIp: (ip: string) => a(4, 'NAS-IP-Address', ip4(ip), ip, 'The switch (the "network access server") asking on behalf of the device.'),
  nasPort: (n: number) => a(5, 'NAS-Port', be32(n), String(n)),
  serviceType: () => a(6, 'Service-Type', be32(2), 'Framed (2)'),
  framedMtu: (n: number) => a(12, 'Framed-MTU', be32(n), String(n), 'Keeps EAP-TLS fragments small enough to fit in one RADIUS packet.'),
  state: (b: number[]) => a(24, 'State', b, hex(b), 'An opaque cookie the switch must echo in its next Access-Request, so the server can match the rounds of one authentication.'),
  calledStation: (s: string) => a(30, 'Called-Station-Id', ascii(s), s),
  callingStation: (s: string) => a(31, 'Calling-Station-Id', ascii(s), s, 'The device’s MAC address. Also used by MAC Authentication Bypass for printers and phones that cannot do 802.1X.'),
  nasPortType: () => a(61, 'NAS-Port-Type', be32(15), 'Ethernet (15)'),
  tunnelType: () => a(64, 'Tunnel-Type', [0, 0, 0, 13], 'Tag 0: VLAN (13)', 'Tunnel-Type, Tunnel-Medium-Type and Tunnel-Private-Group-Id together mean "put this port in VLAN …".'),
  tunnelMedium: () => a(65, 'Tunnel-Medium-Type', [0, 0, 0, 6], 'Tag 0: IEEE-802 (6)'),
  tunnelGroup: (vlan: string) => a(81, 'Tunnel-Private-Group-Id', ascii(vlan), vlan, 'The VLAN this user belongs in. Staff, guests and contractors can land in different VLANs on the same port.'),
  eap: (b: number[], what: string) => a(79, 'EAP-Message', b, what, 'The EAP packet, copied unchanged from or to the EAPOL frame. The switch is just a relay.'),
  msgAuth: () => a(80, 'Message-Authenticator', Array(16).fill(0), '', 'HMAC-MD5 over the whole packet, keyed with the shared secret (RFC 3579). Required whenever EAP is carried, and protects against the "Blast-RADIUS" forgery attack.'),
};

/**
 * Build a RADIUS packet with a correct Message-Authenticator and (for responses) Response Authenticator.
 * For a request, `auth` is its random Request Authenticator. For a response, `auth` is the matching request's.
 */
export function radiusBytes(code: number, id: number, auth: number[], attrs: Attr[], secret = RADIUS_SECRET): { bytes: number[]; maOffset: number } {
  const body = attrs.flatMap((x) => [x.type, x.value.length + 2, ...x.value]);
  const len = 20 + body.length;
  const pkt = [code, id, ...be16(len), ...auth, ...body];
  let off = 20;
  let maOffset = -1;
  for (const x of attrs) {
    if (x.type === 80) maOffset = off + 2;
    off += x.value.length + 2;
  }
  if (maOffset >= 0) pkt.splice(maOffset, 16, ...hmacMd5(ascii(secret), pkt));
  if (code !== 1) pkt.splice(4, 16, ...md5([...pkt, ...ascii(secret)]));
  return { bytes: pkt, maOffset };
}

export function radiusPacket(h: L3Hop, o: { code: number; id: number; auth: number[]; attrs: Attr[]; info: string }): Packet {
  const { bytes } = radiusBytes(o.code, o.id, o.auth, o.attrs);
  const name = CODE[o.code];
  const s = new Seg('radius', 'RADIUS Protocol', `${name} id=${o.id}`);
  s.u8(o.code, 'Code', `${name} (${o.code})`, o.code === 1 ? 'The switch asks: may this device on this port join the network?' : o.code === 11 ? 'Not yet: the server needs another EAP round trip.' : o.code === 2 ? 'Yes: open the port, with these settings.' : undefined);
  s.u8(o.id, 'Packet identifier', String(o.id), 'Matches a response to its request.');
  s.u16(bytes.length, 'Length', String(bytes.length));
  s.raw(bytes.slice(4, 20), 'Authenticator', hex(bytes.slice(4, 20)), o.code === 1 ? 'Request Authenticator: 16 random bytes, unique per request.' : 'Response Authenticator: MD5(code, id, length, request authenticator, attributes, shared secret). Proves the reply came from a server that knows the secret and answers this exact request.');
  let off = 20;
  for (const x of o.attrs) {
    const raw = bytes.slice(off, off + x.value.length + 2);
    const shown = x.type === 80 ? hex(raw.slice(2)) : x.shown;
    s.raw(raw, `AVP: ${x.name}(${x.type})`, shown, x.desc);
    split(s, [
      ['Type', String(x.type), 1],
      ['Length', String(raw.length), 1],
      ['Value', shown, raw.length - 2],
    ]);
    off += raw.length;
  }
  const req = o.code === 1;
  return overUdp(h, req ? 50123 : 1812, req ? 1812 : 50123, s, 'RADIUS', req ? ['', 'radius'] : ['radius', ''], o.info);
}

export const REQ_AUTH_1 = pseudoRandom(0x1812, 16);
export const REQ_AUTH_9 = pseudoRandom(0x1813, 16);
export const STATE = pseudoRandom(0x5a7e, 16);
export const macDash = (m: string) => macBytes(m).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('-');
