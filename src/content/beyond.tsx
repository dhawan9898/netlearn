import { Callout } from '../components/Callout';
import type { Module } from './types';

export const beyond: Module = {
  id: 'beyond',
  title: 'Wireless, tunnels and network services',
  layer: 'Layers 2–7',
  lessons: [
    {
      id: 'wifi',
      title: 'Wi-Fi: how wireless LANs work',
      minutes: 14,
      summary: '802.11 frames, joining a network, WPA2 vs WPA3, and 802.1X enterprise authentication.',
      body: () => (
        <>
          <p>
            Wi-Fi (IEEE 802.11) does the same job as Ethernet, carrying frames between devices on one LAN, but over a shared
            radio channel that anyone nearby can hear. Almost every difference between the two comes from that.
          </p>
          <h2>A shared medium</h2>
          <p>
            Only one station can transmit on a channel at a time. Wi-Fi uses <strong>CSMA/CA</strong>: listen first, wait
            a random backoff, then send. Because a sender cannot hear a collision over its own signal, every unicast frame
            is <strong>acknowledged</strong> by the receiver at layer 2, and resent if the ACK does not come. This is why Wi-Fi
            throughput is far below the advertised link rate, and why a crowded channel feels slow even with a strong signal.
          </p>
          <h2>Three addresses, not two</h2>
          <p>
            An 802.11 data frame usually carries three MAC addresses: the radio receiving it, the radio sending it, and the
            final source or destination behind the access point. The access point is a bridge: it converts between 802.11
            frames on the air and Ethernet frames on the wire. Frames also carry a sequence number and a Protected bit.
          </p>
          <h2>Joining a network</h2>
          <ul>
            <li><strong>Discovery:</strong> the AP sends beacons about ten times a second with its SSID and capabilities; the phone may also send probe requests.</li>
            <li><strong>Authentication and association:</strong> the phone picks an AP and asks to join. With WPA3 this is where the SAE exchange happens.</li>
            <li><strong>4-way handshake:</strong> EAPOL-Key frames prove both sides hold the same master key and derive fresh per-session keys. Only then does data flow, encrypted with AES-CCMP or GCMP.</li>
            <li>Then the usual: DHCP for an address, ARP for the gateway, and so on.</li>
          </ul>
          <h2>WPA2, WPA3 and Enterprise</h2>
          <p>
            <strong>WPA2-Personal</strong> derives the key directly from the password, so anyone who records a handshake can
            try passwords offline at high speed. <strong>WPA3-Personal</strong> replaces that with SAE, a password-authenticated
            Diffie-Hellman exchange: a recording is useless for guessing, and each session gets forward secrecy. WPA3 also
            requires protected management frames, which blocks the classic "deauth" attack.
          </p>
          <p>
            <strong>Enterprise</strong> (WPA2/WPA3-Enterprise) gives every user their own credentials. The AP acts as an
            802.1X authenticator and relays EAP to a RADIUS server, exactly like the wired switch in the 802.1X scenario. The
            RADIUS server can also choose the user's VLAN.
          </p>
          <Callout kind="tip">
            Open the Explore page and play "Connect to Wi-Fi (WPA2)", "Connect to Wi-Fi (WPA3)" and "Network access control with 802.1X" to see each of these frames
            byte by byte.
          </Callout>
          <h2>Bands and channels</h2>
          <p>
            2.4 GHz reaches further but has only three non-overlapping channels (1, 6 and 11) and lots of interference. 5 GHz
            and 6 GHz (Wi-Fi 6E and 7) have many more, wider channels but shorter range. More access points at lower power,
            on different channels, usually beats one powerful AP.
          </p>
        </>
      ),
      quiz: [
        {
          q: 'Why does Wi-Fi acknowledge every unicast frame at layer 2, when Ethernet does not?',
          options: ['To encrypt the frame', 'Because a sender cannot detect collisions on a shared radio channel', 'Because TCP does not work over radio', 'To measure signal strength'],
          answer: 1,
          why: 'A radio cannot hear a collision over its own transmission, so the receiver confirms each frame and missing ACKs trigger a resend.',
        },
        {
          q: 'What does WPA3-Personal’s SAE fix compared with WPA2-Personal?',
          options: ['It makes the password longer', 'Recorded handshakes can no longer be used to guess the password offline', 'It removes the need for an access point', 'It disables encryption on management frames'],
          answer: 1,
          why: 'SAE is a password-authenticated key exchange: an attacker must interact with the AP for every guess, and sessions have forward secrecy.',
        },
        {
          q: 'In WPA2-Enterprise, who actually checks the user’s password?',
          options: ['The access point', 'The phone itself', 'A RADIUS server, reached through the AP using 802.1X/EAP', 'The DHCP server'],
          answer: 2,
          why: 'The AP is only the authenticator and relays EAP; the RADIUS (authentication) server makes the decision.',
        },
      ],
    },
    {
      id: 'tunnels-overlays',
      title: 'VPNs, tunnels and overlays',
      minutes: 16,
      summary: 'Encapsulation as a tool: WireGuard and IPsec VPNs, GRE, VXLAN in data centres, and MPLS in provider networks.',
      body: () => (
        <>
          <p>
            A <strong>tunnel</strong> wraps a whole packet inside another packet, so it can cross a network that would not
            carry it as it is. The outer header gets it across; the far end strips it off and forwards the original. Every
            technology in this lesson is that one idea, with different goals.
          </p>
          <h2>VPNs: tunnels that encrypt</h2>
          <ul>
            <li><strong>WireGuard</strong> puts encrypted IP packets inside UDP. One round trip sets up keys; peers are identified by public keys. Simple, fast, and the basis of many modern VPN apps.</li>
            <li><strong>IPsec</strong> uses IKEv2 (UDP 500/4500) to agree keys and ESP (IP protocol 50) to carry encrypted packets. It is the standard for site-to-site links between firewalls and routers.</li>
            <li><strong>TLS VPNs</strong> (such as OpenVPN or many corporate clients) tunnel over TLS, which gets through restrictive firewalls on TCP 443.</li>
          </ul>
          <p>
            In all of them an observer sees only the two tunnel endpoints. The inner packet, including its private addresses,
            is hidden.
          </p>
          <h2>GRE: a tunnel with no security</h2>
          <p>
            GRE (IP protocol 47) adds a 4-byte header and carries almost anything, including multicast and routing protocol
            traffic, which IPsec alone cannot. It is often combined with IPsec: GRE for flexibility, IPsec for encryption.
          </p>
          <h2>VXLAN: stretching layer 2 over layer 3</h2>
          <p>
            Data centres route between racks (layer 3 scales and has no spanning tree), but virtual machines often need to
            share a layer-2 segment wherever they run. <strong>VXLAN</strong> wraps the entire Ethernet frame in UDP (port 4789)
            with an 8-byte header holding a 24-bit <strong>VNI</strong>, giving 16 million segments instead of 4094 VLANs. The
            switches that encapsulate are VTEPs; large fabrics use BGP EVPN to tell every VTEP where each MAC and IP lives.
          </p>
          <h2>MPLS: forwarding on labels</h2>
          <p>
            In a provider network the ingress router pushes a short <strong>label</strong> between the Ethernet and IP headers.
            Core routers forward on the label alone with one exact-match lookup, without reading the IP header. A two-label
            stack builds an <strong>L3VPN</strong>: the outer label gets the packet to the right exit router, the inner label
            says which customer it belongs to, so customers can reuse the same private addresses.
          </p>
          <Callout kind="key">
            Every tunnel adds headers, so it reduces the room left for the inner packet. WireGuard adds about 60 bytes, VXLAN
            50, IPsec 50 to 70. If the path MTU is not adjusted, large packets get fragmented or dropped. This is the most
            common tunnel problem in practice.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'What does VXLAN carry inside its UDP payload?',
          options: ['Only the IP packet', 'A complete Ethernet frame', 'An MPLS label', 'Encrypted TLS records'],
          answer: 1,
          why: 'VXLAN is a layer-2 overlay: the whole original frame, MAC addresses included, becomes the payload.',
        },
        {
          q: 'In an MPLS L3VPN, what does the inner (bottom) label identify?',
          options: ['The physical port', 'The path through the core', 'The customer VPN (VRF) at the exit router', 'The TCP session'],
          answer: 2,
          why: 'The outer label is the transport path to the egress PE; the inner VPN label tells that PE which customer routing table to use.',
        },
        {
          q: 'A site-to-site VPN works for pings, but large file transfers stall. What is the most likely cause?',
          options: ['DNS failure', 'MTU: the tunnel overhead makes large packets too big', 'Wrong default gateway', 'Expired certificate'],
          answer: 1,
          why: 'Small packets fit; full-size ones exceed the path MTU after encapsulation and are dropped if PMTUD or MSS clamping is not working.',
        },
        {
          q: 'Why is GRE often combined with IPsec?',
          options: ['GRE encrypts and IPsec compresses', 'GRE can carry multicast and routing protocols; IPsec adds the encryption GRE lacks', 'IPsec cannot cross the Internet', 'GRE is required by IKEv2'],
          answer: 1,
          why: 'GRE is a flexible, unencrypted wrapper; running it inside IPsec gives both flexibility and confidentiality.',
        },
      ],
    },
    {
      id: 'network-ops',
      title: 'Running a network: LLDP, LACP, NTP, SNMP and syslog',
      minutes: 14,
      summary: 'The housekeeping protocols that let operators discover, bundle, time-stamp and monitor their devices.',
      body: () => (
        <>
          <p>
            Users never notice these protocols, but a network without them is hard to build and nearly impossible to
            troubleshoot.
          </p>
          <h2>LLDP: who is on the other end of this cable?</h2>
          <p>
            Every 30 seconds a switch sends an LLDP frame out of each port, saying its name, the port, its capabilities and
            its management address. The frame goes to a reserved multicast address that switches never forward, so it only
            reaches the directly connected neighbour. Cisco's older CDP does the same job. IP phones use the LLDP-MED
            extension to learn their voice VLAN.
          </p>
          <h2>LACP: two cables, one link</h2>
          <p>
            Two parallel links between switches would form a loop, and spanning tree would block one. <strong>Link
            aggregation</strong> makes them one logical port-channel instead. LACP checks both ends agree (same system, same
            key), adds links when they come up and removes them when they fail. Each flow is hashed onto one member link, so a
            single flow never gets more than one link's speed, but many flows share them all.
          </p>
          <h2>NTP: agreeing on the time</h2>
          <p>
            Logs, certificates, Kerberos tickets and many protocols depend on correct clocks. An NTP client records four
            timestamps (when it sent, when the server received, when the server replied, when the reply arrived) and computes
            both the round-trip delay and its clock offset, assuming the path is symmetric. Servers are arranged in
            <strong> strata</strong>: stratum 1 has a GPS or atomic reference.
          </p>
          <h2>SNMP: polling and traps</h2>
          <p>
            A monitoring system <strong>polls</strong> devices with SNMP Get requests for values identified by OIDs in a MIB
            tree: interface counters, CPU, temperature. Graphs come from the difference between successive counter readings.
            Devices also send <strong>traps</strong> immediately when something happens, such as a link going down. Use SNMPv3
            where you can: v1 and v2c authenticate with a clear-text community string.
          </p>
          <h2>Syslog</h2>
          <p>
            Devices also send their log lines to a central server, classically over UDP 514. Each message has a facility and a
            severity from 0 (emergency) to 7 (debug). Centralised logs are only useful when every device's clock is right,
            which brings us back to NTP.
          </p>
          <Callout kind="tip">
            Modern networks increasingly use streaming telemetry (gNMI over gRPC) instead of SNMP polling: devices push
            structured data every few seconds. The ideas are the same.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'Why do LLDP frames only ever reach the directly connected device?',
          options: ['They have a TTL of 1', 'They use a reserved multicast address that switches consume and never forward', 'They are encrypted', 'They are sent only on trunk ports'],
          answer: 1,
          why: '01:80:c2:00:00:0e is a nearest-bridge address: a switch processes the frame itself and does not flood it.',
        },
        {
          q: 'Two 10 Gbit/s links are bundled with LACP. What is the most a single TCP flow can usually get?',
          options: ['5 Gbit/s', '10 Gbit/s', '20 Gbit/s', 'It depends on the TTL'],
          answer: 1,
          why: 'Flows are hashed onto one member to keep packets in order, so one flow is limited to one link.',
        },
        {
          q: 'NTP: T1 = 0, T2 = 0.26, T3 = 0.2601, T4 = 0.0201 (seconds). What is the client’s clock offset?',
          options: ['+0.02 s', '+0.25 s', '−0.25 s', '+0.26 s'],
          answer: 1,
          why: 'Offset = ((T2 − T1) + (T3 − T4)) / 2 = (0.26 + 0.24) / 2 = 0.25 s: the client is a quarter second slow.',
        },
        {
          q: 'What is the difference between an SNMP poll and a trap?',
          options: ['Polls use TCP, traps use UDP', 'A poll is the manager asking; a trap is the device reporting an event on its own', 'Traps are only for SNMPv3', 'There is no difference'],
          answer: 1,
          why: 'Polling is periodic and initiated by the manager; traps are unsolicited notifications from the device, usually to UDP 162.',
        },
      ],
    },
    {
      id: 'realtime-apps',
      title: 'Real-time apps: WebSocket, MQTT and voice over IP',
      minutes: 14,
      summary: 'How chat, IoT and phone calls get data moving the instant it exists, and why voice uses UDP.',
      body: () => (
        <>
          <p>
            Classic HTTP is request and response: the client asks, the server answers. Plenty of applications need the
            opposite: the server, or another device, has something new and must deliver it now.
          </p>
          <h2>WebSocket</h2>
          <p>
            A WebSocket starts as an ordinary HTTP request with <code>Upgrade: websocket</code>. The server answers
            <code> 101 Switching Protocols</code>, and from then on the same TCP (usually TLS) connection carries small
            frames in both directions. Each frame has a 2-byte header; browser-to-server frames are also masked. Chat,
            multiplayer games, trading screens and collaborative editors all use it.
          </p>
          <h2>MQTT: publish and subscribe</h2>
          <p>
            In MQTT, devices never talk to each other directly. Publishers send messages to a <strong>topic</strong> on a
            broker; subscribers ask the broker for topics, with wildcards (<code>+</code> for one level, <code>#</code> for
            the rest). Messages can be QoS 0 (fire and forget), 1 (at least once) or 2 (exactly once). A <em>retained</em>
            message is stored so new subscribers get the last value immediately. The tiny headers suit battery-powered sensors
            and slow links, which is why MQTT dominates IoT.
          </p>
          <h2>Voice over IP: SIP and RTP</h2>
          <p>
            A phone call needs two things: <strong>signalling</strong> to set it up and tear it down, and the
            <strong> media</strong> itself.
          </p>
          <ul>
            <li><strong>SIP</strong> (usually UDP or TLS on 5060/5061) does the signalling with HTTP-like text messages: INVITE, 180 Ringing, 200 OK, ACK, BYE. Proxies route the messages between phones.</li>
            <li><strong>SDP</strong>, carried in the SIP body, is an offer and answer: which codecs each phone supports and which IP and port it wants audio on.</li>
            <li><strong>RTP</strong> carries the audio directly between the phones over UDP, typically one packet every 20 ms. Sequence numbers detect loss; timestamps let the receiver's jitter buffer play audio at an even pace.</li>
          </ul>
          <Callout kind="key">
            Voice uses UDP because a late packet is worthless. TCP would stop and wait to retransmit a lost packet, delaying
            everything behind it. Losing 20 ms of sound is barely noticeable; a half-second pause is. Quality depends on
            latency (under about 150 ms one way), jitter and loss, which is why networks mark voice with high-priority DSCP
            (EF, 46).
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'How does a WebSocket connection begin?',
          options: ['With a UDP handshake on port 4789', 'With an HTTP request containing Upgrade: websocket, answered by 101 Switching Protocols', 'With a DNS SRV lookup', 'With a TLS ClientHello only'],
          answer: 1,
          why: 'WebSocket reuses HTTP to get through proxies and firewalls, then switches the connection to its own framing.',
        },
        {
          q: 'An MQTT client subscribes to home/+/temperature. Which topic does it receive?',
          options: ['home/temperature', 'home/kitchen/temperature', 'home/kitchen/fridge/temperature', 'office/kitchen/temperature'],
          answer: 1,
          why: '+ matches exactly one level, so only home/<one level>/temperature matches.',
        },
        {
          q: 'In a SIP call through a proxy, which path does the audio usually take?',
          options: ['Through the SIP proxy', 'Directly between the phones, as RTP over UDP', 'Over the same TCP connection as SIP', 'Through the DNS server'],
          answer: 1,
          why: 'SIP and SDP set up the session; RTP media then flows straight between the addresses exchanged in SDP.',
        },
        {
          q: 'Why is RTP sent over UDP rather than TCP?',
          options: ['UDP is encrypted', 'Retransmitting late audio would add delay; it is better to skip a lost 20 ms', 'TCP cannot carry binary data', 'UDP packets are bigger'],
          answer: 1,
          why: 'Real-time media values timeliness over completeness, and TCP’s in-order retransmission would stall playback.',
        },
      ],
    },
  ],
};
