// WPA3-Personal: SAE ("Dragonfly") authentication frames, protected management frames, and a CCMP data frame.
import { crc32 } from '../packets2';
import { pseudoRandom, type Packet } from '../packets';
import { Seg, ascii, assemble, le16, le32, macBytes, split } from './util';

/** RSN element: CCMP, AKM SAE (00-0f-ac:8), management frame protection required. */
const RSN_SAE = [48, 20, 1, 0, 0, 0x0f, 0xac, 4, 1, 0, 0, 0x0f, 0xac, 4, 1, 0, 0, 0x0f, 0xac, 8, 0xc0, 0];
const RATES = [1, 8, 0x82, 0x84, 0x8b, 0x96, 0x0c, 0x12, 0x18, 0x24];

type Kind = 'beacon' | 'commit' | 'confirm' | 'assoc-req' | 'assoc-resp' | 'data';

interface Opts {
  ap: string;
  sta: string;
  ssid: string;
  seq: number;
  fromAp: boolean;
  pn?: number;
}

function header(s: Seg, type: number, subtype: number, name: string, flags: number, o: Opts, bcast: boolean) {
  const flagNames = [flags & 1 && 'To DS', flags & 2 && 'From DS', flags & 0x40 && 'Protected'].filter(Boolean).join(', ');
  s.packed([(subtype << 4) | (type << 2), flags], 'Frame control', `${name} (type ${type}, subtype ${subtype})${flagNames ? ', ' + flagNames : ''}`, [
    { name: 'Type', value: type === 0 ? 'Management (0)' : 'Data (2)' },
    { name: 'Subtype', value: `${name} (${subtype})` },
    { name: 'Protected', value: flags & 0x40 ? 'Set: the body is encrypted' : 'Not set' },
  ], '802.11 fields are little-endian, unlike Ethernet and IP.');
  s.raw(le16(bcast ? 0 : 60), 'Duration', bcast ? '0' : '60 µs', 'Reserves the air for the ACK that follows.');
  const a1 = bcast ? 'ff:ff:ff:ff:ff:ff' : o.fromAp ? o.sta : o.ap;
  const a2 = o.fromAp ? o.ap : o.sta;
  s.raw(macBytes(a1), 'Receiver address (addr1)', bcast ? `${a1} (broadcast)` : a1);
  s.raw(macBytes(a2), 'Transmitter address (addr2)', a2);
  s.raw(macBytes(o.ap), 'BSSID (addr3)', o.ap);
  s.raw(le16(o.seq << 4), 'Sequence control', `sequence ${o.seq}, fragment 0`);
  return { a1, a2 };
}

export function wpa3Frame(kind: Kind, o: Opts): Packet {
  const s = new Seg('wifi', 'IEEE 802.11', '');
  const meta: Record<Kind, [number, number, string]> = {
    beacon: [0, 8, 'Beacon'],
    commit: [0, 11, 'Authentication'],
    confirm: [0, 11, 'Authentication'],
    'assoc-req': [0, 0, 'Association Request'],
    'assoc-resp': [0, 1, 'Association Response'],
    data: [2, 8, 'QoS Data'],
  };
  const [type, subtype, name] = meta[kind];
  const flags = kind === 'data' ? (o.fromAp ? 0x02 : 0x01) | 0x40 : 0;
  const { a1, a2 } = header(s, type, subtype, name, flags, o, kind === 'beacon');
  let info = name;
  if (kind === 'beacon') {
    s.raw([0x00, 0x8e, 0x1d, 0x4a, 0x3b, 0x00, 0x00, 0x00], 'Timestamp', 'AP uptime in µs');
    s.raw(le16(100), 'Beacon interval', '100 TU (102.4 ms)');
    s.raw(le16(0x0411), 'Capabilities', 'ESS, Privacy, Short slot time');
    s.raw([0, o.ssid.length, ...ascii(o.ssid)], 'Tag: SSID', o.ssid);
    s.raw(RATES, 'Tag: Supported rates', '1(B), 2(B), 5.5(B), 11(B), 6, 9, 12, 18 Mbit/s');
    s.raw([3, 1, 36], 'Tag: DS parameter set', 'Channel 36 (5.18 GHz)');
    info = `Beacon frame, SSID="${o.ssid}"`;
  } else if (kind === 'commit' || kind === 'confirm') {
    const seqNo = kind === 'commit' ? 1 : 2;
    s.raw(le16(3), 'Authentication algorithm', 'Simultaneous Authentication of Equals (3)', 'SAE replaces WPA2’s open-system step. Both sides prove they know the password with a zero-knowledge exchange.');
    s.raw(le16(seqNo), 'Authentication SEQ', `${seqNo} (${kind === 'commit' ? 'Commit' : 'Confirm'})`, 'SAE has no fixed initiator: both sides send a Commit, then both send a Confirm.');
    s.raw(le16(0), 'Status code', 'Successful (0)');
    if (kind === 'commit') {
      s.raw(le16(19), 'Group ID', '19 (256-bit random ECP group, NIST P-256)');
      s.raw(pseudoRandom(o.fromAp ? 0x5a1 : 0x5a2, 32), 'Scalar', '32 bytes', 'A random number masked with a secret derived from the password.');
      s.raw(pseudoRandom(o.fromAp ? 0x5b1 : 0x5b2, 64), 'Finite field element', '64 bytes (a point on P-256)', 'The password is first hashed onto a point of the curve (the "password element"). This element hides it. Even with a full capture, an attacker cannot test password guesses offline, unlike the WPA2 4-way handshake.');
    } else {
      s.raw(le16(1), 'Send-Confirm', '1', 'Counts confirm messages, to defend against replay.');
      s.raw(pseudoRandom(o.fromAp ? 0x5c1 : 0x5c2, 32), 'Confirm', '32 bytes (HMAC-SHA256)', 'Proves this side computed the same shared secret, which is only possible with the right password. The result is a fresh PMK for this session, so even if the password leaks later, old sessions stay secret (forward secrecy).');
    }
    info = `Authentication, SAE, ${kind === 'commit' ? 'Commit' : 'Confirm'}`;
  } else if (kind === 'assoc-req') {
    s.raw(le16(0x0411), 'Capabilities', 'ESS, Privacy, Short slot time');
    s.raw(le16(10), 'Listen interval', '10 beacons');
    s.raw([0, o.ssid.length, ...ascii(o.ssid)], 'Tag: SSID', o.ssid);
    s.raw(RATES, 'Tag: Supported rates', '1(B), 2(B), 5.5(B), 11(B), 6, 9, 12, 18 Mbit/s');
  } else if (kind === 'assoc-resp') {
    s.raw(le16(0x0411), 'Capabilities', 'ESS, Privacy, Short slot time');
    s.raw(le16(0), 'Status code', 'Successful (0)');
    s.raw(le16(0xc001), 'Association ID', '1');
    s.raw(RATES, 'Tag: Supported rates', '1(B), 2(B), 5.5(B), 11(B), 6, 9, 12, 18 Mbit/s');
  }
  if (kind === 'beacon' || kind === 'assoc-req') {
    s.raw(RSN_SAE, 'Tag: RSN information', 'WPA3-Personal: CCMP, SAE, MFP required', 'Robust Security Network element.');
    split(s, [
      ['Tag number / length', '48 / 20', 2],
      ['RSN version', '1', 2],
      ['Group cipher', 'CCMP (AES) (00-0f-ac:4)', 4],
      ['Pairwise cipher count / list', '1: CCMP (AES)', 6],
      ['AKM count / list', '1: SAE (00-0f-ac:8)', 6, 'Key management suite 8 is SAE. WPA2-Personal would say PSK (2) here.'],
      ['RSN capabilities', '0x00c0: MFP required, MFP capable', 2, 'Protected Management Frames are mandatory in WPA3, so forged deauthentication frames (a classic way to kick people off Wi-Fi) are rejected.'],
    ]);
  }
  if (kind === 'data') {
    s.raw(le16(0), 'QoS control', 'TID 0 (best effort)');
    const pn = o.pn ?? 1;
    s.raw([pn & 255, (pn >> 8) & 255, 0, 0x20, 0, 0, 0, 0], 'CCMP header', `PN ${pn}, key ID 0, Ext IV`, 'The 48-bit packet number is a nonce and a replay counter: it must never repeat under the same key.');
    s.raw(pseudoRandom(pn * 97 + (o.fromAp ? 1 : 0), 88), 'Encrypted data', '88 bytes', 'An LLC/SNAP header and an IP packet, encrypted with AES-CCMP using the key from the 4-way handshake.');
    s.raw(pseudoRandom(pn * 13 + 7, 8), 'CCMP MIC', '8 bytes', 'Message integrity code: any modified bit makes the frame fail to decrypt.');
    info = `QoS Data, SN=${o.seq}, PN=${pn}, Protected`;
  }
  const fcs = crc32(s.bytes);
  s.raw(le32(fcs), 'Frame check sequence', `0x${fcs.toString(16).padStart(8, '0')} (correct)`, 'CRC-32 over the whole 802.11 frame.');
  s.summary = info;
  return assemble([s], { label: '802.11', info, src: a2, dst: a1 === 'ff:ff:ff:ff:ff:ff' ? 'Broadcast' : a1 });
}
