import { Callout } from '../components/Callout';
import { HeaderFields } from '../components/HeaderFields';
import { LabEmbed } from '../components/LabEmbed';
import type { Module } from './types';

export const link: Module = {
  id: 'link',
  title: 'Link layer',
  layer: 'Layer 2',
  lessons: [
    {
      id: 'ethernet',
      title: 'Ethernet frames and MAC addresses',
      minutes: 10,
      summary: 'What is inside an Ethernet frame, how MAC addresses are structured, and how errors are detected.',
      body: () => (
        <>
          <p>
            Ethernet (IEEE 802.3) is the dominant wired LAN technology, and Wi-Fi (IEEE 802.11) presents the same kind of
            48-bit addressing to the layers above. Its job is to move a frame from one interface to another interface on the
            same network segment.
          </p>
          <h2>MAC addresses</h2>
          <p>
            A MAC address is 48 bits, written as six hex bytes such as <code>3c:22:fb:9a:10:4e</code>. The first three bytes
            are traditionally the <strong>OUI</strong>, assigned to the manufacturer. Two bits in the first byte matter:
          </p>
          <ul>
            <li>The least significant bit is the <strong>I/G bit</strong>. 0 means unicast, 1 means multicast. The broadcast address <code>ff:ff:ff:ff:ff:ff</code> is all ones.</li>
            <li>The next bit is the <strong>U/L bit</strong>. 1 means locally administered. Phones randomise their Wi-Fi MAC per network for privacy, and those random addresses set this bit, so their second hex digit is 2, 6, A or E.</li>
          </ul>
          <h2>The frame</h2>
          <HeaderFields
            title="Ethernet II frame (after the 8-byte preamble and start-of-frame delimiter)"
            fields={[
              { name: 'Destination MAC', bits: 48, desc: 'Where the frame goes on this link. Listed first so switches can start forwarding before the whole frame arrives (cut-through switching).' },
              { name: 'Source MAC', bits: 48, desc: 'The sending interface. Switches learn which port each source MAC lives on.' },
              { name: 'EtherType', bits: 16, desc: 'Which protocol is in the payload: 0x0800 is IPv4, 0x86DD is IPv6, 0x0806 is ARP, 0x8100 means an 802.1Q VLAN tag follows. Values of 1500 or less are a length field instead (the old 802.3 format).' },
              { name: 'Payload (46 to 1500 bytes)', bits: 48, desc: 'The layer 3 packet. Shown narrow here; it is really 46 to 1500 bytes. Payloads under 46 bytes are padded so the frame reaches the 64-byte minimum, which classic shared Ethernet needed to detect collisions.' },
              { name: 'FCS (CRC-32)', bits: 32, desc: 'Frame Check Sequence. A CRC over the frame. A receiver silently drops a frame whose CRC fails; Ethernet detects errors but does not retransmit. Recovery is left to higher layers such as TCP.' },
            ]}
          />
          <p>
            A full-size frame is 1518 bytes from destination MAC to FCS (1522 with a VLAN tag). On the wire there is also an
            8-byte preamble and a 12-byte inter-frame gap, so a 1500-byte payload actually costs 1538 bytes of line time.
          </p>
          <Callout kind="note">
            Modern switched Ethernet is full duplex, so collisions and CSMA/CD no longer happen. The 64-byte minimum frame
            size is kept for compatibility.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'An Ethernet frame has EtherType 0x0806. What does it carry?',
          options: ['IPv4', 'IPv6', 'ARP', 'A VLAN tag'],
          answer: 2,
          why: '0x0806 is ARP. IPv4 is 0x0800, IPv6 is 0x86DD and 0x8100 is an 802.1Q tag.',
        },
        {
          q: 'What happens when a switch or NIC receives a frame with a bad FCS?',
          options: ['It asks the sender to retransmit', 'It drops the frame silently', 'It corrects the error', 'It forwards it with an error flag'],
          answer: 1,
          why: 'Ethernet only detects errors. The frame is discarded, and TCP or the application deals with the loss.',
        },
        {
          q: 'Which MAC address is locally administered?',
          options: ['00:1b:63:84:45:e6', '02:00:5e:10:00:01', 'f0:18:98:aa:bb:cc', '3c:22:fb:9a:10:4e'],
          answer: 1,
          why: 'The first byte 0x02 is 00000010 in binary, so the U/L bit (second-lowest bit) is set.',
        },
      ],
    },
    {
      id: 'switching',
      title: 'Switches, VLANs and loops',
      minutes: 12,
      summary: 'How switches learn, why they flood, what VLANs are for, and how spanning tree stops broadcast storms.',
      body: () => (
        <>
          <p>A switch connects devices in one LAN and forwards each frame only where it needs to go. It runs one simple algorithm:</p>
          <ol>
            <li><strong>Learn</strong>: record the frame's source MAC against the port it arrived on.</li>
            <li><strong>Look up</strong> the destination MAC in that table.</li>
            <li>If it is known, <strong>forward</strong> out that one port. If it is on the incoming port, <strong>filter</strong> (drop) it.</li>
            <li>If it is unknown, broadcast or multicast, <strong>flood</strong> it out every port in the VLAN except the one it arrived on.</li>
          </ol>
          <LabEmbed id="switch" />
          <h2>Broadcast domains and VLANs</h2>
          <p>
            Every device in a LAN receives every broadcast. That set of devices is a <strong>broadcast domain</strong>. As it
            grows, broadcasts waste bandwidth and CPU, and every host can talk directly to every other one.
          </p>
          <p>
            A <strong>VLAN</strong> (IEEE 802.1Q) splits one physical switch into several logical ones. Each VLAN is its own
            broadcast domain, and normally its own IP subnet. Traffic between VLANs must be routed. Ports come in two kinds:
          </p>
          <ul>
            <li><strong>Access ports</strong> belong to one VLAN and send untagged frames to end devices.</li>
            <li><strong>Trunk ports</strong> carry many VLANs between switches, adding a 4-byte tag with a 12-bit VLAN ID (1 to 4094 usable). Frames on the <em>native VLAN</em> cross the trunk untagged.</li>
          </ul>
          <HeaderFields
            title="802.1Q tag, inserted after the source MAC"
            fields={[
              { name: 'TPID 0x8100', bits: 16, desc: 'Tag Protocol Identifier. Sits where the EtherType normally is and says "a VLAN tag follows".' },
              { name: 'PCP', bits: 3, desc: 'Priority Code Point (802.1p class of service), 0 to 7.' },
              { name: 'DEI', bits: 1, desc: 'Drop Eligible Indicator. Marks frames that may be dropped first under congestion.' },
              { name: 'VLAN ID', bits: 12, desc: 'The VLAN, 0 to 4095. 0 means "priority tag only" and 4095 is reserved, so 4094 VLANs are usable.' },
            ]}
          />
          <h2>Loops and spanning tree</h2>
          <p>
            Redundant links between switches are good for resilience but deadly at layer 2. Ethernet frames have no TTL, so a
            broadcast in a loop circulates forever and multiplies at every switch. This is a <strong>broadcast storm</strong>,
            and it can take a network down in seconds.
          </p>
          <p>
            The <strong>Spanning Tree Protocol</strong> (802.1D, and the faster Rapid STP, 802.1w) prevents this. Switches
            exchange BPDUs, elect a <strong>root bridge</strong> (lowest bridge ID, which is priority then MAC), and every
            other switch keeps only its best path towards the root. Redundant ports are put into a blocking state and only
            take over if the active path fails.
          </p>
          <Callout kind="tip">
            If you want to see a real implementation, a layer-2 switch simulator with MAC learning, VLANs, STP and LACP is a
            great project to read or build.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'A switch receives a frame for a MAC address it has never seen. What does it do?',
          options: ['Drops it', 'Sends an ARP request', 'Floods it out all other ports in the VLAN', 'Sends it to the router'],
          answer: 2,
          why: 'Unknown unicast is flooded. When the destination replies, the switch learns its port from the source address.',
        },
        {
          q: 'What does a switch learn from each frame?',
          options: ['Destination MAC → port', 'Source MAC → port', 'Source IP → port', 'Destination IP → MAC'],
          answer: 1,
          why: 'Switches learn from source addresses. It is the only address that tells them where a device actually is.',
        },
        {
          q: 'Why are layer-2 loops so much worse than layer-3 loops?',
          options: ['Frames are larger', 'Ethernet has no TTL field', 'Switches are slower', 'MAC addresses are not unique'],
          answer: 1,
          why: 'IP packets die when the TTL reaches 0. Ethernet frames have no such field and can circulate indefinitely.',
        },
        {
          q: 'Two PCs are on the same switch but in different VLANs. How can they communicate?',
          options: ['Directly, since they share a switch', 'Only through a router or layer-3 switch', 'Only with a hub', 'Through ARP proxying on the switch'],
          answer: 1,
          why: 'Each VLAN is a separate broadcast domain and subnet. Inter-VLAN traffic must be routed.',
        },
      ],
    },
    {
      id: 'arp',
      title: 'ARP: from IP to MAC',
      minutes: 8,
      summary: 'How a host finds the MAC address for an IP on its own network, and where that goes wrong.',
      body: () => (
        <>
          <p>
            IP decides <em>which</em> host or gateway is next. Ethernet needs that device's MAC address to build the frame.
            The <strong>Address Resolution Protocol</strong> (RFC 826) bridges the two for IPv4.
          </p>
          <ol>
            <li>Host A (192.168.1.20) wants to send to 192.168.1.1 and has no ARP cache entry for it.</li>
            <li>A broadcasts an ARP request to <code>ff:ff:ff:ff:ff:ff</code>: "Who has 192.168.1.1? Tell 192.168.1.20". The request includes A's own MAC.</li>
            <li>Every host receives it. Only 192.168.1.1 replies, with a unicast ARP reply: "192.168.1.1 is at bb:bb:bb:00:00:01".</li>
            <li>Both sides cache the mapping, typically for seconds to minutes. View the cache with <code>ip neigh</code> on Linux or <code>arp -a</code> on macOS and Windows.</li>
          </ol>
          <Callout kind="key">
            A host only ever ARPs for addresses on its own subnet. For anything else it ARPs for its default gateway, which is
            why a wrong subnet mask or gateway breaks connectivity in confusing ways.
          </Callout>
          <h2>Gratuitous ARP</h2>
          <p>
            A host can announce its own mapping unprompted, for example when it boots or when a failover moves a virtual IP
            between servers. Others update their caches immediately. It is also used to detect duplicate addresses.
          </p>
          <h2>ARP spoofing</h2>
          <p>
            ARP has no authentication. Any host can send replies claiming to own the gateway's IP and receive traffic meant
            for it, a classic man-in-the-middle attack. Switches defend against it with Dynamic ARP Inspection, and encrypted
            protocols such as TLS limit the damage.
          </p>
          <Callout kind="note">
            IPv6 does not use ARP. It uses Neighbor Discovery (NDP, RFC 4861), which runs over ICMPv6 and multicast instead of
            broadcast.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'How is an ARP request sent?',
          options: ['Unicast to the router', 'Broadcast to ff:ff:ff:ff:ff:ff', 'Multicast to 224.0.0.1', 'Over UDP port 67'],
          answer: 1,
          why: 'The sender does not know the target MAC yet, so the request is a layer-2 broadcast. The reply is unicast.',
        },
        {
          q: 'Your PC (10.0.0.5/24) sends to 8.8.8.8. Which IP does it ARP for?',
          options: ['8.8.8.8', 'Its default gateway', '10.0.0.255', 'Its DNS server'],
          answer: 1,
          why: '8.8.8.8 is off-subnet, so the frame goes to the gateway and the PC needs the gateway\'s MAC.',
        },
        {
          q: 'What replaces ARP in IPv6?',
          options: ['DHCPv6', 'Neighbor Discovery over ICMPv6', 'RARP', 'Nothing, IPv6 has no layer 2'],
          answer: 1,
          why: 'IPv6 Neighbor Discovery uses Neighbor Solicitation and Advertisement messages.',
        },
      ],
    },
  ],
};
