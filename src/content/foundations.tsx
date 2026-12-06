import { Callout } from '../components/Callout';
import { LabEmbed } from '../components/LabEmbed';
import type { Module } from './types';

export const foundations: Module = {
  id: 'foundations',
  title: 'Foundations',
  layer: 'Big picture',
  lessons: [
    {
      id: 'what-is-a-network',
      title: 'What a network really is',
      minutes: 8,
      summary: 'Packet switching, and the four numbers that describe any link: bandwidth, latency, jitter and loss.',
      body: () => (
        <>
          <p>
            A computer network is a set of devices that move data between each other over shared links. The Internet is a
            network of networks: tens of thousands of independently run networks, called autonomous systems, that agree to
            carry each other's traffic.
          </p>
          <h2>Packet switching</h2>
          <p>
            The old telephone network was <strong>circuit switched</strong>: a call reserved a fixed path and fixed capacity
            for its whole duration, even during silence. Data networks are <strong>packet switched</strong>. Data is cut
            into small, self-addressed chunks called packets, and each one is forwarded hop by hop on its own. Links are
            shared statistically, so idle capacity is never wasted, at the cost of occasional queuing and loss when too many
            packets arrive at once.
          </p>
          <Callout kind="key">
            Every router makes an independent decision for every packet, using only the packet's destination address and
            its own table. No device knows the whole path.
          </Callout>
          <h2>The numbers that describe a link</h2>
          <ul>
            <li><strong>Bandwidth</strong> is the maximum rate a link can carry, in bits per second. 1 Gbps is 10<sup>9</sup> bits per second. Note bits, not bytes: 1 Gbps is 125 MB/s at most.</li>
            <li><strong>Throughput</strong> is the rate you actually achieve. It is always below bandwidth because of headers, protocol behaviour and other traffic.</li>
            <li><strong>Latency</strong> is how long one bit takes to get from sender to receiver. It is the sum of transmission delay (packet size ÷ bandwidth), propagation delay (distance ÷ signal speed, about 200,000 km/s in fibre), processing delay and queuing delay.</li>
            <li><strong>Round-trip time (RTT)</strong> is there and back again, which is what <code>ping</code> measures. Many protocols need several round trips before useful data flows, so RTT often matters more than bandwidth.</li>
            <li><strong>Jitter</strong> is variation in latency. Voice and video care about it a lot.</li>
            <li><strong>Packet loss</strong> is the share of packets that never arrive, usually because a queue overflowed.</li>
          </ul>
          <Callout kind="tip" title="Worked example">
            New York to London is about 5,600 km. Light in fibre covers that in roughly 28 ms, so the RTT can never be below
            about 56 ms however much bandwidth you buy. Real cables are longer than the straight line, so typical RTTs are
            around 70 ms.
          </Callout>
          <h2>LAN, WAN and the Internet</h2>
          <p>
            A <strong>LAN</strong> (local area network) covers one building or site and is usually Ethernet or Wi-Fi. A{' '}
            <strong>WAN</strong> connects sites over long distances. Your home network is a LAN; your ISP connects it to
            the rest of the Internet.
          </p>
        </>
      ),
      quiz: [
        {
          q: 'A link is rated at 100 Mbps. What is the most you could download in one second, ignoring overhead?',
          options: ['100 MB', '12.5 MB', '800 MB', '1 GB'],
          answer: 1,
          why: 'Link speeds are in bits. 100 Mbps ÷ 8 bits per byte = 12.5 MB per second.',
        },
        {
          q: 'Which part of latency can you not reduce by buying a faster link?',
          options: ['Transmission delay', 'Propagation delay', 'Queuing delay', 'None of them'],
          answer: 1,
          why: 'Propagation delay depends on distance and the speed of light in the medium. More bandwidth only shortens transmission delay.',
        },
        {
          q: 'What does packet switching give up compared with circuit switching?',
          options: ['Addressing', 'Guaranteed capacity for each conversation', 'The ability to share links', 'Error detection'],
          answer: 1,
          why: 'Packets share links statistically, so there is no reserved capacity. That is why queues build up and packets can be lost under load.',
        },
      ],
    },
    {
      id: 'layers',
      title: 'Layers: OSI and TCP/IP',
      minutes: 10,
      summary: 'Why networks are built in layers, the 7-layer OSI reference model, and the 4-layer model the Internet actually uses.',
      body: () => (
        <>
          <p>
            Networking is split into layers so each problem can be solved once. Each layer uses the service of the layer
            below and offers a service to the layer above. Your web browser does not care whether you are on Wi-Fi or
            fibre, and Ethernet does not care whether it carries a web page or a video call.
          </p>
          <h2>The two models</h2>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead>
                <tr><th>OSI layer</th><th>TCP/IP layer</th><th>Job</th><th>Examples</th><th>Unit (PDU)</th></tr>
              </thead>
              <tbody>
                <tr><td>7 Application</td><td rowSpan={3}>Application</td><td rowSpan={3}>Meaningful data for programs</td><td rowSpan={3}>HTTP, DNS, SMTP, SSH, TLS*</td><td rowSpan={3}>Message / data</td></tr>
                <tr><td>6 Presentation</td></tr>
                <tr><td>5 Session</td></tr>
                <tr><td>4 Transport</td><td>Transport</td><td>Process-to-process delivery, ports, reliability</td><td>TCP, UDP, QUIC</td><td>Segment (TCP) / datagram (UDP)</td></tr>
                <tr><td>3 Network</td><td>Internet</td><td>Host-to-host delivery across networks, routing</td><td>IPv4, IPv6, ICMP</td><td>Packet</td></tr>
                <tr><td>2 Data link</td><td rowSpan={2}>Link</td><td>Delivery to the next device on the same link</td><td>Ethernet, Wi-Fi (802.11), PPP</td><td>Frame</td></tr>
                <tr><td>1 Physical</td><td>Bits as signals on a medium</td><td>Copper, fibre, radio</td><td>Bit</td></tr>
              </tbody>
            </table>
          </div>
          <p className="muted small">* TLS does not fit neatly anywhere. It sits between TCP and the application, so people place it at layer 5, 6 or 7 depending on who you ask.</p>
          <Callout kind="note">
            OSI is a reference model for talking about networks. The Internet was built on the TCP/IP model (RFC 1122), and
            real protocols do not always line up with OSI's boundaries. Engineers still say "layer 2" and "layer 3" all the
            time, and they mean the OSI numbers.
          </Callout>
          <h2>Which devices work at which layer</h2>
          <ul>
            <li><strong>Hubs</strong> (layer 1) repeat bits out every port. They are obsolete.</li>
            <li><strong>Switches</strong> (layer 2) forward frames by MAC address within one network.</li>
            <li><strong>Routers</strong> (layer 3) forward packets by IP address between networks.</li>
            <li><strong>Load balancers, firewalls and proxies</strong> may look at layers 4 to 7.</li>
          </ul>
          <Callout kind="tip" title="Memory aid">
            From layer 1 up: "Please Do Not Throw Sausage Pizza Away" (Physical, Data link, Network, Transport, Session,
            Presentation, Application).
          </Callout>
          <h2>Addresses at each layer</h2>
          <p>
            Each layer has its own addressing. Layer 2 uses <strong>MAC addresses</strong> to reach the next device on the
            link. Layer 3 uses <strong>IP addresses</strong> to reach the final host. Layer 4 uses <strong>port numbers</strong>{' '}
            to reach the right program on that host. The pair (IP address, port) is often called a socket address.
          </p>
        </>
      ),
      quiz: [
        {
          q: 'A router forwards based on which address?',
          options: ['MAC address', 'IP address', 'Port number', 'Host name'],
          answer: 1,
          why: 'Routers are layer 3 devices and choose the next hop from the destination IP address.',
        },
        {
          q: 'In the TCP/IP model, OSI layers 5, 6 and 7 are combined into which layer?',
          options: ['Transport', 'Internet', 'Application', 'Link'],
          answer: 2,
          why: 'TCP/IP has a single application layer covering what OSI splits into session, presentation and application.',
        },
        {
          q: 'What is the name of the unit of data at layer 2?',
          options: ['Packet', 'Segment', 'Frame', 'Datagram'],
          answer: 2,
          why: 'Layer 2 PDUs are frames. Layer 3 is packets, TCP at layer 4 is segments.',
        },
        {
          q: 'Which identifies the program on a host that should receive data?',
          options: ['MAC address', 'TTL', 'Port number', 'Subnet mask'],
          answer: 2,
          why: 'Transport layer port numbers identify the application, for example 443 for HTTPS.',
        },
      ],
    },
    {
      id: 'encapsulation',
      title: 'Encapsulation and the life of a packet',
      minutes: 12,
      summary: 'How each layer wraps the data from the layer above, and what changes as a packet crosses the Internet.',
      body: () => (
        <>
          <p>
            When you send data, it travels down the stack. Each layer adds its own header in front of what it received,
            treating everything inside as opaque payload. This is <strong>encapsulation</strong>. The receiver unwraps the
            layers in reverse, which is <strong>decapsulation</strong>.
          </p>
          <div className="encap" aria-label="Encapsulation">
            <div className="encap-l2">Ethernet header<div className="encap-l3">IP header<div className="encap-l4">TCP header<div className="encap-l7">Application data</div></div></div><span className="encap-fcs">FCS</span></div>
          </div>
          <h2>What changes hop by hop</h2>
          <p>This is the most important idea in all of networking, so it is worth stating precisely:</p>
          <ul>
            <li>The <strong>layer 2 header is rebuilt on every hop</strong>. Source and destination MAC address only ever refer to the two ends of the current link.</li>
            <li>The <strong>IP addresses stay the same end to end</strong>, unless a NAT device rewrites them.</li>
            <li>Every router <strong>decrements the TTL</strong> (IPv6 calls it Hop Limit) and drops the packet if it reaches zero, which stops packets looping forever.</li>
            <li>Ports are only changed by NAT (specifically NAPT, also called PAT).</li>
          </ul>
          <Callout kind="warn">
            A common belief is that the destination MAC address is the server's MAC. It is not. Unless the server is on your
            own LAN, the destination MAC is your default gateway's.
          </Callout>
          <h2>Overhead and MTU</h2>
          <p>
            Each link has a <strong>maximum transmission unit (MTU)</strong>, the largest payload a frame can carry. Standard
            Ethernet's MTU is 1500 bytes. Take away 20 bytes of IPv4 header and 20 bytes of TCP header and the largest TCP
            payload, the <strong>MSS</strong>, is 1460 bytes. Tunnels such as VPNs add headers of their own, which shrinks
            the effective MTU and is a frequent cause of mysterious "small requests work, big ones hang" problems.
          </p>
          <LabEmbed id="packet-journey" />
        </>
      ),
      quiz: [
        {
          q: 'Your laptop sends a packet to a web server on another continent. What is the destination MAC address in the frame leaving your laptop?',
          options: ["The web server's MAC", "Your default gateway's MAC", 'ff:ff:ff:ff:ff:ff', "Your ISP's DNS server's MAC"],
          answer: 1,
          why: 'MAC addresses are only meaningful on the local link. Off-subnet traffic is framed to the default gateway.',
        },
        {
          q: 'Which field does every router change?',
          options: ['Destination IP', 'Source port', 'TTL', 'Destination port'],
          answer: 2,
          why: 'Routers decrement TTL (and fix the IPv4 header checksum). Addresses and ports change only through NAT.',
        },
        {
          q: 'On a standard 1500-byte MTU Ethernet link with IPv4 and TCP (no options), what is the MSS?',
          options: ['1500', '1480', '1460', '1518'],
          answer: 2,
          why: '1500 − 20 (IPv4 header) − 20 (TCP header) = 1460 bytes.',
        },
      ],
    },
  ],
};
