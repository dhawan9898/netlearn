import type { Scenario, SceneNode } from './scenarios';
import { P, pseudoRandom } from './packets';
import { h2Packet, tlsEncrypted, tlsResumeClientHello, tlsResumeServerHello, type H2Frame, type Hpack } from './packets3';

const LAPTOP_MAC = '3c:22:fb:9a:10:4e';
const ROUTER_MAC = 'a4:91:b1:3e:00:01';
const HOST = 'www.example.com';

const webNodes = (serverSub: string): SceneNode[] => [
  { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20', kind: 'laptop', x: 110, y: 200 },
  { id: 'router', label: 'Home router', sub: 'NAT', kind: 'router', x: 360, y: 200 },
  { id: 'internet', label: 'Internet', sub: '', kind: 'cloud', x: 620, y: 200 },
  { id: 'server', label: 'Web server', sub: serverSub, kind: 'server', x: 890, y: 200 },
];
const webLinks: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'server']];
const toServer = ['laptop', 'router', 'internet', 'server'];
const fromServer = [...toServer].reverse();

/** Builds a TCP conversation where each side's sequence number advances by what it sent. */
function conversation<T>(build: (dir: 'up' | 'down', seq: number, ack: number, payload: T) => { packet: ReturnType<typeof P.tcp>; len: number }, cIsn: number, sIsn: number) {
  let c = cIsn + 1;
  let s = sIsn + 1;
  return {
    up(p: T) {
      const r = build('up', c, s, p);
      c += r.len;
      return r.packet;
    },
    down(p: T) {
      const r = build('down', s, c, p);
      s += r.len;
      return r.packet;
    },
  };
}

/* ---------- HTTP/2 ---------- */

const HTML = '<!doctype html>\n<html><head><link rel="stylesheet" href="/style.css"></head>\n<body><h1>Hello over HTTP/2</h1><p>Two responses shared one TCP connection.</p></body></html>\n';
const CSS = 'body { font-family: system-ui; margin: 2rem; }\nh1 { color: #2563eb; }\n';

function http2Scenario(): Scenario {
  const SERVER = '198.51.100.10';
  const sport = 51720;
  const conv = conversation<{ frames: H2Frame[]; preface?: boolean }>(
    (dir, seq, ack, { frames, preface }) => {
      const l =
        dir === 'up'
          ? { srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: SERVER, sport, dport: 80, window: 502 }
          : { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: SERVER, dst: '192.168.1.20', sport: 80, dport: sport, window: 509, ttl: 52 };
      const packet = h2Packet({ ...l, seq, ack, flags: ['PSH', 'ACK'] }, frames, preface);
      return { packet, len: packet.layers[packet.layers.length - 1].length };
    },
    1856203311,
    3011457709,
  );

  const reqRoot: Hpack[] = [
    { kind: 'indexed', index: 2, header: ':method: GET' },
    { kind: 'indexed', index: 6, header: ':scheme: http' },
    { kind: 'indexed', index: 4, header: ':path: /' },
    { kind: 'literal-indexed', nameIndex: 1, name: ':authority', value: HOST },
  ];
  // The second request reuses ':authority' from the dynamic table (index 62) in a single byte.
  const reqCss: Hpack[] = [
    { kind: 'indexed', index: 2, header: ':method: GET' },
    { kind: 'indexed', index: 6, header: ':scheme: http' },
    { kind: 'indexed', index: 62, header: `:authority: ${HOST}`, dynamic: true },
    { kind: 'literal-indexed', nameIndex: 4, name: ':path', value: '/style.css' },
  ];

  return {
    id: 'http2',
    category: 'Everyday',
    title: 'HTTP/2 multiplexing',
    tagline: 'Binary frames, HPACK header compression and two requests interleaved on one TCP connection.',
    protocols: ['TCP', 'HTTP/2'],
    nodes: webNodes(`${SERVER} · port 80`),
    links: webLinks,
    steps: [
      {
        title: 'Connection preface and SETTINGS',
        narration: 'After the TCP handshake (not shown) the client sends the fixed HTTP/2 preface, then a SETTINGS frame with its limits and a WINDOW_UPDATE that opens the connection’s flow-control window. Browsers only speak HTTP/2 inside TLS (negotiated with ALPN "h2"); this capture uses cleartext HTTP/2 so you can read every frame. Inside TLS the frames are identical.',
        paths: [toServer],
        packet: conv.up({
          preface: true,
          frames: [
            { type: 'SETTINGS', stream: 0, settings: [[1, 65536], [2, 0], [4, 6291456], [6, 262144]] },
            { type: 'WINDOW_UPDATE', stream: 0, increment: 15663105 },
          ],
        }),
        time: 0,
        lesson: 'http-tls',
      },
      {
        title: 'Server SETTINGS',
        narration: 'The server sends its own SETTINGS (up to 100 parallel streams) and acknowledges the client’s. All of this is binary framing: every frame starts with a 9-byte header giving its length, type, flags and stream number.',
        paths: [fromServer],
        packet: conv.down({
          frames: [
            { type: 'SETTINGS', stream: 0, settings: [[3, 100], [4, 65535], [5, 16384]] },
            { type: 'SETTINGS', stream: 0, flags: ['ACK'] },
          ],
        }),
        time: 0.0214,
        lesson: 'http-tls',
      },
      {
        title: 'GET / on stream 1',
        narration: 'The client acknowledges the server’s settings and sends the first request as a HEADERS frame on stream 1. There is no "GET / HTTP/1.1" text line: the method, scheme and path are pseudo-headers, three of them encoded as a single byte each from HPACK’s static table.',
        paths: [toServer],
        packet: conv.up({ frames: [{ type: 'SETTINGS', stream: 0, flags: ['ACK'] }, { type: 'HEADERS', stream: 1, flags: ['END_STREAM', 'END_HEADERS'], headers: reqRoot }] }),
        time: 0.0216,
        lesson: 'http-tls',
      },
      {
        title: 'GET /style.css on stream 3, without waiting',
        narration: 'The browser does not wait for the first response. It opens stream 3 right away. The :authority header now costs one byte (index 62) because both sides remembered it in their HPACK dynamic tables. HTTP/1.1 would need a second TCP connection to do this.',
        paths: [toServer],
        packet: conv.up({ frames: [{ type: 'HEADERS', stream: 3, flags: ['END_STREAM', 'END_HEADERS'], headers: reqCss }] }),
        time: 0.0221,
        lesson: 'http-tls',
      },
      {
        title: 'Stream 3 answered first',
        narration: 'The stylesheet was ready first, so the server sends it first: HEADERS (status 200) and DATA on stream 3, with END_STREAM. Responses do not have to come back in request order, which removes HTTP/1.1’s application-level head-of-line blocking.',
        paths: [fromServer],
        packet: conv.down({
          frames: [
            { type: 'HEADERS', stream: 3, flags: ['END_HEADERS'], headers: [{ kind: 'indexed', index: 8, header: ':status: 200' }, { kind: 'literal-indexed', nameIndex: 31, name: 'content-type', value: 'text/css' }] },
            { type: 'DATA', stream: 3, flags: ['END_STREAM'], data: CSS },
          ],
        }),
        time: 0.0432,
        lesson: 'http-tls',
      },
      {
        title: 'Stream 1 response',
        narration: 'Now the page itself on stream 1. Both responses shared one TCP connection, one congestion window and (with TLS) one handshake. One limit remains: if a TCP segment is lost, every stream waits for it. HTTP/3 over QUIC removes that last kind of head-of-line blocking.',
        paths: [fromServer],
        packet: conv.down({
          frames: [
            { type: 'HEADERS', stream: 1, flags: ['END_HEADERS'], headers: [{ kind: 'indexed', index: 8, header: ':status: 200' }, { kind: 'literal-indexed', nameIndex: 31, name: 'content-type', value: 'text/html; charset=utf-8' }] },
            { type: 'DATA', stream: 1, flags: ['END_STREAM'], data: HTML },
          ],
        }),
        time: 0.0447,
        lesson: 'http-tls',
      },
    ],
  };
}

/* ---------- TLS 1.3 resumption ---------- */

function resumeScenario(): Scenario {
  const SERVER = '198.51.100.10';
  const ticket = pseudoRandom(201, 192);
  const ageAdd = 0x5a3c91e7;
  const sport = 51900;
  const conv = conversation<ReturnType<typeof tlsEncrypted>>(
    (dir, seq, ack, app) => {
      const l =
        dir === 'up'
          ? { srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: SERVER, sport, dport: 443, window: 502 }
          : { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: SERVER, dst: '192.168.1.20', sport: 443, dport: sport, window: 509, ttl: 52 };
      return { packet: P.tcp({ ...l, seq, ack, flags: ['PSH', 'ACK'] }, app), len: app.bytes.length };
    },
    921004417,
    3388120601,
  );
  // First visit: the ticket arrives on an earlier connection (different client port).
  const firstVisit = P.tcp(
    { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: SERVER, dst: '192.168.1.20', sport: 443, dport: 51514, seq: 1029388012, ack: 2847561845, flags: ['PSH', 'ACK'], window: 509, ttl: 52 },
    tlsEncrypted([{ n: 242, seed: 211, what: 'NewSessionTicket', desc: 'Lifetime 7 days, ticket_age_add, a nonce, the 192-byte ticket and an early_data extension allowing up to 16 KB of 0-RTT data next time. Sent encrypted, so only the client sees it.' }], 'Application Data (NewSessionTicket)'),
  );

  return {
    id: 'tls-resume',
    category: 'Security',
    title: 'TLS session resumption and 0-RTT',
    tagline: 'Come back to a site: a session ticket skips the certificate, and 0-RTT sends the request in the very first flight.',
    protocols: ['TCP', 'TLS'],
    nodes: webNodes(`${SERVER} · ${HOST}`),
    links: webLinks,
    steps: [
      {
        title: 'First visit: a session ticket arrives',
        narration: 'Right after a normal full handshake (like the "Load a web page" scenario), the server sends a NewSessionTicket inside an encrypted record. The ticket is the session state, encrypted with a key only the server knows. The browser stores it with the resumption secret.',
        paths: [fromServer],
        packet: firstVisit,
        time: 0,
        lesson: 'http-tls',
      },
      {
        title: 'An hour later: Client Hello with the ticket',
        narration: 'You come back. After the TCP handshake (not shown) the Client Hello carries the ticket in a pre_shared_key extension, a binder proving the client owns it, a fresh key share, and an early_data extension: "application data follows immediately".',
        paths: [toServer],
        packet: conv.up(tlsResumeClientHello(HOST, ticket, 3600000, ageAdd)),
        time: 3600.0,
        lesson: 'http-tls',
      },
      {
        title: '0-RTT: the request leaves immediately',
        narration: 'In the same flight, before any reply, the client sends the HTTP request encrypted with keys derived from the ticket. That is zero round trips of handshake delay. The catch: an attacker can replay this record, so browsers only send safe, idempotent requests like GET as early data.',
        paths: [toServer],
        packet: conv.up(tlsEncrypted([{ n: 98, seed: 221, what: 'early data: GET / (HTTP/2 HEADERS)', desc: 'Encrypted with the client_early_traffic_secret, derived from the resumption secret. It has no forward secrecy, unlike everything after the key exchange.' }], 'Application Data (0-RTT early data)')),
        time: 3600.0001,
        lesson: 'http-tls',
      },
      {
        title: 'Server Hello: PSK accepted, no certificate',
        narration: 'The server decrypts the ticket, checks the binder and accepts: selected identity 0. The encrypted part is just EncryptedExtensions (early data accepted) and Finished: 63 bytes instead of several kilobytes, because no certificate chain or signature is needed.',
        paths: [fromServer],
        packet: conv.down(tlsResumeServerHello()),
        time: 3600.0213,
        lesson: 'http-tls',
      },
      {
        title: 'The response is already on its way',
        narration: 'Because the server accepted the early data, it answers the GET right behind its handshake flight. The page arrives one round trip after the browser started, compared with two for a full TLS 1.3 handshake over TCP.',
        paths: [fromServer],
        packet: conv.down(tlsEncrypted([{ n: 512, seed: 231, what: 'HTTP response', desc: 'Sent before the client’s Finished arrives (0.5-RTT data).' }], 'Application Data (HTTP response)')),
        time: 3600.0214,
        lesson: 'http-tls',
      },
      {
        title: 'EndOfEarlyData and Finished',
        narration: 'The client closes the early data phase and sends its Finished, each in its own encrypted record. From here the connection uses fully forward-secret keys from the fresh key exchange. The server will usually hand out a new ticket, since each ticket should be used only once.',
        paths: [toServer],
        packet: conv.up(
          tlsEncrypted(
            [
              { n: 21, seed: 241, what: 'EndOfEarlyData', desc: 'Encrypted with the early traffic key: "no more 0-RTT data".' },
              { n: 53, seed: 242, what: 'Finished', desc: 'An HMAC over the whole handshake, encrypted with the handshake key.' },
            ],
            'Application Data (EndOfEarlyData, Finished)',
          ),
        ),
        time: 3600.0427,
        lesson: 'http-tls',
      },
    ],
  };
}

export const WEB_SCENARIOS: Scenario[] = [http2Scenario(), resumeScenario()];
