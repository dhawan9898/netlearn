import type { Proto } from './packets';
import './advanced/protocols.css';
import './services/protocols.css';

export const LABEL_PROTO: Record<string, Proto> = {
  Ethernet: 'eth',
  ARP: 'arp',
  IPv4: 'ipv4',
  IPv6: 'ipv6',
  DNS: 'dns',
  TCP: 'tcp',
  TLS: 'tls',
  UDP: 'udp',
  ICMP: 'icmp',
  ICMPv6: 'icmpv6',
  DHCP: 'dhcp',
  QUIC: 'quic',
  'HTTP/2': 'http2',
  SSH: 'ssh',
  SMTP: 'smtp',
  BGP: 'bgp',
  OSPF: 'ospf',
  '802.11': 'wifi',
  EAPOL: 'eapol',
  WireGuard: 'wg',
  STP: 'stp',
  IKEv2: 'ike',
  ESP: 'esp',
  DoH: 'tls',
  VXLAN: 'vxlan',
  MPLS: 'mpls',
  EAP: 'eap',
  RADIUS: 'radius',
  LLDP: 'lldp',
  LACP: 'lacp',
  NTP: 'ntp',
  SNMP: 'snmp',
  Syslog: 'syslog',
  MQTT: 'mqtt',
  HTTP: 'http',
  WebSocket: 'ws',
  SIP: 'sip',
  'SIP/SDP': 'sip',
  SDP: 'sip',
  RTP: 'rtp',
};

/** CSS variable for a protocol's colour (index.css and protocols.css). Accepts a Proto or a display label. */
export const protoVar = (p: Proto | string) => `var(--p-${(LABEL_PROTO[p] ?? p).toLowerCase()})`;
