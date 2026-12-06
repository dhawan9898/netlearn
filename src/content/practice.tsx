import { Callout } from '../components/Callout';
import { LabEmbed } from '../components/LabEmbed';
import type { Module } from './types';

export const practice: Module = {
  id: 'practice',
  title: 'Putting it together',
  layer: 'All layers',
  lessons: [
    {
      id: 'type-a-url',
      title: 'What happens when you type a URL',
      minutes: 12,
      summary: 'Every lesson in one story, from pressing Enter to the page arriving.',
      body: () => (
        <>
          <p>You type <code>https://www.example.com</code> and press Enter. Here is everything that happens, in order.</p>
          <ol className="story">
            <li><strong>Parse the URL.</strong> Scheme https, so port 443 and TLS. The browser may already know to use HTTPS for this site from an HSTS list.</li>
            <li><strong>Have an address.</strong> The laptop got its IP, mask, gateway and DNS server earlier from DHCP.</li>
            <li><strong>Resolve the name.</strong> Browser cache, OS cache, then a query to the recursive resolver, which may walk root → .com → example.com. The answer comes back with a TTL. The browser may also ask for an HTTPS record that advertises HTTP/3 support.</li>
            <li><strong>Decide where to send it.</strong> The server's IP is not on the local subnet, so the next hop is the default gateway. ARP finds the gateway's MAC if it is not cached.</li>
            <li><strong>Connect.</strong> TCP three-way handshake to port 443 from an ephemeral port (or a QUIC handshake over UDP for HTTP/3).</li>
            <li><strong>Secure.</strong> TLS 1.3 handshake. The certificate is checked against the name, and ALPN agrees on h2 or http/1.1.</li>
            <li><strong>Cross the network.</strong> Each packet is framed for the gateway, NATed by the home router, then routed hop by hop. Every router decrements TTL and rebuilds the layer-2 header. BGP decided the path between networks long before you pressed Enter.</li>
            <li><strong>Request and response.</strong> The browser sends <code>GET /</code> with the Host header. The site is often behind a CDN, so the response may come from a nearby edge server instead of the origin.</li>
            <li><strong>Deliver reliably.</strong> TCP acknowledges data, retransmits losses, and congestion control ramps the sending rate up through slow start.</li>
            <li><strong>Render, and repeat.</strong> The HTML references CSS, scripts and images. Same-origin requests reuse the open connection; other hosts start again from step 3.</li>
          </ol>
          <LabEmbed id="packet-journey" />
          <Callout kind="tip">
            This is a classic interview question. A strong answer names the layers, says what changes at each hop, and goes
            deep on whichever part the interviewer probes.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'Which happens first?',
          options: ['TLS handshake', 'TCP handshake', 'DNS resolution', 'HTTP GET'],
          answer: 2,
          why: 'You need the IP address (DNS) before you can open TCP, before TLS, before HTTP.',
        },
        {
          q: 'Which protocol finds the default gateway\'s MAC address?',
          options: ['DNS', 'DHCP', 'ARP', 'ICMP'],
          answer: 2,
          why: 'ARP maps an on-link IPv4 address to a MAC address.',
        },
        {
          q: 'What does ALPN negotiate during the TLS handshake?',
          options: ['The cipher key', 'Which application protocol, such as h2', 'The server IP', 'The TCP window size'],
          answer: 1,
          why: 'Application-Layer Protocol Negotiation lets client and server agree on HTTP/2 or HTTP/1.1 without an extra round trip.',
        },
      ],
    },
    {
      id: 'troubleshooting',
      title: 'Troubleshooting toolkit',
      minutes: 12,
      summary: 'A layer-by-layer method and the command-line tools that answer each question.',
      body: () => (
        <>
          <p>
            When "the network is down", work up the stack. Each layer depends on the ones below, so the first layer that fails
            is usually the cause.
          </p>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead><tr><th>Question</th><th>Linux / macOS</th><th>Windows</th></tr></thead>
              <tbody>
                <tr><td>Is the link up? Do I have an address?</td><td className="mono">ip addr · ifconfig</td><td className="mono">ipconfig /all</td></tr>
                <tr><td>Can I reach my gateway? Is its MAC known?</td><td className="mono">ping &lt;gateway&gt; · ip neigh</td><td className="mono">ping · arp -a</td></tr>
                <tr><td>Where does traffic for X go?</td><td className="mono">ip route get 8.8.8.8 · netstat -rn</td><td className="mono">route print</td></tr>
                <tr><td>Can I reach the Internet by IP?</td><td className="mono">ping 1.1.1.1</td><td className="mono">ping 1.1.1.1</td></tr>
                <tr><td>Where along the path does it fail?</td><td className="mono">traceroute · mtr</td><td className="mono">tracert · pathping</td></tr>
                <tr><td>Does the name resolve?</td><td className="mono">dig example.com · dig +trace</td><td className="mono">nslookup · Resolve-DnsName</td></tr>
                <tr><td>Is the port open?</td><td className="mono">nc -vz host 443</td><td className="mono">Test-NetConnection host -Port 443</td></tr>
                <tr><td>What is listening locally?</td><td className="mono">ss -tlnp · lsof -i</td><td className="mono">netstat -ano</td></tr>
                <tr><td>Does the application answer?</td><td className="mono">curl -v https://example.com</td><td className="mono">curl.exe -v</td></tr>
                <tr><td>What is actually on the wire?</td><td className="mono">tcpdump -i any port 53</td><td className="mono">Wireshark / pktmon</td></tr>
              </tbody>
            </table>
          </div>
          <h2>Reading the symptoms</h2>
          <ul>
            <li><strong>Ping by IP works, by name fails</strong>: DNS.</li>
            <li><strong>Address is 169.254.x.x</strong>: no DHCP lease.</li>
            <li><strong>"Connection refused"</strong>: the host answered with RST, so it is reachable but nothing listens on that port.</li>
            <li><strong>Connection hangs, then "timed out"</strong>: packets are being dropped, often by a firewall.</li>
            <li><strong>Small pages load but large downloads or SSH sessions hang</strong>: suspect an MTU problem with blocked ICMP.</li>
            <li><strong>Ping fails but the website works</strong>: ICMP is filtered. Ping is not proof that a host is down.</li>
          </ul>
          <Callout kind="tip" title="Learn Wireshark">
            Capture your own traffic while loading a site and find the DNS query, the TCP handshake, the TLS ClientHello and
            the FIN or RST at the end. Seeing real packets makes every lesson here concrete.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: '"ping 1.1.1.1" works but "ping example.com" says unknown host. What is broken?',
          options: ['The default gateway', 'DNS resolution', 'The Ethernet cable', 'TCP'],
          answer: 1,
          why: 'IP connectivity is fine; only name resolution fails.',
        },
        {
          q: 'curl reports "Connection refused" immediately. What does that tell you?',
          options: ['The host is unreachable', 'A firewall silently dropped the SYN', 'The host replied with RST: nothing is listening on that port', 'DNS failed'],
          answer: 2,
          why: 'An immediate refusal is a RST from the host. A silent drop would cause a timeout instead.',
        },
        {
          q: 'Which tool shows which processes are listening on which ports on Linux?',
          options: ['dig', 'ss -tlnp', 'traceroute', 'arp'],
          answer: 1,
          why: 'ss (socket statistics) with -t TCP, -l listening, -n numeric, -p process.',
        },
      ],
    },
  ],
};
