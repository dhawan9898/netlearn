import type { Scenario, SceneNode } from './scenarios';
import { P, TLS } from './packets';
import {
  bgpMessage, bgpPacket, icmp6Packet, ospfHello, quicPacket, smtpPacket, solicitedNode, sshMessage, sshPacket,
  tcpPacket, tunnelInner, wgPacket, wifiFrame,
} from './packets2';

const LAPTOP_MAC = '3c:22:fb:9a:10:4e';
const ROUTER_MAC = 'a4:91:b1:3e:00:01';
const ROUTER_WAN_MAC = 'a4:91:b1:3e:00:02';
const ISP_MAC = '00:1b:21:aa:00:01';

/* ---------- TCP loss and fast retransmit ---------- */
function lossScenario(): Scenario {
  const nodes: SceneNode[] = [
    { id: 'server', label: 'File server', sub: '198.51.100.10', kind: 'server', x: 110, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'congested link', kind: 'cloud', x: 390, y: 200 },
    { id: 'router', label: 'Home router', sub: '192.168.1.1', kind: 'router', x: 640, y: 200 },
    { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20 · downloading', kind: 'laptop', x: 890, y: 200 },
  ];
  const links: [string, string][] = [['server', 'internet'], ['internet', 'router'], ['router', 'laptop']];
  const down = ['server', 'internet', 'router', 'laptop'];
  const up = [...down].reverse();
  const MSS = 1460;
  const data = (n: number) => ({ srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: '198.51.100.10', dst: '192.168.1.20', ttl: 52, sport: 443, dport: 51514, seq: 1 + n * MSS, ack: 1, flags: ['ACK'] as ('ACK' | 'PSH')[], window: 501, id: 0x4000 + n });
  const ack = (a: number, sack?: [number, number], id = 0) => ({ srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: '198.51.100.10', sport: 51514, dport: 443, seq: 1, ack: a, flags: ['ACK'] as 'ACK'[], window: 2048, sack, id: 0x7000 + id });
  return {
    id: 'tcp-loss',
    category: 'Transport',
    title: 'TCP loss and fast retransmit',
    tagline: 'A segment is dropped mid-download. Watch duplicate ACKs, SACK and fast retransmit repair it.',
    protocols: ['IPv4', 'TCP'],
    nodes,
    links,
    steps: [
      { title: 'Segment 1 arrives', narration: 'A download is in progress (sequence numbers shown relative to the start, like Wireshark). The server sends 1460-byte segments, the largest that fit in a 1500-byte Ethernet MTU.', paths: [down], packet: tcpPacket(data(0), MSS, 'TCP', 'Seq=1 Len=1460'), time: 0, lesson: 'tcp' },
      { title: 'ACK 1461', narration: 'The laptop acknowledges: "I have everything up to byte 1460, send 1461 next." ACKs are cumulative.', paths: [up], packet: tcpPacket(ack(1461, undefined, 1), 0, 'TCP', 'ACK 1461'), time: 0.0001, lesson: 'tcp' },
      { title: 'Segment 2 is lost', narration: 'A queue in the congested link is full, so segment 2 (bytes 1461 to 2920) is dropped. Nobody sends an error message: TCP must notice on its own.', paths: [down], drop: 0.36, packet: tcpPacket(data(1), MSS, 'TCP', 'Seq=1461 Len=1460 (lost)'), time: 0.0006, lesson: 'tcp' },
      { title: 'Segment 3 arrives out of order', narration: 'Segment 3 arrives, but there is a gap before it. The receiver keeps it in its buffer but cannot pass it to the application yet.', paths: [down], packet: tcpPacket(data(2), MSS, 'TCP', 'Seq=2921 Len=1460'), time: 0.0012, lesson: 'tcp' },
      { title: 'Duplicate ACK #1 with SACK', narration: 'The laptop repeats ACK 1461 (still missing byte 1461) and adds a SACK block saying "but I do have 2921 to 4381". That is the first duplicate ACK.', paths: [up], packet: tcpPacket(ack(1461, [2921, 4381], 2), 0, 'TCP', 'Dup ACK #1: ACK 1461, SACK 2921-4381'), time: 0.0013, lesson: 'tcp' },
      { title: 'Segment 4 arrives', narration: 'More data keeps flowing. The sender does not know yet that anything went wrong.', paths: [down], packet: tcpPacket(data(3), MSS, 'TCP', 'Seq=4381 Len=1460'), time: 0.0024, lesson: 'tcp' },
      { title: 'Duplicate ACK #2', narration: 'Second duplicate ACK, SACK now covers 2921 to 5841.', paths: [up], packet: tcpPacket(ack(1461, [2921, 5841], 3), 0, 'TCP', 'Dup ACK #2: ACK 1461, SACK 2921-5841'), time: 0.0025, lesson: 'tcp' },
      { title: 'Segment 5 arrives', narration: 'One more segment gets through.', paths: [down], packet: tcpPacket(data(4), MSS, 'TCP', 'Seq=5841 Len=1460'), time: 0.0036, lesson: 'tcp' },
      { title: 'Duplicate ACK #3 triggers fast retransmit', narration: 'Three duplicate ACKs in a row are a strong signal that one segment was lost while later ones arrived. The sender does not wait for its retransmission timer.', paths: [up], packet: tcpPacket(ack(1461, [2921, 7301], 4), 0, 'TCP', 'Dup ACK #3: ACK 1461, SACK 2921-7301'), time: 0.0037, lesson: 'tcp' },
      { title: 'Fast retransmission of segment 2', narration: 'The server resends only bytes 1461 to 2920, thanks to SACK. It also treats the loss as congestion and cuts its congestion window (CUBIC reduces it by 30%).', paths: [down], packet: tcpPacket({ ...data(1), id: 0x4100 }, MSS, 'TCP', 'Seq=1461 Len=1460 [Fast Retransmission]'), time: 0.0248, lesson: 'tcp-control' },
      { title: 'Cumulative ACK 7301', narration: 'The gap is filled, so the laptop acknowledges everything at once: ACK 7301. The buffered segments 3 to 5 are delivered to the application in order. The repair cost about one round trip (21 ms here) instead of waiting for a retransmission timeout, which is at least 200 ms on Linux and 1 second by the standard (RFC 6298).', paths: [up], packet: tcpPacket(ack(7301, undefined, 5), 0, 'TCP', 'ACK 7301'), time: 0.0249, lesson: 'tcp-control' },
    ],
  };
}

/* ---------- NAT ---------- */
function natScenario(): Scenario {
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20 (private)', kind: 'laptop', x: 100, y: 200 },
    { id: 'router', label: 'Home router', sub: 'NAT · public 203.0.113.5', kind: 'router', x: 380, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'routes public IPs only', kind: 'cloud', x: 640, y: 200 },
    { id: 'server', label: 'Web server', sub: '198.51.100.10', kind: 'server', x: 900, y: 120 },
    { id: 'attacker', label: 'Scanner', sub: '198.51.100.66', kind: 'core', x: 900, y: 300 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'server'], ['internet', 'attacker']];
  const c = 2847561203;
  const s = 1029384756;
  const lanSyn = { srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: '198.51.100.10', sport: 51514, dport: 443, seq: c, ack: 0, flags: ['SYN'] as 'SYN'[], mss: 1460, id: 0x1c46 };
  return {
    id: 'nat',
    category: 'Network',
    title: 'NAT in action',
    tagline: 'See the same packet on both sides of your router: private and public addresses, ports and checksums rewritten.',
    protocols: ['IPv4', 'TCP'],
    nodes,
    links,
    steps: [
      { title: 'SYN on your LAN', narration: 'The laptop opens a connection from its private address 192.168.1.20, port 51514. Private addresses (RFC 1918) cannot be routed on the Internet.', paths: [['laptop', 'router']], packet: P.tcp(lanSyn), time: 0, capture: 'LAN side (laptop ↔ router)', lesson: 'nat-icmp' },
      { title: 'The same SYN on the Internet side', narration: 'The router rewrites the source to its public address 203.0.113.5 and picks a free port, 40001. It decrements TTL (64 → 63), recomputes both the IP and TCP checksums, and records the mapping in its NAT table. Compare the bytes with the previous packet.', paths: [['router', 'internet', 'server']], packet: P.tcp({ ...lanSyn, srcMac: ROUTER_WAN_MAC, dstMac: ISP_MAC, src: '203.0.113.5', sport: 40001, ttl: 63 }), time: 0.0001, capture: 'WAN side (router ↔ ISP)', lesson: 'nat-icmp' },
      { title: 'SYN-ACK arrives at the public address', narration: 'The server only ever sees 203.0.113.5:40001 and replies there. It has no idea a laptop at 192.168.1.20 exists.', paths: [['server', 'internet', 'router']], packet: P.tcp({ srcMac: ISP_MAC, dstMac: ROUTER_WAN_MAC, src: '198.51.100.10', dst: '203.0.113.5', sport: 443, dport: 40001, seq: s, ack: c + 1, flags: ['SYN', 'ACK'], mss: 1460, window: 65535, ttl: 53 }), time: 0.0218, capture: 'WAN side (router ↔ ISP)', lesson: 'nat-icmp' },
      { title: 'Translated back onto the LAN', narration: 'The router finds 40001 in its NAT table, rewrites the destination back to 192.168.1.20:51514, fixes the checksums again and forwards it. The laptop sees a normal reply.', paths: [['router', 'laptop']], packet: P.tcp({ srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: '198.51.100.10', dst: '192.168.1.20', sport: 443, dport: 51514, seq: s, ack: c + 1, flags: ['SYN', 'ACK'], mss: 1460, window: 65535, ttl: 52 }), time: 0.0219, capture: 'LAN side (laptop ↔ router)', lesson: 'nat-icmp' },
      { title: 'Unsolicited connection is dropped', narration: 'A scanner tries to reach 203.0.113.5 port 22. There is no NAT entry for it, so the router has nowhere to send it and drops it. That is why hosting a server at home needs a port forward, and why NAT feels like a firewall (but is not a substitute for one).', paths: [['attacker', 'internet', 'router']], drop: 0.97, packet: P.tcp({ srcMac: ISP_MAC, dstMac: ROUTER_WAN_MAC, src: '198.51.100.66', dst: '203.0.113.5', sport: 55123, dport: 22, seq: 77, ack: 0, flags: ['SYN'], ttl: 49 }), time: 1.2, capture: 'WAN side (router ↔ ISP)', lesson: 'nat-icmp' },
    ],
  };
}

/* ---------- IPv6 + NDP ---------- */
function ipv6Scenario(): Scenario {
  const lapLL = 'fe80::3e22:fbff:fe9a:104e';
  const rtrLL = 'fe80::1';
  const lapG = '2001:db8:1::3e22:fbff:fe9a:104e';
  const server = '2001:db8:5::10';
  const sn = solicitedNode(rtrLL);
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: 'fe80::3e22:fbff:fe9a:104e', kind: 'laptop', x: 110, y: 200 },
    { id: 'router', label: 'IPv6 router', sub: 'fe80::1 · 2001:db8:1::/64', kind: 'router', x: 420, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'IPv6 backbone', kind: 'cloud', x: 680, y: 200 },
    { id: 'server', label: 'Server', sub: '2001:db8:5::10', kind: 'server', x: 900, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'server']];
  return {
    id: 'ipv6',
    category: 'Network',
    title: 'IPv6: SLAAC and neighbor discovery',
    tagline: 'No DHCP and no ARP: router advertisements, self-made addresses and ICMPv6 neighbor discovery.',
    protocols: ['Ethernet', 'IPv6', 'ICMPv6'],
    nodes,
    links,
    steps: [
      { title: 'Router Solicitation', narration: 'The laptop already has a link-local address (fe80::) built from its MAC. It multicasts a Router Solicitation to ff02::2, "all routers". IPv6 has no broadcast at all; multicast MACs start with 33:33.', paths: [['laptop', 'router']], packet: icmp6Packet('rs', { srcMac: LAPTOP_MAC, dstMac: '33:33:00:00:00:02', src: lapLL, dst: 'ff02::2', mac: LAPTOP_MAC }), time: 0, lesson: 'ipv6' },
      { title: 'Router Advertisement', narration: 'The router multicasts to ff02::1 (all nodes): "I am a default router; the prefix here is 2001:db8:1::/64, and you may configure yourselves (A flag)". This replaces most of what DHCP does in IPv4.', paths: [['router', 'laptop']], packet: icmp6Packet('ra', { srcMac: ROUTER_MAC, dstMac: '33:33:00:00:00:01', src: rtrLL, dst: 'ff02::1', mac: ROUTER_MAC, prefix: '2001:db8:1::' }), time: 0.0031, lesson: 'ipv6' },
      { title: 'Neighbor Solicitation for the router', narration: `SLAAC: the laptop combines the prefix with its interface ID to get ${lapG}. To send off-link it needs the router's MAC. Instead of broadcasting like ARP, it asks the router's solicited-node multicast group ${sn.ip}, so only hosts whose address ends the same way are disturbed.`, paths: [['laptop', 'router']], packet: icmp6Packet('ns', { srcMac: LAPTOP_MAC, dstMac: sn.mac, src: lapG, dst: sn.ip, mac: LAPTOP_MAC, target: rtrLL }), time: 0.0102, lesson: 'ipv6' },
      { title: 'Neighbor Advertisement', narration: 'The router answers with a unicast Neighbor Advertisement carrying its MAC, with the Router and Solicited flags set. This is ARP\'s job, done over ICMPv6.', paths: [['router', 'laptop']], packet: icmp6Packet('na', { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: rtrLL, dst: lapG, mac: ROUTER_MAC, target: rtrLL }), time: 0.0109, lesson: 'ipv6' },
      { title: 'Ping over IPv6', narration: 'Now a normal ICMPv6 Echo Request to a global address, framed to the router. Note the fixed 40-byte header with no checksum: IPv6 leaves error checking to the link and upper layers.', paths: [['laptop', 'router', 'internet', 'server']], packet: icmp6Packet('echo-req', { srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: lapG, dst: server, seq: 1 }), time: 0.0111, lesson: 'ipv6' },
      { title: 'Echo reply', narration: 'The reply comes back with Hop Limit 61 after three routers. No NAT anywhere: the server sees the laptop\'s real global address.', paths: [['server', 'internet', 'router', 'laptop']], packet: icmp6Packet('echo-rep', { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: server, dst: lapG, seq: 1, hop: 61 }), time: 0.0322, lesson: 'ipv6' },
    ],
  };
}

/* ---------- QUIC / HTTP/3 ---------- */
function quicScenario(): Scenario {
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20', kind: 'laptop', x: 110, y: 200 },
    { id: 'router', label: 'Home router', sub: 'NAT', kind: 'router', x: 360, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'UDP 443', kind: 'cloud', x: 620, y: 200 },
    { id: 'server', label: 'CDN edge', sub: '198.51.100.20 · HTTP/3', kind: 'server', x: 890, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'server']];
  const up = { srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: '198.51.100.20', sport: 52044, dport: 443 };
  const down = { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: '198.51.100.20', dst: '192.168.1.20', sport: 443, dport: 52044, ttl: 55 };
  const path = ['laptop', 'router', 'internet', 'server'];
  const back = [...path].reverse();
  return {
    id: 'quic',
    category: 'Transport',
    title: 'HTTP/3 over QUIC',
    tagline: 'One round trip to a secure connection, over UDP, with independent streams.',
    protocols: ['IPv4', 'UDP', 'QUIC'],
    nodes,
    links,
    steps: [
      { title: 'Client Initial', narration: 'No TCP handshake: the first UDP datagram already carries the TLS 1.3 ClientHello inside a QUIC Initial packet. It is padded to 1200 bytes so the server can safely reply without being used to amplify attacks.', paths: [path], packet: quicPacket(up, 'client-initial'), time: 0, lesson: 'http-tls' },
      { title: 'Server Initial + Handshake', narration: 'The server answers with its ServerHello (Initial packet) and, coalesced in the same datagram, the encrypted certificate and Finished (Handshake packet).', paths: [back], packet: quicPacket(down, 'server-initial'), time: 0.0221, lesson: 'http-tls' },
      { title: 'Client Finished + HTTP/3 request', narration: 'After just one round trip the client finishes the handshake and sends GET / in a 1-RTT packet with a short header. With TCP + TLS this point takes two round trips.', paths: [path], packet: quicPacket(up, 'client-finish'), time: 0.0224, lesson: 'http-tls' },
      { title: 'HTTP/3 response', narration: 'The response arrives on stream 0. If a packet carrying another stream were lost, only that stream would wait: no TCP-style head-of-line blocking. And if your laptop switched networks, the connection ID would keep the connection alive.', paths: [back], packet: quicPacket(down, 'server-data'), time: 0.0447, lesson: 'http-tls' },
    ],
  };
}

/* ---------- Wi-Fi ---------- */
function wifiScenario(): Scenario {
  const AP = 'a4:91:b1:3e:00:10';
  const STA = 'd2:7e:41:09:aa:3c'; // randomised (locally administered) MAC, as phones use
  const ssid = 'HomeWiFi';
  const nodes: SceneNode[] = [
    { id: 'phone', label: 'Your phone', sub: 'random MAC d2:7e:41:09:aa:3c', kind: 'phone', x: 170, y: 200 },
    { id: 'ap', label: 'Access point', sub: '"HomeWiFi" · channel 6 · WPA2', kind: 'ap', x: 780, y: 200 },
  ];
  const links: [string, string][] = [['phone', 'ap']];
  const to = [['phone', 'ap']];
  const from = [['ap', 'phone']];
  const f = (kind: Parameters<typeof wifiFrame>[0], seq: number, eapol?: 1 | 2 | 3 | 4) => wifiFrame(kind, { ap: AP, sta: STA, ssid, seq, eapol });
  return {
    id: 'wifi',
    category: 'Security',
    title: 'Connect to Wi-Fi (WPA2)',
    tagline: 'Beacons, authentication, association and the 4-way handshake that turns a password into keys.',
    protocols: ['802.11', 'EAPOL'],
    nodes,
    links,
    steps: [
      { title: 'Beacon', narration: 'The access point broadcasts a beacon about 10 times a second: network name, supported rates, channel, and the RSN element saying WPA2 with AES. Captured in monitor mode, so these are raw 802.11 frames, not Ethernet.', paths: from, packet: f('beacon', 1201), time: 0, lesson: 'ethernet' },
      { title: 'Authentication request', narration: 'The phone picks the network. The first exchange is "Open System" authentication, a leftover from the 1990s that always succeeds. The real proof of the password comes later.', paths: to, packet: f('auth-req', 1), time: 0.21, lesson: 'ethernet' },
      { title: 'Authentication response', narration: 'The AP replies: status successful.', paths: from, packet: f('auth-resp', 1202), time: 0.2112, lesson: 'ethernet' },
      { title: 'Association request', narration: 'The phone asks to join, repeating the SSID and its security choice (WPA2-PSK, CCMP).', paths: to, packet: f('assoc-req', 2), time: 0.2125, lesson: 'ethernet' },
      { title: 'Association response', narration: 'Accepted, Association ID 1. The phone is associated but cannot send any data yet: only 802.1X/EAPOL frames are allowed until keys exist.', paths: from, packet: f('assoc-resp', 1203), time: 0.2138, lesson: 'ethernet' },
      { title: '4-way handshake: message 1', narration: 'The AP sends a random number, the ANonce. Note the 802.11 Data frame carrying LLC/SNAP and EtherType 0x888e.', paths: from, packet: f('eapol', 1204, 1), time: 0.2201, lesson: 'ethernet' },
      { title: 'Message 2', narration: 'Having received the ANonce, the phone already computed the session key (PTK) from the Wi-Fi password, both nonces and both MAC addresses. It now sends its own random SNonce, protected by a MIC made with that key, so the AP can compute the same key and check the MIC. The password never crosses the air.', paths: to, packet: f('eapol', 3, 2), time: 0.2253, lesson: 'ethernet' },
      { title: 'Message 3', narration: 'The AP proves it knows the password too (valid MIC) and sends the group key used for broadcast traffic, encrypted.', paths: from, packet: f('eapol', 1205, 3), time: 0.2279, lesson: 'ethernet' },
      { title: 'Message 4', narration: 'The phone confirms and both sides install the keys. Every data frame from now on is encrypted with AES-CCMP. Next the phone would run DHCP, just like the "Join a network" scenario.', paths: to, packet: f('eapol', 4, 4), time: 0.2291, lesson: 'ethernet' },
    ],
  };
}

/* ---------- OSPF + BGP ---------- */
function routingScenario(): Scenario {
  const R3 = { mac: '00:00:5e:00:53:03', ip: '10.0.12.2' };
  const R1in = { mac: '00:00:5e:00:53:01', ip: '10.0.12.1' };
  const R1 = { mac: '00:00:5e:00:53:11', ip: '192.0.2.1' };
  const R2 = { mac: '00:00:5e:00:53:22', ip: '192.0.2.2' };
  const nodes: SceneNode[] = [
    { id: 'r3', label: 'R3 · core', sub: 'AS64500 · 10.0.12.2', kind: 'core', x: 110, y: 200 },
    { id: 'r1', label: 'R1 · border', sub: 'AS64500 · 192.0.2.1', kind: 'isp', x: 420, y: 200 },
    { id: 'r2', label: 'R2 · border', sub: 'AS64510 · 192.0.2.2', kind: 'isp', x: 700, y: 200 },
    { id: 'net', label: 'AS64510 customers', sub: '203.0.113.0/24', kind: 'cloud', x: 910, y: 200 },
  ];
  const links: [string, string][] = [['r3', 'r1'], ['r1', 'r2'], ['r2', 'net']];
  const c = 3000000001;
  const s = 4000000001;
  const a = { srcMac: R1.mac, dstMac: R2.mac, src: R1.ip, dst: R2.ip, sport: 33012, dport: 179 };
  const b = { srcMac: R2.mac, dstMac: R1.mac, src: R2.ip, dst: R1.ip, sport: 179, dport: 33012 };
  const open1 = bgpMessage('open', { as: 64500, id: '10.255.0.1' });
  const open2 = bgpMessage('open', { as: 64510, id: '10.255.0.2' });
  const ka = bgpMessage('keepalive', {});
  const upd2 = bgpMessage('update', { as: 64510, prefix: '203.0.113.0', prefixLen: 24, nextHop: R2.ip });
  const upd1 = bgpMessage('update', { as: 64500, prefix: '198.51.100.0', prefixLen: 24, nextHop: R1.ip });
  let cs = c;
  let ss = s;
  const fromA = (msgs: ReturnType<typeof bgpMessage>[]) => { const p = bgpPacket({ ...a, seq: cs, ack: ss, flags: ['PSH', 'ACK'], window: 16384 }, msgs); cs += msgs.reduce((x, m) => x + m.bytes.length, 0); return p; };
  const fromB = (msgs: ReturnType<typeof bgpMessage>[]) => { const p = bgpPacket({ ...b, seq: ss, ack: cs, flags: ['PSH', 'ACK'], window: 16384 }, msgs); ss += msgs.reduce((x, m) => x + m.bytes.length, 0); return p; };
  return {
    id: 'routing',
    category: 'Routing',
    title: 'OSPF and BGP',
    tagline: 'Routers discovering neighbours inside a network, then two networks exchanging routes with BGP.',
    protocols: ['IPv4', 'OSPF', 'TCP', 'BGP'],
    nodes,
    links,
    steps: [
      { title: 'OSPF Hello from R3', narration: 'Inside AS64500, routers run OSPF. R3 multicasts a Hello to 224.0.0.5 (all OSPF routers) every 10 seconds, with TTL 1 so it never leaves the link. It has not heard anyone yet.', paths: [['r3', 'r1']], packet: ospfHello({ srcMac: R3.mac, src: R3.ip, routerId: '10.255.0.3', mask: '255.255.255.252', neighbors: [] }), time: 0, lesson: 'routing-protocols' },
      { title: 'OSPF Hello from R1, listing R3', narration: 'R1\'s Hello lists R3\'s router ID as an active neighbour. When R3 sees itself listed, the adjacency reaches 2-Way and the routers go on to exchange their link-state databases and run Dijkstra.', paths: [['r1', 'r3']], packet: ospfHello({ srcMac: R1in.mac, src: R1in.ip, routerId: '10.255.0.1', mask: '255.255.255.252', neighbors: ['10.255.0.3'] }), time: 1.2, lesson: 'routing-protocols' },
      { title: 'BGP OPEN from R1', narration: 'Between autonomous systems, routes are exchanged with BGP over a TCP session to port 179 (the TCP handshake is not shown). R1 opens: AS64500, hold time 90 s, and capabilities such as 4-byte AS numbers.', paths: [['r1', 'r2']], packet: fromA([open1]), time: 3.0, lesson: 'routing-protocols' },
      { title: 'BGP OPEN from R2', narration: 'R2 replies with its own OPEN: AS64510, and in the same segment a KEEPALIVE, which is how BGP accepts the other side’s OPEN. eBGP sessions use TTL 1 by default because neighbours are directly connected.', paths: [['r2', 'r1']], packet: fromB([open2, ka]), time: 3.0012, lesson: 'routing-protocols' },
      { title: 'KEEPALIVE: session Established', narration: 'R1 confirms with a KEEPALIVE, just a 19-byte header. The session is Established. From now on keepalives flow every 30 seconds.', paths: [['r1', 'r2']], packet: fromA([ka]), time: 3.0013, lesson: 'routing-protocols' },
      { title: 'R2 announces 203.0.113.0/24', narration: 'An UPDATE: "203.0.113.0/24 is reachable through me, AS_PATH 64510, next hop 192.0.2.2". R1 installs it and passes it to its iBGP peers inside AS64500 (OSPF only carries the internal routes needed to reach R1), so the whole AS can reach those customers.', paths: [['net', 'r2', 'r1']], packet: fromB([upd2]), time: 3.05, lesson: 'routing-protocols' },
      { title: 'R1 announces 198.51.100.0/24', narration: 'R1 advertises its own prefix in return. Across the Internet, more than 75,000 autonomous systems do exactly this, and every router picks paths by policy, then by shortest AS_PATH.', paths: [['r1', 'r2', 'net']], packet: fromA([upd1]), time: 3.06, lesson: 'routing-protocols' },
    ],
  };
}

/* ---------- SSH ---------- */
function sshScenario(): Scenario {
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20 · ssh client', kind: 'laptop', x: 130, y: 200 },
    { id: 'router', label: 'Home router', sub: 'NAT', kind: 'router', x: 400, y: 200 },
    { id: 'internet', label: 'Internet', sub: '', kind: 'cloud', x: 640, y: 200 },
    { id: 'server', label: 'Linux server', sub: '198.51.100.30 · sshd :22', kind: 'server', x: 890, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'server']];
  const path = ['laptop', 'router', 'internet', 'server'];
  const back = [...path].reverse();
  let cs = 1;
  let ss = 1;
  const C = (m: ReturnType<typeof sshMessage> | ReturnType<typeof sshMessage>[]) => {
    const list = Array.isArray(m) ? m : [m];
    const p = sshPacket({ srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: '198.51.100.30', sport: 50322, dport: 22, seq: 1000000 + cs, ack: 2000000 + ss, flags: ['PSH', 'ACK'], window: 502 }, m);
    cs += list.reduce((x, y) => x + y.bytes.length, 0);
    return p;
  };
  const S = (m: ReturnType<typeof sshMessage> | ReturnType<typeof sshMessage>[]) => {
    const list = Array.isArray(m) ? m : [m];
    const p = sshPacket({ srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: '198.51.100.30', dst: '192.168.1.20', sport: 22, dport: 50322, seq: 2000000 + ss, ack: 1000000 + cs, flags: ['PSH', 'ACK'], window: 509, ttl: 54 }, m);
    ss += list.reduce((x, y) => x + y.bytes.length, 0);
    return p;
  };
  return {
    id: 'ssh',
    category: 'Security',
    title: 'SSH login',
    tagline: 'Version exchange, algorithm negotiation, curve25519 key exchange and host key verification.',
    protocols: ['TCP', 'SSH'],
    nodes,
    links,
    steps: [
      { title: 'Server version banner', narration: 'After the TCP handshake (not shown), the server sends one plain-text line identifying the protocol and software. Scanners read this to fingerprint servers.', paths: [back], packet: S(sshMessage('banner-s')), time: 0 },
      { title: 'Client version banner', narration: 'The client sends its own. Both say SSH-2.0; version 1 is long dead.', paths: [path], packet: C(sshMessage('banner-c')), time: 0.0003 },
      { title: 'Client KEXINIT', narration: 'Each side lists the algorithms it supports for key exchange, host keys, ciphers and MACs, in order of preference. This is SSH\'s binary packet format: length, padding length, payload, random padding.', paths: [path], packet: C(sshMessage('kexinit', 11)), time: 0.0005 },
      { title: 'Server KEXINIT', narration: 'The server sends its lists. Both independently pick the same result: curve25519-sha256 key exchange, ed25519 host key, chacha20-poly1305 cipher. (Real OpenSSH 9.x also offers a post-quantum hybrid, sntrup761x25519 or mlkem768x25519, and picks it first when both sides support it. This capture keeps the classic curve25519 exchange so the messages stay small.)', paths: [back], packet: S(sshMessage('kexinit', 21)), time: 0.0221 },
      { title: 'ECDH key exchange init', narration: 'The client sends an ephemeral curve25519 public key.', paths: [path], packet: C(sshMessage('ecdh-init', 31)), time: 0.0224 },
      { title: 'ECDH reply with host key', narration: 'The server sends its host public key, its own ephemeral key and a signature over the whole exchange. Your client compares the host key with ~/.ssh/known_hosts. On first connect it asks "Are you sure you want to continue connecting?"', paths: [back], packet: S([sshMessage('ecdh-reply', 41), sshMessage('newkeys', 51)]), time: 0.0447 },
      { title: 'New keys', narration: 'The client agrees to switch keys. Both now share a secret that was never sent over the network.', paths: [path], packet: C(sshMessage('newkeys', 61)), time: 0.0452 },
      { title: 'Encrypted from here on', narration: 'User authentication (public key or password) and your whole shell session travel as encrypted packets. Even the packet lengths are encrypted with chacha20-poly1305.', paths: [path], packet: C(sshMessage('encrypted', 71)), time: 0.0455 },
    ],
  };
}

/* ---------- SMTP ---------- */
function smtpScenario(): Scenario {
  const A = { mac: '00:00:5e:00:53:a1', ip: '198.51.100.25' };
  const B = { mac: '00:00:5e:00:53:b2', ip: '203.0.113.25' };
  const nodes: SceneNode[] = [
    { id: 'sender', label: 'Your mail server', sub: 'mail.example.com · 198.51.100.25', kind: 'mail', x: 130, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'TCP port 25', kind: 'cloud', x: 500, y: 200 },
    { id: 'mx', label: 'Recipient MX', sub: 'mx.example.net · 203.0.113.25', kind: 'mail', x: 870, y: 200 },
  ];
  const links: [string, string][] = [['sender', 'internet'], ['internet', 'mx']];
  const to = [['sender', 'internet', 'mx']];
  const from = [['mx', 'internet', 'sender']];
  let cs = 1;
  let ss = 1;
  const C = (lines: string[]) => { const p = smtpPacket({ srcMac: A.mac, dstMac: B.mac, src: A.ip, dst: B.ip, sport: 41822, dport: 25, seq: 500000 + cs, ack: 900000 + ss, flags: ['PSH', 'ACK'], window: 502 }, lines, false); cs += lines.reduce((x, l) => x + l.length + 2, 0); return p; };
  const S = (lines: string[]) => { const p = smtpPacket({ srcMac: B.mac, dstMac: A.mac, src: B.ip, dst: A.ip, sport: 25, dport: 41822, seq: 900000 + ss, ack: 500000 + cs, flags: ['PSH', 'ACK'], window: 509, ttl: 55 }, lines, true); ss += lines.reduce((x, l) => x + l.length + 2, 0); return p; };
  return {
    id: 'smtp',
    category: 'Everyday',
    title: 'Send an email (SMTP)',
    tagline: 'One mail server delivering to another: a plain-text conversation that upgrades itself to TLS.',
    protocols: ['TCP', 'SMTP', 'TLS'],
    nodes,
    links,
    steps: [
      { title: 'Server greeting', narration: 'Your mail server looked up the MX record for example.net and opened TCP port 25. The receiving server speaks first with a 220 greeting. SMTP is human-readable: you could type this conversation by hand.', paths: from, packet: S(['220 mx.example.net ESMTP ready']), time: 0 },
      { title: 'EHLO', narration: 'The client introduces itself with EHLO (Extended HELLO), asking for the server\'s extensions.', paths: to, packet: C(['EHLO mail.example.com']), time: 0.022 },
      { title: 'Extensions', narration: 'Multi-line replies use "250-" on every line but the last. The server offers STARTTLS, size limits and 8-bit MIME.', paths: from, packet: S(['250-mx.example.net Hello mail.example.com', '250-SIZE 52428800', '250-8BITMIME', '250-STARTTLS', '250 SMTPUTF8']), time: 0.044 },
      { title: 'STARTTLS', narration: 'So far everything was readable by anyone on the path. The client asks to upgrade the same TCP connection to TLS.', paths: to, packet: C(['STARTTLS']), time: 0.045 },
      { title: 'Ready to start TLS', narration: 'The server agrees. Note: if an attacker on the path deletes STARTTLS from the server’s extension list, most sending servers simply deliver in plain text instead. MTA-STS and DANE let the receiving domain demand TLS, which prevents that downgrade.', paths: from, packet: S(['220 2.0.0 Ready to start TLS']), time: 0.067 },
      { title: 'TLS Client Hello', narration: 'A normal TLS handshake begins on port 25. Afterwards the client says EHLO again and sends MAIL FROM, RCPT TO, DATA and the message, all encrypted.', paths: to, packet: P.tcp({ srcMac: A.mac, dstMac: B.mac, src: A.ip, dst: B.ip, sport: 41822, dport: 25, seq: 500000 + cs, ack: 900000 + ss, flags: ['PSH', 'ACK'], window: 502 }, TLS.clientHello('mx.example.net', [])), time: 0.068 },
    ],
  };
}

/* ---------- WireGuard ---------- */
function vpnScenario(): Scenario {
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your laptop', sub: '192.168.1.20 · tunnel 10.8.0.2', kind: 'laptop', x: 100, y: 200 },
    { id: 'router', label: 'Café Wi-Fi router', sub: 'untrusted network', kind: 'router', x: 330, y: 200 },
    { id: 'internet', label: 'Internet', sub: 'sees only UDP to the VPN', kind: 'cloud', x: 560, y: 200 },
    { id: 'vpn', label: 'VPN server', sub: '203.0.113.50:51820 · 10.8.0.1', kind: 'vpn', x: 760, y: 200 },
    { id: 'server', label: 'Web server', sub: '198.51.100.10', kind: 'server', x: 930, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'vpn'], ['vpn', 'server']];
  const up = { srcMac: LAPTOP_MAC, dstMac: ROUTER_MAC, src: '192.168.1.20', dst: '203.0.113.50', sport: 43211, dport: 51820 };
  const down = { srcMac: ROUTER_MAC, dstMac: LAPTOP_MAC, src: '203.0.113.50', dst: '192.168.1.20', sport: 51820, dport: 43211, ttl: 56 };
  const toVpn = ['laptop', 'router', 'internet', 'vpn'];
  const fromVpn = [...toVpn].reverse();
  const I = 0x6e2a91c4;
  const R = 0x1f73b05d;
  const inner = tunnelInner({ src: '10.8.0.2', dst: '198.51.100.10', sport: 51900, dport: 443, seq: 1234567, ack: 0, flags: ['SYN'], mss: 1380, window: 64860 });
  return {
    id: 'vpn',
    category: 'Security',
    title: 'WireGuard VPN',
    tagline: 'A 1-RTT cryptographic handshake, then every packet wrapped and encrypted inside UDP.',
    protocols: ['IPv4', 'UDP', 'WireGuard'],
    nodes,
    links,
    steps: [
      { title: 'Handshake initiation', narration: 'You are on café Wi-Fi and turn on the VPN. WireGuard sends a single 148-byte message containing a fresh ephemeral key and your identity, encrypted (Noise protocol framework).', paths: [toVpn], packet: wgPacket(up, 'init', { sender: I }), time: 0, lesson: 'encapsulation' },
      { title: 'Handshake response', narration: 'The server answers with 92 bytes. One round trip and both sides share keys. Had mac1 been wrong, the server would have stayed silent: WireGuard does not answer strangers, so it does not even show up in a port scan.', paths: [fromVpn], packet: wgPacket(down, 'resp', { sender: R, receiver: I }), time: 0.0181, lesson: 'encapsulation' },
      { title: 'Inside the tunnel', narration: 'Now the browser opens a TCP connection to 198.51.100.10. This is what the packet looks like on the virtual wg0 interface before encryption: a plain IP packet from your tunnel address 10.8.0.2 (no Ethernet header on a tunnel).', paths: [['laptop']], packet: inner, time: 0.0185, capture: 'wg0 tunnel interface (decrypted)', lesson: 'encapsulation' },
      { title: 'On the café network', narration: 'The same SYN, encrypted and wrapped in UDP to the VPN server. The café, and anyone on its Wi-Fi, can see only that you talk to 203.0.113.50 on UDP 51820, and roughly how much.', paths: [toVpn], packet: wgPacket(up, 'data', { receiver: R, counter: 0, inner: inner.bytes.length }), time: 0.0186, capture: 'Café Wi-Fi (laptop ↔ router)', lesson: 'encapsulation' },
      { title: 'VPN server forwards it', narration: 'The VPN server decrypts the packet, NATs it to its own public address and sends it to the web server. To the website, you appear to come from the VPN server.', paths: [['vpn', 'server']], packet: P.tcp({ srcMac: '00:00:5e:00:53:50', dstMac: '00:00:5e:00:53:01', src: '203.0.113.50', dst: '198.51.100.10', sport: 61001, dport: 443, seq: 1234567, ack: 0, flags: ['SYN'], mss: 1380, window: 64860, ttl: 63 }), time: 0.0191, capture: 'VPN server ↔ web server', lesson: 'encapsulation' },
      { title: 'Keepalive', narration: 'With persistent keepalive enabled, an empty 32-byte transport message every 25 seconds keeps NAT mappings on the café router from expiring.', paths: [toVpn], packet: wgPacket(up, 'data', { receiver: R, counter: 1, inner: 0 }), time: 25.02, lesson: 'encapsulation' },
    ],
  };
}

export const MORE_SCENARIOS: Scenario[] = [
  lossScenario(),
  natScenario(),
  quicScenario(),
  ipv6Scenario(),
  wifiScenario(),
  vpnScenario(),
  sshScenario(),
  smtpScenario(),
  routingScenario(),
];
