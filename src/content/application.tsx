import { Callout } from '../components/Callout';
import { LabEmbed } from '../components/LabEmbed';
import { Sequence } from '../components/Sequence';
import type { Module } from './types';

export const application: Module = {
  id: 'application',
  title: 'Application layer',
  layer: 'Layer 7',
  lessons: [
    {
      id: 'dhcp',
      title: 'DHCP: joining a network',
      minutes: 8,
      summary: 'How a device gets an IP address, mask, gateway and DNS servers the moment it connects.',
      body: () => (
        <>
          <p>
            When a device joins a network it knows nothing: not its address, not the subnet, not the router. The Dynamic Host
            Configuration Protocol (RFC 2131) hands all of that out. It runs over UDP, with clients on port 68 and servers on
            port 67.
          </p>
          <h2>DORA</h2>
          <div className="seq-wrap">
            <Sequence
              actors={['New client', 'DHCP server']}
              messages={[
                { from: 0, to: 1, label: 'DISCOVER (broadcast)', tone: 'a' },
                { from: 1, to: 0, label: 'OFFER 192.168.1.20', tone: 'b' },
                { from: 0, to: 1, label: 'REQUEST 192.168.1.20 (broadcast)', tone: 'a' },
                { from: 1, to: 0, label: 'ACK lease 24h', tone: 'b' },
              ]}
            />
          </div>
          <ol>
            <li><strong>Discover</strong>: the client has no address, so it sends from 0.0.0.0 to the broadcast 255.255.255.255.</li>
            <li><strong>Offer</strong>: a server proposes an address and options.</li>
            <li><strong>Request</strong>: the client asks for the offered address. It is broadcast so that any other servers that made offers know they were not chosen.</li>
            <li><strong>Acknowledge</strong>: the server confirms. The lease includes the subnet mask, default gateway (option 3), DNS servers (option 6) and lease time.</li>
          </ol>
          <p>
            Clients renew at half the lease time (T1) by unicasting a Request directly to the server. Broadcasts do not cross
            routers, so large networks put a <strong>DHCP relay</strong> (an "ip helper") on each subnet's router to forward
            requests to a central server.
          </p>
          <Callout kind="warn">
            A rogue DHCP server, even a misconfigured home router plugged into an office network, can hand out a bad gateway
            and break or intercept traffic. Managed switches block this with DHCP snooping.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'What is the correct order of the DHCP exchange?',
          options: ['Request, Offer, Discover, Ack', 'Discover, Offer, Request, Ack', 'Offer, Discover, Ack, Request', 'Discover, Request, Offer, Ack'],
          answer: 1,
          why: 'DORA: Discover, Offer, Request, Acknowledge.',
        },
        {
          q: 'Which transport and ports does DHCP use?',
          options: ['TCP 67/68', 'UDP 67/68', 'UDP 53', 'TCP 546/547'],
          answer: 1,
          why: 'Server on UDP 67, client on UDP 68. (546/547 are DHCPv6.)',
        },
        {
          q: 'Why is a DHCP relay needed on large networks?',
          options: ['DHCP is encrypted', 'Broadcasts do not cross routers', 'Servers can only handle one subnet', 'To translate IPv4 to IPv6'],
          answer: 1,
          why: 'Discover is a broadcast. The relay forwards it as unicast to a DHCP server on another subnet.',
        },
      ],
    },
    {
      id: 'dns',
      title: 'DNS: the Internet\'s directory',
      minutes: 14,
      summary: 'The DNS hierarchy, recursive vs authoritative servers, record types, caching and TTLs.',
      body: () => (
        <>
          <p>
            People use names; packets need addresses. The Domain Name System is a distributed, hierarchical, heavily cached
            database that maps names to records. It is read from right to left: <code>www.example.com.</code> sits under{' '}
            <code>example</code>, under <code>com</code>, under the unnamed root, written as the trailing dot.
          </p>
          <h2>Who does what</h2>
          <ul>
            <li><strong>Stub resolver</strong>: the small client in your OS. It asks one question and expects a final answer.</li>
            <li><strong>Recursive resolver</strong>: does the legwork, following referrals and caching results. Run by your ISP, your company, or a public service such as 1.1.1.1, 8.8.8.8 or 9.9.9.9.</li>
            <li><strong>Root servers</strong>: 13 named identities (a to m.root-servers.net), served by well over a thousand anycast instances worldwide.</li>
            <li><strong>TLD servers</strong>: for .com, .org, .uk and so on.</li>
            <li><strong>Authoritative servers</strong>: hold the actual records for a zone such as example.com.</li>
          </ul>
          <LabEmbed id="dns" />
          <h2>Record types</h2>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead><tr><th>Type</th><th>Holds</th><th>Example</th></tr></thead>
              <tbody>
                <tr><td>A</td><td>IPv4 address</td><td className="mono">www → 192.0.2.10</td></tr>
                <tr><td>AAAA</td><td>IPv6 address</td><td className="mono">www → 2001:db8::10</td></tr>
                <tr><td>CNAME</td><td>Alias to another name</td><td className="mono">shop → shops.provider.net.</td></tr>
                <tr><td>MX</td><td>Mail servers, with priority</td><td className="mono">10 mail.example.com.</td></tr>
                <tr><td>NS</td><td>Authoritative servers for a zone</td><td className="mono">ns1.example.com.</td></tr>
                <tr><td>TXT</td><td>Free text: SPF, DKIM, domain verification</td><td className="mono">"v=spf1 -all"</td></tr>
                <tr><td>PTR</td><td>Reverse lookup, IP to name</td><td className="mono">10.2.0.192.in-addr.arpa.</td></tr>
                <tr><td>SOA</td><td>Zone metadata, serial, negative cache TTL</td><td /></tr>
              </tbody>
            </table>
          </div>
          <Callout kind="warn">
            A name with a CNAME cannot have any other records. That is why the bare apex <code>example.com</code> cannot be a
            CNAME (it must have SOA and NS records). DNS providers offer workarounds called ALIAS or CNAME flattening.
          </Callout>
          <h2>Caching and TTL</h2>
          <p>
            Every record has a TTL in seconds that says how long resolvers may cache it. Long TTLs make lookups fast and reduce
            load; short TTLs let changes take effect quickly. Lower the TTL a day before you migrate a server. Failed lookups
            (NXDOMAIN) are cached too, for a time set in the SOA record.
          </p>
          <h2>Security</h2>
          <p>
            Classic DNS is unauthenticated and unencrypted. <strong>DNSSEC</strong> signs records so resolvers can verify they
            have not been forged. <strong>DoT, DoH and DoQ</strong> encrypt the traffic between you and your resolver so others
            on the path cannot read or tamper with your lookups.
          </p>
          <Callout kind="tip">
            Try <code>dig +trace www.example.com</code> to perform the full walk from the root yourself, or{' '}
            <code>dig example.com MX</code> to see mail servers.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'Which server holds the actual A record for www.example.com?',
          options: ['A root server', 'The .com TLD server', 'The authoritative server for example.com', 'Your recursive resolver'],
          answer: 2,
          why: 'Root and TLD servers only refer you onward. The resolver may have a cached copy, but the authoritative server is the source.',
        },
        {
          q: 'Which record type points a domain\'s email to its mail servers?',
          options: ['A', 'MX', 'PTR', 'TXT'],
          answer: 1,
          why: 'MX records list mail exchangers with priorities.',
        },
        {
          q: 'You changed a record but some users still see the old IP. Why?',
          options: ['DNS is down', 'Resolvers cached it for the old TTL', 'The CNAME is broken', 'NAT'],
          answer: 1,
          why: 'Resolvers may keep serving the cached answer until its TTL expires.',
        },
        {
          q: 'What protocol does a typical DNS query use?',
          options: ['TCP 80', 'UDP 53', 'UDP 67', 'TCP 443 always'],
          answer: 1,
          why: 'UDP 53 is the default. TCP 53 is used for large responses and zone transfers; DoH uses 443.',
        },
      ],
    },
    {
      id: 'http-tls',
      title: 'HTTP and TLS',
      minutes: 15,
      summary: 'Requests and responses, how HTTP/1.1, HTTP/2 and HTTP/3 differ, and what the TLS 1.3 handshake does.',
      body: () => (
        <>
          <h2>HTTP basics</h2>
          <p>HTTP is a request and response protocol. A request names a method, a path and headers:</p>
          <pre className="code">{`GET /index.html HTTP/1.1
Host: www.example.com
User-Agent: curl/8.5.0
Accept: */*`}</pre>
          <p>and the server answers with a status line, headers and a body:</p>
          <pre className="code">{`HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8
Content-Length: 1256
Cache-Control: max-age=600

<!doctype html>…`}</pre>
          <p>
            Status classes: <strong>2xx</strong> success, <strong>3xx</strong> redirect (301 permanent, 302 or 307 temporary,
            304 not modified), <strong>4xx</strong> client error (400, 401 unauthenticated, 403 forbidden, 404, 429 rate-limited),{' '}
            <strong>5xx</strong> server error (500, 502 bad gateway, 503 unavailable, 504 gateway timeout). HTTP itself is
            stateless; cookies add state on top.
          </p>
          <h2>Three versions</h2>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead><tr><th /><th>HTTP/1.1</th><th>HTTP/2</th><th>HTTP/3</th></tr></thead>
              <tbody>
                <tr><td>Transport</td><td>TCP</td><td>TCP (TLS in practice)</td><td>QUIC over UDP</td></tr>
                <tr><td>Format</td><td>Text</td><td>Binary frames</td><td>Binary frames</td></tr>
                <tr><td>Parallel requests</td><td>One at a time per connection, so browsers open ~6 connections</td><td>Many streams multiplexed on one connection</td><td>Many independent streams</td></tr>
                <tr><td>Header compression</td><td>None</td><td>HPACK</td><td>QPACK</td></tr>
                <tr><td>Head-of-line blocking</td><td>Per connection</td><td>One lost TCP packet stalls every stream</td><td>A loss only stalls its own stream</td></tr>
              </tbody>
            </table>
          </div>
          <Callout kind="key">
            HTTP/2 fixed head-of-line blocking at the HTTP layer but not at TCP. QUIC moves the transport into user space over
            UDP so that streams are independent, and builds TLS 1.3 into its handshake.
          </Callout>
          <h2>TLS 1.3</h2>
          <p>
            TLS gives a connection three properties: <strong>confidentiality</strong> (encryption), <strong>integrity</strong>{' '}
            (tampering is detected) and <strong>authentication</strong> (you are really talking to the owner of the name, proven
            by a certificate chain to a trusted CA). TLS 1.3 (RFC 8446) completes its handshake in one round trip:
          </p>
          <div className="seq-wrap">
            <Sequence
              actors={['Client', 'Server']}
              messages={[
                { from: 0, to: 1, label: 'ClientHello: SNI, ciphers, key share', tone: 'a' },
                { from: 1, to: 0, label: 'ServerHello: key share', tone: 'b' },
                { from: 1, to: 0, label: '{Certificate, CertificateVerify, Finished}', tone: 'b' },
                { from: 0, to: 1, label: '{Finished} + first HTTP request', tone: 'c' },
              ]}
            />
          </div>
          <ol>
            <li>The client sends supported cipher suites, the server name it wants (SNI), and an ephemeral Diffie-Hellman key share.</li>
            <li>The server picks parameters and sends its own key share. Both sides can now derive the same secret, so everything after ServerHello is encrypted (shown in braces).</li>
            <li>The server proves its identity: its certificate, and a signature over the handshake made with the certificate's private key.</li>
            <li>The client checks the certificate chain, the name and the signature, then sends Finished. Application data can follow immediately.</li>
          </ol>
          <p>
            Because the keys are ephemeral, recorded traffic cannot be decrypted later even if the server's private key leaks.
            This is <strong>forward secrecy</strong>. Resumed sessions can even send data in the first flight (0-RTT), at the
            cost of possible replay.
          </p>
          <Callout kind="note">
            Total setup for a fresh HTTPS connection over TCP is one RTT for TCP plus one for TLS 1.3 before the request goes
            out. QUIC combines both, so HTTP/3 needs one RTT, or zero on resumption.
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'A reverse proxy cannot reach the application server behind it. Which status is most likely?',
          options: ['404', '403', '502', '301'],
          answer: 2,
          why: '502 Bad Gateway means the proxy got an invalid response, or none, from upstream. 504 is the timeout variant.',
        },
        {
          q: 'What problem does HTTP/3 solve that HTTP/2 could not?',
          options: ['Header compression', 'Multiplexing', 'TCP head-of-line blocking', 'Encryption'],
          answer: 2,
          why: 'HTTP/2 multiplexes over one TCP stream, so a single loss blocks all streams. QUIC streams are independent.',
        },
        {
          q: 'How many round trips does a full TLS 1.3 handshake take before the client can send data?',
          options: ['0', '1', '2', '3'],
          answer: 1,
          why: 'TLS 1.3 needs one round trip (TLS 1.2 needed two). 0-RTT is only possible on resumption.',
        },
        {
          q: 'What does the server\'s certificate prove?',
          options: ['That the connection is fast', 'That the server holds the private key for a name vouched for by a trusted CA', 'That the server is free of malware', 'The server\'s IP address'],
          answer: 1,
          why: 'The CA signs the binding of name to public key, and CertificateVerify proves the server holds the matching private key.',
        },
      ],
    },
  ],
};
