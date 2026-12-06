// Free editing ("Edit bebas") in the Studio editor: what the canvas overlay, the toolbar and the inspector share
// (the chosen layer, cropping and typing modes, undo and redo) and every change to the design. The design lives
// on the post and is saved like any other edit of it.
import type { InjectionKey, Ref, ShallowRef } from 'vue'
import type { Ctx2D } from '~~/shared/render/ctx'
import { boundLayer, duplicateLayer, freezeDesign, moveLayer, newImage, newShape, newText } from '~~/shared/render/design'
import type { Bind, DesignDoc, DesignLayer } from '~~/shared/render/design'
import { buildLayers, imageState, layerBox } from '~~/shared/render/draw'
import type { PhotoLayer, Stroke } from '~~/shared/render/layers'
import type { RenderAssets } from '~~/shared/render/draw'
import { getTemplate } from '~~/shared/templates'
import type { Brand, PhotoState, PostDoc, Rect } from '~~/shared/types'

export interface DesignDeps {
  post: Ref<PostDoc | null>
  brand: Ref<Brand | null>
  assets: ShallowRef<RenderAssets>
  save: (design: DesignDoc | null) => void
  /** a bound text typed on the canvas goes to the post's own field */
  setBound: (bind: Exclude<Bind, 'page'>, text: string) => void
  reloadAssets: () => Promise<void>
}

export type Align = 'kiri' | 'tengah' | 'kanan' | 'atas' | 'tengah-v' | 'bawah'
export type Order = 'depan' | 'belakang' | 'paling-depan' | 'paling-belakang'

/** A colour as #rrggbb, for <input type="color"> (alpha dropped). */
export function hex6(c: string | undefined, fallback = '#000000'): string {
  const s = (c ?? '').trim()
  let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/i.exec(s)
  if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase()
  m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s)
  if (m) return `#${(m[1] as string).toLowerCase()}`
  m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s)
  if (m) return `#${[m[1], m[2], m[3]].map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`
  return fallback
}

export function createDesignEditor(deps: DesignDeps) {
  const active = ref(false)
  const selected = ref<string | null>(null)
  const cropping = ref<string | null>(null) // a photo or picture whose crop is being moved
  const typing = ref<string | null>(null) // a text being typed on the canvas
  const canUndo = ref(false)
  const canRedo = ref(false)
  const busy = ref('')
  const past: string[] = []
  const future: string[] = []

  const design = computed(() => deps.post.value?.design ?? null)
  const layer = computed(() => design.value?.layers.find(l => l.id === selected.value) ?? null)
  const size = computed(() => getTemplate(deps.post.value?.templateId ?? 'klasik').size)

  // ---------- measuring ----------

  let measure: Ctx2D | null = null
  function ctx(): Ctx2D | null {
    if (!measure && typeof document !== 'undefined') measure = document.createElement('canvas').getContext('2d') as unknown as Ctx2D | null
    return measure
  }

  /** A layer as it shows now (bound text filled in). */
  function shown(l: DesignLayer): DesignLayer {
    const p = deps.post.value
    const b = deps.brand.value
    return p && b ? boundLayer(l, p, b) : l
  }

  /** The layer's box on the page, before its turn (template pixels). */
  function boxOf(l: DesignLayer): Rect {
    const c = ctx()
    const b = deps.brand.value
    if (!c || !b) return { x: 0, y: 0, w: 1, h: 1 }
    return layerBox(c, shown(l), b, deps.assets.value)
  }

  /**
   * What a photo or picture frame shows, for moving its crop: the frame without its own focus, and the picture
   * with the focus and zoom it shows now (its own, else the post photo's).
   */
  function cropInfo(l: DesignLayer): { frame: PhotoLayer; state: PhotoState } | null {
    if (l.kind === 'image') {
      const img = deps.assets.value.images?.[l.src]
      return img ? { frame: { kind: 'photo', rect: l.rect }, state: imageState(l, img) } : null
    }
    const p = deps.post.value?.photo
    if (l.kind !== 'photo' || !p) return null
    const { focus: _f, zoom: _z, ...frame } = l
    return { frame: { ...frame, kind: 'photo' }, state: { ...p, focus: { x: l.focus?.x ?? p.focus.x, y: l.focus?.y ?? p.focus.y }, zoom: l.zoom ?? p.zoom ?? 1 } }
  }

  const post = () => deps.post.value

  // ---------- history ----------

  const snap = () => JSON.stringify(design.value)
  function sync() {
    canUndo.value = past.length > 0
    canRedo.value = future.length > 0
  }
  function put(next: DesignDoc | null) {
    const p = deps.post.value
    if (!p) return
    p.design = next
    deps.save(next)
    if (selected.value && !next?.layers.some(l => l.id === selected.value)) selected.value = null
    if (cropping.value && cropping.value !== selected.value) cropping.value = null
  }
  /** One change: remembered for undo, saved. */
  function commit(next: DesignDoc | null) {
    past.push(snap())
    if (past.length > 120) past.shift()
    future.length = 0
    put(next)
    sync()
  }

  // a drag is one change: remembered when it starts, saved when it ends
  let gesture: string | null = null
  function begin() {
    gesture = snap()
  }
  function live(next: DesignDoc) {
    const p = deps.post.value
    if (p) p.design = next
  }
  function end() {
    if (gesture === null) return
    const before = gesture
    gesture = null
    if (before === snap()) return
    past.push(before)
    future.length = 0
    deps.save(design.value)
    sync()
  }

  function undo() {
    const prev = past.pop()
    if (prev === undefined) return
    future.push(snap())
    put(JSON.parse(prev) as DesignDoc | null)
    sync()
  }
  function redo() {
    const next = future.pop()
    if (next === undefined) return
    past.push(snap())
    put(JSON.parse(next) as DesignDoc | null)
    sync()
  }

  // ---------- starting and stopping ----------

  /** Into free editing; the first time, the template is frozen into the post's own layers. */
  function start() {
    const p = deps.post.value
    const b = deps.brand.value
    if (!p || !b) return
    if (!p.design) commit(freezeDesign(buildLayers(p, b), p, b, p.templateId))
    active.value = true
  }
  function stop() {
    active.value = false
    selected.value = null
    cropping.value = null
    typing.value = null
  }
  /** Back to the template: the free edits go (undo brings them back while the page is open). */
  function reset() {
    if (!design.value) return
    commit(null)
    stop()
  }

  // ---------- changing layers ----------

  function update(id: string, fn: (l: DesignLayer) => DesignLayer, how: 'commit' | 'live' = 'commit') {
    const d = design.value
    if (!d) return
    const next = { ...d, layers: d.layers.map(l => (l.id === id ? fn(l) : l)) }
    if (how === 'live') live(next)
    else commit(next)
  }
  function patch(id: string, p: Partial<DesignLayer>, how: 'commit' | 'live' = 'commit') {
    update(id, l => ({ ...l, ...p }) as DesignLayer, how)
  }

  /** What a text layer says: a bound one goes to the post (the headline, the label…), the page address unbinds. */
  function setText(id: string, text: string) {
    const l = design.value?.layers.find(x => x.id === id)
    if (!l || !('text' in l)) return
    if (l.bind && l.bind !== 'page') {
      deps.setBound(l.bind, l.bind === 'label' ? text.trim().toUpperCase() : text)
      return
    }
    update(id, (x) => {
      const n = { ...x, text } as DesignLayer
      delete n.bind
      delete n.upper
      return n
    })
  }

  const center = () => ({ x: size.value.w / 2, y: size.value.h / 2 })

  function add(l: DesignLayer) {
    const d = design.value
    if (!d) return
    commit({ ...d, layers: [...d.layers, l] })
    selected.value = l.id
  }

  function addText() {
    const font = deps.post.value?.text.font ?? 'Montserrat'
    add(newText(font, '#FFFFFF', center()))
  }

  function addShape(kind: 'kotak' | 'lingkaran' | 'garis') {
    add(newShape(kind, deps.post.value?.knobs.accent ?? '#FFD400', center()))
  }

  async function uploadPicture(file: File): Promise<{ id: string; width: number; height: number }> {
    const form = new FormData()
    form.append('file', file)
    return $fetch<{ id: string; width: number; height: number }>('/api/media', { method: 'POST', body: form })
  }

  /** A picture of the creator's own on the page, or in place of the chosen picture/photo frame. */
  async function addPicture(file: File, replace = false) {
    busy.value = 'gambar'
    try {
      const up = await uploadPicture(file)
      const cur = layer.value
      if (replace && cur && (cur.kind === 'image' || cur.kind === 'photo')) {
        // the frame stays where it is; the new picture fills it
        update(cur.id, (l) => {
          const frame = l as DesignLayer & { rect: Rect; radius?: number; border?: Stroke }
          return {
            kind: 'image', rect: { ...frame.rect }, src: up.id, radius: frame.radius, border: frame.border,
            id: l.id, name: 'Gambar', rot: l.rot, opacity: l.opacity, flipX: l.flipX, flipY: l.flipY,
          } as DesignLayer
        })
      } else {
        add(newImage(up.id, up.width, up.height, center()))
      }
      await deps.reloadAssets()
    } finally {
      busy.value = ''
    }
  }

  function remove(id = selected.value) {
    const d = design.value
    if (!d || !id) return
    commit({ ...d, layers: d.layers.filter(l => l.id !== id) })
  }

  function duplicate(id = selected.value) {
    const d = design.value
    const l = d?.layers.find(x => x.id === id)
    if (!d || !l) return
    const words = 'text' in l ? (shown(l) as { text: string }).text : undefined
    const copy = duplicateLayer(l, words)
    const i = d.layers.indexOf(l)
    commit({ ...d, layers: [...d.layers.slice(0, i + 1), copy, ...d.layers.slice(i + 1)] })
    selected.value = copy.id
  }

  function reorder(to: Order, id = selected.value) {
    const d = design.value
    if (!d || !id) return
    const i = d.layers.findIndex(l => l.id === id)
    if (i < 0) return
    const layers = [...d.layers]
    const [l] = layers.splice(i, 1) as [DesignLayer]
    const j = to === 'depan' ? Math.min(layers.length, i + 1) : to === 'belakang' ? Math.max(0, i - 1) : to === 'paling-depan' ? layers.length : 0
    layers.splice(j, 0, l)
    if (j !== i) commit({ ...d, layers })
  }

  function toggle(key: 'locked' | 'hidden', id = selected.value) {
    const l = design.value?.layers.find(x => x.id === id)
    if (!l || !id) return
    patch(id, { [key]: !l[key] })
  }

  function flip(axis: 'x' | 'y', id = selected.value) {
    const l = design.value?.layers.find(x => x.id === id)
    if (!l || !id) return
    patch(id, axis === 'x' ? { flipX: !l.flipX } : { flipY: !l.flipY })
  }

  /** Line the layer up with the page. */
  function align(how: Align, id = selected.value) {
    const l = design.value?.layers.find(x => x.id === id)
    if (!l || !id) return
    const b = boxOf(l)
    const { w, h } = size.value
    const dx = how === 'kiri' ? -b.x : how === 'tengah' ? w / 2 - (b.x + b.w / 2) : how === 'kanan' ? w - (b.x + b.w) : 0
    const dy = how === 'atas' ? -b.y : how === 'tengah-v' ? h / 2 - (b.y + b.h / 2) : how === 'bawah' ? h - (b.y + b.h) : 0
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) update(id, x => moveLayer(x, dx, dy))
  }

  function nudge(dx: number, dy: number) {
    const id = selected.value
    const l = layer.value
    if (!id || !l || l.locked) return
    update(id, x => moveLayer(x, dx, dy))
  }

  return {
    active, selected, cropping, typing, canUndo, canRedo, busy, design, layer, size,
    boxOf, shown, cropInfo, post, start, stop, reset, undo, redo, begin, live, end, update, patch, setText,
    addText, addShape, addPicture, remove, duplicate, reorder, toggle, flip, align, nudge,
  }
}

export type DesignEditor = ReturnType<typeof createDesignEditor>

export const DESIGN_EDITOR: InjectionKey<DesignEditor> = Symbol('design-editor')

export function useDesignEditor(): DesignEditor {
  const e = inject(DESIGN_EDITOR)
  if (!e) throw new Error('useDesignEditor() hanya bisa dipakai di editor post.')
  return e
}
