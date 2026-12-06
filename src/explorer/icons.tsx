import type { NodeKind } from './scenarios';

/** Simple line icons drawn around (0,0), roughly 44px wide. */
export function NodeIcon({ kind }: { kind: NodeKind }) {
  switch (kind) {
    case 'laptop':
      return (
        <g>
          <rect x={-17} y={-14} width={34} height={22} rx={3} />
          <rect x={-13} y={-10} width={26} height={14} rx={1} className="ic-screen" />
          <path d="M-22 12 h44 l-4 5 h-36 z" />
        </g>
      );
    case 'phone':
      return (
        <g>
          <rect x={-10} y={-18} width={20} height={36} rx={4} />
          <rect x={-7} y={-13} width={14} height={23} rx={1} className="ic-screen" />
        </g>
      );
    case 'tv':
      return (
        <g>
          <rect x={-21} y={-15} width={42} height={26} rx={3} />
          <rect x={-17} y={-11} width={34} height={18} rx={1} className="ic-screen" />
          <path d="M-8 16 h16" />
        </g>
      );
    case 'router':
      return (
        <g>
          <path d="M-12 -6 L-16 -20 M12 -6 L16 -20" />
          <rect x={-20} y={-6} width={40} height={16} rx={4} />
          <circle cx={-10} cy={2} r={1.8} className="ic-led" />
          <circle cx={-4} cy={2} r={1.8} className="ic-led" />
          <circle cx={2} cy={2} r={1.8} className="ic-led" />
        </g>
      );
    case 'isp':
      return (
        <g>
          <ellipse cx={0} cy={-8} rx={19} ry={6} />
          <path d="M-19 -8 v14 a19 6 0 0 0 38 0 v-14" />
          <path d="M-8 -9 h16 M4 -12 l4 3 -4 3 M8 -6 h-16 M-4 -9 l-4 3 4 3" className="ic-thin" transform="translate(0,1)" />
        </g>
      );
    case 'cloud':
      return <path d="M-14 12 h28 a10 10 0 0 0 0 -20 a13 13 0 0 0 -25 -3 a9 9 0 0 0 -3 23 z" />;
    case 'server':
      return (
        <g>
          <rect x={-15} y={-18} width={30} height={11} rx={2} />
          <rect x={-15} y={-5} width={30} height={11} rx={2} />
          <rect x={-15} y={8} width={30} height={11} rx={2} />
          <circle cx={9} cy={-12.5} r={1.6} className="ic-led" />
          <circle cx={9} cy={0.5} r={1.6} className="ic-led" />
          <circle cx={9} cy={13.5} r={1.6} className="ic-led" />
        </g>
      );
    case 'switch':
      return (
        <g>
          <rect x={-22} y={-9} width={44} height={18} rx={3} />
          <path d="M-14 -3 h8 M-14 3 h8 M6 -3 h8 M6 3 h8" className="ic-thin" />
          <path d="M-3 -4 l3 -3 3 3 M-3 4 l3 3 3 -3" className="ic-thin" />
        </g>
      );
    case 'dns':
      return (
        <g>
          <circle cx={0} cy={0} r={17} />
          <ellipse cx={0} cy={0} rx={7} ry={17} className="ic-thin" />
          <path d="M-17 0 h34 M-14 -9 h28 M-14 9 h28" className="ic-thin" />
        </g>
      );
    case 'ap':
      return (
        <g>
          <path d="M-14 -10 a20 20 0 0 1 28 0 M-9 -4 a12 12 0 0 1 18 0" className="ic-thin" />
          <circle cx={0} cy={2} r={2.2} className="ic-led" />
          <rect x={-18} y={8} width={36} height={10} rx={3} />
        </g>
      );
    case 'mail':
      return (
        <g>
          <rect x={-19} y={-13} width={38} height={26} rx={3} />
          <path d="M-19 -11 L0 3 L19 -11" className="ic-thin" />
        </g>
      );
    case 'vpn':
      return (
        <g>
          <path d="M0 -19 L16 -13 v9 c0 11 -7 18 -16 22 c-9 -4 -16 -11 -16 -22 v-9 z" />
          <rect x={-6} y={-3} width={12} height={9} rx={1.5} className="ic-screen" />
          <path d="M-3.5 -3 v-3 a3.5 3.5 0 0 1 7 0 v3" className="ic-thin" />
        </g>
      );
    case 'core':
      return (
        <g>
          <rect x={-18} y={-12} width={36} height={24} rx={4} />
          <path d="M-9 -4 h18 M5 -8 l4 4 -4 4 M9 4 h-18 M-5 0 l-4 4 4 4" className="ic-thin" />
        </g>
      );
  }
}
