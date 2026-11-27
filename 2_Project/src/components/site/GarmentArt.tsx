// Placeholder product illustrations (flat SVG). Replace with product photography when available.
type Props = { kind: 'hoodie' | 'tee' | 'jeans' | 'jacket' | 'accessory'; fill: string; stitch?: string; className?: string };

export default function GarmentArt({ kind, fill, stitch = '#e8702a', className }: Props) {
  const dash = { stroke: stitch, strokeWidth: 1.6, strokeDasharray: '4 3', fill: 'none', strokeLinecap: 'round' as const };
  return (
    <svg viewBox="0 0 200 220" className={className} role="img" aria-hidden="true" focusable="false">
      {kind === 'tee' && (
        <>
          <path d="M60 30 L85 20 Q100 38 115 20 L140 30 L182 62 L163 90 L141 76 L141 192 L59 192 L59 76 L37 90 L18 62 Z" fill={fill} />
          <path d="M85 20 Q100 38 115 20" fill="none" stroke={stitch} strokeWidth="3" strokeLinecap="round" />
          <path d="M66 184 H134" {...dash} /><path d="M59 80 L40 94 M141 80 L160 94" {...dash} />
        </>
      )}
      {kind === 'hoodie' && (
        <>
          <path d="M62 54 L138 54 L152 72 L180 152 L154 163 L141 120 L141 198 L59 198 L59 120 L46 163 L20 152 L48 72 Z" fill={fill} />
          <path d="M68 56 Q100 2 132 56 Q100 72 68 56 Z" fill={fill} stroke="rgba(0,0,0,.18)" strokeWidth="1.5" />
          <path d="M72 144 L128 144 L137 176 L63 176 Z" fill="rgba(0,0,0,.12)" />
          <path d="M92 62 V92 M108 62 V92" stroke={stitch} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M66 190 H134" {...dash} /><path d="M72 144 L128 144" {...dash} />
        </>
      )}
      {kind === 'jacket' && (
        <>
          <path d="M70 26 L100 40 L130 26 L172 52 L184 150 L158 156 L150 100 L148 196 L52 196 L50 100 L42 156 L16 150 L28 52 Z" fill={fill} />
          <path d="M70 26 L100 62 L130 26 L118 22 L100 40 L82 22 Z" fill="rgba(0,0,0,.2)" />
          <path d="M100 40 V196" {...dash} />
          <circle cx="106" cy="86" r="2.6" fill={stitch} /><circle cx="106" cy="118" r="2.6" fill={stitch} /><circle cx="106" cy="150" r="2.6" fill={stitch} />
          <path d="M62 140 H88 M112 140 H138" {...dash} />
        </>
      )}
      {kind === 'accessory' && (
        <>
          <path d="M44 150 Q40 56 100 40 Q160 56 156 150 Z" fill={fill} />
          <rect x="40" y="140" width="120" height="30" rx="6" fill="rgba(0,0,0,.16)" />
          <circle cx="100" cy="36" r="9" fill={fill} stroke="rgba(0,0,0,.2)" strokeWidth="1.5" />
          <path d="M52 156 H148" {...dash} />
        </>
      )}
      {kind === 'jeans' && (
        <>
          <path d="M52 22 H148 L156 204 H108 L100 96 L92 204 H44 Z" fill={fill} />
          <path d="M52 22 H148 V40 H52 Z" fill="rgba(0,0,0,.16)" />
          <path d="M100 40 V96" {...dash} /><path d="M58 44 Q70 62 84 54" {...dash} /><path d="M142 44 Q130 62 116 54" {...dash} />
          <path d="M47 196 H90 M110 196 H153" {...dash} />
        </>
      )}
    </svg>
  );
}
