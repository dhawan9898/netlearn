import { Callout } from '../components/Callout';
import { HeaderFields } from '../components/HeaderFields';
import { LabEmbed } from '../components/LabEmbed';
import type { Module } from './types';

export const network: Module = {
  id: 'network',
  title: 'Network layer',
  layer: 'Layer 3',
  lessons: [
    {
      id: 'ipv4',
      title: 'IPv4 addresses and the IP header',
      minutes: 12,
      summary: 'Dotted-decimal addresses, the fields in every IPv4 header, and fragmentation.',
      body: () => (
        <>
          <p>
            IP gives every interface an address and delivers packets between them on a <em>best-effort</em> basis: no
            guarantee of delivery, order or uniqueness. Reliability is left to the layers above.
          </p>
          <h2>Addresses</h2>
          <p>
            An IPv4 address is 32 bits, written as four decimal octets: <code>192.168.1.20</code> is{' '}
            <code>11000000.10101000.00000001.00010100</code>. That gives about 4.3 billion addresses, which ran out at IANA
            in 2011. NAT and IPv6 are the two responses.
          </p>
          <p>
            An address has a <strong>network part</strong> and a <strong>host part</strong>. The prefix length (the "/24" in
            192.168.1.20/24) says how many leading bits are the network. Hosts with the same network part are on the same
            subnet and talk directly; anything else goes through a router.
          </p>
          <h2>Special ranges to know</h2>
          <ul>
            <li><strong>Private (RFC 1918)</strong>: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16. Not routed on the public Internet.</li>
            <li><strong>Loopback</strong>: 127.0.0.0/8. Traffic never leaves the host.</li>
            <li><strong>Link-local</strong>: 169.254.0.0/16. Self-assigned when DHCP fails. Seeing one usually means "no DHCP server answered".</li>
            <li><strong>Carrier-grade NAT</strong>: 100.64.0.0/10, used by ISPs that NAT their customers.</li>
            <li><strong>Documentation</strong>: 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24. Safe to use in examples, as this course does.</li>
            <li><strong>Multicast</strong>: 224.0.0.0/4.</li>
          </ul>
          <h2>The IPv4 header</h2>
          <HeaderFields
            title="IPv4 header (20 bytes without options). Click a field."
            fields={[
              { name: 'Version', bits: 4, desc: 'Always 4 for IPv4.' },
              { name: 'IHL', bits: 4, desc: 'Internet Header Length, in 32-bit words. Minimum 5 (20 bytes), maximum 15 (60 bytes) when options are present.' },
              { name: 'DSCP', bits: 6, desc: 'Differentiated Services Code Point, for QoS. For example EF (46) marks voice traffic for priority queuing.' },
              { name: 'ECN', bits: 2, desc: 'Explicit Congestion Notification. Routers can mark packets instead of dropping them, and TCP slows down in response.' },
              { name: 'Total Length', bits: 16, desc: 'Length of the whole packet, header plus data, in bytes. Maximum 65,535.' },
              { name: 'Identification', bits: 16, desc: 'Identifies the fragments that belong to one original packet.' },
              { name: 'Flags', bits: 3, desc: 'Bit 0 reserved, then DF (Don\'t Fragment) and MF (More Fragments). Path MTU discovery sets DF.' },
              { name: 'Fragment Offset', bits: 13, desc: 'Where this fragment\'s data belongs in the original, in units of 8 bytes.' },
              { name: 'TTL', bits: 8, desc: 'Time To Live. Decremented by every router; at 0 the packet is dropped and an ICMP Time Exceeded is sent back. Prevents routing loops from lasting forever.' },
              { name: 'Protocol', bits: 8, desc: 'What is inside: 1 = ICMP, 6 = TCP, 17 = UDP, 50 = ESP (IPsec).' },
              { name: 'Header Checksum', bits: 16, desc: 'Covers the header only. Recomputed at every hop because TTL changes. IPv6 dropped it entirely.' },
              { name: 'Source Address', bits: 32, desc: 'The sending host. Changed only by NAT.' },
              { name: 'Destination Address', bits: 32, desc: 'The final destination. Routers look this up in their routing table.' },
            ]}
          />
          <h2>Fragmentation</h2>
          <p>
            If a packet is bigger than the next link's MTU, an IPv4 router may split it into fragments, which are only
            reassembled at the destination. Losing one fragment loses the whole packet, so modern stacks avoid fragmentation
            with <strong>Path MTU Discovery</strong>: they set DF, and a router that cannot forward the packet returns ICMP
            "Fragmentation Needed" with the MTU to use. Firewalls that block all ICMP break this and cause connections that
            hang on large transfers.
          </p>
        </>
      ),
      quiz: [
        {
          q: 'Which of these is a private RFC 1918 address?',
          options: ['172.32.10.1', '172.20.10.1', '192.169.1.1', '100.64.0.1'],
          answer: 1,
          why: '172.16.0.0/12 covers 172.16.0.0 to 172.31.255.255. 172.32 is public, 192.169 is public, and 100.64/10 is CGNAT space, not RFC 1918.',
        },
        {
          q: 'A host has address 169.254.33.7. What most likely happened?',
          options: ['It got a public address', 'It did not get a DHCP lease', 'It is in a VLAN', 'It is using IPv6'],
          answer: 1,
          why: '169.254.0.0/16 is link-local. Hosts pick one themselves when DHCP fails.',
        },
        {
          q: 'Why must routers recompute the IPv4 header checksum?',
          options: ['The payload changed', 'The TTL changed', 'The MAC changed', 'They do not need to'],
          answer: 1,
          why: 'The checksum covers the header, and every router decrements TTL.',
        },
        {
          q: 'The Protocol field is 17. What is in the payload?',
          options: ['TCP', 'ICMP', 'UDP', 'IPv6'],
          answer: 2,
          why: '6 is TCP, 17 is UDP, 1 is ICMP.',
        },
      ],
    },
    {
      id: 'subnetting',
      title: 'Subnetting and CIDR',
      minutes: 15,
      summary: 'Masks, prefixes, network and broadcast addresses, and how to subnet quickly in your head.',
      body: () => (
        <>
          <p>
            A <strong>subnet mask</strong> marks which bits are the network: ones for network, zeros for host. /26 is 26
            ones, which is <code>255.255.255.192</code>. <strong>CIDR</strong> (Classless Inter-Domain Routing) lets the
            prefix be any length, replacing the old fixed class A, B and C boundaries.
          </p>
          <h2>The four facts for any subnet</h2>
          <ul>
            <li><strong>Network address</strong>: address AND mask, so all host bits are 0. It names the subnet and is not assigned to a host.</li>
            <li><strong>Broadcast address</strong>: all host bits set to 1. Sent to every host on the subnet.</li>
            <li><strong>Usable hosts</strong>: 2<sup>host bits</sup> − 2 (subtracting network and broadcast).</li>
            <li><strong>Host range</strong>: network + 1 to broadcast − 1.</li>
          </ul>
          <Callout kind="tip" title="The block-size shortcut">
            Find the "interesting" octet, the one where the mask is not 255 or 0. The block size is 256 minus that mask octet.
            For /26 the mask ends in 192, so blocks are 256 − 192 = 64: subnets start at .0, .64, .128 and .192. For
            192.168.1.130/26, 130 falls in the block starting at 128. The network is 192.168.1.128, the broadcast is
            192.168.1.191, and hosts are .129 to .190.
          </Callout>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead><tr><th>Prefix</th><th>Mask</th><th>Addresses</th><th>Usable hosts</th></tr></thead>
              <tbody>
                {[24, 25, 26, 27, 28, 29, 30].map((p) => {
                  const last = 256 - 2 ** (32 - p);
                  return (
                    <tr key={p}>
                      <td>/{p}</td>
                      <td className="mono">255.255.255.{last}</td>
                      <td>{2 ** (32 - p)}</td>
                      <td>{2 ** (32 - p) - 2}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p>
            Two special cases: a <strong>/31</strong> has only two addresses and is allowed for point-to-point links with no
            network or broadcast address (RFC 3021). A <strong>/32</strong> is a single host.
          </p>
          <h2>Splitting and summarising</h2>
          <p>
            Borrowing <em>n</em> host bits splits a network into 2<sup>n</sup> subnets. 10.0.0.0/24 split with 2 more bits gives
            four /26s. The reverse is <strong>summarisation</strong> (supernetting): 10.1.0.0/24 to 10.1.3.0/24 can be advertised as
            one route, 10.1.0.0/22, which keeps routing tables small. Using different prefix lengths inside one network to fit
            each subnet's size is called <strong>VLSM</strong>.
          </p>
          <LabEmbed id="subnet-calculator" />
          <LabEmbed id="subnet-practice" />
        </>
      ),
      quiz: [
        {
          q: 'What is the network address of 172.16.45.200/20?',
          options: ['172.16.32.0', '172.16.45.0', '172.16.40.0', '172.16.0.0'],
          answer: 0,
          why: '/20 makes the third octet interesting with mask 240, so blocks are 16: 0, 16, 32, 48. 45 is in the block starting at 32.',
        },
        {
          q: 'How many usable hosts are in a /27?',
          options: ['32', '30', '62', '14'],
          answer: 1,
          why: '32 − 27 = 5 host bits. 2⁵ = 32 addresses, minus network and broadcast = 30.',
        },
        {
          q: 'Smallest subnet that fits 100 hosts?',
          options: ['/26', '/25', '/24', '/27'],
          answer: 1,
          why: '/26 gives 62 hosts, too few. /25 gives 126.',
        },
        {
          q: 'Which single prefix summarises 192.168.4.0/24 through 192.168.7.0/24?',
          options: ['192.168.4.0/22', '192.168.0.0/21', '192.168.4.0/23', '192.168.4.0/21'],
          answer: 0,
          why: 'Four /24s are 2² of them, so drop 2 bits: /22. And 4 is a multiple of 4, so 192.168.4.0/22 covers .4 to .7 exactly.',
        },
      ],
    },
    {
      id: 'nat-icmp',
      title: 'NAT and ICMP',
      minutes: 10,
      summary: 'How one public address serves a whole home, and the control messages behind ping and traceroute.',
      body: () => (
        <>
          <h2>Network Address Translation</h2>
          <p>
            Your home has many devices with private addresses but usually one public IPv4 address. The router performs{' '}
            <strong>NAPT</strong> (also called PAT or "NAT overload"): for each outbound connection it rewrites the source
            address to its public IP and, if needed, the source port to a free one. It keeps a translation table:
          </p>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead><tr><th>Inside (private)</th><th>Outside (public)</th><th>Remote</th><th>Proto</th></tr></thead>
              <tbody>
                <tr><td className="mono">192.168.1.20:51514</td><td className="mono">203.0.113.5:40001</td><td className="mono">198.51.100.10:443</td><td>TCP</td></tr>
                <tr><td className="mono">192.168.1.31:51514</td><td className="mono">203.0.113.5:40002</td><td className="mono">198.51.100.10:443</td><td>TCP</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            Replies are matched against the table and translated back. Inbound connections that match no entry are dropped,
            which is why hosting a server at home needs a <strong>port forward</strong>. Peer-to-peer apps use tricks such as
            STUN and hole punching to get through.
          </p>
          <Callout kind="warn">
            NAT is not a security feature by design, even though it blocks unsolicited inbound traffic as a side effect. Use a
            real firewall policy.
          </Callout>
          <h2>ICMP</h2>
          <p>
            The Internet Control Message Protocol (IP protocol 1) carries errors and diagnostics. Important types:
          </p>
          <ul>
            <li><strong>Echo Request (8) / Echo Reply (0)</strong>: what <code>ping</code> sends and receives.</li>
            <li><strong>Destination Unreachable (3)</strong>: with codes such as network unreachable, host unreachable, port unreachable, and fragmentation needed (used by Path MTU Discovery).</li>
            <li><strong>Time Exceeded (11)</strong>: sent when TTL reaches 0.</li>
          </ul>
          <h2>How traceroute works</h2>
          <p>
            Traceroute sends probes with TTL 1, then 2, then 3, and so on. Each router that decrements a probe's TTL to 0 sends
            back a Time Exceeded message from its own address, revealing itself. Linux and macOS send UDP probes to high
            ports by default, so the final host answers with Port Unreachable. Windows <code>tracert</code> uses ICMP Echo
            instead. A line of <code>* * *</code> means that hop did not reply, often because it rate-limits ICMP, not because
            the path is broken.
          </p>
        </>
      ),
      quiz: [
        {
          q: 'Traceroute discovers each router because routers send back which message?',
          options: ['Echo Reply', 'Time Exceeded', 'Redirect', 'Source Quench'],
          answer: 1,
          why: 'Probes are sent with increasing TTL. The router where TTL hits 0 replies with ICMP Time Exceeded.',
        },
        {
          q: 'Two laptops behind the same home router both connect to the same server from source port 51514. How does the router keep them apart?',
          options: ['It cannot; one connection fails', 'It rewrites one of the source ports', 'It uses their MAC addresses', 'It assigns each a different public IP'],
          answer: 1,
          why: 'NAPT translates ports as well as addresses, so each flow gets a unique public port.',
        },
        {
          q: 'A firewall drops all ICMP. Which problem is most likely?',
          options: ['DNS stops working', 'Path MTU Discovery fails and large transfers hang', 'ARP fails', 'TCP handshakes fail'],
          answer: 1,
          why: 'PMTUD depends on ICMP Fragmentation Needed (or Packet Too Big in IPv6) messages getting back to the sender.',
        },
      ],
    },
    {
      id: 'ipv6',
      title: 'IPv6 essentials',
      minutes: 10,
      summary: '128-bit addresses, how to read and shorten them, address types and SLAAC.',
      body: () => (
        <>
          <p>
            IPv6 uses 128-bit addresses, written as eight groups of four hex digits: <code>2001:0db8:0000:0000:0000:ff00:0042:8329</code>.
            Two rules shorten them: drop leading zeros in each group, and replace one run of all-zero groups with <code>::</code>.
            That address becomes <code>2001:db8::ff00:42:8329</code>. You can only use <code>::</code> once, or the address
            would be ambiguous.
          </p>
          <h2>Address types</h2>
          <ul>
            <li><strong>Global unicast</strong> (2000::/3): public, routable addresses.</li>
            <li><strong>Link-local</strong> (fe80::/10): every interface has one automatically. Used for neighbour discovery and routing protocols. Never routed.</li>
            <li><strong>Unique local</strong> (fc00::/7, in practice fd00::/8): the rough equivalent of private IPv4 space.</li>
            <li><strong>Multicast</strong> (ff00::/8): IPv6 has no broadcast at all. ff02::1 is "all nodes on this link".</li>
            <li><strong>Loopback</strong>: ::1.</li>
            <li><strong>Documentation</strong>: 2001:db8::/32.</li>
          </ul>
          <h2>Subnets are /64</h2>
          <p>
            A standard IPv6 LAN is a /64: 64 bits of network prefix and 64 bits of interface identifier. ISPs typically give a
            home a /56 or /48, which is 256 or 65,536 separate /64 subnets. You do not count hosts in IPv6; you count subnets.
          </p>
          <h2>Getting an address: SLAAC</h2>
          <p>
            Routers send <strong>Router Advertisements</strong> (ICMPv6) announcing the prefix. Hosts build their own address
            from that prefix plus an interface ID they generate, usually random for privacy (RFC 4941, RFC 7217). This is{' '}
            <strong>Stateless Address Autoconfiguration</strong>. DHCPv6 is also available when central control is needed.
          </p>
          <h2>What else changed</h2>
          <ul>
            <li>A fixed 40-byte header with no checksum. Optional data goes in extension headers.</li>
            <li>Routers never fragment. Only the sender can, after an ICMPv6 Packet Too Big. Every link must support an MTU of at least 1280.</li>
            <li>TTL is renamed Hop Limit. ARP is replaced by Neighbor Discovery.</li>
            <li>With enough addresses for everything, NAT is not needed, though firewalls still are.</li>
          </ul>
          <Callout kind="note">
            Most hosts today are dual-stack and prefer IPv6 when both work, using "Happy Eyeballs" (RFC 8305) to fall back to
            IPv4 quickly if IPv6 is broken.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'Which is a valid shortening of 2001:0db8:0000:0000:0001:0000:0000:0001?',
          options: ['2001:db8::1::1', '2001:db8::1:0:0:1', '2001:db8:0:0:1::1', 'Both B and C'],
          answer: 3,
          why: ':: may replace only one zero run. B and C each use it once, so both are valid (RFC 5952 recommends B, which shortens the first of two equal-length runs).',
        },
        {
          q: 'An address starts with fe80::. What kind is it?',
          options: ['Global unicast', 'Multicast', 'Link-local', 'Unique local'],
          answer: 2,
          why: 'fe80::/10 is link-local and valid only on the local link.',
        },
        {
          q: 'Who may fragment an IPv6 packet?',
          options: ['Any router', 'Only the source host', 'Only the first-hop router', 'Nobody'],
          answer: 1,
          why: 'IPv6 routers never fragment. They send Packet Too Big and the source adjusts.',
        },
      ],
    },
  ],
};
