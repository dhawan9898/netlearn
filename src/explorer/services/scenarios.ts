// Scenarios for data-centre overlays (VXLAN, MPLS), network access control (802.1X + RADIUS),
// switch housekeeping (LLDP, LACP), management (NTP, SNMP, syslog) and real-time apps (MQTT, WebSocket, SIP + RTP).
import { P } from '../packets';
import type { Scenario, SceneNode } from '../scenarios';
import { mplsPacket, vxlanPacket } from './overlay';
import { PAE_GROUP, REQ_AUTH_1, REQ_AUTH_9, STATE, attr, eapBytes, eapolPacket, macDash, radiusPacket } from './nac';
import { lacpPacket, lldpPacket, type LacpEnd } from './l2disc';
import { T0, ntpPacket, snmpPacket, syslogPacket } from './mgmt';
import { mqttSeg, rtpPacket, textSeg, wsAccept, wsFrame } from './apps';
import { TcpFlow, overUdp, type Nic } from './net';
import { ascii } from '../advanced/util';

/* ---------------- VXLAN ---------------- */

function vxlanScenario(): Scenario {
  const vmA = { name: 'VM A', mac: '52:54:00:0a:01:11', ip: '10.10.1.11' };
  const vmB = { name: 'VM B', mac: '52:54:00:0b:01:12', ip: '10.10.1.12' };
  const vtep1: Nic = { mac: 'a8:b4:56:01:00:11', ip: '192.0.2.11' };
  const vtep2: Nic = { mac: 'a8:b4:56:01:00:12', ip: '192.0.2.12' };
  const spineTo1 = 'a8:b4:56:0f:00:01';
  const VNI = 5010;
  const nodes: SceneNode[] = [
    { id: 'vma', label: 'VM A', sub: '10.10.1.11 · VNI 5010', kind: 'server', x: 100, y: 200 },
    { id: 'leaf1', label: 'Leaf 1 · VTEP', sub: 'underlay 192.0.2.11', kind: 'switch', x: 310, y: 200 },
    { id: 'spine', label: 'Spine', sub: 'routed IP underlay', kind: 'core', x: 500, y: 90 },
    { id: 'leaf2', label: 'Leaf 2 · VTEP', sub: 'underlay 192.0.2.12', kind: 'switch', x: 690, y: 200 },
    { id: 'vmb', label: 'VM B', sub: '10.10.1.12 · VNI 5010', kind: 'server', x: 900, y: 200 },
  ];
  const links: [string, string][] = [['vma', 'leaf1'], ['leaf1', 'spine'], ['spine', 'leaf2'], ['leaf2', 'vmb']];
  const over12 = [['leaf1', 'spine', 'leaf2']];
  const over21 = [['leaf2', 'spine', 'leaf1']];
  const arpReq = P.arpRequest(vmA, vmB.ip);
  const arpRep = P.arpReply(vmB, vmA);
  const ping = P.ping({ srcMac: vmA.mac, dstMac: vmB.mac, src: vmA.ip, dst: vmB.ip, ttl: 64, seq: 1 });
  const pong = P.ping({ srcMac: vmB.mac, dstMac: vmA.mac, src: vmB.ip, dst: vmA.ip, ttl: 64, seq: 1, reply: true });
  const out = (inner: typeof ping, sport: number, id: number) => vxlanPacket({ from: vtep1, to: vtep2, srcMac: vtep1.mac, dstMac: spineTo1, vni: VNI, sport, inner, id });
  const back = (inner: typeof ping, sport: number, id: number) => vxlanPacket({ from: vtep2, to: vtep1, srcMac: spineTo1, dstMac: vtep1.mac, vni: VNI, sport, inner, ttl: 63, id });
  const cap = 'Leaf 1 uplink to the spine';
  return {
    id: 'vxlan',
    category: 'Network',
    title: 'Data-centre overlay with VXLAN',
    tagline: 'Two VMs share a layer-2 segment across a routed fabric: Ethernet frames ride inside UDP.',
    protocols: ['Ethernet', 'IPv4', 'UDP', 'VXLAN', 'ARP', 'ICMP'],
    nodes,
    links,
    steps: [
      {
        title: 'VM A asks for VM B’s MAC',
        narration: 'VM A and VM B think they share one Ethernet segment, 10.10.1.0/24. In reality they sit on different racks, and between the racks there is only a routed IP network. VM A does the normal thing: it broadcasts an ARP request.',
        paths: [['vma', 'leaf1']],
        packet: arpReq,
        time: 0,
        lesson: 'tunnels-overlays',
        capture: 'VM A’s virtual NIC',
      },
      {
        title: 'Leaf 1 wraps the broadcast in VXLAN',
        narration: 'Leaf 1 is a VTEP (VXLAN tunnel endpoint). It maps VM A’s port to VNI 5010, then sends a copy of the broadcast to every other VTEP in that VNI: head-end replication. The whole original frame, MAC addresses and all, becomes the payload of a UDP datagram to port 4789. The spine routes it like any other IP packet and never looks inside.',
        paths: over12,
        packet: out(arpReq, 49731, 0x7a01),
        time: 0.00004,
        lesson: 'tunnels-overlays',
        capture: cap,
      },
      {
        title: 'Leaf 2 unwraps it for VM B',
        narration: 'Leaf 2 strips the outer Ethernet, IP, UDP and VXLAN headers, learns "52:54:00:0a:01:11 lives behind VTEP 192.0.2.11", and delivers the original broadcast to every port in VNI 5010. VM B receives exactly the frame VM A sent.',
        paths: [['leaf2', 'vmb']],
        packet: arpReq,
        time: 0.00009,
        lesson: 'tunnels-overlays',
        capture: 'VM B’s virtual NIC',
      },
      {
        title: 'The ARP reply comes back as unicast',
        narration: 'VM B answers. Leaf 2 already knows which VTEP VM A is behind, so this time it sends one unicast VXLAN packet straight to Leaf 1, no flooding. Large fabrics go further and use BGP EVPN to tell every VTEP about every MAC and IP in advance, so the first ARP never needs flooding at all.',
        paths: over21,
        packet: back(arpRep, 52104, 0x3c01),
        time: 0.00031,
        lesson: 'tunnels-overlays',
        capture: cap,
      },
      {
        title: 'Ping across the overlay',
        narration: 'Now VM A pings VM B. Count the headers: two Ethernet, two IPv4, a UDP and a VXLAN header, 50 bytes of overhead. That is why data-centre links run a larger MTU (often 9000), so 1500-byte VM frames still fit after encapsulation.',
        paths: over12,
        packet: out(ping, 61822, 0x7a02),
        time: 0.00042,
        lesson: 'tunnels-overlays',
        capture: cap,
      },
      {
        title: 'Reply, with a different UDP source port',
        narration: 'The reply uses another outer source port. VTEPs derive it from a hash of the inner headers, so different flows spread across all the equal-cost paths between leaves while each flow stays on one path and in order.',
        paths: over21,
        packet: back(pong, 50377, 0x3c02),
        time: 0.0006,
        lesson: 'tunnels-overlays',
        capture: cap,
      },
    ],
  };
}

/* ---------------- MPLS ---------------- */

function mplsScenario(): Scenario {
  const pc = { mac: '3c:22:fb:16:01:0a', ip: '172.16.1.10' };
  const srv = { mac: '00:50:56:16:02:0a', ip: '172.16.2.10' };
  const pe1 = { lan: '00:1e:7a:01:00:01', core: '00:1e:7a:01:00:02' };
  const p = { left: '00:1e:7a:0f:00:01', right: '00:1e:7a:0f:00:02' };
  const pe2 = { core: '00:1e:7a:02:00:02', lan: '00:1e:7a:02:00:01' };
  const nodes: SceneNode[] = [
    { id: 'pc', label: 'Branch PC', sub: 'Customer A · 172.16.1.10', kind: 'laptop', x: 90, y: 200 },
    { id: 'pe1', label: 'PE1 · provider edge', sub: 'VRF CustomerA', kind: 'isp', x: 300, y: 200 },
    { id: 'p', label: 'P · core router', sub: 'switches labels only', kind: 'core', x: 500, y: 200 },
    { id: 'pe2', label: 'PE2 · provider edge', sub: 'VRF CustomerA', kind: 'isp', x: 700, y: 200 },
    { id: 'srv', label: 'HQ server', sub: 'Customer A · 172.16.2.10', kind: 'server', x: 910, y: 200 },
  ];
  const links: [string, string][] = [['pc', 'pe1'], ['pe1', 'p'], ['p', 'pe2'], ['pe2', 'srv']];
  const req = (ttl: number, srcMac: string, dstMac: string) => P.ping({ srcMac, dstMac, src: pc.ip, dst: srv.ip, ttl, seq: 1 });
  const rep = (ttl: number, srcMac: string, dstMac: string) => P.ping({ srcMac, dstMac, src: srv.ip, dst: pc.ip, ttl, seq: 1, reply: true });
  return {
    id: 'mpls',
    category: 'Routing',
    title: 'MPLS L3VPN label switching',
    tagline: 'A provider carries a customer’s private network across its core using a two-label stack.',
    protocols: ['Ethernet', 'MPLS', 'IPv4', 'ICMP'],
    nodes,
    links,
    steps: [
      {
        title: 'A plain packet enters the provider',
        narration: 'Customer A has a branch and a headquarters, linked by a provider’s MPLS VPN. The branch PC pings the HQ server. To the customer, the provider looks like one big router: this is an ordinary IP packet to its default gateway, PE1.',
        paths: [['pc', 'pe1']],
        packet: req(64, pc.mac, pe1.lan),
        time: 0,
        lesson: 'tunnels-overlays',
        capture: 'branch LAN',
      },
      {
        title: 'PE1 pushes two labels',
        narration: 'PE1 looks up 172.16.2.10 in Customer A’s own routing table (a VRF) and finds it behind PE2. It pushes two labels: an inner VPN label (30), learned from PE2 through BGP, meaning "Customer A’s routes"; and an outer transport label (24005), learned through LDP, meaning "the way to PE2". The EtherType changes to 0x8847.',
        paths: [['pe1', 'p']],
        packet: mplsPacket({ srcMac: pe1.core, dstMac: p.left, labels: [{ label: 24005, ttl: 63, meaning: 'LDP: path to PE2 10.255.0.2' }, { label: 30, ttl: 63, meaning: 'VPN: CustomerA on PE2' }], inner: req(63, pe1.core, p.left), info: 'MPLS Label 24005 / 30 → ICMP Echo request 172.16.1.10 → 172.16.2.10' }),
        time: 0.0003,
        lesson: 'tunnels-overlays',
        capture: 'PE1 → P link',
      },
      {
        title: 'P pops the outer label (penultimate hop popping)',
        narration: 'The core router reads only the top label and does one exact-match lookup: 24005 in, pop, out towards PE2. It never reads the IP header, which is why two customers can both use 172.16.0.0/16 without conflict. Because PE2 is the next hop, P removes the transport label entirely (PHP), so PE2 saves a lookup. The TTL, decremented to 62, is copied into the exposed VPN label.',
        paths: [['p', 'pe2']],
        packet: mplsPacket({ srcMac: p.right, dstMac: pe2.core, labels: [{ label: 30, ttl: 62, meaning: 'VPN: CustomerA on PE2' }], inner: req(63, pe1.core, p.left), info: 'MPLS Label 30 → ICMP Echo request 172.16.1.10 → 172.16.2.10' }),
        time: 0.0005,
        lesson: 'tunnels-overlays',
        capture: 'P → PE2 link',
      },
      {
        title: 'PE2 pops the VPN label and delivers',
        narration: 'Label 30 tells PE2 which VRF the packet belongs to. It pops the label, routes in Customer A’s table and sends a plain IP packet to the HQ LAN. The IP TTL is now 61: in the default "uniform" model every label hop counted, so traceroute still shows the provider’s routers.',
        paths: [['pe2', 'srv']],
        packet: req(61, pe2.lan, srv.mac),
        time: 0.0007,
        lesson: 'tunnels-overlays',
        capture: 'HQ LAN',
      },
      {
        title: 'The reply takes its own labels',
        narration: 'Labels are one-directional and local to each router. On the way back PE2 pushes the VPN label PE1 advertised (41) and the LDP label towards PE1 (24010). Different numbers, same idea.',
        paths: [['pe2', 'p']],
        packet: mplsPacket({ srcMac: pe2.core, dstMac: p.right, labels: [{ label: 24010, ttl: 63, meaning: 'LDP: path to PE1 10.255.0.1' }, { label: 41, ttl: 63, meaning: 'VPN: CustomerA on PE1' }], inner: rep(63, pe2.core, p.right), info: 'MPLS Label 24010 / 41 → ICMP Echo reply 172.16.2.10 → 172.16.1.10' }),
        time: 0.0011,
        lesson: 'tunnels-overlays',
        capture: 'PE2 → P link',
      },
      {
        title: 'Back at the branch',
        narration: 'P pops 24010, PE1 pops 41 and the reply reaches the PC with TTL 61. Today many providers replace LDP with segment routing (labels carried in the IGP), but the forwarding you just watched is unchanged.',
        paths: [['p', 'pe1', 'pc']],
        packet: rep(61, pe1.lan, pc.mac),
        time: 0.0015,
        lesson: 'tunnels-overlays',
        capture: 'branch LAN',
      },
    ],
  };
}

/* ---------------- 802.1X + RADIUS ---------------- */

function dot1xScenario(): Scenario {
  const laptop = { mac: '3c:22:fb:9a:10:4e' };
  const sw: Nic = { mac: '00:1b:54:c2:7a:01', ip: '10.0.10.2' };
  const rad: Nic = { mac: '00:50:56:8a:64:0a', ip: '10.0.100.10' };
  const gw = '00:1b:54:c2:7a:fe';
  const swPortMac = '00:1b:54:c2:7a:15';
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Employee laptop', sub: 'supplicant · no access yet', kind: 'laptop', x: 120, y: 200 },
    { id: 'sw', label: 'Access switch', sub: 'authenticator · port Gi1/0/15', kind: 'switch', x: 450, y: 200 },
    { id: 'rad', label: 'RADIUS server', sub: 'authentication server · 10.0.100.10', kind: 'server', x: 860, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'sw'], ['sw', 'rad']];
  const toRad = { from: sw, to: rad, srcMac: sw.mac, dstMac: gw, ttl: 64, id: 0x2201 };
  const fromRad = { from: rad, to: sw, srcMac: gw, dstMac: sw.mac, ttl: 63, id: 0x6601 };
  const identity = 'alice@example.com';
  const called = `${macDash(sw.mac)}:corp`;
  return {
    id: 'dot1x',
    category: 'Security',
    title: 'Network access control with 802.1X',
    tagline: 'A switch port stays shut until a RADIUS server vouches for the device, then drops it into the right VLAN.',
    protocols: ['EAPOL', 'EAP', 'RADIUS', 'UDP', 'DHCP'],
    nodes,
    links,
    steps: [
      {
        title: 'EAPOL-Start',
        narration: 'An employee plugs into a wall socket. The switch port is up but "unauthorised": it drops everything except 802.1X frames. The laptop speeds things up by announcing itself with EAPOL-Start, sent to a reserved multicast address that switches always consume.',
        paths: [['laptop', 'sw']],
        packet: eapolPacket({ kind: 'start' }, { src: laptop.mac, dst: PAE_GROUP, info: 'Start' }),
        time: 0,
        lesson: 'wifi',
      },
      {
        title: 'EAP Request, Identity',
        narration: 'The switch (the authenticator) asks "who are you?". The switch never checks passwords itself: it relays between the laptop (the supplicant) and the RADIUS server.',
        paths: [['sw', 'laptop']],
        packet: eapolPacket({ kind: 'req-identity', id: 1 }, { src: swPortMac, dst: laptop.mac, info: 'Request, Identity' }),
        time: 0.0021,
        lesson: 'wifi',
      },
      {
        title: 'EAP Response, Identity',
        narration: 'The laptop answers with its user identity. This outer identity travels in clear text; the real credentials will only be sent inside an encrypted tunnel.',
        paths: [['laptop', 'sw']],
        packet: eapolPacket({ kind: 'resp-identity', id: 1, identity }, { src: laptop.mac, dst: PAE_GROUP, info: `Response, Identity (${identity})` }),
        time: 0.0153,
        lesson: 'wifi',
      },
      {
        title: 'RADIUS Access-Request',
        narration: 'The switch copies the EAP packet into a RADIUS Access-Request (UDP 1812) and adds context: its own IP, the port, the laptop’s MAC. A Message-Authenticator, an HMAC keyed with a secret shared by switch and server, protects the whole packet. The values in this capture are real: the shared secret is "testing123".',
        paths: [['sw', 'rad']],
        packet: radiusPacket(toRad, {
          code: 1,
          id: 60,
          auth: REQ_AUTH_1,
          attrs: [attr.userName(identity), attr.nasIp(sw.ip), attr.nasPort(50115), attr.serviceType(), attr.framedMtu(1400), attr.calledStation(called), attr.callingStation(macDash(laptop.mac)), attr.nasPortType(), attr.eap(eapBytes({ kind: 'resp-identity', id: 1, identity }), 'EAP Response, Identity'), attr.msgAuth()],
          info: 'Access-Request id=60, alice@example.com',
        }),
        time: 0.0158,
        lesson: 'wifi',
      },
      {
        title: 'RADIUS Access-Challenge',
        narration: 'The server picks an EAP method, PEAP, and challenges. The State attribute ties the next round to this one, and the Response Authenticator proves the answer came from a server that knows the secret.',
        paths: [['rad', 'sw']],
        packet: radiusPacket(fromRad, { code: 11, id: 60, auth: REQ_AUTH_1, attrs: [attr.eap(eapBytes({ kind: 'peap-start', id: 2 }), 'EAP Request, PEAP Start'), attr.state(STATE), attr.msgAuth()], info: 'Access-Challenge id=60' }),
        time: 0.0189,
        lesson: 'wifi',
      },
      {
        title: 'EAP Request, PEAP Start',
        narration: 'Relayed to the laptop. Next, about eight round trips run a TLS handshake with the RADIUS server through the switch (the laptop must check the server’s certificate, or anyone could impersonate it), then an MSCHAPv2 password exchange inside that tunnel. Not shown: they are encrypted anyway.',
        paths: [['sw', 'laptop']],
        packet: eapolPacket({ kind: 'peap-start', id: 2 }, { src: swPortMac, dst: laptop.mac, info: 'Request, Protected EAP (EAP-PEAP)' }),
        time: 0.0192,
        lesson: 'wifi',
      },
      {
        title: 'RADIUS Access-Accept with a VLAN',
        narration: 'Password verified. The Access-Accept carries EAP-Success plus authorisation: three Tunnel attributes that mean "put this port in VLAN 20". The server could equally pick a guest VLAN, apply an ACL, or reject. Keys for MACsec or Wi-Fi encryption would also travel here (MS-MPPE attributes, omitted).',
        paths: [['rad', 'sw']],
        packet: radiusPacket(fromRad, { code: 2, id: 69, auth: REQ_AUTH_9, attrs: [attr.userName(identity), attr.tunnelType(), attr.tunnelMedium(), attr.tunnelGroup('20'), attr.eap(eapBytes({ kind: 'success', id: 11 }), 'EAP Success'), attr.msgAuth()], info: 'Access-Accept id=69, VLAN 20' }),
        time: 0.1873,
        lesson: 'wifi',
      },
      {
        title: 'EAP Success: the port opens',
        narration: 'The switch tells the laptop it is in, moves the port to VLAN 20 and marks it authorised. Wi-Fi "WPA2/WPA3-Enterprise" is this exact exchange, with the access point as authenticator instead of a switch.',
        paths: [['sw', 'laptop']],
        packet: eapolPacket({ kind: 'success', id: 11 }, { src: swPortMac, dst: laptop.mac, info: 'Success' }),
        time: 0.1876,
        lesson: 'wifi',
      },
      {
        title: 'Normal traffic starts: DHCP',
        narration: 'Only now does the switch forward ordinary frames, and the laptop’s first one is a DHCP Discover, answered from VLAN 20’s address pool. If the laptop disconnects or sends EAPOL-Logoff, the port locks again.',
        paths: [['laptop', 'sw']],
        packet: P.dhcp('discover', { clientMac: laptop.mac, serverMac: gw, server: '10.20.0.1', offered: '10.20.0.57', router: '10.20.0.1', dns: '10.0.100.53', xid: 0x5e1d0a11 }),
        time: 0.1921,
        lesson: 'dhcp',
      },
    ],
  };
}

/* ---------------- LLDP + LACP ---------------- */

function linkScenario(): Scenario {
  const sw1 = { chassis: '00:1a:2b:10:00:00', p49: '00:1a:2b:10:00:31' };
  const sw2 = { chassis: '00:1a:2b:20:00:00', p1: '00:1a:2b:20:00:19' };
  const nodes: SceneNode[] = [
    { id: 'srv', label: 'File server', sub: '10.0.20.5', kind: 'server', x: 100, y: 200 },
    { id: 'sw1', label: 'dist-sw1', sub: 'Te1/0/49-50 · Po1', kind: 'switch', x: 360, y: 200 },
    { id: 'sw2', label: 'access-sw2', sub: 'Te1/1/1-2 · Po1', kind: 'switch', x: 640, y: 200 },
    { id: 'pc', label: 'Office PCs', sub: 'VLAN 20', kind: 'laptop', x: 900, y: 200 },
  ];
  const links: [string, string][] = [['srv', 'sw1'], ['sw1', 'sw2'], ['sw2', 'pc']];
  const a: LacpEnd = { prio: 32768, mac: sw1.chassis, key: 1, portPrio: 32768, port: 49, state: 0x45 };
  const b: LacpEnd = { prio: 32768, mac: sw2.chassis, key: 1, portPrio: 32768, port: 1, state: 0x0d };
  const r = [['sw1', 'sw2']];
  const l = [['sw2', 'sw1']];
  return {
    id: 'link-mgmt',
    category: 'Network',
    title: 'Switch neighbours: LLDP and LACP',
    tagline: 'Two switches discover each other, then bundle two cables into one logical link.',
    protocols: ['LLDP', 'LACP'],
    nodes,
    links,
    steps: [
      {
        title: 'LLDP from dist-sw1',
        narration: 'Two cables now connect dist-sw1 and access-sw2. The first thing each switch does on a new link is advertise itself with LLDP: its name, the port, its capabilities and a management address. Nothing is negotiated; each side just records what it hears.',
        paths: r,
        packet: lldpPacket({ chassisMac: sw1.chassis, srcMac: sw1.p49, port: 'Te1/0/49', portDesc: 'Po1 member to access-sw2', sysName: 'dist-sw1', mgmtIp: '10.0.0.11', ifIndex: 49 }),
        time: 0,
        lesson: 'network-ops',
      },
      {
        title: 'LLDP from access-sw2',
        narration: 'The other side does the same. Now `show lldp neighbors` on either switch shows exactly which port the cable lands in, which turns "where does this cable go?" from a walk to the wiring closet into one command. Monitoring systems use it to draw the network map.',
        paths: l,
        packet: lldpPacket({ chassisMac: sw2.chassis, srcMac: sw2.p1, port: 'Te1/1/1', portDesc: 'Po1 member to dist-sw1', sysName: 'access-sw2', mgmtIp: '10.0.0.21', ifIndex: 1 }),
        time: 0.012,
        lesson: 'network-ops',
      },
      {
        title: 'LACP: dist-sw1 proposes a bundle',
        narration: 'Without help, spanning tree would block one of the two cables to prevent a loop. LACP makes them one logical link instead. dist-sw1 is Active and willing to aggregate, but has not heard a partner yet, so its partner fields are empty and it is "Defaulted".',
        paths: r,
        packet: lacpPacket(sw1.p49, a),
        time: 0.5,
        lesson: 'network-ops',
      },
      {
        title: 'LACP: access-sw2 answers, in sync',
        narration: 'access-sw2 echoes what it heard as its partner and reports itself in Synchronization: it agrees this port belongs in the bundle with key 1. If the two cables went to different switches, the system IDs would not match and LACP would refuse to bundle them, catching a cabling mistake.',
        paths: l,
        packet: lacpPacket(sw2.p1, b, a),
        time: 0.5004,
        lesson: 'network-ops',
      },
      {
        title: 'LACP: dist-sw1 starts collecting and distributing',
        narration: 'dist-sw1 now sees itself correctly reflected, so it moves to Collecting and Distributing: it will send and receive traffic on this member.',
        paths: r,
        packet: lacpPacket(sw1.p49, { ...a, state: 0x3d }, b),
        time: 0.5011,
        lesson: 'network-ops',
      },
      {
        title: 'LACP: both ends forwarding',
        narration: 'access-sw2 follows. The same exchange runs on the second cable, and Port-channel 1 comes up with 20 Gbit/s. Each flow is hashed (by MAC, IP or ports) onto one member, so one flow never exceeds 10 Gbit/s, but many flows share both. If a cable fails, LACPDUs stop and its flows move to the survivor within a second or two.',
        paths: l,
        packet: lacpPacket(sw2.p1, { ...b, state: 0x3d }, { ...a, state: 0x3d }),
        time: 0.5015,
        lesson: 'network-ops',
      },
    ],
  };
}

/* ---------------- NTP, SNMP, syslog ---------------- */

function netopsScenario(): Scenario {
  const rtr: Nic = { mac: '00:1e:7a:aa:00:01', ip: '10.0.100.1' };
  const ntp: Nic = { mac: '00:50:56:8a:7b:23', ip: '10.0.100.123' };
  const nms: Nic = { mac: '00:50:56:8a:32:50', ip: '10.0.100.50' };
  const nodes: SceneNode[] = [
    { id: 'rtr', label: 'core-rtr', sub: '10.0.100.1 · managed device', kind: 'router', x: 130, y: 200 },
    { id: 'msw', label: 'Management switch', sub: 'VLAN 100', kind: 'switch', x: 470, y: 200 },
    { id: 'ntp', label: 'NTP server', sub: 'stratum 1 · GPS · 10.0.100.123', kind: 'server', x: 850, y: 80 },
    { id: 'nms', label: 'Monitoring server', sub: 'SNMP + syslog · 10.0.100.50', kind: 'server', x: 850, y: 320 },
  ];
  const links: [string, string][] = [['rtr', 'msw'], ['msw', 'ntp'], ['msw', 'nms']];
  const toNtp = [['rtr', 'msw', 'ntp']];
  const fromNtp = [['ntp', 'msw', 'rtr']];
  const toNms = [['rtr', 'msw', 'nms']];
  const fromNms = [['nms', 'msw', 'rtr']];
  // The router's clock is 250 ms slow. One-way delay is 10 ms; the server takes 0.1 ms to answer.
  const T1 = T0;
  const T2 = T0 + 0.26;
  const T3 = T0 + 0.2601;
  const ifOper = '1.3.6.1.2.1.2.2.1.8.2';
  return {
    id: 'netops',
    category: 'Network',
    title: 'Monitoring a network: NTP, SNMP and syslog',
    tagline: 'A router sets its clock, answers a monitoring poll, and reports a failed link two ways.',
    protocols: ['UDP', 'NTP', 'SNMP', 'Syslog'],
    nodes,
    links,
    steps: [
      {
        title: 'NTP client request',
        narration: 'Before anything else, the router sets its clock. Logs from a hundred devices are useless if their clocks disagree. It sends an NTP request carrying T1, its own transmit time.',
        paths: toNtp,
        packet: ntpPacket({ from: rtr, to: ntp }, false, { origin: 0, receive: 0, transmit: T1 }, 'NTP Version 4, client'),
        time: 0,
        lesson: 'network-ops',
      },
      {
        title: 'NTP server response',
        narration: 'The server stamps T2 (arrival) and T3 (departure) and echoes T1. The router notes T4 when the reply lands, 20.1 ms after T1 by its own clock. Offset = ((T2 − T1) + (T3 − T4)) / 2 = +250 ms, so the router is a quarter second slow. Round-trip delay = (T4 − T1) − (T3 − T2) = 20 ms. The router slews its clock gently rather than jumping, so timestamps never go backwards.',
        paths: fromNtp,
        packet: ntpPacket({ from: ntp, to: rtr }, true, { origin: T1, receive: T2, transmit: T3 }, 'NTP Version 4, server'),
        time: 0.0201,
        lesson: 'network-ops',
      },
      {
        title: 'SNMP GetRequest',
        narration: 'Every five minutes the monitoring server polls the router: uptime, the inbound byte counter and the state of interface 2. Each value has an OID, an address in a global tree of management objects. SNMPv2c authenticates with a community string in clear text, so it must stay on a management network; SNMPv3 adds real security.',
        paths: fromNms,
        packet: snmpPacket({ from: nms, to: rtr }, 'get', 18642, [
          { oid: '1.3.6.1.2.1.1.3.0', name: 'sysUpTime.0', value: { t: 'null' } },
          { oid: '1.3.6.1.2.1.2.2.1.10.2', name: 'ifInOctets.2', value: { t: 'null' } },
          { oid: ifOper, name: 'ifOperStatus.2', value: { t: 'null' } },
        ], 'get-request 1.3.6.1.2.1.1.3.0 1.3.6.1.2.1.2.2.1.10.2 1.3.6.1.2.1.2.2.1.8.2'),
        time: 61.2,
        lesson: 'network-ops',
      },
      {
        title: 'SNMP Response',
        narration: 'The router fills in the values. ifInOctets is a counter that only ever goes up: the poller subtracts the previous reading and divides by the interval to graph traffic. A 32-bit counter wraps after 4 GB, every 3.4 seconds at 10 Gbit/s, which is why fast links use the 64-bit ifHCInOctets.',
        paths: toNms,
        packet: snmpPacket({ from: rtr, to: nms }, 'response', 18642, [
          { oid: '1.3.6.1.2.1.1.3.0', name: 'sysUpTime.0', value: { t: 'ticks', v: 123456789 }, desc: 'Hundredths of a second since the agent started.' },
          { oid: '1.3.6.1.2.1.2.2.1.10.2', name: 'ifInOctets.2', value: { t: 'counter', v: 3456789012 } },
          { oid: ifOper, name: 'ifOperStatus.2', value: { t: 'int', v: 1, shown: 'up (1)' } },
        ], 'get-response 1.3.6.1.2.1.1.3.0 1.3.6.1.2.1.2.2.1.10.2 1.3.6.1.2.1.2.2.1.8.2'),
        time: 61.2012,
        lesson: 'network-ops',
      },
      {
        title: 'Link down: a syslog message',
        narration: 'Two minutes later, interface 2 loses its link. The router writes a log line and also sends it to the syslog server on UDP 514. The PRI field <187> packs facility local7 and severity 3 (error). Thanks to NTP, its timestamp lines up with every other device’s logs.',
        paths: toNms,
        packet: syslogPacket({ from: rtr, to: nms }, { facility: 23, severity: 3, time: '2026-12-06T08:02:31.004Z', host: 'core-rtr', app: 'LINK', msg: '%LINK-3-UPDOWN: Interface TenGigE0/0/2, changed state to down' }),
        time: 181.9,
        lesson: 'network-ops',
      },
      {
        title: 'Link down: an SNMP trap',
        narration: 'At the same moment the router sends an SNMPv2 trap to port 162: a linkDown notification naming the interface. Polling finds problems within minutes; traps and syslog report them within milliseconds. Neither is acknowledged on UDP, which is why monitoring systems use both, and keep polling as a safety net.',
        paths: toNms,
        packet: snmpPacket({ from: rtr, to: nms }, 'trap', 7331, [
          { oid: '1.3.6.1.2.1.1.3.0', name: 'sysUpTime.0', value: { t: 'ticks', v: 123468871 } },
          { oid: '1.3.6.1.6.3.1.1.4.1.0', name: 'snmpTrapOID.0', value: { t: 'oid', v: '1.3.6.1.6.3.1.1.5.3', shown: '1.3.6.1.6.3.1.1.5.3 (linkDown)' }, desc: 'Which notification this is. linkDown is defined in IF-MIB.' },
          { oid: '1.3.6.1.2.1.2.2.1.1.2', name: 'ifIndex.2', value: { t: 'int', v: 2 } },
          { oid: '1.3.6.1.2.1.2.2.1.7.2', name: 'ifAdminStatus.2', value: { t: 'int', v: 1, shown: 'up (1)' }, desc: 'Administratively up: nobody shut it down on purpose.' },
          { oid: ifOper, name: 'ifOperStatus.2', value: { t: 'int', v: 2, shown: 'down (2)' }, desc: 'But operationally down: the link really failed.' },
        ], 'snmpV2-trap linkDown ifIndex 2'),
        time: 181.9003,
        lesson: 'network-ops',
      },
    ],
  };
}

/* ---------------- MQTT ---------------- */

function mqttScenario(): Scenario {
  const sensor: Nic = { mac: '24:0a:c4:5e:12:40', ip: '192.168.1.40' };
  const broker: Nic = { mac: 'dc:a6:32:10:00:10', ip: '192.168.1.10' };
  const dash: Nic = { mac: '3c:22:fb:9a:10:4e', ip: '192.168.1.20' };
  const nodes: SceneNode[] = [
    { id: 'sensor', label: 'Thermostat sensor', sub: '192.168.1.40 · publisher', kind: 'tv', x: 120, y: 200 },
    { id: 'broker', label: 'MQTT broker', sub: '192.168.1.10:1883', kind: 'server', x: 500, y: 200 },
    { id: 'dash', label: 'Home dashboard', sub: '192.168.1.20 · subscriber', kind: 'laptop', x: 880, y: 200 },
  ];
  const links: [string, string][] = [['sensor', 'broker'], ['broker', 'dash']];
  const s = new TcpFlow(sensor, broker, 50211, 1883, 0x1a2b3c4d, 0x5e6f7081, ['', 'mqtt']);
  const d = new TcpFlow(dash, broker, 49870, 1883, 0x11223344, 0x55667788, ['', 'mqtt']);
  const topic = 'home/livingroom/temperature';
  const up = [['sensor', 'broker']];
  const down = [['broker', 'sensor']];
  return {
    id: 'mqtt',
    category: 'Everyday',
    title: 'IoT sensor publishing with MQTT',
    tagline: 'A thermostat publishes a reading once; a broker delivers it to every subscriber.',
    protocols: ['TCP', 'MQTT'],
    nodes,
    links,
    steps: [
      {
        title: 'CONNECT',
        narration: 'A battery-powered sensor wakes up and opens a TCP connection to the broker on port 1883 (handshake not shown). MQTT is publish/subscribe: devices never talk to each other directly, only to the broker. The CONNECT names the client and sets a 60-second keep-alive.',
        paths: up,
        packet: s.send(true, mqttSeg({ kind: 'connect', clientId: 'thermo-livingroom', user: 'sensor', pass: 's3cret' }), 'MQTT', 'Connect Command'),
        time: 0,
        lesson: 'realtime-apps',
      },
      {
        title: 'CONNACK',
        narration: 'Accepted. Four bytes. MQTT was designed in 1999 for oil pipelines over satellite links, so every byte counts.',
        paths: down,
        packet: s.send(false, mqttSeg({ kind: 'connack' }), 'MQTT', 'Connect Ack'),
        time: 0.0021,
        lesson: 'realtime-apps',
      },
      {
        title: 'Dashboard subscribes',
        narration: 'The home dashboard, already connected, subscribes to home/+/temperature. The + wildcard matches any single level, so one subscription covers every room. It asks for QoS 1: at least once.',
        paths: [['dash', 'broker']],
        packet: d.send(true, mqttSeg({ kind: 'subscribe', pid: 7, filter: 'home/+/temperature', qos: 1 }), 'MQTT', 'Subscribe Request (id=7) [home/+/temperature]'),
        time: 0.0102,
        lesson: 'realtime-apps',
      },
      {
        title: 'SUBACK',
        narration: 'The broker grants QoS 1.',
        paths: [['broker', 'dash']],
        packet: d.send(false, mqttSeg({ kind: 'suback', pid: 7, qos: 1 }), 'MQTT', 'Subscribe Ack (id=7)'),
        time: 0.0109,
        lesson: 'realtime-apps',
      },
      {
        title: 'PUBLISH a reading',
        narration: 'The sensor publishes 21.5 °C to home/livingroom/temperature with QoS 1 and the Retain flag. It neither knows nor cares who is listening: there may be zero subscribers or a thousand.',
        paths: up,
        packet: s.send(true, mqttSeg({ kind: 'publish', pid: 1, topic, payload: '{"celsius":21.5}', qos: 1, retain: true }), 'MQTT', `Publish Message (id=1) [${topic}]`),
        time: 0.0301,
        lesson: 'realtime-apps',
      },
      {
        title: 'PUBACK to the sensor',
        narration: 'The broker has the message, so the sensor can stop holding it and go back to sleep. Without this ack, the sensor would resend with the DUP flag set.',
        paths: down,
        packet: s.send(false, mqttSeg({ kind: 'puback', pid: 1 }), 'MQTT', 'Publish Ack (id=1)'),
        time: 0.0312,
        lesson: 'realtime-apps',
      },
      {
        title: 'Broker forwards to the subscriber',
        narration: 'The broker matches the topic against every subscription and sends its own PUBLISH to the dashboard, with its own message id. Retain is cleared on live deliveries; it is set only when a new subscriber receives the stored last value.',
        paths: [['broker', 'dash']],
        packet: d.send(false, mqttSeg({ kind: 'publish', pid: 1, topic, payload: '{"celsius":21.5}', qos: 1, retain: false }), 'MQTT', `Publish Message (id=1) [${topic}]`),
        time: 0.0315,
        lesson: 'realtime-apps',
      },
      {
        title: 'Dashboard acknowledges',
        narration: 'QoS is hop by hop: sensor to broker, then broker to dashboard, each acknowledged separately.',
        paths: [['dash', 'broker']],
        packet: d.send(true, mqttSeg({ kind: 'puback', pid: 1 }), 'MQTT', 'Publish Ack (id=1)'),
        time: 0.0331,
        lesson: 'realtime-apps',
      },
      {
        title: 'Keep-alive ping',
        narration: 'With nothing to say for a minute, a client sends PINGREQ (2 bytes) and the broker answers PINGRESP. This keeps NAT entries alive and lets both sides notice a dead connection. If the sensor vanishes, the broker can publish its "last will" message, such as status = offline.',
        paths: up,
        packet: s.send(true, mqttSeg({ kind: 'pingreq' }), 'MQTT', 'Ping Request'),
        time: 60.03,
        lesson: 'realtime-apps',
      },
      {
        title: 'PINGRESP',
        narration: 'Still connected.',
        paths: down,
        packet: s.send(false, mqttSeg({ kind: 'pingresp' }), 'MQTT', 'Ping Response'),
        time: 60.0321,
        lesson: 'realtime-apps',
      },
    ],
  };
}

/* ---------------- WebSocket ---------------- */

function websocketScenario(): Scenario {
  const laptop: Nic = { mac: '3c:22:fb:9a:10:4e', ip: '192.168.1.20' };
  const server: Nic = { mac: '00:00:00:00:00:00', ip: '198.51.100.40' };
  const routerMac = 'a4:91:b1:3e:00:01';
  const f = new TcpFlow(laptop, server, 51888, 80, 0x7c3e9a01, 0x24d1f00d, ['', 'http'], { clientSide: routerMac, serverSide: routerMac }, { c: 64, s: 52 });
  const key = 'dGhlIHNhbXBsZSBub25jZQ==';
  const accept = wsAccept(key);
  const nodes: SceneNode[] = [
    { id: 'laptop', label: 'Your browser', sub: '192.168.1.20', kind: 'laptop', x: 110, y: 200 },
    { id: 'router', label: 'Home router', sub: 'NAT', kind: 'router', x: 360, y: 200 },
    { id: 'internet', label: 'Internet', sub: '', kind: 'cloud', x: 620, y: 200 },
    { id: 'server', label: 'Chat server', sub: 'chat.example.com · 198.51.100.40', kind: 'server', x: 890, y: 200 },
  ];
  const links: [string, string][] = [['laptop', 'router'], ['router', 'internet'], ['internet', 'server']];
  const up = [['laptop', 'router', 'internet', 'server']];
  const down = [['server', 'internet', 'router', 'laptop']];
  const httpNotes = {
    'GET ': 'An ordinary HTTP/1.1 request, so it passes through proxies and firewalls like any web request.',
    'Upgrade:': 'Asks the server to switch this TCP connection to a different protocol.',
    'Connection:': 'Tells intermediaries the Upgrade header is for this hop.',
    'Sec-WebSocket-Key:': 'A random 16-byte value, base64 encoded. Not for security: it proves the server really speaks WebSocket and is not a confused HTTP cache.',
    'Sec-WebSocket-Version:': 'Version 13 is RFC 6455, the only one in use.',
    'Origin:': 'The page that opened the socket. Servers must check it, because browsers do not apply the same-origin policy to WebSockets.',
    'HTTP/1.1 101': '101: from the next byte on, this connection no longer speaks HTTP.',
    'Sec-WebSocket-Accept:': `base64(SHA-1(key + "${'258EAFA5-E914-47DA-95CA-C5AB0DC85B11'}")). Computed here for real: ${accept}.`,
  };
  const t = (txt: string) => ascii(txt);
  const json1 = '{"type":"chat","text":"Hi Bob!"}';
  const json2 = '{"type":"chat","from":"bob","text":"Hey Alice"}';
  return {
    id: 'websocket',
    category: 'Everyday',
    title: 'Live chat over WebSocket',
    tagline: 'One HTTP request upgrades to a full-duplex channel where the server can push at any time.',
    protocols: ['TCP', 'HTTP', 'WebSocket'],
    nodes,
    links,
    steps: [
      {
        title: 'HTTP Upgrade request',
        narration: 'A chat page needs messages to arrive the moment they are sent, but plain HTTP only answers requests. The page runs new WebSocket("ws://chat.example.com/chat"), and the browser sends an HTTP GET asking to upgrade. Real sites use wss:// (the same thing inside TLS); this capture uses ws:// so you can read it.',
        paths: up,
        packet: f.send(true, textSeg('http', 'Hypertext Transfer Protocol', 'GET /chat HTTP/1.1', ['GET /chat HTTP/1.1', 'Host: chat.example.com', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13', 'Origin: http://chat.example.com', ''], httpNotes), 'HTTP', 'GET /chat HTTP/1.1'),
        time: 0,
        lesson: 'realtime-apps',
      },
      {
        title: '101 Switching Protocols',
        narration: 'The server agrees and proves it understood by hashing the key with a fixed GUID. After this response the same TCP connection carries WebSocket frames in both directions, for as long as the page stays open.',
        paths: down,
        packet: f.send(false, textSeg('http', 'Hypertext Transfer Protocol', 'HTTP/1.1 101 Switching Protocols', ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, ''], httpNotes), 'HTTP', 'HTTP/1.1 101 Switching Protocols'),
        time: 0.0213,
        lesson: 'realtime-apps',
      },
      {
        title: 'Browser sends a message (masked)',
        narration: 'Alice types a message. It goes as a single text frame: a 2-byte header, a 4-byte masking key, and the payload XORed with that key. Every frame from a browser must be masked; the inspector shows both the wire bytes and the decoded text.',
        paths: up,
        packet: f.send(true, wsFrame({ opcode: 1, payload: t(json1), mask: [0x37, 0xfa, 0x21, 0x3d], shown: json1 }), 'WebSocket', 'WebSocket Text [FIN] [MASKED]'),
        time: 4.112,
        lesson: 'realtime-apps',
      },
      {
        title: 'Server pushes a message',
        narration: 'Bob replies from his own browser, and the server pushes it to Alice without any request from her. This is what WebSocket is for: no polling, no new connections, just 2 bytes of framing per message.',
        paths: down,
        packet: f.send(false, wsFrame({ opcode: 1, payload: t(json2), shown: json2 }), 'WebSocket', 'WebSocket Text [FIN]'),
        time: 7.904,
        lesson: 'realtime-apps',
      },
      {
        title: 'Ping',
        narration: 'Idle connections get silently dropped by NAT routers and load balancers. So the server sends a ping control frame every so often...',
        paths: down,
        packet: f.send(false, wsFrame({ opcode: 9, payload: t('hb'), shown: 'hb' }), 'WebSocket', 'WebSocket Ping [FIN]'),
        time: 37.904,
        lesson: 'realtime-apps',
      },
      {
        title: 'Pong',
        narration: '...and the browser must answer with a pong carrying the same payload. Browsers do this automatically; page code never sees it.',
        paths: up,
        packet: f.send(true, wsFrame({ opcode: 10, payload: t('hb'), mask: [0x9e, 0x04, 0x6b, 0xd2], shown: 'hb' }), 'WebSocket', 'WebSocket Pong [FIN] [MASKED]'),
        time: 37.926,
        lesson: 'realtime-apps',
      },
      {
        title: 'Close',
        narration: 'Alice closes the tab. The browser sends a close frame with status code 1000 (normal closure). The server echoes a close, then the TCP connection is torn down with FINs as usual.',
        paths: up,
        packet: f.send(true, wsFrame({ opcode: 8, payload: [0x03, 0xe8], mask: [0x5c, 0x11, 0xa0, 0x7e], shown: '1000 (Normal Closure)' }), 'WebSocket', 'WebSocket Connection Close [FIN] [MASKED]'),
        time: 52.3,
        lesson: 'realtime-apps',
      },
      {
        title: 'Server echoes the close',
        narration: 'Both sides have agreed to close. Compare this with HTTP/2 server push or Server-Sent Events: SSE is simpler but one-way; WebSocket is two-way and works for chat, games, live dashboards and collaborative editors.',
        paths: down,
        packet: f.send(false, wsFrame({ opcode: 8, payload: [0x03, 0xe8], shown: '1000 (Normal Closure)' }), 'WebSocket', 'WebSocket Connection Close [FIN]'),
        time: 52.3214,
        lesson: 'realtime-apps',
      },
    ],
  };
}

/* ---------------- SIP + RTP ---------------- */

function voipScenario(): Scenario {
  const alice: Nic = { mac: '80:5e:c0:21:00:21', ip: '10.20.0.21' };
  const bob: Nic = { mac: '80:5e:c0:22:00:22', ip: '10.20.0.22' };
  const pbx: Nic = { mac: '00:50:56:20:00:05', ip: '10.20.0.5' };
  const nodes: SceneNode[] = [
    { id: 'alice', label: 'Alice’s IP phone', sub: '10.20.0.21 · ext 201', kind: 'phone', x: 120, y: 280 },
    { id: 'sw', label: 'Office switch', sub: 'voice VLAN', kind: 'switch', x: 500, y: 280 },
    { id: 'bob', label: 'Bob’s IP phone', sub: '10.20.0.22 · ext 202', kind: 'phone', x: 880, y: 280 },
    { id: 'pbx', label: 'SIP proxy / PBX', sub: '10.20.0.5', kind: 'server', x: 500, y: 80 },
  ];
  const links: [string, string][] = [['alice', 'sw'], ['sw', 'bob'], ['sw', 'pbx']];
  const callId = '3848276298220188511@10.20.0.21';
  const from = 'From: "Alice" <sip:alice@office.example>;tag=9fxced76sl';
  const to = 'To: <sip:bob@office.example>';
  const toTag = `${to};tag=314159`;
  const viaA = 'Via: SIP/2.0/UDP 10.20.0.21:5060;branch=z9hG4bK74bf9';
  const viaP = 'Via: SIP/2.0/UDP 10.20.0.5:5060;branch=z9hG4bK4b43c2ff8.1';
  const rr = 'Record-Route: <sip:10.20.0.5;lr>';
  const sdp = (user: string, ip: string, port: number, fmts: string, maps: string[], id: number) =>
    ['v=0', `o=${user} ${id} ${id} IN IP4 ${ip}`, 's=-', `c=IN IP4 ${ip}`, 't=0 0', `m=audio ${port} RTP/AVP ${fmts}`, ...maps, 'a=ptime:20', 'a=sendrecv', ''].join('\r\n');
  const offer = sdp('alice', alice.ip, 49170, '0 8 101', ['a=rtpmap:0 PCMU/8000', 'a=rtpmap:8 PCMA/8000', 'a=rtpmap:101 telephone-event/8000'], 2890844526);
  const answer = sdp('bob', bob.ip, 51372, '0 101', ['a=rtpmap:0 PCMU/8000', 'a=rtpmap:101 telephone-event/8000'], 2890844527);
  const notes: Record<string, string> = {
    INVITE: 'The method and the Request-URI: who is being called. SIP looks like HTTP on purpose.',
    'Via:': 'Every hop adds its own Via. Responses retrace the Via list in reverse, so they find their way back without any routing state.',
    'Max-Forwards:': 'Like IP TTL, for SIP hops.',
    'From:': 'The caller. The tag identifies this side of the dialog.',
    'To:': 'The callee. The callee adds its own tag when it answers.',
    'Call-ID:': 'Unique per call. With the two tags it identifies the dialog.',
    'CSeq:': 'Orders requests within the dialog and matches responses to requests.',
    'Contact:': 'Where to reach this phone directly for later requests.',
    'Record-Route:': 'The proxy asks to stay in the path for the rest of the call (for billing, call transfer, logging).',
    'Route:': 'Follows the Record-Route set: send this through the proxy.',
    'Content-Type:': 'The body is SDP: a description of the media session.',
    'Content-Length:': 'Body length in bytes. Mandatory over UDP.',
    'SIP/2.0 100': 'Provisional: "I am working on it", which stops the caller retransmitting the INVITE.',
    'SIP/2.0 180': 'Provisional: Bob’s phone is ringing. Alice hears ringback tone.',
    'SIP/2.0 200': 'Final: answered.',
    ACK: 'Confirms the 200 OK. The three-way INVITE / 200 / ACK handshake is complete.',
    BYE: 'Hang up. Either side can send it.',
  };
  const sdpNotes: Record<string, string> = {
    'o=': 'Origin: who created this session description, with a session ID and version.',
    'c=': 'Connection: the IP address where this phone wants to receive audio.',
    'm=': 'Media: audio on this UDP port, carried by RTP, with these payload types in order of preference.',
    'a=rtpmap:0': 'Payload type 0 = G.711 µ-law at 8 kHz.',
    'a=rtpmap:8': 'Payload type 8 = G.711 A-law (common in Europe).',
    'a=rtpmap:101': 'Keypad digits sent as events (RFC 4733), not as tones in the audio.',
    'a=ptime': '20 ms of audio per packet: 50 packets per second each way.',
  };
  const sip = (h: { from: Nic; to: Nic }, lines: string[], summary: string, body?: string) => {
    const all = body ? [...lines, 'Content-Type: application/sdp', `Content-Length: ${body.length}`, ''] : [...lines, 'Content-Length: 0', ''];
    const seg = textSeg('sip', 'Session Initiation Protocol', summary, all, notes, body ? { text: body, title: 'Message body (SDP)', notes: sdpNotes } : undefined);
    return overUdp(h, 5060, 5060, seg, body ? 'SIP/SDP' : 'SIP', ['sip', 'sip'], summary);
  };
  const toPbx = [['alice', 'sw', 'pbx']];
  const fromPbx = [['pbx', 'sw', 'alice']];
  const viaPbxFromBob = [['bob', 'sw', 'pbx', 'sw', 'alice']];
  const viaPbxToBob = [['alice', 'sw', 'pbx', 'sw', 'bob']];
  const ssrcA = 0x5ec1a7e3;
  const ssrcB = 0x2b9d04c6;
  return {
    id: 'voip',
    category: 'Everyday',
    title: 'Phone call with SIP and RTP',
    tagline: 'SIP sets up the call through a proxy; the voice itself flows directly between the phones over RTP.',
    protocols: ['UDP', 'SIP', 'SDP', 'RTP'],
    nodes,
    links,
    steps: [
      {
        title: 'INVITE with an SDP offer',
        narration: 'Alice dials extension 202. Her phone sends a SIP INVITE to the office proxy. The body is SDP, an offer: "send my audio to 10.20.0.21 port 49170, and I can do PCMU, PCMA or keypad events".',
        paths: toPbx,
        packet: sip({ from: alice, to: pbx }, ['INVITE sip:bob@office.example SIP/2.0', viaA, 'Max-Forwards: 70', from, to, `Call-ID: ${callId}`, 'CSeq: 2 INVITE', 'Contact: <sip:alice@10.20.0.21:5060>'], 'Request: INVITE sip:bob@office.example', offer),
        time: 0,
        lesson: 'realtime-apps',
      },
      {
        title: '100 Trying',
        narration: 'The proxy acknowledges at once, so Alice’s phone stops retransmitting (SIP over UDP retransmits on its own timers).',
        paths: fromPbx,
        packet: sip({ from: pbx, to: alice }, ['SIP/2.0 100 Trying', viaA, from, to, `Call-ID: ${callId}`, 'CSeq: 2 INVITE'], 'Status: 100 Trying'),
        time: 0.0012,
        lesson: 'realtime-apps',
      },
      {
        title: 'Proxy forwards the INVITE',
        narration: 'The proxy looks up where Bob’s phone registered (it sends a REGISTER every few minutes) and forwards the INVITE, adding its own Via on top and a Record-Route so it stays in the signalling path.',
        paths: [['pbx', 'sw', 'bob']],
        packet: sip({ from: pbx, to: bob }, ['INVITE sip:bob@10.20.0.22:5060 SIP/2.0', viaP, viaA, 'Max-Forwards: 69', rr, from, to, `Call-ID: ${callId}`, 'CSeq: 2 INVITE', 'Contact: <sip:alice@10.20.0.21:5060>'], 'Request: INVITE sip:bob@10.20.0.22:5060', offer),
        time: 0.0019,
        lesson: 'realtime-apps',
      },
      {
        title: '180 Ringing',
        narration: 'Bob’s phone rings and says so. The proxy strips its own Via and passes the response back along the remaining one, to Alice. (Captured at Alice’s phone.)',
        paths: viaPbxFromBob,
        packet: sip({ from: pbx, to: alice }, ['SIP/2.0 180 Ringing', viaA, rr, from, toTag, `Call-ID: ${callId}`, 'CSeq: 2 INVITE', 'Contact: <sip:bob@10.20.0.22:5060>'], 'Status: 180 Ringing'),
        time: 0.0151,
        lesson: 'realtime-apps',
        capture: 'Alice’s phone',
      },
      {
        title: '200 OK with the SDP answer',
        narration: 'Bob picks up. The 200 OK carries his answer: "send audio to 10.20.0.22 port 51372, PCMU". Offer and answer together fix the codec and both media addresses.',
        paths: viaPbxFromBob,
        packet: sip({ from: pbx, to: alice }, ['SIP/2.0 200 OK', viaA, rr, from, toTag, `Call-ID: ${callId}`, 'CSeq: 2 INVITE', 'Contact: <sip:bob@10.20.0.22:5060>'], 'Status: 200 OK', answer),
        time: 3.8402,
        lesson: 'realtime-apps',
        capture: 'Alice’s phone',
      },
      {
        title: 'ACK',
        narration: 'Alice confirms, through the proxy because of the Record-Route. The call is established.',
        paths: viaPbxToBob,
        packet: sip({ from: alice, to: pbx }, ['ACK sip:bob@10.20.0.22:5060 SIP/2.0', 'Via: SIP/2.0/UDP 10.20.0.21:5060;branch=z9hG4bK74bfa', 'Route: <sip:10.20.0.5;lr>', 'Max-Forwards: 70', from, toTag, `Call-ID: ${callId}`, 'CSeq: 2 ACK'], 'Request: ACK sip:bob@10.20.0.22:5060'),
        time: 3.8411,
        lesson: 'realtime-apps',
        capture: 'Alice’s phone',
      },
      {
        title: 'RTP: Alice’s voice',
        narration: 'Audio goes straight from phone to phone, not through the proxy. Every 20 ms one RTP packet carries 160 bytes of G.711 audio over UDP. Late audio is useless, so there is no retransmission: a lost packet is 20 ms of silence or a guessed fill-in. The first packet has the Marker bit set.',
        paths: [['alice', 'sw', 'bob']],
        packet: rtpPacket({ from: alice, to: bob }, 49170, 51372, { seq: 18000, ts: 1600000, ssrc: ssrcA, marker: true }),
        time: 3.8423,
        lesson: 'realtime-apps',
      },
      {
        title: 'RTP: Bob’s voice',
        narration: 'Bob’s audio flows the other way with its own SSRC, sequence numbers and timestamps. 50 packets per second each way, about 87 kbit/s with headers. Over the Internet, NAT makes this hard: phones use STUN, TURN relays or a session border controller to find a path for media.',
        paths: [['bob', 'sw', 'alice']],
        packet: rtpPacket({ from: bob, to: alice }, 51372, 49170, { seq: 4211, ts: 2895000, ssrc: ssrcB, marker: true }),
        time: 3.8517,
        lesson: 'realtime-apps',
      },
      {
        title: 'BYE',
        narration: 'Two minutes later Alice hangs up. Her phone sends BYE inside the dialog (same Call-ID and tags, CSeq 3), through the proxy.',
        paths: viaPbxToBob,
        packet: sip({ from: alice, to: pbx }, ['BYE sip:bob@10.20.0.22:5060 SIP/2.0', 'Via: SIP/2.0/UDP 10.20.0.21:5060;branch=z9hG4bK74bfb', 'Route: <sip:10.20.0.5;lr>', 'Max-Forwards: 70', from, toTag, `Call-ID: ${callId}`, 'CSeq: 3 BYE'], 'Request: BYE sip:bob@10.20.0.22:5060'),
        time: 125.31,
        lesson: 'realtime-apps',
        capture: 'Alice’s phone',
      },
      {
        title: '200 OK to the BYE',
        narration: 'Bob’s phone confirms and both phones stop sending RTP. SIP itself carried no audio at all: it only set up and tore down the session, which is why the same protocol also sets up video calls and instant messaging.',
        paths: viaPbxFromBob,
        packet: sip({ from: pbx, to: alice }, ['SIP/2.0 200 OK', 'Via: SIP/2.0/UDP 10.20.0.21:5060;branch=z9hG4bK74bfb', from, toTag, `Call-ID: ${callId}`, 'CSeq: 3 BYE'], 'Status: 200 OK (BYE)'),
        time: 125.3221,
        lesson: 'realtime-apps',
        capture: 'Alice’s phone',
      },
    ],
  };
}

export const SERVICE_SCENARIOS: Scenario[] = [vxlanScenario(), mplsScenario(), dot1xScenario(), linkScenario(), netopsScenario(), mqttScenario(), websocketScenario(), voipScenario()];
