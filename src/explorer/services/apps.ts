// Real-time application protocols: MQTT 3.1.1, WebSocket (RFC 6455) and SIP (RFC 3261) with SDP and RTP (RFC 3550).
import { pseudoRandom, type Proto } from '../packets';
import { Seg, ascii, be16, split } from '../advanced/util';
import { base64, overUdp, sha1, type L3Hop } from './net';

/* ---------------- text protocols ---------------- */

/** A text message (HTTP or SIP): one field per line, each with an optional explanation keyed by its prefix. */
export function textSeg(proto: Proto, name: string, summary: string, lines: string[], notes: Record<string, string>, body?: { text: string; title: string; notes: Record<string, string> }): Seg {
  const s = new Seg(proto, name, summary);
  const note = (line: string, n: Record<string, string>) => Object.entries(n).find(([k]) => line.startsWith(k))?.[1];
  for (const line of lines) s.raw(ascii(line + '\r\n'), line ? line.split(':')[0].split(' ')[0] : 'End of headers', line ? line + '\\r\\n' : '\\r\\n', line ? note(line, notes) : 'An empty line ends the headers.');
  if (body) {
    s.raw(ascii(body.text), body.title, `${body.text.length} bytes`);
    const bl = body.text.split('\r\n').filter((l) => l);
    split(s, bl.map((l) => [l, '', l.length + 2, note(l, body.notes)] as [string, string, number, string?]));
  }
  return s;
}

/* ---------------- MQTT ---------------- */

function remLen(n: number): number[] {
  const out: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}
const mstr = (t: string) => [...be16(t.length), ...ascii(t)];

export type MqttMsg =
  | { kind: 'connect'; clientId: string; user: string; pass: string }
  | { kind: 'connack' }
  | { kind: 'subscribe'; pid: number; filter: string; qos: number }
  | { kind: 'suback'; pid: number; qos: number }
  | { kind: 'publish'; pid: number; topic: string; payload: string; qos: number; retain: boolean }
  | { kind: 'puback'; pid: number }
  | { kind: 'pingreq' }
  | { kind: 'pingresp' };

const TYPES: Record<MqttMsg['kind'], [number, string]> = {
  connect: [1, 'Connect Command'],
  connack: [2, 'Connect Ack'],
  publish: [3, 'Publish Message'],
  puback: [4, 'Publish Ack'],
  subscribe: [8, 'Subscribe Request'],
  suback: [9, 'Subscribe Ack'],
  pingreq: [12, 'Ping Request'],
  pingresp: [13, 'Ping Response'],
};

export function mqttSeg(m: MqttMsg): Seg {
  const [type, title] = TYPES[m.kind];
  let flags = m.kind === 'subscribe' ? 0x02 : 0;
  if (m.kind === 'publish') flags = (m.qos << 1) | (m.retain ? 1 : 0);
  const first = (type << 4) | flags;
  const s = new Seg('mqtt', 'MQ Telemetry Transport Protocol', title);
  const fields: [string, string, number[], string?][] = [];
  switch (m.kind) {
    case 'connect': {
      fields.push(['Protocol name', 'MQTT', mstr('MQTT')], ['Version', 'MQTT v3.1.1 (4)', [4]]);
      fields.push(['Connect flags', '0xc2: user name, password, clean session', [0xc2], 'Clean session: start fresh rather than resuming queued messages. A "will" could also be set here: a message the broker publishes for you if you vanish.']);
      fields.push(['Keep alive', '60 seconds', be16(60), 'If the broker hears nothing for 1.5 × this, it drops the client and publishes its will.']);
      fields.push(['Client ID', m.clientId, mstr(m.clientId), 'Must be unique per broker. A second connection with the same ID kicks the first one off.']);
      fields.push(['User name', m.user, mstr(m.user)], ['Password', m.pass, mstr(m.pass), 'In clear text on port 1883. Real deployments use MQTT over TLS on port 8883.']);
      break;
    }
    case 'connack':
      fields.push(['Acknowledge flags', '0x00 (no session present)', [0]], ['Return code', 'Connection Accepted (0)', [0]]);
      break;
    case 'subscribe':
      fields.push(['Message identifier', String(m.pid), be16(m.pid)], ['Topic filter', m.filter, mstr(m.filter), '+ matches exactly one topic level, # matches everything below. One subscription can cover every room in the house.'], ['Requested QoS', `At least once delivery (${m.qos})`, [m.qos]]);
      break;
    case 'suback':
      fields.push(['Message identifier', String(m.pid), be16(m.pid)], ['Granted QoS', `At least once delivery (${m.qos})`, [m.qos]]);
      break;
    case 'publish':
      fields.push(['Topic', m.topic, mstr(m.topic), 'Topics are just slash-separated strings. Nobody creates them: publishing to one is enough.']);
      if (m.qos) fields.push(['Message identifier', String(m.pid), be16(m.pid), 'Only present for QoS 1 and 2, so the receiver can acknowledge this exact message.']);
      fields.push(['Message', m.payload, ascii(m.payload), 'Opaque bytes to the broker. JSON is common; tiny sensors often send raw numbers.']);
      break;
    case 'puback':
      fields.push(['Message identifier', String(m.pid), be16(m.pid), 'QoS 1: the sender keeps the message and resends it (with DUP set) until this arrives.']);
      break;
    default:
      break;
  }
  const bodyLen = fields.reduce((n, f) => n + f[2].length, 0);
  const hdrParts = [
    { name: 'Message type', value: `${title} (${type})` },
    ...(m.kind === 'publish'
      ? [
          { name: 'QoS level', value: m.qos === 1 ? 'At least once delivery (1)' : 'At most once delivery (0)', desc: 'QoS 0 fires and forgets, 1 is acknowledged (may duplicate), 2 is a 4-step exactly-once exchange.' },
          { name: 'Retain', value: m.retain ? 'Set' : 'Not set', desc: 'Retained: the broker keeps the last value and hands it to anyone who subscribes later, so a new dashboard shows the temperature immediately.' },
        ]
      : []),
  ];
  s.packed([first], 'Header flags', `0x${first.toString(16).padStart(2, '0')}, ${title}`, hdrParts, 'MQTT’s fixed header is a single byte plus a length: as little as 2 bytes per message, which is why it suits sensors and slow links.');
  s.raw(remLen(bodyLen), 'Msg Len', String(bodyLen), 'Variable-length: 1 byte up to 127, more bytes for bigger messages.');
  for (const [name, value, bytes, desc] of fields) s.raw(bytes, name, value, desc);
  return s;
}

/* ---------------- WebSocket ---------------- */

export const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const wsAccept = (key: string) => base64(sha1(ascii(key + WS_GUID)));

const OPC: Record<number, string> = { 1: 'Text', 2: 'Binary', 8: 'Connection Close', 9: 'Ping', 10: 'Pong' };

export function wsFrame(o: { opcode: number; payload: number[]; mask?: number[]; shown: string }): Seg {
  const masked = !!o.mask;
  const s = new Seg('ws', 'WebSocket', `${OPC[o.opcode]} [FIN]${masked ? ' [MASKED]' : ''}`);
  s.packed([0x80 | o.opcode], 'Fin / opcode', `FIN, ${OPC[o.opcode]} (${o.opcode})`, [
    { name: 'Fin', value: 'True', desc: 'Last fragment of this message. Long messages can be split over several frames.' },
    { name: 'Opcode', value: `${OPC[o.opcode]} (${o.opcode})`, desc: 'Text and binary carry data; close, ping and pong are control frames.' },
  ]);
  s.packed([(masked ? 0x80 : 0) | o.payload.length], 'Mask / payload length', `${masked ? 'Masked' : 'Not masked'}, ${o.payload.length} bytes`, [
    { name: 'Mask', value: masked ? 'True' : 'False', desc: masked ? 'Browsers must mask every frame they send. It is not for secrecy: it stops crafted bytes from poisoning caching proxies that misread WebSocket as HTTP.' : 'Servers never mask.' },
    { name: 'Payload length', value: String(o.payload.length), desc: 'Up to 125 here; the values 126 and 127 mean a 2- or 8-byte length follows.' },
  ]);
  let wire = o.payload;
  if (o.mask) {
    const k = o.mask;
    s.raw(k, 'Masking-Key', k.map((x) => x.toString(16).padStart(2, '0')).join(''), 'Four random bytes, new for every frame. Each payload byte is XORed with key[i mod 4].');
    wire = o.payload.map((b, i) => b ^ k[i % 4]);
  }
  s.raw(wire, masked ? 'Masked payload' : 'Payload', o.shown);
  return s;
}

/* ---------------- RTP ---------------- */

export function rtpSeg(o: { seq: number; ts: number; ssrc: number; marker?: boolean }): Seg {
  const s = new Seg('rtp', 'Real-Time Transport Protocol', `PT=ITU-T G.711 PCMU, SSRC=0x${o.ssrc.toString(16).toUpperCase()}, Seq=${o.seq}, Time=${o.ts}${o.marker ? ', Mark' : ''}`);
  s.packed([0x80], 'Version / flags', '2, no padding, no extension, 0 CSRCs', [
    { name: 'Version', value: 'RFC 1889 Version (2)' },
    { name: 'Padding', value: 'False' },
    { name: 'Extension', value: 'False' },
    { name: 'Contributing source identifiers count', value: '0' },
  ]);
  s.packed([(o.marker ? 0x80 : 0) | 0], 'Marker / payload type', `${o.marker ? 'Marker set, ' : ''}ITU-T G.711 PCMU (0)`, [
    { name: 'Marker', value: o.marker ? 'True' : 'False', desc: 'For audio, set on the first packet of a talk spurt.' },
    { name: 'Payload type', value: 'ITU-T G.711 PCMU (0)', desc: 'Which codec. 0 is G.711 µ-law: 8000 samples per second, 1 byte each, 64 kbit/s. Dynamic codecs like Opus use types 96 to 127, mapped in the SDP.' },
  ]);
  s.u16(o.seq, 'Sequence number', String(o.seq), 'Up by 1 per packet, so the receiver can spot loss and reordering. UDP itself would not tell it.');
  s.u32(o.ts, 'Timestamp', String(o.ts), 'In sample clock units: 20 ms of 8 kHz audio is 160 samples, so this goes up by 160 per packet. The jitter buffer uses it to play audio at an even pace.');
  s.u32(o.ssrc, 'Synchronization source identifier', `0x${o.ssrc.toString(16).padStart(8, '0')} (${o.ssrc >>> 0})`, 'A random ID for this stream, so several streams on one port stay apart.');
  s.raw(pseudoRandom(o.seq ^ o.ssrc, 160).map((b) => b | 0x70), 'Payload', '160 bytes of G.711 µ-law audio (20 ms)', 'Exactly 20 ms of sound. Lose a packet and you lose 20 ms: real-time media never waits for a retransmission.');
  return s;
}

export const rtpPacket = (h: L3Hop, sport: number, dport: number, o: Parameters<typeof rtpSeg>[0]) => {
  const s = rtpSeg(o);
  return overUdp(h, sport, dport, s, 'RTP', ['', ''], s.summary);
};

