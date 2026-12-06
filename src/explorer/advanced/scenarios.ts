// Scenarios for spanning tree + VLANs, a full OSPF adjacency, IPsec, DNSSEC with DoH, and WPA3.
import { P } from '../packets';
import type { Scenario, SceneNode } from '../scenarios';
import { configBpdu, tagged, tcnBpdu, type Bridge } from './l2';
import { dbd, lsack, lsr, lsu, routerLsa, type Lsa } from './ospf';
import { espPacket, ikePacket } from './ipsec';
import { DNS_TYPE, COM_TAG, KSK, KSK_TAG, ZONE, ZSK, ZSK_TAG, dnsUdp, dohPacket, rr } from './dnssec';
import { wpa3Frame } from './wpa3';

/* ---------------- VLANs and spanning tree ---------------- */

function stpScenario(): Scenario {
  const sw1: Bridge = { priority: 4096, mac: '00:1a:2b:00:01:00' };
  const sw2: Bridge = { priority: 32768, mac: '00:1a:2b:00:02:00' };
  const A = { name: 'PC A', mac: '3c:22:fb:0a:00:0a', ip: '10.10.0.11' };
  const C = { name: 'PC C', mac: '3c:22:fb:0c:00:0c', ip: '10.10.0.13' };
  const nodes: SceneNode[] = [
    { id: 'sw1', label: 'SW1 · root bridge', sub: 'priority 4096', kind: 'switch', x: 500, y: 70 },
    { id: 'sw2', label: 'SW2', sub: 'priority 32768', kind: 'switch', x: 300, y: 195 },
    { id: 'sw3', label: 'SW3', sub: 'priority 32768', kind: 'switch', x: 700, y: 195 },
    { id: 'a', label: 'PC A', sub: 'VLAN 10 · 10.10.0.11', kind: 'laptop', x: 150, y: 300 },
    { id: 'b', label: 'PC B', sub: 'VLAN 20 · 10.20.0.12', kind: 'laptop', x: 420, y: 305 },
    { id: 'c', label: 'PC C', sub: 'VLAN 10 · 10.10.0.13', kind: 'laptop', x: 850, y: 300 },
  ];
  const links: [string, string][] = [['sw1', 'sw2'], ['sw1', 'sw3'], ['sw2', 'sw3'], ['sw2', 'a'], ['sw2', 'b'], ['sw3', 'c']];
  const arpReq = P.arpRequest(A, C.ip);
  const arpRep = P.arpReply(C, A);
  return {
    id: 'stp-vlan',
    category: 'Network',
    title: 'VLANs and spanning tree',
    tagline: 'Root bridge election, a blocked port, 802.1Q tags on a trunk, and a topology change.',
    protocols: ['Ethernet', 'STP', 'VLAN', 'ARP'],
    nodes,
    links,
    steps: [
      {
        title: 'Root bridge sends BPDUs',
        narration: 'Three switches are wired in a triangle, which is a loop. Broadcasts would circle forever, so they run spanning tree. SW1 has the lowest bridge priority (4096), so it is the root. Every 2 seconds it sends a configuration BPDU out of every port: "I am the root, and my cost to the root is 0."',
        paths: [['sw1', 'sw2'], ['sw1', 'sw3']],
        packet: configBpdu({ srcMac: '00:1a:2b:00:01:01', root: sw1, cost: 0, bridge: sw1, port: 0x8001 }),
        time: 0,
        lesson: 'switching',
      },
      {
        title: 'SW2 relays the root’s BPDU',
        narration: 'SW2 reached the root over a 1 Gbit/s link (cost 4), so it relays the BPDU towards SW3 with root path cost 4. SW3 also has cost 4 via SW1 directly. To break the tie it compares bridge IDs: SW2’s MAC is lower, so SW2’s port is the designated one on this link, and SW3 blocks its port towards SW2. The loop is gone.',
        paths: [['sw2', 'sw3']],
        packet: configBpdu({ srcMac: '00:1a:2b:00:02:03', root: sw1, cost: 4, bridge: sw2, port: 0x8003, age: 1 }),
        time: 0.0004,
        lesson: 'switching',
      },
      {
        title: 'PC A broadcasts an ARP request',
        narration: 'PC A, on an access port in VLAN 10, asks for 10.10.0.13. Access ports send and receive ordinary untagged frames: the PC has no idea VLANs exist.',
        paths: [['a', 'sw2']],
        packet: arpReq,
        time: 5.1201,
        lesson: 'switching',
      },
      {
        title: 'Tagged on the trunk',
        narration: 'SW2 floods the broadcast only to ports in VLAN 10, so PC B in VLAN 20 never sees it. Towards SW1 it uses a trunk port, which inserts a 4-byte 802.1Q tag saying "VLAN 10". The frame goes round via SW1 because the direct SW2–SW3 link is blocked.',
        paths: [['sw2', 'sw1', 'sw3']],
        packet: tagged(arpReq, 10),
        time: 5.1202,
        lesson: 'switching',
      },
      {
        title: 'Untagged again at the edge',
        narration: 'SW3 reads the tag, strips it, and delivers the frame to its VLAN 10 access port. PC C receives exactly the frame PC A sent.',
        paths: [['sw3', 'c']],
        packet: arpReq,
        time: 5.1203,
        lesson: 'switching',
      },
      {
        title: 'The reply crosses the trunk',
        narration: 'PC C answers with a unicast ARP reply. The switches learned PC A’s MAC from the request, so the reply goes straight back along the tree, tagged with VLAN 10 on the trunks.',
        paths: [['c', 'sw3', 'sw1', 'sw2', 'a']],
        packet: tagged(arpRep, 10),
        time: 5.1209,
        lesson: 'switching',
      },
      {
        title: 'Link fails: topology change',
        narration: 'The SW1–SW3 cable is cut. SW3’s root port goes down, so it notices at once and makes its blocked port towards SW2 the new root port. With classic 802.1D that port must still pass through Listening (15 s) and Learning (15 s) before Forwarding, 30 seconds of outage. If the failure were further away, SW3 would first wait out max age (20 s) for the old BPDUs to expire, 50 seconds in total. Those delays are why Rapid STP (802.1w) exists: it converges in about a second. SW3 then sends a Topology Change Notification towards the root.',
        paths: [['sw3', 'sw2', 'sw1']],
        packet: tcnBpdu('00:1a:2b:00:03:02'),
        time: 55.3,
        lesson: 'switching',
      },
      {
        title: 'Root announces the change',
        narration: 'SW1 acknowledges and sets the Topology Change flag in its BPDUs for a while. Every switch then ages out its MAC table in 15 seconds instead of 5 minutes, so frames for PC C stop being sent towards the dead link.',
        paths: [['sw1', 'sw2', 'sw3']],
        packet: configBpdu({ srcMac: '00:1a:2b:00:01:01', root: sw1, cost: 0, bridge: sw1, port: 0x8001, tc: true, tca: true }),
        time: 55.31,
        lesson: 'switching',
      },
    ],
  };
}

/* ---------------- OSPF adjacency ---------------- */

function ospfScenario(): Scenario {
  const r1 = { mac: '00:00:5e:00:53:01', ip: '10.0.12.1', routerId: '10.255.0.1' };
  const r2 = { mac: '00:00:5e:00:53:02', ip: '10.0.12.2', routerId: '10.255.0.2' };
  const allSpf = { mac: '01:00:5e:00:00:05', ip: '224.0.0.5' };
  const l1: Lsa = {
    age: 34,
    advRouter: r1.routerId,
    seq: 0x80000003,
    links: [
      { type: 1, id: r2.routerId, data: r1.ip, metric: 10 },
      { type: 3, id: '10.0.12.0', data: '255.255.255.252', metric: 10 },
      { type: 3, id: '10.1.0.0', data: '255.255.255.0', metric: 1 },
    ],
  };
  const l2: Lsa = {
    age: 12,
    advRouter: r2.routerId,
    seq: 0x80000002,
    links: [
      { type: 1, id: r1.routerId, data: r2.ip, metric: 10 },
      { type: 3, id: '10.0.12.0', data: '255.255.255.252', metric: 10 },
      { type: 3, id: '10.2.0.0', data: '255.255.255.0', metric: 1 },
    ],
  };
  const lsa1 = { l: l1, lsa: routerLsa(l1) };
  const lsa2 = { l: l2, lsa: routerLsa(l2) };
  const lsa2Flooded = { l: { ...l2, age: 13 }, lsa: routerLsa({ ...l2, age: 13 }) };
  const nodes: SceneNode[] = [
    { id: 'lan1', label: 'LAN 1', sub: '10.1.0.0/24', kind: 'cloud', x: 110, y: 200 },
    { id: 'r1', label: 'R1', sub: 'router ID 10.255.0.1 · 10.0.12.1', kind: 'router', x: 370, y: 200 },
    { id: 'r2', label: 'R2', sub: 'router ID 10.255.0.2 · 10.0.12.2', kind: 'router', x: 630, y: 200 },
    { id: 'lan2', label: 'LAN 2', sub: '10.2.0.0/24', kind: 'cloud', x: 890, y: 200 },
  ];
  const links: [string, string][] = [['lan1', 'r1'], ['r1', 'r2'], ['r2', 'lan2']];
  const to1 = [['r2', 'r1']];
  const to2 = [['r1', 'r2']];
  return {
    id: 'ospf-adjacency',
    category: 'Routing',
    title: 'OSPF: building an adjacency',
    tagline: 'Hello, master/slave election, database exchange and flooding of real Router-LSAs.',
    protocols: ['IPv4', 'OSPF'],
    nodes,
    links,
    steps: [
      {
        title: 'DBD: both claim to be master',
        narration: 'Hellos have already brought R1 and R2 to the 2-Way state, and on this link they decide to become fully adjacent. They enter ExStart and each sends an empty Database Description packet with the Init, More and Master bits set and a random sequence number.',
        paths: to2,
        packet: dbd(r1, r2, { init: true, more: true, master: true, seq: 8017 }),
        time: 0,
        lesson: 'routing-protocols',
      },
      {
        title: 'DBD: the higher router ID wins',
        narration: 'R2’s router ID (10.255.0.2) is higher, so R2 is the master and its sequence number, 4321, is the one both will use. When R1 sees this it accepts the slave role.',
        paths: to1,
        packet: dbd(r2, r1, { init: true, more: true, master: true, seq: 4321 }),
        time: 0.0012,
        lesson: 'routing-protocols',
      },
      {
        title: 'DBD: R1 lists what it knows',
        narration: 'Now in Exchange state. As the slave, R1 echoes the master’s sequence number and describes its link-state database: just the header of each LSA it holds, here its own Router-LSA.',
        paths: to2,
        packet: dbd(r1, r2, { seq: 4321, lsas: [lsa1] }),
        time: 0.0025,
        lesson: 'routing-protocols',
      },
      {
        title: 'DBD: R2 lists what it knows',
        narration: 'R2 increments the sequence number and sends its own summary. Each router compares the headers with its database (by sequence number, then checksum, then age) to see which LSAs it is missing.',
        paths: to1,
        packet: dbd(r2, r1, { master: true, seq: 4322, lsas: [lsa2] }),
        time: 0.0031,
        lesson: 'routing-protocols',
      },
      {
        title: 'LS Request',
        narration: 'R1 has never seen R2’s Router-LSA, so it enters Loading and asks for it. (R2 asks for R1’s at the same time; that half is not shown.)',
        paths: to2,
        packet: lsr(r1, r2, r2.routerId),
        time: 0.0044,
        lesson: 'routing-protocols',
      },
      {
        title: 'LS Update carries the LSA',
        narration: 'R2 sends its full Router-LSA: a point-to-point link to R1, the 10.0.12.0/30 transit network and its LAN 10.2.0.0/24, each with a cost. Note the age went up by one second in transit and the Fletcher checksum, which skips the age, stayed the same.',
        paths: to1,
        packet: lsu(r2, r1, [lsa2Flooded]),
        time: 0.0051,
        lesson: 'routing-protocols',
      },
      {
        title: 'LS Acknowledge: Full',
        narration: 'R1 acknowledges the LSA (flooding is reliable: unacknowledged LSAs are resent every 5 seconds). With nothing left to request the neighbour is Full. R1 runs Dijkstra over both LSAs and installs 10.2.0.0/24 via 10.0.12.2 with cost 11 (10 for the link plus 1 for R2’s LAN).',
        paths: to2,
        packet: lsack(r1, allSpf, [lsa2Flooded]),
        time: 0.0063,
        lesson: 'routing-protocols',
      },
    ],
  };
}

/* ---------------- IPsec ---------------- */

function ipsecScenario(): Scenario {
  const gwA = { mac: '02:42:cb:00:71:0a', ip: '203.0.113.10' };
  const gwB = { mac: '02:42:c6:33:64:01', ip: '198.51.100.1' };
  const isp = { mac: '00:00:5e:00:53:fe', ip: '' };
  const hostA = { mac: '3c:22:fb:1a:00:14', ip: '10.1.0.20' };
  const gwAin = { mac: '02:42:0a:01:00:01', ip: '10.1.0.1' };
  const gwBin = { mac: '02:42:0a:02:00:01', ip: '10.2.0.1' };
  const srv = { mac: '3c:22:fb:2a:00:1e', ip: '10.2.0.30' };
  const out = (from: { mac: string; ip: string }, to: { mac: string; ip: string }) => [{ ...from }, { mac: isp.mac, ip: to.ip }] as const;
  const [aOut, toB] = out(gwA, gwB);
  const [bOut, toA] = out(gwB, gwA);
  const nodes: SceneNode[] = [
    { id: 'pc', label: 'Branch PC', sub: '10.1.0.20', kind: 'laptop', x: 80, y: 200 },
    { id: 'gwa', label: 'Branch gateway', sub: '203.0.113.10 · 10.1.0.1', kind: 'router', x: 290, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'sees only ESP between gateways', kind: 'cloud', x: 500, y: 200 },
    { id: 'gwb', label: 'HQ gateway', sub: '198.51.100.1 · 10.2.0.1', kind: 'router', x: 710, y: 200 },
    { id: 'srv', label: 'HQ server', sub: '10.2.0.30', kind: 'server', x: 920, y: 200 },
  ];
  const links: [string, string][] = [['pc', 'gwa'], ['gwa', 'internet'], ['internet', 'gwb'], ['gwb', 'srv']];
  const ab = [['gwa', 'internet', 'gwb']];
  const ba = [['gwb', 'internet', 'gwa']];
  const ping = P.ping({ srcMac: hostA.mac, dstMac: gwAin.mac, src: hostA.ip, dst: srv.ip, ttl: 64, seq: 1 });
  const pingIn = P.ping({ srcMac: gwBin.mac, dstMac: srv.mac, src: hostA.ip, dst: srv.ip, ttl: 63, seq: 1 });
  const reply = P.ping({ srcMac: srv.mac, dstMac: gwBin.mac, src: srv.ip, dst: hostA.ip, ttl: 64, seq: 1, reply: true });
  return {
    id: 'ipsec',
    category: 'Security',
    title: 'Site-to-site IPsec VPN',
    tagline: 'IKEv2 agrees keys in two exchanges, then ESP tunnels private traffic across the Internet.',
    protocols: ['IPv4', 'UDP', 'IKEv2', 'ESP', 'ICMP'],
    nodes,
    links,
    steps: [
      {
        title: 'IKE_SA_INIT request',
        narration: 'A branch office and headquarters link their private networks over the Internet. The branch gateway starts IKEv2 on UDP port 500: it proposes algorithms (AES-GCM-256, SHA-256, elliptic-curve group 19), sends its Diffie-Hellman public value and a nonce. All in clear text, and that is fine: none of it is secret.',
        paths: ab,
        packet: ikePacket(aOut, toB, 'init-req'),
        time: 0,
        lesson: 'encapsulation',
      },
      {
        title: 'IKE_SA_INIT response',
        narration: 'HQ accepts the proposal and sends its own DH value and nonce. Both gateways now compute the same secret and derive the IKE keys. One round trip, and an encrypted channel exists, but neither side knows yet who is on the other end.',
        paths: ba,
        packet: ikePacket(bOut, toA, 'init-resp', 52),
        time: 0.0213,
        lesson: 'encapsulation',
      },
      {
        title: 'IKE_AUTH request',
        narration: 'Inside the encrypted channel the branch proves its identity (a certificate signature or a pre-shared key) and asks for a child SA for ESP, with traffic selectors 10.1.0.0/24 ↔ 10.2.0.0/24: which traffic belongs in the tunnel.',
        paths: ab,
        packet: ikePacket(aOut, toB, 'auth-req'),
        time: 0.0221,
        lesson: 'encapsulation',
      },
      {
        title: 'IKE_AUTH response',
        narration: 'HQ authenticates itself the same way and confirms the child SA. Four messages in total: the tunnel is up, with a pair of ESP SAs, one per direction, each with its own SPI and keys.',
        paths: ba,
        packet: ikePacket(bOut, toA, 'auth-resp', 52),
        time: 0.0447,
        lesson: 'encapsulation',
      },
      {
        title: 'A private packet on the branch LAN',
        narration: 'The branch PC pings 10.2.0.30, a private address that cannot be routed on the Internet. It just sends it to its default gateway like any other packet.',
        paths: [['pc', 'gwa']],
        packet: ping,
        time: 1.5,
        lesson: 'nat-icmp',
      },
      {
        title: 'ESP across the Internet',
        narration: 'The destination matches the traffic selector, so the gateway encrypts the whole IP packet and wraps it in ESP (IP protocol 50) with a new outer header between the two public addresses. Observers see the gateways, the SPI and a sequence number, and nothing else.',
        paths: ab,
        packet: espPacket(aOut, toB, { spi: 0xc1a0b7e2, seq: 1, inner: ping }),
        time: 1.5001,
        lesson: 'encapsulation',
      },
      {
        title: 'Decrypted at HQ',
        narration: 'The HQ gateway finds the SA by its SPI, checks the sequence number and the GCM tag, decrypts, and forwards the original packet onto its LAN. The server sees a ping from 10.1.0.20 as if the branch were next door.',
        paths: [['gwb', 'srv']],
        packet: pingIn,
        time: 1.5213,
        lesson: 'nat-icmp',
      },
      {
        title: 'The reply goes back encrypted',
        narration: 'The echo reply returns through the other ESP SA, with a different SPI. If a NAT sat between the gateways, IKE would have noticed during IKE_SA_INIT and wrapped ESP in UDP port 4500 instead (NAT traversal).',
        paths: ba,
        packet: espPacket(bOut, toA, { spi: 0x7d3e9a41, seq: 1, inner: reply, ttl: 52 }),
        time: 1.5215,
        lesson: 'encapsulation',
      },
    ],
  };
}

/* ---------------- DNSSEC + DoH ---------------- */

function secureDnsScenario(): Scenario {
  const laptop = { mac: '3c:22:fb:9a:10:4e', ip: '192.168.1.20' };
  const router = { mac: 'a4:91:b1:3e:00:01', ip: '192.168.1.1' };
  const resolver = { mac: '02:00:01:01:01:01', ip: '1.1.1.1' };
  const upstream = '00:00:5e:00:53:aa';
  const com = { mac: upstream, ip: '192.0.2.30' };
  const auth = { mac: upstream, ip: '198.51.100.53' };
  const fromCom = { mac: resolver.mac, ip: com.ip };
  const fromAuth = { mac: resolver.mac, ip: auth.ip };
  const host = `www.${ZONE}`;
  const www = '198.51.100.10';
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: 'browser with DoH on', kind: 'laptop', x: 90, y: 200 },
    { id: 'router', label: 'Home router', sub: 'sees only HTTPS', kind: 'router', x: 290, y: 200 },
    { id: 'resolver', label: 'Resolver', sub: '1.1.1.1 · validates DNSSEC', kind: 'dns', x: 520, y: 200 },
    { id: 'com', label: '.com TLD server', sub: '192.0.2.30', kind: 'server', x: 860, y: 90 },
    { id: 'auth', label: 'example.com server', sub: '198.51.100.53 · authoritative', kind: 'server', x: 860, y: 310 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'resolver'], ['resolver', 'com'], ['resolver', 'auth']];
  const up = { srcMac: laptop.mac, dstMac: router.mac, src: laptop.ip, dst: resolver.ip, sport: 52214, dport: 443 };
  const down = { srcMac: router.mac, dstMac: laptop.mac, src: resolver.ip, dst: laptop.ip, sport: 443, dport: 52214, ttl: 57 };
  return {
    id: 'secure-dns',
    category: 'Security',
    title: 'DNSSEC and DNS over HTTPS',
    tagline: 'Encrypt the lookup with DoH, and prove the answer is genuine with a chain of signatures.',
    protocols: ['TCP', 'TLS', 'DoH', 'UDP', 'DNS', 'DNSSEC'],
    nodes,
    links,
    steps: [
      {
        title: 'DoH query',
        narration: `Plain DNS travels in clear text over UDP, so anyone on your network can read and even alter it. With DNS over HTTPS the browser sends the same DNS message as an HTTP/2 POST to https://1.1.1.1/dns-query, inside an existing TLS connection. To the router it looks like any other HTTPS traffic.`,
        paths: [['laptop', 'router', 'resolver']],
        packet: dohPacket({ ...up, seq: 3021, ack: 99120, size: 98, seed: 31, what: `HTTP/2 POST /dns-query: A ${host}` }),
        time: 0,
        lesson: 'dns',
      },
      {
        title: 'Resolver asks .com, with DO set',
        narration: 'The resolver does the lookup itself (root step skipped, it is cached). It asks the .com server and sets the DO bit in the EDNS0 OPT record: "DNSSEC OK, please include signatures".',
        paths: [['resolver', 'com']],
        packet: dnsUdp(resolver, com, { id: 0x1a01, qname: host, qtype: DNS_TYPE.A }, 40112, 53),
        time: 0.0006,
        lesson: 'dns',
      },
      {
        title: 'Referral with a signed DS record',
        narration: `.com does not know the address but refers the resolver to example.com's name server. Alongside the NS record it returns a DS record, the hash of example.com's key-signing key (tag ${KSK_TAG}), plus .com's signature over it. The resolver already trusts .com's keys (chained from the root), so it now trusts this hash.`,
        paths: [['com', 'resolver']],
        packet: dnsUdp(fromCom, resolver, {
          id: 0x1a01,
          response: {},
          qname: host,
          qtype: DNS_TYPE.A,
          authority: [rr.ns(ZONE, `ns1.${ZONE}`), rr.ds(ZONE), rr.rrsig(ZONE, DNS_TYPE.DS, 2, 'com', COM_TAG, 0x3001, 86400)],
          additional: [rr.a(`ns1.${ZONE}`, auth.ip, 172800)],
        }, 53, 40112, 55),
        time: 0.0121,
        lesson: 'dns',
      },
      {
        title: 'Ask the authoritative server',
        narration: 'Now the resolver asks example.com’s own server, again with DO set.',
        paths: [['resolver', 'auth']],
        packet: dnsUdp(resolver, auth, { id: 0x1a02, qname: host, qtype: DNS_TYPE.A }, 38544, 53),
        time: 0.0124,
        lesson: 'dns',
      },
      {
        title: 'Answer plus RRSIG',
        narration: `The answer: ${host} is ${www}, with the Authoritative flag. Next to it is an RRSIG, a signature over the A record made by the zone-signing key with tag ${ZSK_TAG}. To check it the resolver needs that key.`,
        paths: [['auth', 'resolver']],
        packet: dnsUdp(fromAuth, resolver, {
          id: 0x1a02,
          response: { aa: true },
          qname: host,
          qtype: DNS_TYPE.A,
          answers: [rr.a(host, www), rr.rrsig(host, DNS_TYPE.A, 3, ZONE, ZSK_TAG, 0x3002)],
        }, 53, 38544, 54),
        time: 0.0301,
        lesson: 'dns',
      },
      {
        title: 'Fetch the zone’s keys',
        narration: 'The resolver asks for example.com’s DNSKEY records.',
        paths: [['resolver', 'auth']],
        packet: dnsUdp(resolver, auth, { id: 0x1a03, qname: ZONE, qtype: DNS_TYPE.DNSKEY }, 38545, 53),
        time: 0.0303,
        lesson: 'dns',
      },
      {
        title: 'DNSKEYs: the chain closes',
        narration: `Two keys come back: the ZSK (${ZSK_TAG}) and the KSK (${KSK_TAG}), with an RRSIG over the key set made by the KSK. The resolver checks three things: the SHA-256 of the KSK matches the DS from .com (it does, these bytes are computed for real), the KSK signed the key set, and the ZSK signed the A record. Root → .com → example.com → www: every link verified.`,
        paths: [['auth', 'resolver']],
        packet: dnsUdp(fromAuth, resolver, {
          id: 0x1a03,
          response: { aa: true },
          qname: ZONE,
          qtype: DNS_TYPE.DNSKEY,
          answers: [rr.dnskey(ZONE, ZSK), rr.dnskey(ZONE, KSK), rr.rrsig(ZONE, DNS_TYPE.DNSKEY, 2, ZONE, KSK_TAG, 0x3003)],
        }, 53, 38545, 54),
        time: 0.0482,
        lesson: 'dns',
      },
      {
        title: 'DoH response with AD set',
        narration: `The resolver answers the browser over the encrypted HTTP/2 stream: ${host} A ${www}, with the AD (Authenticated Data) flag. DoH protects the lookup between you and the resolver; DNSSEC proves the data itself came from the zone owner. They solve different problems, and you want both.`,
        paths: [['resolver', 'router', 'laptop']],
        packet: dohPacket({ ...down, seq: 99120, ack: 3021 + 98, size: 146, seed: 47, what: `HTTP/2 200 application/dns-message: A ${www}, AD` }),
        time: 0.0486,
        lesson: 'dns',
      },
    ],
  };
}

/* ---------------- WPA3 ---------------- */

function wpa3Scenario(): Scenario {
  const ap = '02:5a:3c:00:00:01';
  const sta = 'd2:7e:41:09:aa:3c';
  const ssid = 'HomeWiFi';
  const nodes: SceneNode[] = [
    { id: 'phone', label: 'Your phone', sub: 'random MAC d2:7e:41:09:aa:3c', kind: 'phone', x: 170, y: 200 },
    { id: 'ap', label: 'Access point', sub: '"HomeWiFi" · channel 36 · WPA3', kind: 'ap', x: 780, y: 200 },
  ];
  const links: [string, string][] = [['phone', 'ap']];
  const to = [['phone', 'ap']];
  const from = [['ap', 'phone']];
  const f = (kind: Parameters<typeof wpa3Frame>[0], seq: number, fromAp: boolean, pn?: number) => wpa3Frame(kind, { ap, sta, ssid, seq, fromAp, pn });
  return {
    id: 'wpa3',
    category: 'Security',
    title: 'Connect to Wi-Fi (WPA3)',
    tagline: 'SAE commit and confirm replace WPA2’s crackable handshake, and management frames get protected.',
    protocols: ['802.11', 'SAE'],
    nodes,
    links,
    steps: [
      {
        title: 'Beacon advertises WPA3',
        narration: 'The access point’s beacon carries an RSN element with key management suite 8, SAE, and “management frame protection required”. That combination is what your phone shows as WPA3.',
        paths: from,
        packet: f('beacon', 2301, true),
        time: 0,
        lesson: 'ethernet',
      },
      {
        title: 'SAE Commit from the phone',
        narration: 'Instead of WPA2’s open-system authentication, the phone sends an SAE Commit: a scalar and a curve point, both derived from a random secret and the Wi-Fi password. Nothing in it lets an eavesdropper test password guesses.',
        paths: to,
        packet: f('commit', 1, false),
        time: 0.204,
        lesson: 'ethernet',
      },
      {
        title: 'SAE Commit from the AP',
        narration: 'SAE is symmetric (“Simultaneous Authentication of Equals”): the AP sends its own Commit. With both commits, each side computes the same shared secret, but only if both used the same password.',
        paths: from,
        packet: f('commit', 2302, true),
        time: 0.2112,
        lesson: 'ethernet',
      },
      {
        title: 'SAE Confirm from the phone',
        narration: 'The phone proves it got the same secret. An attacker who guesses wrong gets exactly one failed attempt per live exchange with the AP, and cannot repeat guesses offline from a capture. That defeats the dictionary attacks that break weak WPA2 passwords.',
        paths: to,
        packet: f('confirm', 2, false),
        time: 0.2125,
        lesson: 'ethernet',
      },
      {
        title: 'SAE Confirm from the AP',
        narration: 'The AP confirms too. Both now hold a fresh PMK for this session only. Because it comes from a Diffie-Hellman exchange, recording traffic today and learning the password next year still does not decrypt it: forward secrecy.',
        paths: from,
        packet: f('confirm', 2303, true),
        time: 0.2131,
        lesson: 'ethernet',
      },
      {
        title: 'Association request',
        narration: 'Now the phone associates, repeating the RSN element: SAE, CCMP and MFP. Next the familiar 4-way handshake runs, exactly as in WPA2, but keyed from the SAE PMK instead of the password directly.',
        paths: to,
        packet: f('assoc-req', 3, false),
        time: 0.2144,
        lesson: 'ethernet',
      },
      {
        title: 'Association response',
        narration: 'Accepted, Association ID 1. After the 4-way handshake (not shown) the keys are installed.',
        paths: from,
        packet: f('assoc-resp', 2304, true),
        time: 0.2151,
        lesson: 'ethernet',
      },
      {
        title: 'Encrypted data frame',
        narration: 'Every data frame now has the Protected bit set, a CCMP header with a packet number, an encrypted body and an 8-byte MIC. With WPA3, deauthentication and other management frames are protected too, so a stranger cannot simply kick you off the network.',
        paths: to,
        packet: f('data', 7, false, 1),
        time: 0.2402,
        lesson: 'ethernet',
      },
    ],
  };
}

export const ADVANCED_SCENARIOS: Scenario[] = [stpScenario(), ospfScenario(), ipsecScenario(), secureDnsScenario(), wpa3Scenario()];
