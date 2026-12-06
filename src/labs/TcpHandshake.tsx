import { useMemo, useState } from 'react';
import { Sequence, StepControls, type SeqMessage } from '../components/Sequence';

interface Step {
  msg?: SeqMessage;
  client: string;
  server: string;
  text: string;
}

function buildSteps(x: number, y: number): Step[] {
  return [
    {
      client: 'CLOSED',
      server: 'LISTEN',
      text: 'The server has called listen() on port 443 and is waiting. The client has not sent anything yet. Each side will pick a random Initial Sequence Number (ISN).',
    },
    {
      msg: { from: 0, to: 1, label: `SYN  seq=${x}`, tone: 'a' },
      client: 'SYN-SENT',
      server: 'LISTEN',
      text: `The client sends a segment with the SYN flag and its ISN, ${x}. A SYN carries no data but consumes one sequence number. Options like MSS, window scaling and SACK-permitted are negotiated here.`,
    },
    {
      msg: { from: 1, to: 0, label: `SYN, ACK  seq=${y} ack=${x + 1}`, tone: 'b' },
      client: 'SYN-SENT',
      server: 'SYN-RECEIVED',
      text: `The server picks its own ISN, ${y}, and acknowledges the client's SYN with ack=${x + 1}. An ACK number always means "the next byte I expect from you".`,
    },
    {
      msg: { from: 0, to: 1, label: `ACK  seq=${x + 1} ack=${y + 1}`, tone: 'a' },
      client: 'ESTABLISHED',
      server: 'ESTABLISHED',
      text: 'The client acknowledges the server\'s SYN. Both sides are now ESTABLISHED. Three segments were needed because each side must have its own ISN acknowledged.',
    },
    {
      msg: { from: 0, to: 1, label: `PSH, ACK  seq=${x + 1} ack=${y + 1} len=100`, tone: 'c' },
      client: 'ESTABLISHED',
      server: 'ESTABLISHED',
      text: `The client sends 100 bytes of data (for example an HTTP request). Its seq is ${x + 1}, the number of the first byte in this segment.`,
    },
    {
      msg: { from: 1, to: 0, label: `PSH, ACK  seq=${y + 1} ack=${x + 101} len=200`, tone: 'c' },
      client: 'ESTABLISHED',
      server: 'ESTABLISHED',
      text: `The server acknowledges all 100 bytes (ack=${x + 1} + 100 = ${x + 101}) and, in the same segment, sends 200 bytes of response. Piggybacking the ACK on data saves a packet.`,
    },
    {
      msg: { from: 0, to: 1, label: `ACK  seq=${x + 101} ack=${y + 201}`, tone: 'a' },
      client: 'ESTABLISHED',
      server: 'ESTABLISHED',
      text: `The client acknowledges the 200 bytes: ack=${y + 201}. A pure ACK carries no data and does not consume a sequence number.`,
    },
    {
      msg: { from: 0, to: 1, label: `FIN, ACK  seq=${x + 101} ack=${y + 201}`, tone: 'warn' },
      client: 'FIN-WAIT-1',
      server: 'ESTABLISHED',
      text: 'The client is done sending and closes its side with FIN. Like SYN, a FIN consumes one sequence number. TCP close is per direction, so the server may still send.',
    },
    {
      msg: { from: 1, to: 0, label: `ACK  seq=${y + 201} ack=${x + 102}`, tone: 'b' },
      client: 'FIN-WAIT-2',
      server: 'CLOSE-WAIT',
      text: 'The server acknowledges the FIN. The connection is now half-closed: the server application is told the client has finished (read() returns 0) and can finish its own work.',
    },
    {
      msg: { from: 1, to: 0, label: `FIN, ACK  seq=${y + 201} ack=${x + 102}`, tone: 'warn' },
      client: 'FIN-WAIT-2',
      server: 'LAST-ACK',
      text: 'When the server application closes the socket, the server sends its own FIN. In practice steps 8 and 9 are often combined into one FIN, ACK segment.',
    },
    {
      msg: { from: 0, to: 1, label: `ACK  seq=${x + 102} ack=${y + 202}`, tone: 'a' },
      client: 'TIME-WAIT',
      server: 'CLOSED',
      text: 'The client acknowledges the server\'s FIN, and the server closes. The client enters TIME-WAIT for 2×MSL (commonly 60 seconds on Linux) so that a lost final ACK can be resent and stray old segments die out.',
    },
    {
      client: 'CLOSED',
      server: 'CLOSED',
      text: 'After TIME-WAIT expires the client releases the connection. Whoever closes first is the side that waits in TIME-WAIT.',
    },
  ];
}

function randomIsn() {
  return Math.floor(Math.random() * 4_000_000_000);
}

export function TcpHandshake() {
  const [isn, setIsn] = useState(() => ({ x: randomIsn(), y: randomIsn() }));
  const [step, setStep] = useState(0);
  const steps = useMemo(() => buildSteps(isn.x, isn.y), [isn]);
  const messages = steps.filter((s) => s.msg).map((s) => s.msg!);
  const shown = steps.slice(0, step + 1).filter((s) => s.msg).length;
  const cur = steps[step];

  return (
    <div className="lab">
      <div className="state-row">
        <div className="state-box"><span className="muted small">Client state</span><strong>{cur.client}</strong></div>
        <div className="state-box"><span className="muted small">Server state</span><strong>{cur.server}</strong></div>
      </div>
      <div className="seq-wrap">
        <Sequence actors={['Client', 'Server :443']} messages={messages} visible={shown} current={cur.msg ? shown - 1 : undefined} />
      </div>
      <p className="step-text" aria-live="polite">{cur.text}</p>
      <StepControls step={step} total={steps.length} onStep={setStep}>
        <button
          className="btn ghost"
          onClick={() => {
            setIsn({ x: randomIsn(), y: randomIsn() });
            setStep(0);
          }}
        >
          New random ISNs
        </button>
      </StepControls>
      <p className="muted small">Sequence numbers are 32-bit and wrap around at 2<sup>32</sup>. Real stacks pick ISNs with a keyed hash (RFC 6528) so attackers cannot guess them.</p>
    </div>
  );
}
