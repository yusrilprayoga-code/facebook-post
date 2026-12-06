// v-tip: a small label next to a control, after a short hover or on keyboard focus, with its shortcut as keycaps.
// One element for the whole app, placed on the body, so a panel with overflow hidden never cuts it off.
//   v-tip="'Belah'"                          the text
//   v-tip="{ text: 'Belah', keys: 'Ctrl+B' }" the text and its shortcut
//   v-tip.right / .bottom / .left             the side (top by default); it flips when there is no room
//   v-tip                                     no value: the element's title, moved into the tip
import type { Directive } from 'vue'

type Side = 'top' | 'right' | 'bottom' | 'left'
interface TipValue { text: string; keys?: string }

declare module 'vue' {
  interface GlobalDirectives {
    vTip: Directive<HTMLElement, string | TipValue | undefined>
  }
}
interface TipState { value: TipValue | null; side: Side; enter: () => void; leave: () => void }

const states = new WeakMap<HTMLElement, TipState>()

function read(el: HTMLElement, raw: unknown): TipValue | null {
  if (typeof raw === 'string') return raw.trim() ? { text: raw } : null
  if (raw && typeof raw === 'object' && typeof (raw as TipValue).text === 'string') return raw as TipValue
  const title = el.getAttribute('title')
  if (title) {
    // the browser's own tooltip would show as well: the title moves into the tip (and into aria-label)
    el.removeAttribute('title')
    if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title)
    el.dataset.tip = title
  }
  return el.dataset.tip ? { text: el.dataset.tip } : null
}

export default defineNuxtPlugin((nuxtApp) => {
  let box: HTMLDivElement | null = null
  let owner: HTMLElement | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let warmUntil = 0 // right after a tip closed, the next one shows at once (moving along a toolbar)

  function ensure(): HTMLDivElement {
    if (box) return box
    box = document.createElement('div')
    box.className = 'ui-tip'
    box.setAttribute('role', 'tooltip')
    box.id = 'ui-tip'
    document.body.appendChild(box)
    return box
  }

  function place(el: HTMLElement, side: Side) {
    const b = ensure()
    const r = el.getBoundingClientRect()
    const t = b.getBoundingClientRect()
    const gap = 8
    const fits: Record<Side, boolean> = {
      top: r.top - t.height - gap >= 4,
      bottom: r.bottom + t.height + gap <= window.innerHeight - 4,
      right: r.right + t.width + gap <= window.innerWidth - 4,
      left: r.left - t.width - gap >= 4,
    }
    const flip: Record<Side, Side> = { top: 'bottom', bottom: 'top', right: 'left', left: 'right' }
    const s = fits[side] ? side : fits[flip[side]] ? flip[side] : side
    let x = s === 'right' ? r.right + gap : s === 'left' ? r.left - t.width - gap : r.left + r.width / 2 - t.width / 2
    let y = s === 'bottom' ? r.bottom + gap : s === 'top' ? r.top - t.height - gap : r.top + r.height / 2 - t.height / 2
    x = Math.max(4, Math.min(window.innerWidth - t.width - 4, x))
    y = Math.max(4, Math.min(window.innerHeight - t.height - 4, y))
    b.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    b.dataset.side = s
  }

  function show(el: HTMLElement) {
    const st = states.get(el)
    if (!st?.value || !el.isConnected) return
    const b = ensure()
    b.textContent = ''
    const label = document.createElement('span')
    label.textContent = st.value.text
    b.appendChild(label)
    if (st.value.keys) {
      const keys = document.createElement('span')
      keys.className = 'ui-tip-keys'
      for (const k of st.value.keys.split('+')) {
        const kbd = document.createElement('kbd')
        kbd.textContent = k
        keys.appendChild(kbd)
      }
      b.appendChild(keys)
    }
    owner = el
    el.setAttribute('aria-describedby', 'ui-tip')
    b.classList.add('on')
    place(el, st.side)
  }

  function hide() {
    clearTimeout(timer)
    if (owner) {
      owner.removeAttribute('aria-describedby')
      warmUntil = Date.now() + 400
    }
    owner = null
    box?.classList.remove('on')
  }

  function schedule(el: HTMLElement) {
    clearTimeout(timer)
    if (Date.now() < warmUntil) show(el)
    else timer = setTimeout(() => show(el), 450)
  }

  if (import.meta.client) {
    // anything that moves the page or starts an action closes it
    window.addEventListener('scroll', hide, true)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide()
    })
  }

  nuxtApp.vueApp.directive<HTMLElement, unknown>('tip', {
    mounted(el, binding) {
      const side = (['right', 'bottom', 'left'] as Side[]).find(s => binding.modifiers[s]) ?? 'top'
      const st: TipState = {
        value: read(el, binding.value),
        side,
        enter: () => schedule(el),
        leave: () => (owner === el ? hide() : clearTimeout(timer)),
      }
      states.set(el, st)
      el.addEventListener('mouseenter', st.enter)
      el.addEventListener('mouseleave', st.leave)
      el.addEventListener('focusin', () => {
        if (el.matches(':focus-visible') || el.querySelector(':focus-visible')) show(el)
      })
      el.addEventListener('focusout', st.leave)
    },
    updated(el, binding) {
      const st = states.get(el)
      if (!st) return
      st.value = read(el, binding.value)
      if (owner === el) (st.value ? show(el) : hide())
    },
    beforeUnmount(el) {
      const st = states.get(el)
      if (st) {
        el.removeEventListener('mouseenter', st.enter)
        el.removeEventListener('mouseleave', st.leave)
      }
      if (owner === el) hide()
      states.delete(el)
    },
  })
})
