const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** The dialog in front: the last open one in the document, portals coming after the page. */
function frontDialog(): HTMLElement | null {
  const open = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].filter((dialog) => dialog.getClientRects().length > 0)
  return open.at(-1) ?? null
}

function stops(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.getClientRects().length > 0)
}

function enter(dialog: HTMLElement) {
  const first = stops(dialog)[0]
  if (first) first.focus()
  else {
    if (!dialog.hasAttribute('tabindex')) dialog.tabIndex = -1
    dialog.focus()
  }
}

/**
 * Tab stays inside the dialog in front: on a portal, a focus that left the
 * game for the page around it also took Escape with it, and an action behind a
 * card could be pressed from the keyboard.
 */
export function installModalFocus(): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return
    const dialog = frontDialog()
    if (!dialog) return
    const inside = stops(dialog)
    const active = document.activeElement
    if (inside.length === 0 || !(active instanceof Node) || !dialog.contains(active)) {
      event.preventDefault()
      enter(dialog)
      return
    }
    const first = inside[0]
    const last = inside[inside.length - 1]
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }
  document.addEventListener('keydown', onKey, true)
  return () => document.removeEventListener('keydown', onKey, true)
}
