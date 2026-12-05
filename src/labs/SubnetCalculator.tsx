import { useId, useMemo, useState } from 'react';
import { parseCidr, subnetInfo } from '../lib/ip';

const EXAMPLES = ['192.168.1.130/26', '10.20.30.40/255.255.240.0', '172.16.5.9/30', '203.0.113.7/31'];

function BinaryRow({ label, bits, prefix }: { label: string; bits: string; prefix: number }) {
  // bits looks like "11000000.10101000.00000001.10000010"
  // Position of each character among the 32 bits, or -1 for the dots.
  const positions = bits.split('').reduce<number[]>((acc, ch) => {
    const seen = acc.filter((p) => p >= 0).length;
    acc.push(ch === '.' ? -1 : seen);
    return acc;
  }, []);
  return (
    <div className="bin-row">
      <span className="bin-label">{label}</span>
      <code className="bin">
        {bits.split('').map((ch, i) => {
          if (ch === '.') return <span key={i} className="bin-dot">.</span>;
          const isNet = positions[i] < prefix;
          return (
            <span key={i} className={isNet ? 'bit-net' : 'bit-host'}>
              {ch}
            </span>
          );
        })}
      </code>
    </div>
  );
}

export function SubnetCalculator() {
  const [input, setInput] = useState('192.168.1.130/26');
  const id = useId();
  const parsed = useMemo(() => parseCidr(input), [input]);
  const info = parsed ? subnetInfo(parsed.address, parsed.prefix) : null;

  return (
    <div className="lab">
      <label htmlFor={id} className="field-label">
        IPv4 address with prefix or mask
      </label>
      <input
        id={id}
        className={`input mono${parsed ? '' : ' invalid'}`}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={!parsed}
        aria-describedby={`${id}-help`}
      />
      <p id={`${id}-help`} className={parsed ? 'muted small' : 'error small'}>
        {parsed
          ? 'Formats: 10.0.0.1/24, 10.0.0.1 255.255.255.0 or 10.0.0.1/255.255.255.0'
          : 'Enter an address like 10.0.0.1/24. Each octet must be 0 to 255, the prefix 0 to 32, and a mask must be contiguous ones.'}
      </p>
      <div className="chips" aria-label="Examples">
        {EXAMPLES.map((ex) => (
          <button key={ex} className="chip" onClick={() => setInput(ex)}>
            {ex}
          </button>
        ))}
      </div>

      {info && (
        <>
          <dl className="kv">
            <div><dt>Network address</dt><dd className="mono">{info.network}/{info.prefix}</dd></div>
            <div><dt>Subnet mask</dt><dd className="mono">{info.mask}</dd></div>
            <div><dt>Wildcard mask</dt><dd className="mono">{info.wildcard}</dd></div>
            <div><dt>Broadcast</dt><dd className="mono">{info.broadcast ?? 'none'}</dd></div>
            <div><dt>Usable host range</dt><dd className="mono">{info.firstHost} – {info.lastHost}</dd></div>
            <div><dt>Usable hosts</dt><dd>{info.usableHosts.toLocaleString()}</dd></div>
            <div><dt>Total addresses</dt><dd>{info.totalAddresses.toLocaleString()} (2<sup>{32 - info.prefix}</sup>)</dd></div>
            <div><dt>Address type</dt><dd>{info.scope}</dd></div>
            <div><dt>Historic class</dt><dd>{info.addressClass}</dd></div>
          </dl>
          {info.note && <p className="callout callout-note">{info.note}</p>}
          <div className="binary-view">
            <div className="legend">
              <span><i className="sw bit-net" /> network bits ({info.prefix})</span>
              <span><i className="sw bit-host" /> host bits ({32 - info.prefix})</span>
            </div>
            <BinaryRow label="Address" bits={info.binary.address} prefix={info.prefix} />
            <BinaryRow label="Mask" bits={info.binary.mask} prefix={info.prefix} />
            <BinaryRow label="Network" bits={info.binary.network} prefix={info.prefix} />
            <p className="muted small">The network address is the address AND the mask: host bits become 0. The broadcast sets every host bit to 1.</p>
          </div>
        </>
      )}
    </div>
  );
}
