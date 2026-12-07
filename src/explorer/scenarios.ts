import { P, TLS, type Packet } from './packets';

export type NodeKind = 'laptop' | 'phone' | 'tv' | 'router' | 'isp' | 'cloud' | 'server' | 'dns' | 'ap' | 'mail' | 'vpn' | 'core' | 'switch';

export interface SceneNode {
  id: string;
  label: string;
  sub: string;
  kind: NodeKind;
  x: number; // viewBox is 1000 × 400
  y: number;
}

export interface Step {
  title: string;
  narration: string;
  /** One or more paths the packet travels at once (several = broadcast fan-out). */
  paths: string[][];
  packet: Packet;
  /** Seconds since capture start, for the packet list. */
  time: number;
  lesson?: string;
  /** Fraction of the path at which the packet is lost (shown with a red cross). */
  drop?: number;
  /** Where this capture was taken, if not the laptop's link. */
  capture?: string;
}

export type Category = 'Everyday' | 'Transport' | 'Network' | 'Security' | 'Routing';

export interface Scenario {
  id: string;
  category: Category;
  title: string;
  tagline: string;
  protocols: string[];
  nodes: SceneNode[];
  links: [string, string][];
  steps: Step[];
}

/* Shared hosts. Public addresses come from documentation ranges, except the well-known resolver 1.1.1.1. */
const LAPTOP = { name: 'Laptop', mac: '3c:22:fb:9a:10:4e', ip: '192.168.1.20' };
const ROUTER = { name: 'Router', mac: 'a4:91:b1:3e:00:01', ip: '192.168.1.1' };
const RESOLVER = '1.1.1.1';
const SERVER = '198.51.100.10';
const HOST = 'www.example.com';

const homeNodes: SceneNode[] = [
  { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20', kind: 'laptop', x: 90, y: 200 },
  { id: 'router', label: 'Home router', sub: '192.168.1.1 · NAT', kind: 'router', x: 300, y: 200 },
  { id: 'isp', label: 'ISP router', sub: '203.0.113.1', kind: 'isp', x: 500, y: 200 },
  { id: 'internet', label: 'Internet', sub: 'BGP-routed backbone', kind: 'cloud', x: 690, y: 200 },
  { id: 'dns', label: 'DNS resolver', sub: '1.1.1.1', kind: 'dns', x: 900, y: 90 },
  { id: 'server', label: 'Web server', sub: '198.51.100.10', kind: 'server', x: 900, y: 310 },
];
const homeLinks: [string, string][] = [
  ['laptop', 'router'],
  ['router', 'isp'],
  ['isp', 'internet'],
  ['internet', 'dns'],
  ['internet', 'server'],
];

const toServer = ['laptop', 'router', 'isp', 'internet', 'server'];
const fromServer = [...toServer].reverse();
const toDns = ['laptop', 'router', 'isp', 'internet', 'dns'];
const fromDns = [...toDns].reverse();

function webScenario(): Scenario {
  const c = 2847561203; // client ISN
  const s = 1029384756; // server ISN
  const sport = 51514;
  const up = { srcMac: LAPTOP.mac, dstMac: ROUTER.mac, src: LAPTOP.ip, dst: SERVER, sport, dport: 443 };
  const down = { srcMac: ROUTER.mac, dstMac: LAPTOP.mac, src: SERVER, dst: LAPTOP.ip, sport: 443, dport: sport, ttl: 52 };
  const ch = TLS.clientHello(HOST);
  const sh = TLS.serverHello();
  const req = TLS.appData(11, 120, 'HTTP request');
  const resp = TLS.appData(23, 480, 'web page');
  const chLen = ch.bytes.length;
  const shLen = sh.bytes.length;

  return {
    id: 'web',
    category: 'Everyday',
    title: 'Load a web page',
    tagline: 'ARP, DNS, the TCP handshake, TLS 1.3 and encrypted HTTP, packet by packet.',
    protocols: ['Ethernet', 'ARP', 'IPv4', 'UDP', 'DNS', 'TCP', 'TLS'],
    nodes: homeNodes,
    links: homeLinks,
    steps: [
      {
        title: 'ARP: who is the gateway?',
        narration: `You typed https://${HOST}. The laptop knows its gateway is 192.168.1.1 but not its MAC address, so it broadcasts an ARP request to every device on the LAN.`,
        paths: [['laptop', 'router']],
        packet: P.arpRequest(LAPTOP, ROUTER.ip),
        time: 0,
        lesson: 'arp',
      },
      {
        title: 'ARP reply',
        narration: 'Only the router owns 192.168.1.1, so only it answers, directly to the laptop. Both sides cache the mapping for later frames.',
        paths: [['router', 'laptop']],
        packet: P.arpReply(ROUTER, LAPTOP),
        time: 0.0012,
        lesson: 'arp',
      },
      {
        title: 'DNS query',
        narration: `Next the laptop needs the IP address for ${HOST}. It sends one UDP datagram to port 53 on its resolver. The frame goes to the router's MAC, but the IP packet is addressed to 1.1.1.1.`,
        paths: [toDns],
        packet: P.dnsQuery(LAPTOP, ROUTER.mac, RESOLVER, HOST, 0x6c3a, 61002),
        time: 0.0015,
        lesson: 'dns',
      },
      {
        title: 'DNS response',
        narration: `The resolver answers with an A record: ${HOST} is ${SERVER}, cacheable for 300 seconds. TTL in the IP header is lower now because routers decremented it on the way back.`,
        paths: [fromDns],
        packet: P.dnsResponse(LAPTOP, ROUTER.mac, RESOLVER, HOST, SERVER, 0x6c3a, 61002),
        time: 0.0189,
        lesson: 'dns',
      },
      {
        title: 'TCP SYN',
        narration: `The browser opens a TCP connection to port 443. The SYN carries a random initial sequence number (${c}) and options: MSS 1460, SACK and window scaling.`,
        paths: [toServer],
        packet: P.tcp({ ...up, seq: c, ack: 0, flags: ['SYN'], mss: 1460 }),
        time: 0.0193,
        lesson: 'tcp',
      },
      {
        title: 'TCP SYN-ACK',
        narration: `The server picks its own sequence number (${s}) and acknowledges the client's SYN with ack = ${c + 1}. The SYN consumed one sequence number.`,
        paths: [fromServer],
        packet: P.tcp({ ...down, seq: s, ack: c + 1, flags: ['SYN', 'ACK'], mss: 1460, window: 65535 }),
        time: 0.0412,
        lesson: 'tcp',
      },
      {
        title: 'TCP ACK',
        narration: 'The client acknowledges the server\'s SYN. Three segments, one round trip, and the connection is ESTABLISHED on both sides.',
        paths: [toServer],
        packet: P.tcp({ ...up, seq: c + 1, ack: s + 1, flags: ['ACK'], window: 502 }),
        time: 0.0413,
        lesson: 'tcp',
      },
      {
        title: 'TLS Client Hello',
        narration: 'TLS starts immediately. The Client Hello offers cipher suites, says which site it wants (SNI, still visible to the network), and already includes the client\'s key share.',
        paths: [toServer],
        packet: P.tcp({ ...up, seq: c + 1, ack: s + 1, flags: ['PSH', 'ACK'], window: 502 }, ch),
        time: 0.0415,
        lesson: 'http-tls',
      },
      {
        title: 'TLS Server Hello',
        narration: 'The server picks TLS_AES_128_GCM_SHA256 and sends its own key share. Both sides can now derive the same keys, so the certificate and everything after it arrive encrypted.',
        paths: [fromServer],
        packet: P.tcp({ ...down, seq: s + 1, ack: c + 1 + chLen, flags: ['PSH', 'ACK'], window: 501 }, sh),
        time: 0.0641,
        lesson: 'http-tls',
      },
      {
        title: 'Encrypted HTTP request',
        narration: 'The client verifies the certificate, sends its Finished message and the HTTP GET request in the same flight. On the wire it is just TLS Application Data: the path and headers are invisible.',
        paths: [toServer],
        packet: P.tcp({ ...up, seq: c + 1 + chLen, ack: s + 1 + shLen, flags: ['PSH', 'ACK'], window: 501 }, req),
        time: 0.0652,
        lesson: 'http-tls',
      },
      {
        title: 'Encrypted HTTP response',
        narration: 'The page comes back, again as opaque encrypted records. TCP numbers every byte so anything lost is retransmitted, and congestion control ramps the rate up through slow start.',
        paths: [fromServer],
        packet: P.tcp({ ...down, seq: s + 1 + shLen, ack: c + 1 + chLen + req.bytes.length, flags: ['PSH', 'ACK'], window: 501 }, resp),
        time: 0.0898,
        lesson: 'tcp-control',
      },
    ],
  };
}

function dhcpScenario(): Scenario {
  const o = { clientMac: LAPTOP.mac, serverMac: ROUTER.mac, server: ROUTER.ip, offered: LAPTOP.ip, router: ROUTER.ip, dns: ROUTER.ip, xid: 0x3903f326 };
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: 'no IP address yet', kind: 'laptop', x: 130, y: 200 },
    { id: 'router', label: 'Home router', sub: 'DHCP server 192.168.1.1', kind: 'router', x: 520, y: 200 },
    { id: 'phone', label: 'Phone', sub: '192.168.1.31', kind: 'phone', x: 860, y: 90 },
    { id: 'tv', label: 'Smart TV', sub: '192.168.1.44', kind: 'tv', x: 860, y: 310 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'phone'], ['router', 'tv']];
  const fromLaptop = [['laptop', 'router'], ['laptop', 'router', 'phone'], ['laptop', 'router', 'tv']];
  const fromRouter = [['router', 'laptop'], ['router', 'phone'], ['router', 'tv']];
  return {
    id: 'dhcp',
    category: 'Everyday',
    title: 'Join a network',
    tagline: 'DHCP Discover, Offer, Request and Acknowledge: how a device gets its address.',
    protocols: ['Ethernet', 'IPv4', 'UDP', 'DHCP'],
    nodes,
    links,
    steps: [
      {
        title: 'DHCP Discover',
        narration: 'The laptop just joined the Wi-Fi and has no address. It broadcasts from 0.0.0.0 to 255.255.255.255 (and MAC ff:ff:ff:ff:ff:ff), so every device receives it. Only DHCP servers care.',
        paths: fromLaptop,
        packet: P.dhcp('discover', o),
        time: 0,
        lesson: 'dhcp',
      },
      {
        title: 'DHCP Offer',
        narration: 'The router offers 192.168.1.20 with a one-day lease, subnet mask, default gateway and DNS server. It is broadcast because the laptop set the broadcast flag in its Discover: without an address yet, it may not accept unicast IP.',
        paths: fromRouter,
        packet: P.dhcp('offer', o),
        time: 0.0021,
        lesson: 'dhcp',
      },
      {
        title: 'DHCP Request',
        narration: 'The laptop formally requests 192.168.1.20 from server 192.168.1.1. Broadcasting the request also tells any other DHCP servers that their offers were declined.',
        paths: fromLaptop,
        packet: P.dhcp('request', o),
        time: 0.0034,
        lesson: 'dhcp',
      },
      {
        title: 'DHCP Acknowledge',
        narration: 'The router confirms. The laptop configures 192.168.1.20/24 with gateway 192.168.1.1 and is online. It will try to renew at half the lease time, 12 hours.',
        paths: fromRouter,
        packet: P.dhcp('ack', o),
        time: 0.0049,
        lesson: 'dhcp',
      },
    ],
  };
}

function traceScenario(): Scenario {
  const target = RESOLVER;
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20', kind: 'laptop', x: 90, y: 200 },
    { id: 'router', label: 'Home router', sub: 'hop 1 · 192.168.1.1', kind: 'router', x: 300, y: 200 },
    { id: 'isp', label: 'ISP router', sub: 'hop 2 · 203.0.113.1', kind: 'isp', x: 500, y: 200 },
    { id: 'internet', label: 'Backbone router', sub: 'hop 3 · 198.51.100.1', kind: 'cloud', x: 700, y: 200 },
    { id: 'dns', label: 'Destination', sub: 'hop 4 · 1.1.1.1', kind: 'dns', x: 900, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'isp'], ['isp', 'internet'], ['internet', 'dns']];
  const up = { srcMac: LAPTOP.mac, dstMac: ROUTER.mac, src: LAPTOP.ip, dst: target };
  const down = { srcMac: ROUTER.mac, dstMac: LAPTOP.mac, to: LAPTOP.ip, probeDst: target };
  const full = ['laptop', 'router', 'isp', 'internet', 'dns'];
  return {
    id: 'traceroute',
    category: 'Network',
    title: 'Ping and traceroute',
    tagline: 'ICMP echo, and how TTL expiry reveals every router on the path.',
    protocols: ['IPv4', 'ICMP'],
    nodes,
    links,
    steps: [
      {
        title: 'Ping: echo request',
        narration: 'ping sends an ICMP Echo Request with TTL 64. It travels the whole path; each router decrements TTL but it never reaches 0.',
        paths: [full],
        packet: P.ping({ ...up, ttl: 64, seq: 1 }),
        time: 0,
        lesson: 'nat-icmp',
      },
      {
        title: 'Ping: echo reply',
        narration: 'The destination echoes the data back. It started at TTL 64 and crossed 3 routers, so it arrives with TTL 61. The round-trip time is what ping prints.',
        paths: [[...full].reverse()],
        packet: P.ping({ srcMac: ROUTER.mac, dstMac: LAPTOP.mac, src: target, dst: LAPTOP.ip, ttl: 61, seq: 1, reply: true }),
        time: 0.0142,
        lesson: 'nat-icmp',
      },
      {
        title: 'Traceroute probe, TTL 1',
        narration: 'Now traceroute, using ICMP Echo probes like Windows tracert does (Linux traceroute sends UDP probes by default, but TTL expiry works the same way). The first probe has TTL 1, so the very first router decrements it to 0 and must drop it.',
        paths: [['laptop', 'router']],
        packet: P.ping({ ...up, ttl: 1, seq: 2 }),
        time: 1.002,
        lesson: 'nat-icmp',
      },
      {
        title: 'Hop 1 replies: Time Exceeded',
        narration: 'The home router sends back ICMP Time Exceeded from its own address, 192.168.1.1. It quotes the start of the dropped probe so the sender can match it. That is hop 1.',
        paths: [['router', 'laptop']],
        packet: P.timeExceeded({ ...down, router: ROUTER.ip, ttl: 64, probeTtl: 1, seq: 2 }),
        time: 1.0031,
        lesson: 'nat-icmp',
      },
      {
        title: 'Probe TTL 2',
        narration: 'TTL 2 survives the home router (2 → 1) and expires at the ISP router.',
        paths: [['laptop', 'router', 'isp']],
        packet: P.ping({ ...up, ttl: 2, seq: 3 }),
        time: 2.004,
        lesson: 'nat-icmp',
      },
      {
        title: 'Hop 2 replies',
        narration: 'The ISP router (203.0.113.1) reports Time Exceeded. Routers often start their own TTL at 255, so this arrives with 254 after one more hop.',
        paths: [['isp', 'router', 'laptop']],
        packet: P.timeExceeded({ ...down, router: '203.0.113.1', ttl: 254, probeTtl: 2, seq: 3 }),
        time: 2.0118,
        lesson: 'nat-icmp',
      },
      {
        title: 'Probe TTL 3',
        narration: 'TTL 3 expires at the backbone router.',
        paths: [['laptop', 'router', 'isp', 'internet']],
        packet: P.ping({ ...up, ttl: 3, seq: 4 }),
        time: 3.005,
        lesson: 'nat-icmp',
      },
      {
        title: 'Hop 3 replies',
        narration: 'Hop 3 is 198.51.100.1. If a router is configured not to answer, traceroute prints * * * for that hop, which does not mean the path is broken.',
        paths: [['internet', 'isp', 'router', 'laptop']],
        packet: P.timeExceeded({ ...down, router: '198.51.100.1', ttl: 253, probeTtl: 3, seq: 4 }),
        time: 3.0134,
        lesson: 'nat-icmp',
      },
      {
        title: 'Probe TTL 4 reaches the destination',
        narration: 'TTL 4 is enough to arrive. The destination answers with a normal Echo Reply instead of Time Exceeded, and traceroute knows it is done: 4 hops.',
        paths: [full],
        packet: P.ping({ ...up, ttl: 4, seq: 5 }),
        time: 4.006,
        lesson: 'nat-icmp',
      },
      {
        title: 'Final echo reply',
        narration: 'Hop 4: 1.1.1.1. Every line of traceroute output came from deliberately killing a packet one hop further each time.',
        paths: [[...full].reverse()],
        packet: P.ping({ srcMac: ROUTER.mac, dstMac: LAPTOP.mac, src: target, dst: LAPTOP.ip, ttl: 61, seq: 5, reply: true }),
        time: 4.0201,
        lesson: 'nat-icmp',
      },
    ],
  };
}

import { MORE_SCENARIOS } from './scenarios2';
import { WEB_SCENARIOS } from './scenarios3';
import { ADVANCED_SCENARIOS } from './advanced/scenarios';
import { SERVICE_SCENARIOS } from './services/scenarios';

export const SCENARIOS: Scenario[] = [webScenario(), dhcpScenario(), traceScenario(), ...MORE_SCENARIOS, ...WEB_SCENARIOS, ...ADVANCED_SCENARIOS, ...SERVICE_SCENARIOS];
export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
