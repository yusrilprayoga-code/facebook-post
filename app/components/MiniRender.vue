<script setup lang="ts">
// A small live render of a post (cards, template strip, batch grid). `lazy` waits until it scrolls into view.
import type { RenderDoc } from '~~/shared/render/draw'
import { getTemplate } from '~~/shared/templates'
import type { Brand } from '~~/shared/types'

const props = withDefaults(defineProps<{ doc: RenderDoc; brand: Brand; width?: number; lazy?: boolean }>(), { width: 180, lazy: false })

const canvas = ref<HTMLCanvasElement | null>(null)
const drawn = ref(false)
let visible = !props.lazy
let io: IntersectionObserver | null = null
let token = 0
let timer: ReturnType<typeof setTimeout> | undefined

const ratio = computed(() => {
  const t = getTemplate(props.doc.templateId)
  return `${t.size.w} / ${t.size.h}`
})

async function draw() {
  if (!visible || !canvas.value) return
  const my = ++token
  await ensureTemplateFonts()
  const assets = await assetsFor(props.doc, props.brand)
  if (my !== token || !canvas.value) return
  paintPost(canvas.value, props.doc, props.brand, assets, props.width)
  drawn.value = true
}

function later() {
  clearTimeout(timer)
  timer = setTimeout(draw, 90)
}

onMounted(() => {
  if (props.lazy && canvas.value && 'IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        visible = true
        io?.disconnect()
        io = null
        draw()
      }
    }, { rootMargin: '300px' })
    io.observe(canvas.value)
  } else {
    visible = true
    draw()
  }
})

onBeforeUnmount(() => {
  io?.disconnect()
  clearTimeout(timer)
  token++
})

watch(() => [props.doc, props.brand, props.width], later, { deep: true })
</script>

<template>
  <canvas ref="canvas" class="mini" :class="{ drawn }" :style="{ width: `${width}px`, aspectRatio: ratio }" />
</template>

<style scoped>
.mini {
  display: block;
  max-width: 100%;
  background: #24231f;
  border-radius: 2px;
  transition: opacity 0.3s;
  opacity: 0.4;
}
.mini.drawn {
  opacity: 1;
}
</style>
