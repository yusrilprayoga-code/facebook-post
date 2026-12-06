<script setup lang="ts">
// The cart video's player. Paused or scrubbed: the exact frame from the server (as the render will be). Playing: the
// clips' light copies segment after segment, at each segment's speed and volume, with the cards, the subtitles and
// the music in step; close to the render, not identical (the render draws the paper cards).
import { segmentAt, segmentStarts } from '~~/shared/video/timeline'
import type { Caption, CartMusic, CartTracks, OverlayCard, Segment } from '~~/shared/video/types'

const props = defineProps<{
  videoId: string
  segs: Segment[]
  cards: OverlayCard[]
  captions: Caption[]
  music: CartMusic | null
  total: number
  frame: string // the server frame for the paused moment
  zones: boolean
  tracks?: CartTracks // lanes switched off: the clips' sound, the music, the cards
}>()
const t = defineModel<number>('t', { required: true })
const playing = defineModel<boolean>('playing', { required: true })

const vid = ref<HTMLVideoElement | null>(null)
const aud = ref<HTMLAudioElement | null>(null)
const buffering = ref(false)
const flipped = ref(false) // the segment playing is mirrored
const starts = computed(() => segmentStarts(props.segs))

let raf = 0
let cur: { index: number; seg: Segment; start: number } | null = null
let lastT = -1 // the moment this player reported last: anything else is the creator scrubbing

const mediaUrl = (clip: string) => `/api/video/${encodeURIComponent(props.videoId)}/clip/${encodeURIComponent(clip)}/media`

function setSegment(index: number, local: number, seek: boolean) {
  const v = vid.value
  const seg = props.segs[index]
  if (!v || !seg) return
  const src = mediaUrl(seg.clip)
  if (v.dataset.src !== src) {
    v.dataset.src = src
    v.src = src
    seek = true
  }
  if (seek) v.currentTime = local
  v.playbackRate = seg.speed
  v.volume = Math.min(1, seg.volume)
  v.muted = seg.volume === 0 || !!props.tracks?.videoMuted
  flipped.value = seg.flip === true
  cur = { index, seg, start: starts.value[index] ?? 0 }
}

async function play() {
  if (!props.segs.length) {
    playing.value = false
    return
  }
  let t0 = t.value
  if (t0 >= props.total - 0.05) t0 = 0
  const at = segmentAt(props.segs, t0)
  if (!at) return
  setSegment(at.index, at.local, true)
  lastT = t0
  t.value = t0
  try {
    await vid.value?.play()
  } catch {
    // the copy is still being made (first play after an upload): it starts when loaded
  }
  const a = aud.value
  if (a && props.music) {
    a.currentTime = t0 % Math.max(0.1, props.music.seconds)
    a.volume = Math.min(1, props.music.volume)
    a.muted = !!props.tracks?.musicMuted
    a.play().catch(() => undefined)
  }
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(tick)
}

function pause() {
  cancelAnimationFrame(raf)
  vid.value?.pause()
  aud.value?.pause()
}

function tick() {
  const v = vid.value
  if (!playing.value || !cur || !v) return
  const s = cur.seg
  const now = Math.min(props.total, Math.max(0, cur.start + (v.currentTime - s.from) / s.speed))
  lastT = now
  t.value = now
  if (v.currentTime >= s.to - 0.04 || v.ended) {
    const next = cur.index + 1
    const n = props.segs[next]
    if (!n) {
      playing.value = false
      lastT = props.total
      t.value = props.total
      return
    }
    // straight on in the same clip: no seek, no stutter
    const straight = n.clip === s.clip && Math.abs(n.from - s.to) < 0.06
    setSegment(next, n.from, !straight)
    if (v.paused) v.play().catch(() => undefined)
  }
  raf = requestAnimationFrame(tick)
}

watch(playing, on => (on ? play() : pause()))
// scrubbing while playing jumps there
watch(t, (v) => {
  if (playing.value && Math.abs(v - lastT) > 0.25) play()
})
// the timeline changed under a playing video: start again from here
watch(() => props.segs, () => {
  if (playing.value) play()
}, { deep: true })
onBeforeUnmount(pause)

// lanes switched while playing: the sound follows at once
watch(() => props.tracks, (tr) => {
  if (vid.value && cur) vid.value.muted = cur.seg.volume === 0 || !!tr?.videoMuted
  if (aud.value) aud.value.muted = !!tr?.musicMuted
}, { deep: true })

const activeCards = computed(() => (props.tracks?.textHidden ? [] : props.cards.filter(c => t.value >= c.start && t.value <= c.start + c.seconds)))
const activeCaption = computed(() => props.captions.find(c => t.value >= c.start && t.value < c.end) ?? null)
/** "*marked*" words of a card, for the highlight. */
const pieces = (text: string) => text.split(/(\*[^*]+\*)/).filter(Boolean).map(p => ({ hl: p.startsWith('*') && p.endsWith('*'), text: p.replace(/\*/g, '') }))
</script>

<template>
  <div class="cp" :class="{ playing }">
    <video ref="vid" class="shot vid" :class="{ flip: flipped }" playsinline preload="auto" @waiting="buffering = true" @playing="buffering = false" @canplay="buffering = false" />
    <img v-show="!playing" :src="frame" class="shot" alt="Pratinjau video keranjang">
    <div v-if="playing" class="ovl" aria-hidden="true">
      <div v-for="(c, i) in activeCards" :key="i" class="card" :class="c.place">
        <span v-for="(p, k) in pieces(c.text)" :key="k" :class="{ hl: p.hl }">{{ p.text }}</span>
      </div>
      <p v-if="activeCaption" class="sub">{{ activeCaption.text }}</p>
    </div>
    <div v-if="zones" class="zones" aria-hidden="true">
      <span class="z-top" />
      <span class="z-right" />
      <span class="z-bottom">caption &amp; link produk</span>
    </div>
    <audio v-if="music" ref="aud" :src="`/api/video/${encodeURIComponent(videoId)}/music?m=${music.id}`" preload="auto" loop />
    <span v-if="playing && buffering" class="buf mono">menyiapkan rekaman…</span>
  </div>
</template>

<style scoped>
.cp {
  position: relative;
  height: 100%;
  aspect-ratio: 9 / 16;
  max-width: 100%;
  margin: 0 auto;
  background: #0b0b0a;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.05);
}
.shot {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.vid {
  opacity: 0;
}
.vid.flip {
  transform: scaleX(-1);
}
.playing .vid {
  opacity: 1;
}
.ovl {
  position: absolute;
  inset: 0;
  pointer-events: none;
  container-type: inline-size;
}
.card {
  position: absolute;
  left: 9%;
  right: 9%;
  padding: 2.4cqw 3.2cqw;
  background: #fffdf5;
  color: #141414;
  font: 800 5cqw/1.2 'Montserrat', var(--ui);
  border-radius: 1cqw;
  box-shadow: 0 1.2cqw 3cqw rgba(0, 0, 0, 0.35);
  transform: rotate(-1.2deg);
}
.card.atas {
  top: 9%;
}
.card.bawah {
  top: 66%;
}
.card .hl {
  background: #ffd400;
  padding: 0 0.6cqw;
}
.sub {
  position: absolute;
  left: 6%;
  right: 6%;
  top: 60%;
  margin: 0;
  text-align: center;
  color: #fff;
  font: 900 5.6cqw/1.15 'Montserrat', var(--ui);
  -webkit-text-stroke: 0.9cqw rgba(12, 10, 8, 0.92);
  paint-order: stroke fill;
}
.buf {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 6px 10px;
  font-size: 11px;
  color: var(--paper);
  background: rgba(10, 10, 9, 0.8);
  border-radius: 3px;
}
</style>
