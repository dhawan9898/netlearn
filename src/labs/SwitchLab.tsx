import { useState } from 'react';

const HOSTS = [
  { name: 'A', mac: '00:1a:00:00:00:0a', port: 1 },
  { name: 'B', mac: '00:1a:00:00:00:0b', port: 2 },
  { name: 'C', mac: '00:1a:00:00:00:0c', port: 3 },
  { name: 'D', mac: '00:1a:00:00:00:0d', port: 4 },
];
const BROADCAST = 'ff:ff:ff:ff:ff:ff';

interface LogEntry {
  srcPort: number;
  text: string;
  outPorts: number[];
  action: 'flood' | 'forward' | 'filter';
}

export function SwitchLab() {
  const [table, setTable] = useState<Record<string, number>>({});
  const [src, setSrc] = useState(0);
  const [dst, setDst] = useState<number | 'bcast'>(1);
  const [log, setLog] = useState<LogEntry[]>([]);
  const last = log[0];

  function send() {
    const s = HOSTS[src];
    const dstMac = dst === 'bcast' ? BROADCAST : HOSTS[dst].mac;
    const learned = { ...table, [s.mac]: s.port };
    const learnedNote = table[s.mac] === s.port ? `${s.mac} already known on port ${s.port} (aging timer refreshed).` : `Learned ${s.mac} → port ${s.port}.`;
    let entry: LogEntry;
    const otherPorts = HOSTS.map((h) => h.port).filter((p) => p !== s.port);
    if (dstMac === BROADCAST) {
      entry = { srcPort: s.port, action: 'flood', outPorts: otherPorts, text: `${learnedNote} Destination is broadcast, so the frame is flooded out every port except the one it came in on.` };
    } else if (learned[dstMac] === undefined) {
      entry = { srcPort: s.port, action: 'flood', outPorts: otherPorts, text: `${learnedNote} ${dstMac} is not in the table (unknown unicast), so the frame is flooded. Only ${HOSTS[dst as number].name} keeps it; the others drop it because the MAC is not theirs.` };
    } else if (learned[dstMac] === s.port) {
      entry = { srcPort: s.port, action: 'filter', outPorts: [], text: `${learnedNote} The destination is on the same port the frame arrived on, so it is filtered (dropped).` };
    } else {
      entry = { srcPort: s.port, action: 'forward', outPorts: [learned[dstMac]], text: `${learnedNote} ${dstMac} is known on port ${learned[dstMac]}, so the frame is forwarded out that port only.` };
    }
    setTable(learned);
    setLog((l) => [entry, ...l].slice(0, 8));
  }

  return (
    <div className="lab">
      <div className="switch-diagram" aria-hidden="true">
        <div className="switch-box">Switch</div>
        <div className="switch-ports">
          {HOSTS.map((h) => {
            const isSrc = last?.srcPort === h.port;
            const out = last?.outPorts.includes(h.port);
            return (
              <div key={h.name} className={`switch-host${out ? ' out' : ''}${isSrc ? ' src' : ''}`}>
                <span className="port-label">port {h.port}</span>
                <span className="host-name">Host {h.name}</span>
                <span className="mono tiny">{h.mac}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="row wrap">
        <label>
          From{' '}
          <select className="input" value={src} onChange={(e) => {
              const v = Number(e.target.value);
              setSrc(v);
              if (dst === v) setDst('bcast');
            }}>
            {HOSTS.map((h, i) => <option key={h.name} value={i}>Host {h.name}</option>)}
          </select>
        </label>
        <label>
          To{' '}
          <select
            className="input"
            value={dst}
            onChange={(e) => setDst(e.target.value === 'bcast' ? 'bcast' : Number(e.target.value))}
          >
            {HOSTS.map((h, i) => (i === src ? null : <option key={h.name} value={i}>Host {h.name}</option>))}
            <option value="bcast">Broadcast (ff:ff:ff:ff:ff:ff)</option>
          </select>
        </label>
        <button className="btn primary" onClick={send} disabled={dst === src}>Send frame</button>
        <button className="btn ghost" onClick={() => { setTable({}); setLog([]); }}>Clear table</button>
      </div>

      <div className="two-col">
        <div>
          <h3 className="small-h">MAC address table</h3>
          <table className="hdr-table">
            <thead><tr><th>MAC</th><th>Port</th></tr></thead>
            <tbody>
              {Object.keys(table).length === 0 ? (
                <tr><td colSpan={2} className="muted">Empty. Send a frame to start learning.</td></tr>
              ) : (
                Object.entries(table).map(([mac, port]) => (
                  <tr key={mac}><td className="mono">{mac}</td><td>{port}</td></tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="small-h">What the switch did</h3>
          <ul className="log" aria-live="polite">
            {log.length === 0 && <li className="muted">Nothing yet.</li>}
            {log.map((l, i) => (
              <li key={log.length - i} className={i === 0 ? 'latest' : ''}>
                <span className={`tag ${l.action}`}>{l.action}</span> {l.text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="muted small">A switch learns from <em>source</em> addresses and forwards based on <em>destination</em> addresses. Entries age out (300 seconds by default on many switches) so moved hosts are relearned.</p>
    </div>
  );
}
