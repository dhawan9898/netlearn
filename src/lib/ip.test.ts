import { describe, expect, it } from 'vitest';
import {
  addressScope,
  formatIPv4,
  longestPrefixMatch,
  maskToPrefix,
  parseCidr,
  parseIPv4,
  prefixForHosts,
  prefixToMask,
  subnetInfo,
} from './ip';

describe('parseIPv4', () => {
  it('parses valid addresses', () => {
    expect(parseIPv4('192.168.1.10')).toBe(0xc0a8010a);
    expect(parseIPv4('255.255.255.255')).toBe(0xffffffff);
    expect(parseIPv4('0.0.0.0')).toBe(0);
  });
  it('rejects invalid input', () => {
    for (const bad of ['256.0.0.1', '1.2.3', '1.2.3.4.5', 'a.b.c.d', '1..2.3', '', '1.2.3.-4']) {
      expect(parseIPv4(bad)).toBeNull();
    }
  });
  it('round-trips', () => {
    expect(formatIPv4(parseIPv4('10.20.30.40')!)).toBe('10.20.30.40');
  });
});

describe('masks', () => {
  it('converts prefix to mask', () => {
    expect(formatIPv4(prefixToMask(0))).toBe('0.0.0.0');
    expect(formatIPv4(prefixToMask(20))).toBe('255.255.240.0');
    expect(formatIPv4(prefixToMask(32))).toBe('255.255.255.255');
  });
  it('converts mask to prefix and rejects non-contiguous masks', () => {
    expect(maskToPrefix(parseIPv4('255.255.255.192')!)).toBe(26);
    expect(maskToPrefix(0)).toBe(0);
    expect(maskToPrefix(0xffffffff)).toBe(32);
    expect(maskToPrefix(parseIPv4('255.0.255.0')!)).toBeNull();
  });
});

describe('parseCidr', () => {
  it('accepts slash, dotted mask and space forms', () => {
    expect(parseCidr('10.1.2.3/24')).toEqual({ address: parseIPv4('10.1.2.3'), prefix: 24 });
    expect(parseCidr('10.1.2.3 255.255.0.0')?.prefix).toBe(16);
    expect(parseCidr('10.1.2.3/255.255.255.252')?.prefix).toBe(30);
  });
  it('rejects bad input', () => {
    expect(parseCidr('10.1.2.3/33')).toBeNull();
    expect(parseCidr('10.1.2.3')).toBeNull();
    expect(parseCidr('10.1.2.3/255.0.255.0')).toBeNull();
  });
});

describe('subnetInfo', () => {
  it('computes a /26', () => {
    const info = subnetInfo(parseIPv4('192.168.10.77')!, 26);
    expect(info.network).toBe('192.168.10.64');
    expect(info.broadcast).toBe('192.168.10.127');
    expect(info.firstHost).toBe('192.168.10.65');
    expect(info.lastHost).toBe('192.168.10.126');
    expect(info.usableHosts).toBe(62);
    expect(info.mask).toBe('255.255.255.192');
    expect(info.wildcard).toBe('0.0.0.63');
  });
  it('handles /31 and /32', () => {
    const p2p = subnetInfo(parseIPv4('10.0.0.1')!, 31);
    expect(p2p.usableHosts).toBe(2);
    expect(p2p.broadcast).toBeNull();
    expect(p2p.firstHost).toBe('10.0.0.0');
    const host = subnetInfo(parseIPv4('10.0.0.1')!, 32);
    expect(host.usableHosts).toBe(1);
  });
  it('handles /0', () => {
    const all = subnetInfo(parseIPv4('8.8.8.8')!, 0);
    expect(all.network).toBe('0.0.0.0');
    expect(all.broadcast).toBe('255.255.255.255');
    expect(all.totalAddresses).toBe(2 ** 32);
  });
});

describe('addressScope', () => {
  it('classifies special ranges', () => {
    expect(addressScope(parseIPv4('172.31.255.1')!)).toMatch(/RFC 1918/);
    expect(addressScope(parseIPv4('172.32.0.1')!)).toMatch(/Public/);
    expect(addressScope(parseIPv4('127.0.0.1')!)).toBe('Loopback');
    expect(addressScope(parseIPv4('100.100.1.1')!)).toMatch(/6598/);
    expect(addressScope(parseIPv4('8.8.8.8')!)).toMatch(/Public/);
  });
});

describe('prefixForHosts', () => {
  it('finds the smallest fitting subnet', () => {
    expect(prefixForHosts(2)).toBe(30);
    expect(prefixForHosts(62)).toBe(26);
    expect(prefixForHosts(63)).toBe(25);
    expect(prefixForHosts(0)).toBeNull();
  });
});

describe('longestPrefixMatch', () => {
  const routes = [
    { prefix: '0.0.0.0/0', nextHop: '203.0.113.1', iface: 'wan0' },
    { prefix: '10.0.0.0/8', nextHop: '10.255.0.1', iface: 'eth1' },
    { prefix: '10.1.0.0/16', nextHop: '10.1.255.1', iface: 'eth2' },
    { prefix: '10.1.2.0/24', nextHop: 'direct', iface: 'eth3' },
  ];
  it('prefers the most specific route', () => {
    expect(longestPrefixMatch(parseIPv4('10.1.2.9')!, routes)).toBe(3);
    expect(longestPrefixMatch(parseIPv4('10.1.9.9')!, routes)).toBe(2);
    expect(longestPrefixMatch(parseIPv4('10.9.9.9')!, routes)).toBe(1);
    expect(longestPrefixMatch(parseIPv4('1.1.1.1')!, routes)).toBe(0);
  });
  it('returns -1 without a default route', () => {
    expect(longestPrefixMatch(parseIPv4('1.1.1.1')!, routes.slice(1))).toBe(-1);
  });
});
