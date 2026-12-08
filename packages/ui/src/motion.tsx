/**
 * Keyframes for the three motion moments in brief 6.8. Durations come from
 * tokens.css, which sets them to 0ms under prefers-reduced-motion; the rule
 * below also drops the animations so the end state shows at once.
 * React 19 hoists and de-duplicates this style element by its href.
 */
const css = `
@keyframes il-spine-in { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: translateY(0); } }
@keyframes il-check-draw { from { stroke-dashoffset: var(--il-length); } to { stroke-dashoffset: 0; } }
@keyframes il-layer-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
@keyframes il-fade-in { from { opacity: 0; } to { opacity: 1; } }
.il-spine-in { animation: il-spine-in var(--motion-spine, 200ms) var(--ease-out, ease-out) both; }
.il-check-draw { stroke-dasharray: var(--il-length); animation: il-check-draw var(--motion-check, 600ms) var(--ease-out, ease-out) both; }
.il-layer-in { animation: il-layer-in 160ms var(--ease-out, ease-out) both; }
.il-fade-in { animation: il-fade-in 160ms ease-out both; }
@media (prefers-reduced-motion: reduce) {
  .il-spine-in, .il-check-draw, .il-layer-in, .il-fade-in { animation: none; }
  .il-check-draw { stroke-dashoffset: 0; }
}
`

export function MotionStyles() {
  return (
    <style href="identlayer-ui-motion" precedence="default">
      {css}
    </style>
  )
}

export const motionClass = {
  spineIn: 'il-spine-in',
  checkDraw: 'il-check-draw',
  layerIn: 'il-layer-in',
  fadeIn: 'il-fade-in',
} as const
