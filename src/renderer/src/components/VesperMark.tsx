// The Vesper logo: a pixel-art V with the evening star. Same drawing as build/icon.svg.
const PIXELS: [number, number, string][] = [
  [352, 96, '#fef9c3'],
  [320, 128, '#fef9c3'],
  [352, 128, '#fef9c3'],
  [384, 128, '#fef9c3'],
  [96, 160, '#a78bfa'],
  [128, 160, '#a78bfa'],
  [352, 160, '#fef9c3'],
  [96, 192, '#8b5cf6'],
  [128, 192, '#8b5cf6'],
  [320, 192, '#8b5cf6'],
  [352, 192, '#8b5cf6'],
  [128, 224, '#8b5cf6'],
  [160, 224, '#8b5cf6'],
  [288, 224, '#8b5cf6'],
  [320, 224, '#8b5cf6'],
  [128, 256, '#7c3aed'],
  [160, 256, '#7c3aed'],
  [288, 256, '#7c3aed'],
  [320, 256, '#7c3aed'],
  [160, 288, '#7c3aed'],
  [192, 288, '#7c3aed'],
  [256, 288, '#7c3aed'],
  [288, 288, '#7c3aed'],
  [160, 320, '#6d28d9'],
  [192, 320, '#6d28d9'],
  [256, 320, '#6d28d9'],
  [288, 320, '#6d28d9'],
  [192, 352, '#6d28d9'],
  [224, 352, '#6d28d9'],
  [256, 352, '#6d28d9'],
  [192, 384, '#5b21b6'],
  [224, 384, '#5b21b6'],
  [256, 384, '#5b21b6']
]

export function VesperMark({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 512 512" shapeRendering="crispEdges" aria-hidden>
      <rect x="16" y="16" width="480" height="480" rx="108" fill="#0f0a1f" stroke="#8b5cf6" strokeOpacity="0.45" strokeWidth="8" />
      {PIXELS.map(([x, y, fill]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="32" height="32" fill={fill} />
      ))}
    </svg>
  )
}
