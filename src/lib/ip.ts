// IPv4 helpers. Addresses are handled as unsigned 32-bit numbers.

export function parseIPv4(input: string): number | null {
  const parts = input.trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value >>> 0;
}

export function formatIPv4(value: number): string {
  const v = value >>> 0;
  return [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join('.');
}

export function toBinaryOctets(value: number): string {
  const v = value >>> 0;
  return [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
    .map((o) => o.toString(2).padStart(8, '0'))
    .join('.');
}

export function prefixToMask(prefix: number): number {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

/** Returns the prefix length of a contiguous mask, or null if the mask has holes. */
export function maskToPrefix(mask: number): number | null {
  const m = mask >>> 0;
  const inverted = ~m >>> 0;
  // A valid mask's inverse is 2^n - 1, so inverted + 1 is a power of two (or 2^32).
  if (((inverted + 1) & inverted) !== 0) return null;
  let prefix = 0;
  for (let i = 31; i >= 0; i--) {
    if ((m >>> i) & 1) prefix++;
  }
  return prefix;
}

export interface CidrInput {
  address: number;
  prefix: number;
}

/** Accepts "10.0.0.1/24", "10.0.0.1 255.255.255.0" or "10.0.0.1/255.255.255.0". */
export function parseCidr(input: string): CidrInput | null {
  const text = input.trim();
  const match = text.match(/^([\d.]+)\s*(?:\/\s*|\s+)([\d.]+)$/);
  if (!match) return null;
  const address = parseIPv4(match[1]);
  if (address === null) return null;
  const right = match[2];
  if (/^\d{1,2}$/.test(right)) {
    const prefix = Number(right);
    if (prefix > 32) return null;
    return { address, prefix };
  }
  const mask = parseIPv4(right);
  if (mask === null) return null;
  const prefix = maskToPrefix(mask);
  if (prefix === null) return null;
  return { address, prefix };
}

export type AddressClass = 'A' | 'B' | 'C' | 'D (multicast)' | 'E (reserved)';

export function classfulClass(address: number): AddressClass {
  const first = address >>> 24;
  if (first < 128) return 'A';
  if (first < 192) return 'B';
  if (first < 224) return 'C';
  if (first < 240) return 'D (multicast)';
  return 'E (reserved)';
}

interface SpecialRange {
  network: string;
  prefix: number;
  label: string;
}

// Most specific ranges first so the first match wins.
const SPECIAL_RANGES: SpecialRange[] = [
  { network: '255.255.255.255', prefix: 32, label: 'Limited broadcast' },
  { network: '0.0.0.0', prefix: 8, label: '"This network" (RFC 1122)' },
  { network: '10.0.0.0', prefix: 8, label: 'Private (RFC 1918)' },
  { network: '100.64.0.0', prefix: 10, label: 'Carrier-grade NAT shared space (RFC 6598)' },
  { network: '127.0.0.0', prefix: 8, label: 'Loopback' },
  { network: '169.254.0.0', prefix: 16, label: 'Link-local (APIPA)' },
  { network: '172.16.0.0', prefix: 12, label: 'Private (RFC 1918)' },
  { network: '192.0.2.0', prefix: 24, label: 'Documentation (TEST-NET-1)' },
  { network: '192.168.0.0', prefix: 16, label: 'Private (RFC 1918)' },
  { network: '198.18.0.0', prefix: 15, label: 'Benchmarking (RFC 2544)' },
  { network: '198.51.100.0', prefix: 24, label: 'Documentation (TEST-NET-2)' },
  { network: '203.0.113.0', prefix: 24, label: 'Documentation (TEST-NET-3)' },
  { network: '224.0.0.0', prefix: 4, label: 'Multicast' },
  { network: '240.0.0.0', prefix: 4, label: 'Reserved' },
];

export function addressScope(address: number): string {
  for (const range of SPECIAL_RANGES) {
    const net = parseIPv4(range.network)!;
    if (inSubnet(address, net, range.prefix)) return range.label;
  }
  return 'Public (globally routable)';
}

export function inSubnet(address: number, network: number, prefix: number): boolean {
  const mask = prefixToMask(prefix);
  return ((address & mask) >>> 0) === ((network & mask) >>> 0);
}

export interface SubnetInfo {
  address: string;
  prefix: number;
  mask: string;
  wildcard: string;
  network: string;
  broadcast: string | null;
  firstHost: string;
  lastHost: string;
  totalAddresses: number;
  usableHosts: number;
  addressClass: AddressClass;
  scope: string;
  binary: { address: string; mask: string; network: string };
  note: string | null;
}

export function subnetInfo(address: number, prefix: number): SubnetInfo {
  const mask = prefixToMask(prefix);
  const network = (address & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = 2 ** (32 - prefix);
  let firstHost: number;
  let lastHost: number;
  let usable: number;
  let note: string | null = null;
  let broadcastText: string | null = formatIPv4(broadcast);

  if (prefix === 32) {
    firstHost = lastHost = network;
    usable = 1;
    broadcastText = null;
    note = 'A /32 identifies a single host, often used for loopbacks and host routes.';
  } else if (prefix === 31) {
    firstHost = network;
    lastHost = broadcast;
    usable = 2;
    broadcastText = null;
    note = 'A /31 has no network or broadcast address. RFC 3021 allows both addresses on point-to-point links.';
  } else {
    firstHost = network + 1;
    lastHost = broadcast - 1;
    usable = total - 2;
  }

  return {
    address: formatIPv4(address),
    prefix,
    mask: formatIPv4(mask),
    wildcard: formatIPv4(~mask >>> 0),
    network: formatIPv4(network),
    broadcast: broadcastText,
    firstHost: formatIPv4(firstHost),
    lastHost: formatIPv4(lastHost),
    totalAddresses: total,
    usableHosts: usable,
    addressClass: classfulClass(address),
    scope: addressScope(address),
    binary: {
      address: toBinaryOctets(address),
      mask: toBinaryOctets(mask),
      network: toBinaryOctets(network),
    },
    note,
  };
}

/** Smallest prefix that fits `hosts` usable hosts (classic subnetting, so /31 and /32 are not used). */
export function prefixForHosts(hosts: number): number | null {
  if (!Number.isInteger(hosts) || hosts < 1) return null;
  for (let prefix = 30; prefix >= 0; prefix--) {
    if (2 ** (32 - prefix) - 2 >= hosts) return prefix;
  }
  return null;
}

export interface Route {
  prefix: string; // "10.0.0.0/8"
  nextHop: string;
  iface: string;
}

/** Longest-prefix match. Returns the index of the winning route, or -1. */
export function longestPrefixMatch(destination: number, routes: Route[]): number {
  let best = -1;
  let bestLen = -1;
  routes.forEach((route, i) => {
    const parsed = parseCidr(route.prefix);
    if (!parsed) return;
    if (inSubnet(destination, parsed.address, parsed.prefix) && parsed.prefix > bestLen) {
      best = i;
      bestLen = parsed.prefix;
    }
  });
  return best;
}
