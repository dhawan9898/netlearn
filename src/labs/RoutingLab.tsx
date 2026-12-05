import { useState } from 'react';
import { inSubnet, longestPrefixMatch, parseCidr, parseIPv4, type Route } from '../lib/ip';

const INITIAL: Route[] = [
  { prefix: '0.0.0.0/0', nextHop: '203.0.113.1', iface: 'wan0' },
  { prefix: '10.0.0.0/8', nextHop: '10.255.0.1', iface: 'eth1' },
  { prefix: '10.1.0.0/16', nextHop: '10.1.255.1', iface: 'eth2' },
  { prefix: '10.1.2.0/24', nextHop: 'directly connected', iface: 'eth3' },
  { prefix: '192.168.0.0/16', nextHop: '10.255.0.9', iface: 'eth1' },
];

export function RoutingLab() {
  const [routes, setRoutes] = useState<Route[]>(INITIAL);
  const [dest, setDest] = useState('10.1.2.77');
  const [newPrefix, setNewPrefix] = useState('');
  const [newHop, setNewHop] = useState('');
  const destNum = parseIPv4(dest);
  const winner = destNum === null ? -1 : longestPrefixMatch(destNum, routes);
  const newParsed = parseCidr(newPrefix);

  function addRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!newParsed) return;
    // Store the canonical network address so "10.1.2.3/24" becomes "10.1.2.0/24".
    const mask = newParsed.prefix === 0 ? 0 : (0xffffffff << (32 - newParsed.prefix)) >>> 0;
    const net = (newParsed.address & mask) >>> 0;
    const text = `${[net >>> 24, (net >>> 16) & 255, (net >>> 8) & 255, net & 255].join('.')}/${newParsed.prefix}`;
    setRoutes((r) => [...r, { prefix: text, nextHop: newHop.trim() || 'directly connected', iface: `eth${r.length + 1}` }]);
    setNewPrefix('');
    setNewHop('');
  }

  return (
    <div className="lab">
      <label htmlFor="rt-dest" className="field-label">Destination IP address</label>
      <input
        id="rt-dest"
        className={`input mono${destNum === null ? ' invalid' : ''}`}
        value={dest}
        onChange={(e) => setDest(e.target.value)}
        aria-invalid={destNum === null}
        spellCheck={false}
      />
      <div className="chips">
        {['10.1.2.77', '10.1.200.4', '10.200.0.1', '192.168.5.5', '8.8.8.8'].map((d) => (
          <button key={d} className="chip" onClick={() => setDest(d)}>{d}</button>
        ))}
      </div>
      <table className="hdr-table route-table">
        <caption className="sr-only">Routing table</caption>
        <thead><tr><th>Prefix</th><th>Next hop</th><th>Interface</th><th>Matches?</th><th /></tr></thead>
        <tbody>
          {routes.map((r, i) => {
            const p = parseCidr(r.prefix)!;
            const matches = destNum !== null && inSubnet(destNum, p.address, p.prefix);
            return (
              <tr key={i} className={i === winner ? 'winner' : matches ? 'match' : ''}>
                <td className="mono">{r.prefix}</td>
                <td>{r.nextHop}</td>
                <td className="mono">{r.iface}</td>
                <td>{i === winner ? <strong>✓ Longest match (/{p.prefix})</strong> : matches ? `Matches (/${p.prefix})` : '—'}</td>
                <td>
                  <button className="icon-btn" aria-label={`Remove route ${r.prefix}`} onClick={() => setRoutes((rs) => rs.filter((_, j) => j !== i))}>×</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="step-text" aria-live="polite">
        {destNum === null
          ? 'Enter a valid IPv4 address.'
          : winner === -1
            ? `No route matches ${dest}. With no default route the router drops the packet and sends ICMP Destination Unreachable (network unreachable) back to the sender.`
            : `Several routes can match, but the router picks the most specific one: ${routes[winner].prefix} via ${routes[winner].nextHop} on ${routes[winner].iface}.`}
      </p>
      <form className="row wrap" onSubmit={addRoute}>
        <input className={`input mono${newPrefix && !newParsed ? ' invalid' : ''}`} placeholder="Add prefix, e.g. 10.1.2.64/26" value={newPrefix} onChange={(e) => setNewPrefix(e.target.value)} aria-label="New route prefix" />
        <input className="input" placeholder="Next hop (optional)" value={newHop} onChange={(e) => setNewHop(e.target.value)} aria-label="Next hop" />
        <button className="btn" type="submit" disabled={!newParsed}>Add route</button>
        <button className="btn ghost" type="button" onClick={() => setRoutes(INITIAL)}>Reset table</button>
      </form>
      <p className="muted small">Real routers break ties between equal prefixes from different sources with administrative distance, then metric. Longest prefix always wins first.</p>
    </div>
  );
}
