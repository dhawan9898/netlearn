import { Callout } from '../components/Callout';
import { HeaderFields } from '../components/HeaderFields';
import { LabEmbed } from '../components/LabEmbed';
import type { Module } from './types';

export const transport: Module = {
  id: 'transport',
  title: 'Transport layer',
  layer: 'Layer 4',
  lessons: [
    {
      id: 'ports-udp',
      title: 'Ports, sockets and UDP',
      minutes: 9,
      summary: 'How transport protocols reach the right program, and why UDP is so minimal.',
      body: () => (
        <>
          <p>
            IP delivers to a host. The transport layer delivers to a <strong>process</strong> on that host, using 16-bit port
            numbers (0 to 65,535).
          </p>
          <ul>
            <li><strong>Well-known ports</strong> (0 to 1023): 22 SSH, 25 SMTP, 53 DNS, 80 HTTP, 443 HTTPS. Binding them usually needs admin rights.</li>
            <li><strong>Registered ports</strong> (1024 to 49151): for example 3306 MySQL, 5432 PostgreSQL.</li>
            <li><strong>Ephemeral ports</strong>: picked by the OS for the client side of a connection. IANA suggests 49152 to 65535; Linux defaults to 32768 to 60999.</li>
          </ul>
          <Callout kind="key">
            A TCP connection is identified by its <strong>5-tuple</strong>: protocol, source IP, source port, destination IP,
            destination port. That is why one server port 443 can hold thousands of connections at once.
          </Callout>
          <h2>UDP</h2>
          <p>
            The User Datagram Protocol (RFC 768) adds almost nothing to IP: ports, a length and a checksum. There is no
            connection setup, no acknowledgement, no retransmission, no ordering and no congestion control. Each send is one
            independent datagram.
          </p>
          <HeaderFields
            title="UDP header (8 bytes)"
            fields={[
              { name: 'Source Port', bits: 16, desc: 'Sender\'s port, so the receiver can reply. Optional (0) in IPv4.' },
              { name: 'Destination Port', bits: 16, desc: 'Which application gets the datagram.' },
              { name: 'Length', bits: 16, desc: 'Header plus data, in bytes. Minimum 8.' },
              { name: 'Checksum', bits: 16, desc: 'Covers header, data and a pseudo-header of IP addresses. Optional in IPv4, mandatory in IPv6.' },
            ]}
          />
          <p>That minimalism is the point. UDP suits:</p>
          <ul>
            <li><strong>Short request and response</strong> exchanges, such as DNS, where a handshake would double the latency.</li>
            <li><strong>Real-time media</strong>, such as voice, video and games, where late data is useless and retransmitting it makes things worse.</li>
            <li><strong>New protocols built in user space</strong>. QUIC, the transport under HTTP/3, runs over UDP and implements its own reliability and encryption.</li>
          </ul>
        </>
      ),
      quiz: [
        {
          q: 'Which does UDP provide?',
          options: ['Retransmission of lost data', 'In-order delivery', 'Port-based multiplexing and a checksum', 'Congestion control'],
          answer: 2,
          why: 'UDP only adds ports, length and a checksum on top of IP.',
        },
        {
          q: 'How can a web server accept 10,000 connections all on port 443?',
          options: ['It cannot', 'Each connection has a unique 5-tuple', 'It uses 10,000 IP addresses', 'Port 443 is special'],
          answer: 1,
          why: 'Connections differ by client IP and port, so the 5-tuple is unique even though the server side is the same.',
        },
        {
          q: 'Why do voice calls usually use UDP?',
          options: ['UDP is encrypted', 'Late audio is useless, so retransmission does not help', 'UDP has bigger packets', 'TCP cannot carry audio'],
          answer: 1,
          why: 'Waiting for a retransmitted packet causes worse glitches than skipping it.',
        },
      ],
    },
    {
      id: 'tcp',
      title: 'TCP: reliable byte streams',
      minutes: 15,
      summary: 'The TCP header, sequence and acknowledgement numbers, the three-way handshake and connection teardown.',
      body: () => (
        <>
          <p>
            TCP (RFC 9293) turns IP's unreliable packets into a reliable, ordered <strong>byte stream</strong> between two
            processes. Applications write bytes; TCP decides how to split them into segments, numbers every byte, and
            retransmits whatever is not acknowledged.
          </p>
          <HeaderFields
            title="TCP header (20 bytes without options). Click a field."
            fields={[
              { name: 'Source Port', bits: 16, desc: 'Sender\'s port.' },
              { name: 'Destination Port', bits: 16, desc: 'Receiver\'s port.' },
              { name: 'Sequence Number', bits: 32, desc: 'Number of the first data byte in this segment. In a SYN it is the Initial Sequence Number.' },
              { name: 'Acknowledgment Number', bits: 32, desc: 'If ACK is set: the next byte the sender expects to receive. It acknowledges every byte before it (cumulative).' },
              { name: 'Data Offset', bits: 4, desc: 'Header length in 32-bit words, 5 to 15.' },
              { name: 'Reserved', bits: 4, desc: 'Must be zero.' },
              { name: 'Flags', bits: 8, desc: 'CWR, ECE (congestion notification), URG, ACK, PSH (deliver promptly), RST (abort), SYN (synchronise sequence numbers), FIN (no more data).' },
              { name: 'Window', bits: 16, desc: 'How many bytes the receiver can accept beyond the ACK number. Scaled by the window-scale option, so windows can be much larger than 65,535.' },
              { name: 'Checksum', bits: 16, desc: 'Covers header, data and an IP pseudo-header.' },
              { name: 'Urgent Pointer', bits: 16, desc: 'Rarely used.' },
            ]}
          />
          <h2>Sequence and acknowledgement numbers</h2>
          <p>
            Every byte has a sequence number. If a segment has seq=1001 and carries 500 bytes, it holds bytes 1001 to 1500, and
            the receiver replies ack=1501, meaning "I have everything up to 1500, send 1501 next". SYN and FIN each consume
            one sequence number even though they carry no data.
          </p>
          <h2>Opening and closing</h2>
          <p>Step through a complete connection below and watch both sides' states.</p>
          <LabEmbed id="tcp" />
          <h2>Reliability</h2>
          <ul>
            <li>If no ACK arrives before the <strong>retransmission timeout</strong> (computed from measured RTT), the segment is resent and the timeout doubles.</li>
            <li><strong>Fast retransmit</strong>: three duplicate ACKs for the same number mean a segment was lost while later ones arrived, so TCP resends without waiting for the timeout.</li>
            <li><strong>Selective ACK (SACK)</strong> lets the receiver say exactly which blocks it has, so only the gaps are resent.</li>
          </ul>
          <Callout kind="note">
            A <strong>RST</strong> aborts a connection immediately. You see it when connecting to a closed port ("connection
            refused") or when a firewall or middlebox kills a connection.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'A segment has seq=5000 and carries 1200 bytes. What ACK number confirms it?',
          options: ['5000', '6199', '6200', '5001'],
          answer: 2,
          why: 'It holds bytes 5000 to 6199, so the receiver asks for 6200 next.',
        },
        {
          q: 'The client sends SYN with seq=100. What ack does the SYN-ACK carry?',
          options: ['100', '101', '0', 'The server\'s ISN + 1'],
          answer: 1,
          why: 'The SYN consumes one sequence number, so the server expects 101.',
        },
        {
          q: 'Which side of a connection ends up in TIME-WAIT?',
          options: ['The server, always', 'The side that closes first', 'The side that closes last', 'Both'],
          answer: 1,
          why: 'The active closer, the side that sent the first FIN, waits 2×MSL after sending the final ACK.',
        },
        {
          q: 'What triggers fast retransmit?',
          options: ['A RST', 'Three duplicate ACKs', 'A window of zero', 'A SYN'],
          answer: 1,
          why: 'Duplicate ACKs show later data is arriving but one segment is missing, so TCP resends it immediately.',
        },
      ],
    },
    {
      id: 'tcp-control',
      title: 'Flow control and congestion control',
      minutes: 12,
      summary: 'How TCP avoids overwhelming the receiver and the network: windows, slow start, AIMD, CUBIC and BBR.',
      body: () => (
        <>
          <p>TCP limits how much unacknowledged data it has in flight for two different reasons.</p>
          <h2>Flow control: protect the receiver</h2>
          <p>
            The receiver advertises a <strong>receive window</strong> (rwnd) in every segment: how much buffer it has free. The
            sender never has more than rwnd unacknowledged bytes outstanding. If the application stops reading, the window
            shrinks to zero and the sender pauses, probing occasionally until space opens.
          </p>
          <h2>Congestion control: protect the network</h2>
          <p>
            The sender also keeps a private <strong>congestion window</strong> (cwnd), its estimate of what the path can carry.
            The amount in flight is limited by the smaller of rwnd and cwnd.
          </p>
          <ul>
            <li><strong>Slow start</strong>: cwnd starts small (10 segments on modern stacks, RFC 6928) and grows by one segment per ACK, which doubles it every RTT. "Slow" only in comparison with sending everything at once.</li>
            <li><strong>Congestion avoidance</strong>: above the slow start threshold (ssthresh), cwnd grows by about one segment per RTT.</li>
            <li><strong>On loss</strong> detected by duplicate ACKs, classic Reno halves cwnd (multiplicative decrease). On a timeout, cwnd drops back to one segment and slow start begins again.</li>
          </ul>
          <Callout kind="key">
            Additive increase, multiplicative decrease (AIMD) produces TCP's sawtooth. It is why competing flows converge on a
            roughly fair share of a bottleneck.
          </Callout>
          <h2>Modern algorithms</h2>
          <p>
            <strong>CUBIC</strong> is the default on Linux, Windows and macOS. It grows cwnd as a cubic function of time since
            the last loss, which fills high-bandwidth, long-distance paths faster than Reno. <strong>BBR</strong>, from Google,
            does not treat loss as the main signal. It models the path's bottleneck bandwidth and minimum RTT and paces packets
            to match, which keeps queues short.
          </p>
          <h2>The bandwidth-delay product</h2>
          <p>
            To keep a path full, the window must cover bandwidth × RTT. For 1 Gbps and 80 ms that is 10<sup>9</sup> × 0.08 / 8 =
            10 MB in flight. The original 16-bit window allowed only 64 KB, which on that path would cap throughput at about 6.5
            Mbps. The window scale option (RFC 7323) fixes this.
          </p>
          <Callout kind="warn" title="Bufferbloat">
            Oversized buffers in routers and modems let queues grow huge before any loss occurs, so loss-based TCP keeps
            pushing and latency balloons. Active queue management such as CoDel and fq_codel fixes it.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'What limits how much data TCP sends before waiting for ACKs?',
          options: ['rwnd only', 'cwnd only', 'The smaller of rwnd and cwnd', 'The MTU'],
          answer: 2,
          why: 'Flow control (rwnd) and congestion control (cwnd) both apply; the stricter wins.',
        },
        {
          q: 'During slow start, how does cwnd grow?',
          options: ['By 1 segment per RTT', 'It roughly doubles every RTT', 'Linearly with time', 'It stays constant'],
          answer: 1,
          why: 'Adding one segment for every ACK received doubles the window each round trip.',
        },
        {
          q: 'A path is 100 Mbps with 40 ms RTT. Roughly how much data must be in flight to fill it?',
          options: ['50 KB', '500 KB', '5 MB', '40 MB'],
          answer: 1,
          why: '100,000,000 × 0.04 / 8 = 500,000 bytes.',
        },
      ],
    },
  ],
};
