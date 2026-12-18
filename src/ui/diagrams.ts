// Small drawings for the choices that words explain badly: what a tool leaves
// in the sand, how the camera moves and how one scene becomes the next. They
// share one hand. Lines are thin, sand is solid, light marks are cut out of it
// and a path the person draws is dashed.
const sand = 'fill="currentColor" stroke="none"'
const faint = sand + ' opacity=".32"'
const guide = 'stroke-dasharray="1.5 2.6" opacity=".7"'
const tip = (x: number, y: number, dx: number, dy: number) => {
  const l = Math.hypot(dx, dy), ux = dx / l * 2.6, uy = dy / l * 2.6
  return `<path d="M${x - ux - uy} ${y - uy + ux}L${x} ${y}L${x - ux + uy} ${y - uy - ux}"/>`
}
// The tray is a wide frame. Every diagram of it uses the same one.
const tray = '<rect x="2.8" y="5.8" width="18.4" height="12.4" rx="1.6"/>'
const hill = (opacity = 1) => `<path d="M4.4 16.6L9.6 9.6L14.4 16.6z" ${sand} opacity="${opacity}"/>`

const square = {
  // What each drawing tip leaves, from the side it is pulled.
  stylus: `<path d="M4 17C8 4 14 20 20 7" stroke-width="1.8"/>`,
  ball: `<path d="M4 17C8 4 14 20 20 7" stroke-width="5.6"/>`,
  rake: `<path d="M3 14C7 2 13 17 18 4.5M4.6 17C8.6 5 14.6 20 19.6 7.5M6.2 20C10.2 8 16.2 23 21.2 10.5"/>`,

  // Strokes. The line is the glass, the sand sits on it.
  pour: `<path d="M9 3.5h6L12.8 8h-1.6z" ${sand}/><path d="M12 9v4.5" stroke-dasharray=".6 2.2"/><path d="M5.5 19C8 18.6 9.6 14.4 12 14.4S16 18.6 18.5 19z" ${sand}/><path d="M3 19.4h18"/>`,
  lift: `<path d="M3 19.4h18"/><path d="M3 18.6V16h4.6c1.8 0 1.8 2.6 3.2 2.6zM21 18.6V16h-4.6c-1.8 0-1.8 2.6-3.2 2.6z" ${sand}/><path d="M12 15V4.5"/>${tip(12, 4.2, 0, -1)}`,
  finger: `<path d="M3 19.4h18"/><path d="M3 18.6V14h6l3 4.6zM21 18.6V14h-6l-3 4.6z" ${sand}/><path d="M12 14.6V4"/>`,
  palm: `<path d="M3 19.4h18"/><path d="M3 18.6v-4c3 0 4 2.4 9 2.4s6-2.4 9-2.4v4z" ${sand}/><path d="M7 8.5c0-3 10-3 10 0v1.2c0 2-10 2-10 0z"/>`,
  blend: `<path d="M3 19.4h18"/><path d="M3 18.6v-5.2c5 0 7 3 18 3.6v1.6z" ${sand}/><path d="M5 8.4c2-2.6 4-2.6 6 0s4 2.6 6 0"/>${tip(19, 6.4, 1, -1)}`,

  // The film frame.
  portrait: `<rect x="7" y="3" width="10" height="18" rx="1.8"/>`,
  landscape: `<rect x="2.6" y="7" width="18.8" height="10.4" rx="1.8"/>`,

  // The tray from above. A picture laid along it is filmed from the end.
  across: `<rect x="3" y="3.4" width="18" height="12" rx="1.4"/><path d="M6.4 13.4L11 6.6l4.6 6.8z" ${sand}/><path d="M10 21.2h4l-.9-3h-2.2z" ${sand}/>`,
  along: `<rect x="1.8" y="6" width="16" height="12" rx="1.4"/><path d="M15.8 7.4L9 12l6.8 4.6z" ${sand}/><path d="M23 10v4l-3-.9v-2.2z" ${sand}/>`,

  // Camera movement.
  still: `<circle cx="12" cy="12" r="2.4" ${sand}/><path d="M4 8V5.6C4 4.7 4.7 4 5.6 4H8M16 4h2.4c.9 0 1.6.7 1.6 1.6V8M20 16v2.4c0 .9-.7 1.6-1.6 1.6H16M8 20H5.6C4.7 20 4 19.3 4 18.4V16"/>`,
  handheld: `<path d="M3 13c1.6-5 3.2-5 4.6-.6s2.8 4.6 4.4 0 3-4.6 4.4-.2 2.8 3.6 4.6-1.2"/>`,
  push: `<rect x="8.6" y="9.4" width="6.8" height="5.2" rx="1"/><path d="M3.4 4.6l3.6 2.7M20.6 4.6L17 7.3M3.4 19.4L7 16.7M20.6 19.4L17 16.7"/>`,
  arc: `<circle cx="12" cy="8.4" r="2.2" ${sand}/><path d="M4 10.6C5 17.4 17 19.6 20 11"/>${tip(20.3, 10, .3, -1)}`,

  // How a scene becomes the next one.
  auto: `${tray}<path d="M12 8.2l1.1 2.7 2.7 1.1-2.7 1.1L12 15.8l-1.1-2.7L8.2 12l2.7-1.1z" ${sand}/>`,
  carry: `${tray}${hill(.32)}<path d="M9.6 16.6l5-7 5 7z" ${sand}/>`,
  isolate: `${tray}<circle cx="12" cy="12" r="3.6" stroke-dasharray="1.6 1.8"/><circle cx="12" cy="12" r="1.7" ${sand}/>`,
  clear: `${tray}<path d="M7 15.4l6-6.8" stroke-width="3" opacity=".32"/><path d="M11 15.4l6-6.8" stroke-width="3" opacity=".16"/>`,

  // When the table light turns to the chosen colour: from the start, before the
  // drawing or at the reveal.
  hold: `<path d="M3 9h18" stroke-width="3.4"/><path d="M3 16h18" opacity=".4"/>`,
  start: `<path d="M3 9h4.4" stroke-width="3.4" opacity=".28"/><path d="M8 9h13" stroke-width="3.4"/><path d="M3 16h18" opacity=".4"/>`,
  end: `<path d="M3 9h11.6" stroke-width="3.4" opacity=".28"/><path d="M15.4 9H21" stroke-width="3.4"/><path d="M3 16h18" opacity=".4"/>`,

  // Local light. The bar is the glass.
  off: `<path d="M3 14h18" stroke-width="1.8"/><path d="M6 18v-.1M12 18v-.1M18 18v-.1" opacity=".5"/>`,
  glass: `<path d="M3 14h18" stroke-width="1.8"/><path d="M7.4 12.8a4.6 4.6 0 019.2 0z" ${faint}/><path d="M12 20v-3M8.4 19.4l1-2.4M15.6 19.4l-1-2.4"/>`,
  lamp: `<path d="M3 19h18" stroke-width="1.8"/><path d="M9.6 4h4.8l1.8 4.4H7.8z" ${sand}/><path d="M8.2 9.8L6 17.6h12l-2.2-7.8z" ${faint}/>`,
  both: `<path d="M3 14.4h18" stroke-width="1.8"/><path d="M10.2 3h3.6l1.2 3H9z" ${sand}/><path d="M9.2 7.2l-1.6 6h8.8l-1.6-6z" ${faint}/><path d="M12 20.4v-3M8.4 19.8l1-2.4M15.6 19.8l-1-2.4"/>`,
} as const

const ray = (x: number, y: number, a: number, r: number, l: number, w: number) => {
  const c = Math.cos(a), s = Math.sin(a), px = -s * w, py = c * w
  const at = (d: number, side = 0) => `${(x + c * d + px * side).toFixed(1)} ${(y + s * d + py * side).toFixed(1)}`
  return `M${at(r)}Q${at(r + l * .28, 1)} ${at(r + l)}Q${at(r + l * .28, -1)} ${at(r)}z`
}
// A gesture turns one path, dashed, into marks. 40 units wide.
const wide = {
  manual: `<path d="M6 17C13 2 23 24 34 7"/>${tip(34.6, 6, .6, -1)}`,
  fan: `<path d="${[-1.15, -.58, 0, .58, 1.15].map(a => ray(8, 12, a * .62, 3, 24, 1.7)).join('')}" ${sand}/><path d="M4 12h8" ${guide}/>`,
  ripples: `<path d="M20 2v19" ${guide}/><path d="${[4.5, 9, 13.5, 18].map((y, i) => ray(i % 2 ? 24 : 16, y, i % 2 ? Math.PI : 0, -6, 15, 1.3)).join('')}" ${sand}/>`,
  frond: `<path d="M5 17C14 15 24 11 35 6"/><path d="${[[12, 15.2], [19, 13], [26, 10]].map(([x, y]) => ray(x, y, -1.25, 0, 8, 1.7) + ray(x, y, .62, 0, 8, 1.7)).join('')}" ${sand}/>`,
  whip: `<path d="M6 19C9 1 29 -1 35 16C28 6 13 7 6 19z" ${sand}/>`,
  cast: `<path d="M4 6.5h24M4 12h31M4 17.5h20" stroke-width="2" stroke-dasharray="9 1 5 2 3 3 1.5 4" /> `,
  beads: `<path d="M6 12h29" ${guide}/><g ${sand}><circle cx="7" cy="12" r="3"/><circle cx="16" cy="12" r="3"/><circle cx="25" cy="12" r="3"/><circle cx="34" cy="12" r="3"/></g>`,
  gather: `<path d="M5 12h13" ${guide}/><path d="M21 4.5v15" stroke-width="2.2"/><path d="M23.4 5c5.6 1 10.6 4 10.6 7s-5 6-10.6 7z" ${sand}/>`,
  curl: `<path d="M5 17C12 6 24 6 35 15" stroke-width="1.4"/><path d="M5 13C12 0 25 0 35 11C25 4.4 12 4.4 5 13z" ${sand}/>`,
  pluck: `<path d="M5 12C5 6.6 14 7 36 12C14 17 5 17.4 5 12z" ${sand}/>`,
  dust: `<g ${sand}><circle cx="4.1" cy="12.6" r="0.8"/><circle cx="4.8" cy="17.5" r="0.6"/><circle cx="5.5" cy="9.6" r="0.7"/><circle cx="6.1" cy="14.5" r="0.6"/><circle cx="6.9" cy="11.9" r="0.8"/><circle cx="7.9" cy="4.9" r="0.6"/><circle cx="11.5" cy="8.5" r="0.6"/><circle cx="11.6" cy="15.4" r="0.5"/><circle cx="13.2" cy="19.1" r="0.6"/><circle cx="13.9" cy="4.9" r="0.7"/><circle cx="14.6" cy="14" r="0.5"/><circle cx="16.9" cy="6.9" r="0.8"/><circle cx="17.6" cy="18.8" r="0.6"/><circle cx="17.8" cy="13.9" r="0.7"/><circle cx="19.1" cy="9.6" r="0.6"/><circle cx="20.7" cy="15.1" r="0.5"/><circle cx="21.2" cy="5.2" r="0.6"/><circle cx="22.3" cy="11" r="0.8"/><circle cx="23.5" cy="14.6" r="0.7"/><circle cx="23.7" cy="19.1" r="0.6"/><circle cx="25.5" cy="9.4" r="0.6"/><circle cx="25.7" cy="12.9" r="0.5"/><circle cx="27.4" cy="17.3" r="0.5"/><circle cx="30.2" cy="11.3" r="0.6"/><circle cx="30.5" cy="14.6" r="0.6"/><circle cx="30.6" cy="20.8" r="0.6"/><circle cx="31.7" cy="8.6" r="0.8"/><circle cx="32.7" cy="18.6" r="0.8"/><circle cx="33.4" cy="14.2" r="0.6"/><circle cx="34.2" cy="10.5" r="0.7"/></g>`,
  sprinkle: `<g ${sand}><circle cx="4.2" cy="9.3" r="1.1"/><circle cx="6.1" cy="14.4" r="1.6"/><circle cx="6.2" cy="20.8" r="1.6"/><circle cx="7.7" cy="4.1" r="1.4"/><circle cx="10.3" cy="10.2" r="1.2"/><circle cx="13.8" cy="13.4" r="1.6"/><circle cx="14.5" cy="5" r="1.6"/><circle cx="15.4" cy="17.8" r="1.5"/><circle cx="15.9" cy="9.5" r="1.4"/><circle cx="19.8" cy="13.5" r="1.2"/><circle cx="20.4" cy="6.6" r="1.5"/><circle cx="23.9" cy="17.5" r="1"/><circle cx="24.9" cy="11.3" r="1.2"/><circle cx="29.2" cy="9.5" r="1"/><circle cx="29.5" cy="17.4" r="1"/><circle cx="34.9" cy="13.2" r="1.4"/><circle cx="35.5" cy="8.8" r="1.4"/></g>`,
  pour: `<path d="M6 16C14 4 24 20 34 8" stroke-width="5"/>`,
  dab: `<path d="M13 12.4c-.4-4 2.6-7 7-6.8 5 .2 8 3 7.4 6.8-.6 4-3.6 6.2-7.6 6.2-4 0-6.4-2.6-6.8-6.2z" ${sand}/>`,
  sweep: `<rect x="4" y="5" width="32" height="14" rx="1.6" ${faint}/><path d="M4 12h27" stroke-width="5.4"/>${tip(35, 12, 1, 0)}`,
  bank: `<path d="M5 8C14 5 26 5 35 8" ${guide}/><path d="M5 15.4C14 11.6 26 11.6 35 15.4C26 19.8 14 19.8 5 15.4z" ${sand}/>`,
  carve: `<rect x="4" y="5" width="32" height="14" rx="1.6" ${faint}/><path d="M8 15C14 6 24 18 32 9" stroke-width="2"/>`,
  feather: `<path d="M5 7h9v10H5z" ${sand}/><path d="M15.6 7v10M19 7v10" stroke-width="2" opacity=".7"/><path d="M23 7v10M27 7v10" opacity=".45"/><path d="M31 7v10M35 7v10" stroke-width="1" opacity=".25"/>`,
  smudge: `<path d="M6 14C12 6 17 18 22 11S30 8 34 12" stroke-width="7" opacity=".32"/><path d="M6 14C12 6 17 18 22 11S30 8 34 12" stroke-width="2.6" opacity=".6"/>`,
  pinwheel: '<path d="M20 12c5-7 10 5 0 6S6 3 20 3s17 14 9 18"/>',
  fanCast: '<path d="M5 16Q19 11 34 4M5 16Q20 13 35 11M5 16Q20 16 34 19"/>',
  curtain: '<path d="M6 12H34" stroke-width="7" opacity=".6"/>',
  crescent: '<path d="M6 6Q16 23 34 7Q20 29 6 6Z" fill="currentColor"/>',
  scoop: '<path d="M5 7H24M5 12H27M5 17H24M27 4Q39 12 27 20"/>',
  peel: '<path d="M5 7H30L35 12H10ZM10 17H35"/>',
  lyre: '<path d="M4 12Q17 2 36 5M4 12H36M4 12Q17 22 36 19"/>',
  ripple: '<path d="M4 7Q12 1 20 7T36 7M4 12Q12 6 20 12T36 12M4 17Q12 11 20 17T36 17"/>',
  twist: '<path d="M4 5C18 5 22 19 36 19M4 12H36M4 19C18 19 22 5 36 5"/>',
  comb: `<path d="M5 8C14 3 25 11 35 6M5 13C14 8 25 16 35 11M5 18C14 13 25 21 35 16"/>`,
  flick: `<path d="M7 18.6C11 10 20 5.4 35 4.4C22 8.6 15 13 10.4 20z" ${sand}/>`,
} as const

export type Diagram = keyof typeof square
export type GestureDiagram = keyof typeof wide
const wrap = (body: string, width: number, kind: string) =>
  `<svg class="diagram${kind}" viewBox="0 0 ${width} 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
export const diagram = (name: Diagram) => wrap(square[name], 24, '')
export const gestureDiagram = (name: GestureDiagram) => wrap(wide[name], 40, ' long')
