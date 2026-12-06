# NetLearn

An interactive course for learning computer networking in depth, from Ethernet frames to HTTPS.
It runs entirely in the browser: no backend, no account. Progress and quiz scores are saved in `localStorage`.

## What's inside

**Protocol explorer**: three animated scenarios (load a web page, join a network with DHCP, ping and traceroute). Packets travel across a live network map. Every packet is built byte by byte (Ethernet, ARP, IPv4, UDP, TCP, DNS, ICMP, DHCP, TLS 1.3 Client/Server Hello) with correct checksums. You can open it in a Wireshark-style inspector with a layer tree and a hex dump that highlight each other. The generated packets were checked against Scapy's decoder.

**20 lessons in 7 modules**, each with a quiz that explains every answer:

| Module | Lessons |
| --- | --- |
| Foundations | What a network is · OSI and TCP/IP layers · Encapsulation |
| Link layer (L2) | Ethernet frames and MAC addresses · Switches, VLANs and spanning tree · ARP |
| Network layer (L3) | IPv4 and the IP header · Subnetting and CIDR · NAT and ICMP · IPv6 |
| Routing | How a router forwards (longest prefix match) · RIP, OSPF and BGP |
| Transport (L4) | Ports and UDP · TCP · Flow and congestion control |
| Application (L7) | DHCP · DNS · HTTP and TLS |
| Putting it together | What happens when you type a URL · Troubleshooting toolkit |

**7 interactive labs**, also embedded in the lessons they belong to:

- **Packet journey**: follow one packet from a laptop through NAT and routers to a server, with changed header fields highlighted at each hop.
- **Switch MAC learning**: send frames and watch a switch learn, flood, forward and filter.
- **Subnet calculator**: network, broadcast, host range and a colour-coded binary view. Handles /31 and /32.
- **Subnetting practice**: endless random problems with worked explanations.
- **Longest prefix match**: edit a routing table and see which route wins.
- **TCP connection lifecycle**: handshake, data, teardown and TIME-WAIT with real sequence numbers and states.
- **DNS resolution**: a recursive resolver walking root → TLD → authoritative.

Clickable RFC-style header diagrams cover Ethernet, 802.1Q, IPv4, UDP and TCP.

## Run it

Requires Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # type check, lint and unit tests
npm run build      # static site in dist/
npm run preview    # serve the production build
```

The build uses relative asset paths and hash routing, so `dist/` can be hosted anywhere static, including GitHub Pages.

## Project layout

```
src/
  explorer/    packet encoder, scenarios, animated scene and inspector
  content/     lessons, one file per module (plain TSX)
  labs/        interactive labs
  components/  layout, quiz, header diagrams, sequence diagrams
  lib/         IPv4 maths (unit tested), progress store, theme
  pages/       routes
```

To add a lesson, add an entry to a module in `src/content/`. The content test checks that ids are unique and every quiz answer is valid.

## Accuracy

Examples use the documentation address ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24, 2001:db8::/32).
Facts follow the relevant RFCs (791, 826, 1918, 2131, 3021, 6928, 8446, 9156, 9293 and others). If you spot an error, open an issue.

## Deployment

Every push to `main` runs `.github/workflows/deploy-pages.yml`: it type checks, lints, tests, builds and publishes `dist/` to GitHub Pages. You can also run it by hand from the Actions tab.
