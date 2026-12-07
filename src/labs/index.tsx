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
  topic: LabTopic;
  /** Lesson this lab belongs to. */
  lesson?: string;
  Component: ComponentType;
}

export type LabTopic = 'Big picture' | 'Switching and routing' | 'Addressing' | 'Transport and apps';
export const LAB_TOPICS: LabTopic[] = ['Big picture', 'Switching and routing', 'Addressing', 'Transport and apps'];

export const LABS: Lab[] = [
  { id: 'packet-journey', title: 'Packet journey', blurb: 'Follow one packet from your laptop to a server and back, and watch which headers change at each hop.', topic: 'Big picture', lesson: 'encapsulation', Component: PacketJourney },
  { id: 'switch', title: 'Switch MAC learning', blurb: 'Send frames between hosts and watch a switch learn, flood, forward and filter.', topic: 'Switching and routing', lesson: 'switching', Component: SwitchLab },
  { id: 'subnet-calculator', title: 'Subnet calculator', blurb: 'Network, broadcast, host range and the binary view for any IPv4 prefix.', topic: 'Addressing', lesson: 'subnetting', Component: SubnetCalculator },
  { id: 'subnet-practice', title: 'Subnetting practice', blurb: 'Endless random subnetting problems with worked explanations.', topic: 'Addressing', lesson: 'subnetting', Component: SubnetPractice },
  { id: 'routing', title: 'Longest prefix match', blurb: 'Edit a routing table and see which route a router picks for any destination.', topic: 'Switching and routing', lesson: 'forwarding', Component: RoutingLab },
  { id: 'tcp', title: 'TCP connection lifecycle', blurb: 'Step through the handshake, data transfer and teardown with real sequence numbers and states.', topic: 'Transport and apps', lesson: 'tcp', Component: TcpHandshake },
  { id: 'dns', title: 'DNS resolution', blurb: 'Watch a recursive resolver walk from the root to the authoritative server.', topic: 'Transport and apps', lesson: 'dns', Component: DnsResolution },
];

export const labById = (id: string) => LABS.find((l) => l.id === id);
