<script setup lang="ts">
// Video TikTok: each post becomes two videos. The fact video (paper collage, for reach, never with the cart) and
// the cart video (the creator's own footage of the real product, filmed from a script, with fact cards on top).
// Sky events ("momen") come ready-made, with a night sky the studio draws itself. Animated videos (made by the
// secret-animation pipeline) come from a post's third tab, or with no post at all from "Video animasi baru", where
// the creator uploads their own voice-over. Motion videos (the creator's own video with UI motion graphics on the
// beat of a song) come from a post's fourth tab, or from "Video motion baru".
import { ANIM_STAGE_TEXT, animPage } from '~~/shared/animasi'
import type { AnimFile, AnimList, AnimView } from '~~/shared/animasi'
import type { VideoList } from '~~/shared/api'
import { MOTION_STAGE_TEXT, MOTION_STYLES, motionPage } from '~~/shared/motion'
import type { MotionList, MotionView } from '~~/shared/motion'

const { brand, load } = useBrand()
const toast = useToasts()
const data = ref<VideoList | null>(null)
const anims = ref<AnimView[]>([])
const motions = ref<MotionView[]>([])
const q = ref('')

onMounted(async () => {
  $fetch<AnimList>('/api/animasi').then((r) => {
    anims.value = r.items
  }).catch(() => undefined)
  $fetch<MotionList>('/api/motion').then((r) => {
    motions.value = r.items
  }).catch(() => undefined)
  try {
    await load()
    data.value = await $fetch<VideoList>('/api/video')
  } catch (err) {
    data.value = { posts: [], videos: {}, moments: [], tools: { ffmpeg: false } }
    toast.err(apiError(err))
  }
})

const shown = computed(() => {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean)
  return (data.value?.posts ?? []).filter(p => words.every(w => `${plainHeadline(p)} ${p.caption}`.toLowerCase().includes(w)))
})
const withVideo = computed(() => Object.values(data.value?.videos ?? {}).filter(v => v.renders + v.cartRenders > 0).length)
const dateText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })

// each finished video shows its cover (hasil-render/<id>/<name>.cover.jpg); while it renders, the newest finished
// frame; before that, nothing but an icon. ?v= follows the folder's last change, so a new cover is not cached away.
function thumb(api: 'animasi' | 'motion', v: { id: string; files: AnimFile[]; updated: string | null; progress: { preview: number | null } | null }): string | null {
  const cover = v.files.find(f => f.role === 'cover')
  if (cover) return `/api/${api}/${v.id}/file/${encodeURIComponent(cover.name)}?v=${encodeURIComponent(v.updated ?? '')}`
  if (v.progress?.preview) return `/api/${api}/${v.id}/proses?t=${v.progress.preview}`
  return null
}
const animThumb = (a: AnimView) => thumb('animasi', a)
const motionThumb = (m: MotionView) => thumb('motion', m)
const motionLook = (m: MotionView) => (m.options.style === 'ui' ? `${m.options.states.length} state` : (MOTION_STYLES.find(s => s.id === m.options.style)?.label ?? m.options.style))
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="slug">Video TikTok</p>
        <h1 class="display page-title">Satu fakta, <span class="mark">tiga video</span></h1>
        <p class="page-sub">
          Video fakta untuk menambah pengikut, tanpa keranjang. Video keranjang kamu rekam sendiri dengan produk asli dari
          naskah yang ditulis studio, lalu studio menaruh kartu fakta di atasnya. Video animasi dibuat Claude Code dengan
          secret-animation, dari post atau dari VO-mu sendiri.
        </p>
      </div>
      <div class="head-act">
        <NuxtLink v-tip="'Upload VO-mu, lalu Claude Code membuat animasinya mengikuti suaramu'" to="/video/animasi" class="btn primary lg">
          <UiIcon name="mic" :size="18" /> Video animasi baru
        </NuxtLink>
        <p class="hint">Dari VO sendiri, tanpa post: cerita umum, iklan, atau fakta.</p>
        <NuxtLink v-tip="'Upload videomu, lalu Claude Code menyuntingnya dengan motion graphics: ilustrasi penuh layar, tulisan di belakangmu, transisi, dan subtitle'" to="/video/motion" class="btn lg">
          <UiIcon name="cursor" :size="18" /> Video motion baru
        </NuxtLink>
        <p class="hint">Videomu + motion graphics yang menjelaskan isinya.</p>
      </div>
    </header>

    <section class="concept">
      <article class="step rise">
        <span class="n mono">01 · video fakta</span>
        <h2>Kolase kertas, tanpa keranjang</h2>
        <p>Judul yang bikin penasaran, 2–3 fakta, lalu pertanyaan. Dibuat studio dari post. Videonya animasi, jadi tidak boleh diberi keranjang: dipakai untuk jangkauan dan pengikut.</p>
      </article>
      <article class="step rise" style="animation-delay: 0.06s">
        <span class="n mono">02 · video keranjang</span>
        <h2>Rekaman sendiri</h2>
        <p>Produk jadi <b>alat untuk melihat atau merasakan faktanya sendiri</b>. Studio menulis naskah rekam dan teleprompter. Kamu merekam dengan HP, dan studio menambahkan kartu fakta tanpa menutupi produk.</p>
      </article>
      <article class="step rise" style="animation-delay: 0.12s">
        <span class="n mono">03 · aman</span>
        <h2>Jujur dan sesuai aturan</h2>
        <p>Produk asli dan suaramu sendiri. Tidak ada klaim berlebihan, ada bagian jujur soal kekurangannya, dan topik bencana atau korban dibuat tanpa produk.</p>
      </article>
    </section>

    <aside class="rules panel">
      <UiIcon name="cart" :size="18" />
      <p>
        Kebijakan TikTok Shop Indonesia: <q>Kami melarang konten yang bersumber dari pengguna lain, platform lain, atau materi
        berhak cipta, serta konten yang tidak direkam secara langsung.</q> Keranjang kuning juga butuh akun afiliasi:
        umumnya 18 tahun ke atas, KTP, rekening atas nama sendiri, dan minimal 600 pengikut (cek lagi di aplikasi, aturannya
        bisa berubah). Sebelum itu, unggah video fakta untuk menambah pengikut.
      </p>
    </aside>

    <p v-if="data && !data.tools.ffmpeg" class="warn panel">
      <UiIcon name="alert" :size="16" /> ffmpeg belum ditemukan, jadi video belum bisa dirender (naskah dan pratinjau tetap jalan).
      Pasang dengan <code>winget install ffmpeg</code>, lalu jalankan ulang studio.
    </p>

    <template v-if="anims.length">
      <h2 class="slug slug-rule sec">Video animasi · {{ anims.length }}</h2>
      <div class="anims">
        <NuxtLink v-for="a in anims" :key="a.id" :to="animPage(a.postId)" class="anim">
          <span class="cover">
            <img v-if="animThumb(a)" :src="animThumb(a) ?? undefined" alt="" loading="lazy">
            <UiIcon v-else name="film" :size="18" />
          </span>
          <span class="abody">
            <span class="top"><b class="mono">{{ a.id }}</b><span class="t" :title="a.title">{{ a.title }}</span></span>
            <span class="bottom">
              <span class="chip" :class="{ diekspor: a.stage === 'siap' }">{{ ANIM_STAGE_TEXT[a.stage] }}</span>
              <small class="mono muted">{{ a.vo ? 'VO sendiri · ' : '' }}{{ timeAgo(a.createdAt) }}</small>
            </span>
          </span>
        </NuxtLink>
      </div>
    </template>

    <template v-if="motions.length">
      <h2 class="slug slug-rule sec">Video motion · {{ motions.length }}</h2>
      <div class="anims">
        <NuxtLink v-for="m in motions" :key="m.id" :to="motionPage(m.postId)" class="anim">
          <span class="cover">
            <img v-if="motionThumb(m)" :src="motionThumb(m) ?? undefined" alt="" loading="lazy">
            <UiIcon v-else name="cursor" :size="18" />
          </span>
          <span class="abody">
            <span class="top"><b class="mono">{{ m.id }}</b><span class="t" :title="m.title">{{ m.title }}</span></span>
            <span class="bottom">
              <span class="chip" :class="{ diekspor: m.stage === 'siap' }">{{ MOTION_STAGE_TEXT[m.stage] }}</span>
              <small class="mono muted">{{ motionLook(m) }} · {{ timeAgo(m.createdAt) }}</small>
            </span>
          </span>
        </NuxtLink>
      </div>
    </template>

    <template v-if="data?.moments.length">
      <h2 class="slug slug-rule sec">Momen fenomena alam · siap jadi video</h2>
      <div class="moments">
        <NuxtLink v-for="m in data.moments" :key="m.id" :to="`/video/${m.id}`" class="moment">
          <img :src="`/api/video/${m.id}/frame?scene=0&w=320`" alt="" loading="lazy">
          <div class="mbody">
            <p class="mono when">{{ m.when }} · sampai {{ dateText(m.until) }}</p>
            <h3>{{ m.title }}</h3>
            <p>{{ m.summary }}</p>
            <div class="row chips">
              <span class="chip">gambar langit buatan studio</span>
              <span v-if="data.videos[m.id]?.renders" class="chip diekspor">{{ data.videos[m.id]?.renders }} video</span>
            </div>
            <span class="go"><UiIcon name="film" :size="15" /> {{ data.videos[m.id] ? 'Buka video' : 'Buat video' }}</span>
          </div>
        </NuxtLink>
      </div>
    </template>

    <div class="bar">
      <h2 class="slug slug-rule grow">Dari post · {{ data?.posts.length ?? 0 }} post · {{ withVideo }} sudah jadi video</h2>
      <input v-model="q" class="field search" placeholder="Cari judul" aria-label="Cari post">
    </div>

    <p v-if="!data" class="muted mono">Memuat…</p>
    <p v-else-if="!data.posts.length" class="empty">Belum ada post. Impor foto dulu di Studio, lalu kembali ke sini.</p>
    <div v-else class="grid">
      <article v-for="p in shown" :key="p.id" class="card">
        <NuxtLink :to="`/video/${p.id}`" class="thumb" :aria-label="`Buat video: ${plainHeadline(p)}`">
          <MiniRender v-if="brand" :doc="p" :brand="brand" :width="200" lazy />
          <span class="go"><UiIcon name="film" :size="15" /> {{ data.videos[p.id] ? 'Buka video' : 'Jadikan video' }}</span>
        </NuxtLink>
        <div class="meta">
          <div class="row chips">
            <span v-if="data.videos[p.id]" class="chip" :class="{ ai: data.videos[p.id]?.mode === 'ai' }">naskah {{ data.videos[p.id]?.mode === 'ai' ? 'AI' : 'offline' }}</span>
            <span v-if="data.videos[p.id]?.renders" class="chip diekspor">{{ data.videos[p.id]?.renders }} fakta</span>
            <span v-if="data.videos[p.id]?.cartRenders" class="chip diekspor">{{ data.videos[p.id]?.cartRenders }} keranjang</span>
            <span v-if="data.videos[p.id]?.clips && !data.videos[p.id]?.cartRenders" class="chip">{{ data.videos[p.id]?.clips }} rekaman</span>
          </div>
          <NuxtLink :to="`/video/${p.id}`" class="title">{{ plainHeadline(p) || '(belum ada judul)' }}</NuxtLink>
          <p v-if="data.videos[p.id]?.product && (data.videos[p.id]?.chosen ?? -1) >= 0" class="prod mono">
            <UiIcon name="cart" :size="12" /> {{ data.videos[p.id]?.product }}
          </p>
          <p class="slug when">{{ timeAgo(p.createdAt) }} · {{ sourceLabel(p) }}</p>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.page-title .mark {
  padding: 0 0.08em;
}
.concept {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--line);
  border: 1px solid var(--line);
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 18px;
}
.step {
  background: var(--panel);
  padding: 20px 24px 24px;
  position: relative;
}
.step .n {
  font-size: 12px;
  color: var(--muted);
}
.step h2 {
  font: 600 21px/1.15 var(--ui);
  letter-spacing: -0.015em;
  margin: 8px 0 8px;
}
.step p {
  margin: 0;
  color: var(--paper-2);
  font-size: 14px;
}
.step b {
  font-weight: 500;
  color: var(--paper);
}
.rules,
.warn {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 16px 20px;
  margin: 0 0 20px;
  color: var(--paper-2);
  font-size: 14px;
}
.rules p {
  margin: 0;
}
.rules q {
  color: var(--paper);
}
.rules :deep(svg) {
  color: var(--paper-2);
  flex: none;
  margin-top: 2px;
}
.warn {
  border-color: rgba(255, 77, 46, 0.45);
  color: var(--paper);
  align-items: center;
}
.warn code {
  font: 12px var(--mono);
  background: var(--raise);
  padding: 1px 5px;
  border-radius: 2px;
}
.sec {
  margin: 32px 0 16px;
}
/* the page's one primary action, with what it is for under it */
.head-act {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.head-act .hint {
  margin: 0;
}
.anims {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 8px;
}
.anim {
  display: flex;
  gap: 14px;
  min-width: 0;
  padding: 10px 14px 10px 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--panel);
  color: var(--paper-2);
  text-decoration: none;
  transition: border-color 0.12s var(--ease), background-color 0.12s var(--ease);
}
.anim:hover {
  border-color: var(--line-2);
  background: var(--panel-2);
}
/* the video's cover, 9:16 like the video itself */
.anim .cover {
  flex: none;
  width: 72px;
  aspect-ratio: 9 / 16;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 3px;
  background: var(--bg-deep);
  color: var(--muted);
}
.anim .cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.anim .abody {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.anim b {
  font-weight: 500;
  color: var(--paper);
}
.anim .t {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--paper);
}
.anim .top,
.anim .bottom {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.anim .bottom {
  justify-content: space-between;
  flex-wrap: wrap;
  row-gap: 4px;
}
.anim small {
  font-size: 11px;
  white-space: nowrap;
}
.moments {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
  gap: 16px;
}
/* a plain raised card: the night sky is in its picture, not in a wash behind it */
.moment {
  display: flex;
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--panel);
  text-decoration: none;
  color: var(--paper);
  transition: background-color 0.15s var(--ease), border-color 0.15s var(--ease);
}
.moment:hover {
  background: var(--panel-2);
  border-color: #4a473f;
}
.moment img {
  width: 108px;
  aspect-ratio: 9 / 16;
  object-fit: cover;
  border-radius: 3px;
  flex: none;
  background: #111;
}
.mbody {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.mbody .when {
  margin: 0;
  font-size: 12px;
  color: var(--paper-2);
}
.mbody h3 {
  margin: 0;
  font: 600 22px/1.1 var(--ui);
  letter-spacing: -0.015em;
}
.mbody p {
  margin: 0;
  font-size: 14px;
  color: var(--paper-2);
}
.mbody .go {
  position: static;
  opacity: 1;
  transform: none;
  align-self: flex-start;
  margin-top: auto;
}
.bar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 32px 0 24px;
}
.search {
  width: 260px;
}
.empty {
  color: var(--paper-2);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 34px 26px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.thumb {
  display: block;
  position: relative;
  border-radius: 3px;
  outline-offset: 4px;
  transition: transform 0.25s var(--ease);
}
.thumb:hover {
  transform: translateY(-3px);
}
.thumb :deep(canvas) {
  width: 100% !important;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
}
.go {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 9px 5px;
  background: var(--hl);
  color: var(--hl-ink);
  font: 600 11px/1 var(--mono);
  letter-spacing: 0.04em;
  border-radius: 2px;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.18s, transform 0.18s var(--ease);
}
.thumb:hover .go,
.thumb:focus-visible .go {
  opacity: 1;
  transform: none;
}
.chips {
  gap: 6px;
  min-height: 20px;
  flex-wrap: wrap;
}
.title {
  display: block;
  margin-top: 6px;
  font-weight: 600;
  line-height: 1.3;
  text-decoration: none;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.title:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.prod {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--paper-2);
}
.when {
  margin: 6px 0 0;
}
@media (max-width: 900px) {
  .concept {
    grid-template-columns: 1fr;
  }
  .moments {
    grid-template-columns: 1fr;
  }
}
</style>
