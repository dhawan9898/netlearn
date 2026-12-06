// HTTP/2 frames (with real HPACK) and TLS 1.3 session resumption (PSK + 0-RTT).
import { Seg, assemble, ethernet, ipv4, pseudoRandom, tcp, type Field, type Packet, type TcpOpts } from './packets';

const be16 = (n: number) => [(n >> 8) & 255, n & 255];
const be24 = (n: number) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (t: string) => Array.from(t, (c) => c.charCodeAt(0));

interface L3 { srcMac: string; dstMac: string; src: string; dst: string; ttl?: number; id?: number }

function overTcp(l: L3 & TcpOpts, app: Seg, label: string, names: [string, string]): Packet {
  const t = tcp(l, app.bytes, l, names);
  const ip = ipv4({ src: l.src, dst: l.dst, proto: 'tcp', ttl: l.ttl, id: l.id }, t.bytes.length + app.bytes.length);
  return assemble([ethernet(l.srcMac, l.dstMac, 'ipv4'), ip, t, app], { label, info: app.summary, src: l.src, dst: l.dst });
}

/** Lay out consecutive child fields starting at `start`. */
function lay(start: number, parts: { name: string; value: string; len: number; desc?: string; children?: Field[] }[]): Field[] {
  let off = start;
  return parts.map((p) => {
    const f: Field = { name: p.name, value: p.value, start: off, length: p.len, desc: p.desc, children: p.children };
    off += p.len;
    return f;
  });
}

/* ================= HTTP/2 ================= */

export const H2_PREFACE = 'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n';

const H2_TYPES = { DATA: 0, HEADERS: 1, SETTINGS: 4, PING: 6, GOAWAY: 7, WINDOW_UPDATE: 8 } as const;
type H2Type = keyof typeof H2_TYPES;

const SETTING_NAMES: Record<number, string> = {
  1: 'SETTINGS_HEADER_TABLE_SIZE',
  2: 'SETTINGS_ENABLE_PUSH',
  3: 'SETTINGS_MAX_CONCURRENT_STREAMS',
  4: 'SETTINGS_INITIAL_WINDOW_SIZE',
  5: 'SETTINGS_MAX_FRAME_SIZE',
  6: 'SETTINGS_MAX_HEADER_LIST_SIZE',
};

/** One HPACK header field representation (RFC 7541), uncompressed strings (no Huffman) so the bytes stay readable. */
export type Hpack =
  | { kind: 'indexed'; index: number; header: string; dynamic?: boolean }
  | { kind: 'literal-indexed'; nameIndex: number; name: string; value: string };

function hpackBytes(h: Hpack): number[] {
  if (h.kind === 'indexed') return [0x80 | h.index]; // indexes used here are < 127
  return [0x40 | h.nameIndex, h.value.length, ...ascii(h.value)]; // name indexes < 63, values < 127 bytes
}

export interface H2Frame {
  type: H2Type;
  stream: number;
  flags?: string[];
  settings?: [number, number][];
  headers?: Hpack[];
  data?: string;
  increment?: number;
  /** Extra explanation shown on the frame. */
  note?: string;
}

const FLAG_BITS: Record<string, number> = { END_STREAM: 0x1, ACK: 0x1, END_HEADERS: 0x4, PADDED: 0x8, PRIORITY: 0x20 };

function frameBytes(f: H2Frame): { payload: number[]; parts: { name: string; value: string; len: number; desc?: string; children?: Field[] }[] } {
  if (f.type === 'SETTINGS') {
    const list = f.settings ?? [];
    return {
      payload: list.flatMap(([id, v]) => [...be16(id), ...be32(v)]),
      parts: list.map(([id, v]) => ({ name: SETTING_NAMES[id] ?? `Setting ${id}`, value: String(v), len: 6, desc: settingDesc(id) })),
    };
  }
  if (f.type === 'WINDOW_UPDATE') {
    return { payload: be32(f.increment!), parts: [{ name: 'Window size increment', value: String(f.increment), len: 4, desc: 'Flow control: the receiver grants the sender this many more bytes. On stream 0 it applies to the whole connection.' }] };
  }
  if (f.type === 'HEADERS') {
    const reps = f.headers!.map((h) => ({ h, b: hpackBytes(h) }));
    return {
      payload: reps.flatMap((r) => r.b),
      parts: reps.map(({ h, b }) =>
        h.kind === 'indexed'
          ? { name: h.header, value: `indexed ${h.index}${h.dynamic ? ' (dynamic table)' : ' (static table)'}`, len: b.length, desc: h.dynamic ? 'One byte refers back to a header sent earlier on this connection. This is HPACK’s big win for repeated headers like cookies and user agents.' : 'One byte stands for a whole common header from HPACK’s 61-entry static table.' }
          : { name: `${h.name}: ${h.value}`, value: `literal, name index ${h.nameIndex}, added to dynamic table`, len: b.length, desc: 'Sent once in full and remembered by both sides, so the next request can refer to it with a single byte.' },
      ),
    };
  }
  if (f.type === 'DATA') {
    const b = ascii(f.data!);
    return { payload: b, parts: [{ name: 'Data', value: `${b.length} bytes: ${f.data!.slice(0, 40).replace(/\n/g, ' ')}${f.data!.length > 40 ? '…' : ''}`, len: b.length }] };
  }
  return { payload: [], parts: [] };
}

function settingDesc(id: number): string | undefined {
  switch (id) {
    case 1: return 'Size of the HPACK dynamic table the sender can use for decoding.';
    case 2: return 'Server push is turned off. Browsers dropped support for it.';
    case 3: return 'How many requests may be in flight at once on this one connection.';
    case 4: return 'Starting flow-control window for each new stream.';
    case 6: return 'Largest header list the sender will accept.';
  }
  return undefined;
}

function frameSummary(f: H2Frame): string {
  const flags = f.flags?.length ? ` [${f.flags.join(', ')}]` : '';
  if (f.type === 'HEADERS') {
    const path = f.headers!.find((h) => (h.kind === 'indexed' ? h.header : h.name).startsWith(':path'));
    const status = f.headers!.find((h) => h.kind === 'indexed' && h.header.startsWith(':status'));
    const what = path ? (path.kind === 'indexed' ? path.header.replace(':path: ', 'GET ') : `GET ${path.value}`) : status ? (status as { header: string }).header.replace(':status: ', '') : '';
    return `HEADERS[${f.stream}]: ${what}`;
  }
  if (f.type === 'SETTINGS') return f.flags?.includes('ACK') ? 'SETTINGS[0] ACK' : 'SETTINGS[0]';
  if (f.type === 'WINDOW_UPDATE') return `WINDOW_UPDATE[${f.stream}]`;
  return `${f.type}[${f.stream}]${flags}`;
}

export function h2Seg(frames: H2Frame[], preface = false): Seg {
  const s = new Seg('http2', 'HyperText Transfer Protocol 2', (preface ? 'Magic, ' : '') + frames.map(frameSummary).join(', '));
  if (preface) {
    s.raw(ascii(H2_PREFACE), 'Connection preface (Magic)', 'PRI * HTTP/2.0 … SM', 'A fixed 24-byte string. An HTTP/1.1 server would reject it as a bad request, so both sides know for certain they speak HTTP/2.');
  }
  for (const f of frames) {
    const { payload, parts } = frameBytes(f);
    const flagByte = (f.flags ?? []).reduce((a, x) => a | FLAG_BITS[x], 0);
    const hdr = [...be24(payload.length), H2_TYPES[f.type], flagByte, ...be32(f.stream)];
    const start = s.bytes.length;
    const children = [
      ...lay(start, [
        { name: 'Length', value: String(payload.length), len: 3 },
        { name: 'Type', value: `${f.type} (${H2_TYPES[f.type]})`, len: 1 },
        { name: 'Flags', value: f.flags?.length ? `0x${flagByte.toString(16).padStart(2, '0')} ${f.flags.join(', ')}` : '0x00', len: 1 },
        { name: 'Stream identifier', value: f.stream === 0 ? '0 (the connection itself)' : `${f.stream}${f.stream % 2 ? ' (client-initiated)' : ''}`, len: 4, desc: 'Every frame says which stream it belongs to, so frames from different requests can be interleaved on one TCP connection.' },
      ]),
      ...lay(start + 9, parts),
    ];
    s.raw([...hdr, ...payload], `${f.type} frame, stream ${f.stream}`, `${payload.length + 9} bytes${f.note ? ` · ${f.note}` : ''}`, undefined, children);
  }
  return s;
}

export function h2Packet(l: L3 & TcpOpts, frames: H2Frame[], preface = false): Packet {
  const seg = h2Seg(frames, preface);
  return overTcp(l, seg, 'HTTP/2', [l.sport === 80 ? 'http' : '', l.dport === 80 ? 'http' : '']);
}

/* ================= TLS 1.3 resumption ================= */

function u16Len(b: number[]) {
  return [...be16(b.length), ...b];
}

/** ClientHello offering a PSK from a session ticket, with early data (0-RTT). */
export function tlsResumeClientHello(sni: string, ticket: number[], ticketAgeMs: number, ageAdd: number): Seg {
  const sniB = ascii(sni);
  const keyShare = pseudoRandom(17, 32);
  const obfAge = (ticketAgeMs + ageAdd) >>> 0;
  const binder = pseudoRandom(19, 32);
  const identities = u16Len([...u16Len(ticket), ...be32(obfAge)]);
  const binders = u16Len([32, ...binder]);
  const ext = (type: number, body: number[]) => [...be16(type), ...u16Len(body)];
  const exts: [string, string, number[], string?][] = [
    ['server_name', sni, ext(0, u16Len([0, ...u16Len(sniB)]))],
    ['supported_versions', 'TLS 1.3 (0x0304)', ext(0x2b, [2, 3, 4])],
    ['supported_groups', 'x25519', ext(0x0a, u16Len([0, 0x1d]))],
    ['signature_algorithms', 'ecdsa_secp256r1_sha256, rsa_pss_rsae_sha256', ext(0x0d, u16Len([4, 3, 8, 4]))],
    ['key_share', 'x25519 public key (32 bytes)', ext(0x33, u16Len([0, 0x1d, ...u16Len(keyShare)])), 'A fresh key share, so even a resumed session gets forward secrecy (psk_dhe_ke mode).'],
    ['application_layer_protocol_negotiation', 'h2', ext(0x10, u16Len([2, 0x68, 0x32]))],
    ['psk_key_exchange_modes', 'psk_dhe_ke (1)', ext(0x2d, [1, 1]), 'Resume with the ticket, but still do a Diffie-Hellman exchange.'],
    ['early_data', '(empty): I am about to send 0-RTT data', ext(0x2a, []), 'Announces that application data follows immediately, before the handshake finishes.'],
    ['pre_shared_key', `1 identity (${ticket.length}-byte ticket), 1 binder`, ext(0x29, [...identities, ...binders]), 'Must be the last extension. The identity is the opaque ticket the server gave us last time; the binder is an HMAC proving we hold the matching resumption secret.'],
  ];
  const extBytes = exts.flatMap((e) => e[2]);
  const random = pseudoRandom(43, 32);
  const sessionId = pseudoRandom(98, 32);
  const ciphers = [0x13, 0x01, 0x13, 0x02, 0x13, 0x03];
  const body = [3, 3, ...random, 32, ...sessionId, ...u16Len(ciphers), 1, 0, ...u16Len(extBytes)];
  const hs = [1, ...be24(body.length), ...body];

  const s = new Seg('tls', 'Transport Layer Security', `Client Hello (SNI=${sni}, resumption + early data)`);
  s.u8(22, 'Content type', 'Handshake (22)');
  s.u16(0x0301, 'Record version', 'TLS 1.0 (0x0301)', 'Legacy value kept for middlebox compatibility.');
  s.u16(hs.length, 'Length', String(hs.length));
  s.u8(1, 'Handshake type', 'Client Hello (1)');
  s.raw(be24(body.length), 'Handshake length', String(body.length));
  s.u16(0x0303, 'Legacy version', 'TLS 1.2 (0x0303)');
  s.raw(random, 'Random', '32 random bytes');
  s.raw([32, ...sessionId], 'Session ID', '32 bytes (compatibility mode)', 'Not used for resumption in TLS 1.3, despite the name. Tickets replaced session IDs.');
  s.raw(u16Len(ciphers), 'Cipher suites', 'TLS_AES_128_GCM_SHA256, TLS_AES_256_GCM_SHA384, TLS_CHACHA20_POLY1305_SHA256');
  s.raw([1, 0], 'Compression methods', 'null');
  const start = s.bytes.length;
  s.raw(u16Len(extBytes), 'Extensions', `${extBytes.length} bytes`);
  const f = s.fields[s.fields.length - 1];
  f.children = lay(start + 2, exts.map(([name, value, b, desc]) => ({ name, value, len: b.length, desc })));
  // Break out the pre_shared_key contents.
  const psk = f.children[f.children.length - 1];
  psk.children = lay(psk.start + 4, [
    { name: 'Identities length', value: String(identities.length - 2), len: 2 },
    { name: 'Identity (session ticket)', value: `${ticket.length} opaque bytes`, len: 2 + ticket.length, desc: 'Encrypted by the server with a key only it knows. The server, not the client, stores nothing: the ticket carries the session state.' },
    { name: 'Obfuscated ticket age', value: `0x${obfAge.toString(16)} (age ${ticketAgeMs} ms + ticket_age_add)`, len: 4, desc: 'How long ago the ticket was issued, masked so observers cannot link connections. The server uses it to reject replayed 0-RTT data that arrives too late.' },
    { name: 'Binders length', value: '33', len: 2 },
    { name: 'PSK binder', value: '32 bytes (HMAC-SHA256)', len: 33, desc: 'An HMAC over this ClientHello, keyed from the resumption secret. Proves the client really owns the ticket.' },
  ]);
  return s;
}

/** ServerHello accepting the PSK, then CCS and one encrypted record (EncryptedExtensions + Finished, no certificate). */
export function tlsResumeServerHello(): Seg {
  const keyShare = pseudoRandom(23, 32);
  const exts = [0, 0x2b, 0, 2, 3, 4, 0, 0x33, 0, 36, 0, 0x1d, 0, 32, ...keyShare, 0, 0x29, 0, 2, 0, 0];
  const random = pseudoRandom(79, 32);
  const sessionId = pseudoRandom(98, 32);
  const body = [3, 3, ...random, 32, ...sessionId, 0x13, 0x01, 0, ...u16Len(exts)];
  const hs = [2, ...be24(body.length), ...body];
  const s = new Seg('tls', 'Transport Layer Security', 'Server Hello (PSK accepted), Change Cipher Spec, Application Data');
  s.u8(22, 'Content type', 'Handshake (22)');
  s.u16(0x0303, 'Record version', 'TLS 1.2 (0x0303)');
  s.u16(hs.length, 'Length', String(hs.length));
  s.u8(2, 'Handshake type', 'Server Hello (2)');
  s.raw(be24(body.length), 'Handshake length', String(body.length));
  s.u16(0x0303, 'Legacy version', 'TLS 1.2 (0x0303)');
  s.raw(random, 'Random', '32 random bytes');
  s.raw([32, ...sessionId], 'Session ID', 'echoes the client’s');
  s.u16(0x1301, 'Cipher suite', 'TLS_AES_128_GCM_SHA256 (0x1301)', 'Must match the cipher suite of the original session.');
  s.u8(0, 'Compression', 'null');
  const start = s.bytes.length;
  s.raw(u16Len(exts), 'Extensions', 'supported_versions, key_share, pre_shared_key');
  s.fields[s.fields.length - 1].children = lay(start + 2, [
    { name: 'supported_versions', value: 'TLS 1.3 (0x0304)', len: 6 },
    { name: 'key_share', value: 'x25519 public key (32 bytes)', len: 40 },
    { name: 'pre_shared_key', value: 'selected identity 0', len: 6, desc: 'The server decrypted the ticket and accepts it. No certificate will be sent: possession of the ticket already proves this is the same server and client as before.' },
  ]);
  s.raw([20, 3, 3, 0, 1, 1], 'Change Cipher Spec record', 'compatibility only, ignored by TLS 1.3');
  const enc = pseudoRandom(29, 63);
  s.raw([23, 3, 3, ...be16(enc.length), ...enc], 'Encrypted record', 'EncryptedExtensions (early_data accepted) + Finished, 63 bytes', 'Compare with a full handshake, where this record also carries the certificate chain, often 3 to 5 KB. Here it is 63 bytes.');
  return s;
}

/** One or more encrypted TLS records with a stated (hidden) meaning. */
export function tlsEncrypted(records: { n: number; seed: number; what: string; desc?: string }[], summary: string): Seg {
  const s = new Seg('tls', 'Transport Layer Security', summary);
  for (const r of records) {
    const enc = pseudoRandom(r.seed, r.n);
    s.raw([23, 3, 3, ...be16(r.n), ...enc], 'Encrypted record', `${r.n} bytes: ${r.what}`, r.desc ?? 'The outer type says Application Data (23) whatever is inside. The real type is the last byte of the decrypted content.');
  }
  return s;
}
