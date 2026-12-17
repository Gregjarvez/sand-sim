export function el(name: string, className = '', css: Partial<CSSStyleDeclaration> = {}, ...children: (Node | string)[]) {
  const node = document.createElement(name)
  if (className) node.className = className
  Object.assign(node.style, css)
  node.append(...children)
  return node
}

// Pointer drags listen on the window, so drawing the lanes again never drops one.
export function drag(move: (event: PointerEvent) => void, end: (event: PointerEvent, cancelled: boolean) => void) {
  const stop = (event: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    end(event, event.type === 'pointercancel')
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}

// New pictures redraw the shots. During a press they wait, or the click would
// be lost with the button under it.
export function afterPress(target: HTMLElement, draw: () => void) {
  let pressed = false, waiting = false
  target.addEventListener('pointerdown', () => { pressed = true })
  for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => {
    pressed = false
    if (waiting) draw()
    waiting = false
  })
  return () => {
    if (pressed) waiting = true
    else draw()
  }
}
