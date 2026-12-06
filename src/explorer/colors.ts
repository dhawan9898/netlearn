import type { Proto } from './packets';
import './advanced/protocols.css';

/** CSS variable for each protocol's colour, defined in index.css. */
export const protoVar = (p: Proto | string) => `var(--p-${p.toLowerCase()})`;

export const LABEL_PROTO: Record<string, Proto> = {
  ARP: 'arp',
  DNS: 'dns',
  TCP: 'tcp',
  TLS: 'tls',
  UDP: 'udp',
  ICMP: 'icmp',
  DHCP: 'dhcp',
  STP: 'stp',
  IKEv2: 'ike',
  ESP: 'esp',
  DoH: 'tls',
};
