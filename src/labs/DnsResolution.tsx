import { useState } from 'react';
import { Sequence, StepControls, type SeqMessage } from '../components/Sequence';

const ACTORS = ['Your laptop', 'Recursive', 'Root (.)', '.com TLD', 'Authoritative'];

const STEPS: { msg?: SeqMessage; text: string }[] = [
  {
    text: 'You type www.example.com. The browser and OS check their caches and /etc/hosts first. On a miss, the OS stub resolver asks the recursive resolver it was given by DHCP (your router, your ISP, or a public one like 1.1.1.1).',
  },
  {
    msg: { from: 0, to: 1, label: 'A? www.example.com (RD=1)', tone: 'a' },
    text: 'The stub sends one query, usually over UDP port 53, with the Recursion Desired flag set. It wants a final answer and will not do the walk itself.',
  },
  {
    msg: { from: 1, to: 2, label: 'NS? com.', tone: 'b' },
    text: 'With a cold cache, the recursive resolver starts at a root server (it ships with the root hints file). With QNAME minimisation (RFC 9156) it only reveals what each server needs, here just "com".',
  },
  {
    msg: { from: 2, to: 1, label: 'Referral: com. NS + glue', tone: 'c' },
    text: 'The root does not know the answer. It returns a referral: the name servers for .com and their IP addresses ("glue"), so the resolver can reach them.',
  },
  {
    msg: { from: 1, to: 3, label: 'NS? example.com.', tone: 'b' },
    text: 'The resolver asks a .com TLD server about example.com.',
  },
  {
    msg: { from: 3, to: 1, label: 'Referral: example.com. NS', tone: 'c' },
    text: 'Another referral, this time to the authoritative name servers for example.com. The resolver caches every referral for its TTL, so the next .com lookup skips the root.',
  },
  {
    msg: { from: 1, to: 4, label: 'A? www.example.com.', tone: 'b' },
    text: 'The resolver asks the authoritative server, which holds the actual zone data.',
  },
  {
    msg: { from: 4, to: 1, label: 'A 192.0.2.10 TTL=300 (AA)', tone: 'c' },
    text: 'The authoritative server answers with the Authoritative Answer flag set. If www were a CNAME, the resolver would follow it and resolve the target too. (192.0.2.10 is a documentation address used for illustration.)',
  },
  {
    msg: { from: 1, to: 0, label: 'A 192.0.2.10 TTL=300', tone: 'a' },
    text: 'The resolver returns the answer and caches it for 300 seconds. The browser can now open a TCP or QUIC connection to 192.0.2.10. Repeat lookups within the TTL come straight from cache.',
  },
  {
    text: 'Responses larger than the UDP limit set by EDNS(0) come back truncated (TC=1) and are retried over TCP. Encrypted variants exist: DNS over TLS (port 853), DNS over HTTPS and DNS over QUIC.',
  },
];

export function DnsResolution() {
  const [step, setStep] = useState(0);
  const messages = STEPS.filter((s) => s.msg).map((s) => s.msg!);
  const shown = STEPS.slice(0, step + 1).filter((s) => s.msg).length;
  const cur = STEPS[step];
  return (
    <div className="lab">
      <div className="seq-wrap">
        <Sequence actors={ACTORS} messages={messages} visible={shown} current={cur.msg ? shown - 1 : undefined} />
      </div>
      <p className="step-text" aria-live="polite">{cur.text}</p>
      <StepControls step={step} total={STEPS.length} onStep={setStep} />
    </div>
  );
}
