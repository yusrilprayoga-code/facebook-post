<script setup lang="ts">
// The shell: nav rail, a compact import bar on every page but the home page, and the global
// ways in: Ctrl+V of a picture or a link anywhere, and dropping files or links on the window.
const route = useRoute()
const { importFile, importLink, sendToBatch, sourceHint } = useImporter()
const { load } = useBrand()
const { refresh } = useStudioStatus()
const toast = useToasts()
const { width: railWidth, toggle: toggleRail } = useRail()

// Ctrl+\ opens or closes the side navigation, on every page
function onRailKey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '\\' || e.code === 'Backslash')) {
    e.preventDefault()
    toggleRail()
  }
}

const isHome = computed(() => route.path === '/')
// the editors (a post, a post's videos) fill the window exactly; their columns scroll on their own
const isEditor = computed(() => route.path.startsWith('/post/') || /^\/video\/[^/]+/.test(route.path))
const dragOver = ref(false)
let depth = 0

function typingIn(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}

function onPaste(e: ClipboardEvent) {
  const items = [...(e.clipboardData?.items ?? [])]
  const img = items.find(i => i.kind === 'file' && i.type.startsWith('image/'))
  if (img) {
    const f = img.getAsFile()
    if (f) {
      e.preventDefault()
      if (route.path === '/batch') sendToBatch([f])
      else importFile(f, { kind: 'paste', ...sourceHint.value })
    }
    return
  }
  if (typingIn(e.target)) return
  const text = e.clipboardData?.getData('text/plain')?.trim() ?? ''
  if (/^https?:\/\/\S+$/i.test(text)) {
    e.preventDefault()
    importLink(text)
  }
}

const carriesFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].some(t => t === 'Files' || t === 'text/uri-list')
// pages with drop zones of their own (footage in the video editor, the filming session, results files): the
// full-page "drop to import" cover would hide them
const ownDrops = computed(() => route.path.startsWith('/video/') || route.path === '/afiliasi')

function onDragEnter(e: DragEvent) {
  if (!carriesFiles(e) || ownDrops.value) return
  depth++
  dragOver.value = true
}
function onDragOver(e: DragEvent) {
  if (carriesFiles(e)) e.preventDefault()
}
function onDragLeave(e: DragEvent) {
  if (!carriesFiles(e) || ownDrops.value) return
  depth = Math.max(0, depth - 1)
  if (!depth) dragOver.value = false
}
async function onDrop(e: DragEvent) {
  if (!carriesFiles(e)) return
  depth = 0
  dragOver.value = false
  // a drop zone on the page took it
  if (e.defaultPrevented) return
  e.preventDefault()
  const files = [...(e.dataTransfer?.files ?? [])].filter(f => f.type.startsWith('image/'))
  if (files.length > 1 || (files.length && route.path === '/batch')) return sendToBatch(files)
  if (files.length === 1) return importFile(files[0] as File, { kind: 'upload', ...sourceHint.value })
  const uri = (e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '')
    .split('\n')
    .map(s => s.trim())
    .find(s => /^https?:\/\//i.test(s))
  if (uri) return importLink(uri)
  if (!ownDrops.value) toast.err('Yang dilepas bukan gambar atau link.')
}

onMounted(() => {
  window.addEventListener('paste', onPaste)
  window.addEventListener('keydown', onRailKey)
  window.addEventListener('dragenter', onDragEnter)
  window.addEventListener('dragover', onDragOver)
  window.addEventListener('dragleave', onDragLeave)
  window.addEventListener('drop', onDrop)
  load().catch(err => toast.err(apiError(err)))
  refresh()
})
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  window.removeEventListener('keydown', onRailKey)
  window.removeEventListener('dragenter', onDragEnter)
  window.removeEventListener('dragover', onDragOver)
  window.removeEventListener('dragleave', onDragLeave)
  window.removeEventListener('drop', onDrop)
})
</script>

<template>
  <div class="shell" :style="{ '--rail': railWidth }">
    <AppRail />
    <div class="main" :class="{ editor: isEditor }">
      <header v-if="!isHome" class="topbar">
        <ImportBar class="tb-import" />
      </header>
      <slot />
    </div>
    <Transition name="drop">
      <div v-if="dragOver" class="drop" aria-hidden="true">
        <div class="drop-card">
          <UiIcon name="image" :size="40" :stroke="1.4" />
          <p class="display">Lepaskan untuk impor</p>
          <p class="mono">1 gambar → langsung ke editor · beberapa → Batch · link → diambil otomatis</p>
        </div>
      </div>
    </Transition>
    <ToastHost />
    <ConfirmDialog />
  </div>
</template>

<style scoped>
.main {
  margin-left: var(--rail);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
/* the editor fills the window exactly; its columns scroll on their own */
.main.editor {
  height: 100vh;
  min-height: 560px;
  overflow: hidden;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 24px;
  background: rgba(17, 17, 15, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--line);
}
.tb-import {
  max-width: 760px;
}
.drop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  background: rgba(11, 11, 10, 0.78);
  backdrop-filter: blur(3px);
  pointer-events: none;
}
.drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 54px 70px;
  border: 2px dashed var(--hl);
  border-radius: 6px;
  color: var(--paper);
  text-align: center;
}
.drop-card .display {
  font-size: 40px;
  margin: 6px 0 0;
}
.drop-card .mono {
  margin: 0;
  font-size: 12px;
  color: var(--paper-2);
}
.drop-enter-active,
.drop-leave-active {
  transition: opacity 0.15s;
}
.drop-enter-from,
.drop-leave-to {
  opacity: 0;
}
</style>
