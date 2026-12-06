import { Callout } from '../components/Callout';
import { LabEmbed } from '../components/LabEmbed';
import type { Module } from './types';

export const routing: Module = {
  id: 'routing',
  title: 'Routing',
  layer: 'Layer 3',
  lessons: [
    {
      id: 'forwarding',
      title: 'How a router forwards a packet',
      minutes: 10,
      summary: 'Routing tables, longest prefix match, default routes and administrative distance.',
      body: () => (
        <>
          <p>
            A router has several interfaces, each on a different network. For every packet it reads the destination IP,
            consults its <strong>routing table</strong>, and sends the packet out of the chosen interface towards a{' '}
            <strong>next hop</strong>. It does not know the whole path, only the next step.
          </p>
          <h2>Where routes come from</h2>
          <ul>
            <li><strong>Connected routes</strong> appear automatically for each interface's own subnet.</li>
            <li><strong>Static routes</strong> are configured by hand. Simple and predictable, but they do not react to failures.</li>
            <li><strong>Dynamic routes</strong> are learned from neighbours via a routing protocol such as OSPF or BGP.</li>
            <li>The <strong>default route</strong>, 0.0.0.0/0, matches everything and is used when nothing more specific does. Your home router's default route points at your ISP.</li>
          </ul>
          <h2>Longest prefix match</h2>
          <p>
            Several routes can contain the same destination. A router always picks the one with the <strong>longest
            prefix</strong>, because it is the most specific. With routes for 10.0.0.0/8 and 10.1.2.0/24, a packet to
            10.1.2.77 uses the /24 and a packet to 10.9.9.9 uses the /8.
          </p>
          <LabEmbed id="routing" />
          <h2>Tie-breakers</h2>
          <p>
            If two sources offer the <em>same</em> prefix, the router prefers the more trusted source, called administrative
            distance on Cisco and route preference elsewhere (for example connected beats static beats OSPF beats RIP).
            Within one protocol, the lower <strong>metric</strong> wins. Equal-cost paths can be used together (ECMP),
            spreading flows across them by hashing their addresses and ports.
          </p>
          <h2>See it yourself</h2>
          <p>
            Run <code>ip route</code> on Linux, <code>netstat -rn</code> on macOS or <code>route print</code> on Windows to see
            your machine's own routing table. You will usually find a connected route for your LAN and a default route via
            your router.
          </p>
          <Callout kind="note">
            High-end routers split the job in two: the <strong>control plane</strong> (CPU running routing protocols, building
            the table) and the <strong>data plane</strong> (hardware doing the lookups at line rate from a copy of the table
            called the FIB).
          </Callout>
        </>
      ),
      quiz: [
        {
          q: 'Routes: 0.0.0.0/0, 172.16.0.0/12, 172.16.8.0/22. Which one is used for 172.16.10.5?',
          options: ['0.0.0.0/0', '172.16.0.0/12', '172.16.8.0/22', 'None'],
          answer: 2,
          why: '172.16.8.0/22 covers 172.16.8.0 to 172.16.11.255, so it matches and is the longest.',
        },
        {
          q: 'A router has no matching route and no default route. What happens?',
          options: ['It floods the packet', 'It drops it and sends ICMP Destination Unreachable', 'It sends it back to the sender', 'It holds it until a route appears'],
          answer: 1,
          why: 'Routers never flood. Without a route the packet is dropped, and ICMP tells the sender.',
        },
        {
          q: 'What does a router change in the packet when forwarding?',
          options: ['Destination IP', 'Source IP', 'TTL and checksum (plus a new L2 header)', 'Nothing at all'],
          answer: 2,
          why: 'Ordinary forwarding only decrements TTL, updates the checksum and re-frames for the next link.',
        },
      ],
    },
    {
      id: 'routing-protocols',
      title: 'Routing protocols: RIP, OSPF and BGP',
      minutes: 14,
      summary: 'Distance vector vs link state inside a network, and BGP between the networks that make up the Internet.',
      body: () => (
        <>
          <p>
            Routing protocols let routers discover paths automatically and reroute around failures. There are two scopes:
            <strong> interior</strong> protocols (IGPs) inside one organisation, and the <strong>exterior</strong> protocol,
            BGP, between organisations.
          </p>
          <h2>Distance vector: RIP</h2>
          <p>
            Each router periodically tells its neighbours its whole table: "I can reach X in N hops". Neighbours add one and
            keep the best. It is simple but slow to converge. Its classic weakness is <strong>count to infinity</strong>:
            after a failure, routers can keep telling each other about a route that no longer exists, increasing the count
            each time. RIP caps the metric at 15 hops (16 means unreachable) and adds split horizon and poison reverse to
            limit the damage. RIP is mostly of teaching value today.
          </p>
          <h2>Link state: OSPF and IS-IS</h2>
          <p>
            Every router floods a description of its own links (Link State Advertisements in OSPF) to all routers in the area.
            Each one ends up with the same map of the network and runs <strong>Dijkstra's shortest path first</strong>{' '}
            algorithm to compute its best routes. Convergence is fast and loops are rare. OSPF uses a <em>cost</em> derived from
            link bandwidth, and scales by splitting a network into areas around a backbone, area 0.
          </p>
          <Callout kind="key">
            Distance vector: "tell your neighbours what you know about the world". Link state: "tell the world what you know
            about your neighbours".
          </Callout>
          <h2>BGP: the Internet's routing protocol</h2>
          <p>
            The Internet consists of roughly 75,000 <strong>autonomous systems</strong> (ASes), each with a number such as
            AS13335. BGP (Border Gateway Protocol, version 4) runs between them over TCP port 179. It is a{' '}
            <strong>path vector</strong> protocol: each route carries the list of ASes it has passed through (the AS_PATH),
            which prevents loops and lets operators apply policy.
          </p>
          <p>
            BGP does not pick the fastest path. It picks the path that best fits business <strong>policy</strong>: prefer
            routes from paying customers over peers, peers over upstream providers, then shorter AS paths, and so on. The
            global table now holds over a million IPv4 and IPv6 prefixes.
          </p>
          <Callout kind="warn" title="When BGP goes wrong">
            BGP trusts what neighbours announce. An AS announcing someone else's prefix, by mistake or on purpose, can pull
            traffic towards itself. This is a BGP hijack or route leak. RPKI lets networks cryptographically verify which AS is
            allowed to originate a prefix, and adoption is growing.
          </Callout>
          <div className="table-scroll">
            <table className="hdr-table">
              <thead><tr><th /><th>RIP</th><th>OSPF</th><th>BGP</th></tr></thead>
              <tbody>
                <tr><td>Type</td><td>Distance vector</td><td>Link state</td><td>Path vector</td></tr>
                <tr><td>Used</td><td>Small, legacy networks</td><td>Inside enterprises and ISPs</td><td>Between ASes, and in large data centres</td></tr>
                <tr><td>Metric</td><td>Hop count (max 15)</td><td>Cost (from bandwidth)</td><td>Policy and path attributes</td></tr>
                <tr><td>Transport</td><td>UDP 520</td><td>IP protocol 89</td><td>TCP 179</td></tr>
              </tbody>
            </table>
          </div>
        </>
      ),
      quiz: [
        {
          q: 'Which algorithm does OSPF run to compute routes?',
          options: ['Bellman-Ford', 'Dijkstra shortest path first', 'Spanning tree', 'Round robin'],
          answer: 1,
          why: 'Link-state protocols build a full map and run Dijkstra on it. Distance-vector protocols are based on Bellman-Ford.',
        },
        {
          q: 'What prevents loops in BGP?',
          options: ['TTL', 'The AS_PATH attribute', 'Spanning tree', 'Hop count limit of 15'],
          answer: 1,
          why: 'A router rejects any route whose AS_PATH already contains its own AS number.',
        },
        {
          q: 'BGP chooses routes mainly based on…',
          options: ['Lowest latency', 'Highest bandwidth', 'Operator policy and path attributes', 'Fewest routers'],
          answer: 2,
          why: 'BGP is policy-driven. AS path length is one tie-breaker, but local preference set by policy comes first.',
        },
        {
          q: 'What is the maximum usable hop count in RIP?',
          options: ['15', '16', '255', 'Unlimited'],
          answer: 0,
          why: '16 means infinity (unreachable), so 15 is the largest usable metric.',
        },
      ],
    },
  ],
};
