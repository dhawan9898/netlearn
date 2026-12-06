import { useState } from 'react';
import { StepControls } from '../components/Sequence';

interface Headers {
  srcMac: string;
  dstMac: string;
  srcIp: string;
  dstIp: string;
  ttl: number | string;
  srcPort: number | string;
  dstPort: number | string;
}

interface Step {
  at: number; // index into NODES where the packet is
  title: string;
  text: string;
  headers: Headers | null;
  arp?: boolean;
}

const NODES = ['Laptop', 'Home router (NAT)', 'ISP router', 'Internet routers', 'Server'];

const LAPTOP_MAC = 'aa:aa:aa:00:00:20';
const ROUTER_LAN_MAC = 'bb:bb:bb:00:00:01';
const ROUTER_WAN_MAC = 'bb:bb:bb:00:00:02';
const ISP_MAC = 'cc:cc:cc:00:00:01';
const CORE_MAC = 'dd:dd:dd:00:00:09';
const SERVER_MAC = 'ee:ee:ee:00:00:10';

const STEPS: Step[] = [
  {
    at: 0,
    title: 'The application asks for a connection',
    text: 'Your browser wants https://198.51.100.10/ (DNS already ran). The OS builds a TCP SYN from an ephemeral source port, 51514, to port 443. The TCP segment goes inside an IP packet, which goes inside an Ethernet frame. That wrapping is encapsulation.',
    headers: null,
  },
  {
    at: 0,
    title: 'Is the destination local? No, so use the gateway',
    text: 'The laptop is 192.168.1.20/24. ANDing 198.51.100.10 with the mask gives a different network, so the packet must go to the default gateway 192.168.1.1. The destination IP stays the server\'s; only the next-hop MAC changes. The laptop does not know the gateway\'s MAC yet, so it broadcasts an ARP request: "Who has 192.168.1.1? Tell 192.168.1.20". The router replies with bb:bb:bb:00:00:01.',
    headers: null,
    arp: true,
  },
  {
    at: 0,
    title: 'Frame leaves the laptop',
    text: 'The Ethernet frame is addressed to the router\'s MAC, but the IP packet inside is addressed to the server. Linux starts TTL at 64 (Windows uses 128).',
    headers: { srcMac: LAPTOP_MAC, dstMac: ROUTER_LAN_MAC, srcIp: '192.168.1.20', dstIp: '198.51.100.10', ttl: 64, srcPort: 51514, dstPort: 443 },
  },
  {
    at: 1,
    title: 'Home router: route, NAT and re-frame',
    text: 'The router strips the Ethernet header, looks up 198.51.100.10 (it matches only the default route), decrements TTL to 63 and updates the IP checksum. Because 192.168.1.20 is a private address, it performs NAPT: the source becomes its public address 203.0.113.5 with port 40001, and it records that mapping. Then it builds a new frame for the ISP router.',
    headers: { srcMac: ROUTER_WAN_MAC, dstMac: ISP_MAC, srcIp: '203.0.113.5', dstIp: '198.51.100.10', ttl: 63, srcPort: 40001, dstPort: 443 },
  },
  {
    at: 2,
    title: 'ISP router',
    text: 'Each router does the same job: longest-prefix match on the destination IP, TTL minus one, new layer-2 header for the next link. The IP addresses and ports are not changed by ordinary routers.',
    headers: { srcMac: 'cc:cc:cc:00:00:02', dstMac: CORE_MAC, srcIp: '203.0.113.5', dstIp: '198.51.100.10', ttl: 62, srcPort: 40001, dstPort: 443 },
  },
  {
    at: 3,
    title: 'Across the Internet',
    text: 'Between autonomous systems, routes were learned through BGP. After a few more hops the packet reaches the router on the server\'s network. If TTL ever hit 0, that router would drop it and send back ICMP Time Exceeded, which is exactly how traceroute discovers each hop.',
    headers: { srcMac: 'dd:dd:dd:00:00:01', dstMac: SERVER_MAC, srcIp: '203.0.113.5', dstIp: '198.51.100.10', ttl: 58, srcPort: 40001, dstPort: 443 },
  },
  {
    at: 4,
    title: 'The server receives the SYN',
    text: 'The NIC accepts the frame because the destination MAC is its own. IP sees its own address and hands the segment to TCP, which finds the listening socket on port 443. The server only ever sees the router\'s public address, 203.0.113.5:40001.',
    headers: { srcMac: 'dd:dd:dd:00:00:01', dstMac: SERVER_MAC, srcIp: '203.0.113.5', dstIp: '198.51.100.10', ttl: 58, srcPort: 40001, dstPort: 443 },
  },
  {
    at: 1,
    title: 'The reply comes back through NAT',
    text: 'The SYN-ACK travels back with addresses swapped. When it reaches the home router at 203.0.113.5:40001, the router finds the NAT entry and rewrites the destination to 192.168.1.20:51514 before forwarding it on the LAN. Unsolicited inbound traffic has no entry, which is why NAT also acts like a basic firewall.',
    headers: { srcMac: ROUTER_LAN_MAC, dstMac: LAPTOP_MAC, srcIp: '198.51.100.10', dstIp: '192.168.1.20', ttl: 58, srcPort: 443, dstPort: 51514 },
  },
];

const FIELDS: { key: keyof Headers; label: string; layer: string }[] = [
  { key: 'srcMac', label: 'Source MAC', layer: 'L2' },
  { key: 'dstMac', label: 'Destination MAC', layer: 'L2' },
  { key: 'srcIp', label: 'Source IP', layer: 'L3' },
  { key: 'dstIp', label: 'Destination IP', layer: 'L3' },
  { key: 'ttl', label: 'TTL', layer: 'L3' },
  { key: 'srcPort', label: 'Source port', layer: 'L4' },
  { key: 'dstPort', label: 'Destination port', layer: 'L4' },
];

export function PacketJourney() {
  const [step, setStep] = useState(0);
  const cur = STEPS[step];
  const prev = STEPS.slice(0, step).reverse().find((s) => s.headers)?.headers ?? null;

  return (
    <div className="lab">
      <ol className="hops" aria-label="Path of the packet">
        {NODES.map((n, i) => (
          <li key={n} className={i === cur.at ? 'hop active' : 'hop'} aria-current={i === cur.at ? 'step' : undefined}>
            <span className="hop-dot" />
            <span className="hop-name">{n}</span>
          </li>
        ))}
      </ol>
      <h3 className="step-title">{cur.title}</h3>
      <p className="step-text" aria-live="polite">{cur.text}</p>

      {cur.arp && (
        <div className="arp">
          <div><span className="tag">ARP request</span> to ff:ff:ff:ff:ff:ff · Who has 192.168.1.1? Tell 192.168.1.20</div>
          <div><span className="tag">ARP reply</span> to {LAPTOP_MAC} · 192.168.1.1 is at {ROUTER_LAN_MAC}</div>
        </div>
      )}

      {cur.headers ? (
        <table className="hdr-table">
          <caption className="sr-only">Header values at this step</caption>
          <thead>
            <tr><th>Layer</th><th>Field</th><th>Value</th></tr>
          </thead>
          <tbody>
            {FIELDS.map((f) => {
              const changed = prev && prev[f.key] !== cur.headers![f.key];
              return (
                <tr key={f.key} className={changed ? 'changed' : ''}>
                  <td><span className={`layer-tag ${f.layer}`}>{f.layer}</span></td>
                  <td>{f.label}</td>
                  <td className="mono">
                    {cur.headers![f.key]}
                    {changed && <span className="changed-badge">changed</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        !cur.arp && (
          <div className="encap" aria-label="Encapsulation">
            <div className="encap-l2">Ethernet header<div className="encap-l3">IP header<div className="encap-l4">TCP header<div className="encap-l7">TLS / HTTP data</div></div></div><span className="encap-fcs">FCS</span></div>
          </div>
        )
      )}
      <StepControls step={step} total={STEPS.length} onStep={setStep} />
    </div>
  );
}
