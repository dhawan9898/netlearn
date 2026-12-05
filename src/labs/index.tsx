import type { ComponentType } from 'react';
import { SubnetCalculator } from './SubnetCalculator';
import { SubnetPractice } from './SubnetPractice';
import { TcpHandshake } from './TcpHandshake';
import { DnsResolution } from './DnsResolution';
import { PacketJourney } from './PacketJourney';
import { SwitchLab } from './SwitchLab';
import { RoutingLab } from './RoutingLab';

export interface Lab {
  id: string;
  title: string;
  blurb: string;
  Component: ComponentType;
}

export const LABS: Lab[] = [
  { id: 'packet-journey', title: 'Packet journey', blurb: 'Follow one packet from your laptop to a server and back, and watch which headers change at each hop.', Component: PacketJourney },
  { id: 'switch', title: 'Switch MAC learning', blurb: 'Send frames between hosts and watch a switch learn, flood, forward and filter.', Component: SwitchLab },
  { id: 'subnet-calculator', title: 'Subnet calculator', blurb: 'Network, broadcast, host range and the binary view for any IPv4 prefix.', Component: SubnetCalculator },
  { id: 'subnet-practice', title: 'Subnetting practice', blurb: 'Endless random subnetting problems with worked explanations.', Component: SubnetPractice },
  { id: 'routing', title: 'Longest prefix match', blurb: 'Edit a routing table and see which route a router picks for any destination.', Component: RoutingLab },
  { id: 'tcp', title: 'TCP connection lifecycle', blurb: 'Step through the handshake, data transfer and teardown with real sequence numbers and states.', Component: TcpHandshake },
  { id: 'dns', title: 'DNS resolution', blurb: 'Watch a recursive resolver walk from the root to the authoritative server.', Component: DnsResolution },
];

export const labById = (id: string) => LABS.find((l) => l.id === id);
