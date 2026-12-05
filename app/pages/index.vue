<script setup lang="ts">
import type { RotationInfo } from '~~/shared/api'
import type { PostDoc } from '~~/shared/types'

const { brand, load } = useBrand()
const { status } = useStudioStatus()
const toast = useToasts()
const posts = ref<PostDoc[] | null>(null)
const rotation = ref<RotationInfo | null>(null)

onMounted(async () => {
  try {
    await load()
    const [p, r] = await Promise.all([$fetch<PostDoc[]>('/api/posts'), $fetch<RotationInfo>('/api/rotation')])
    posts.value = p
    rotation.value = r
  } catch (err) {
    posts.value = []
    toast.err(apiError(err))
  }
})

const queue = computed(() => (posts.value ?? []).filter(p => p.status === 'draft' || p.status === 'siap'))
const done = computed(() => (posts.value ?? []).filter(p => p.status === 'diekspor' || p.status === 'diunggah').slice(0, 6))
const nextUp = computed(() => (rotation.value?.preview ?? []).slice(0, 6))
</script>

<template>
  <div class="page home">
    <section class="hero">
      <div class="hero-copy rise">
        <p class="slug slug-rule">Studio post · {{ brand?.pageName ?? 'neotivee' }}</p>
        <h1 class="display">Tempel link.<br>Foto masuk <mark>template.</mark><br>Judul &amp; caption jadi.</h1>
        <p class="page-sub">
          Foto diambil dari postingan, panel teksnya dipotong, lalu dimasukkan ke template yang bergiliran.
          Judul dan caption ditulis ulang dengan kata-kata baru. Periksa, ekspor, upload.
        </p>
        <ImportBar hero class="hero-import" />
        <div class="kirim-strip">
          <span class="ks-tag mono">Facebook</span>
          <p>Link Facebook gagal? Seret <KirimBookmark /> ke bookmark bar, lalu klik di postingannya.</p>
          <NuxtLink to="/kirim" class="ks-more">Cara pakai <UiIcon name="arrow" :size="14" /></NuxtLink>
        </div>
      </div>

      <aside class="rot panel rise" style="animation-delay: 0.08s">
        <p class="slug slug-rule">Rotasi template</p>
        <p class="rot-sub">Post berikutnya akan memakai:</p>
        <ol v-if="nextUp.length" class="rot-list">
          <li v-for="(n, i) in nextUp" :key="i">
            <span class="mono idx">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="dot" :style="{ background: n.accent }" />
            <span class="nm">{{ templateName(n.templateId) }}</span>
          </li>
        </ol>
        <p v-else class="muted">Memuat…</p>
        <p class="hint">Tidak pernah sama dengan 2 post terakhir; warna, posisi logo, dan ukuran panel juga berganti.</p>
        <NuxtLink to="/template" class="btn sm">Atur template <UiIcon name="arrow" :size="14" /></NuxtLink>
      </aside>
    </section>

    <section v-if="posts && !posts.length" class="steps">
      <div v-for="(s, i) in [
        ['Ambil postingan', 'Di Facebook, klik bookmark Kirim ke Studio. Bisa juga tempel link berita, atau langsung gambarnya (Ctrl+V / seret file).'],
        ['Periksa', 'Foto sudah dipotong dan masuk template. Pilih judul, geser foto, ganti template atau warna kalau perlu.'],
        ['Ekspor & upload', 'PNG 1080×1350 tersimpan dan caption tersalin. Buka Facebook, upload, tempel caption.'],
      ]" :key="i" class="step rise" :style="{ animationDelay: `${0.12 + i * 0.06}s` }">
        <span class="num mono">0{{ i + 1 }}</span>
        <h3>{{ s[0] }}</h3>
        <p>{{ s[1] }}</p>
      </div>
    </section>

    <section v-if="queue.length" class="block">
      <div class="block-head">
        <h2 class="slug slug-rule grow">Antrean · belum diekspor <span class="count">{{ queue.length }}</span></h2>
        <NuxtLink to="/riwayat" class="btn ghost sm">Semua post <UiIcon name="arrow" :size="14" /></NuxtLink>
      </div>
      <div class="grid">
        <PostCard v-for="p in queue.slice(0, 15)" :key="p.id" :post="p" :brand="brand!" />
      </div>
    </section>

    <section v-if="done.length" class="block">
      <div class="block-head">
        <h2 class="slug slug-rule grow">Terakhir diekspor</h2>
      </div>
      <div class="grid small">
        <PostCard v-for="p in done" :key="p.id" :post="p" :brand="brand!" :width="160" />
      </div>
    </section>

    <p v-if="status" class="foot mono">
      {{ status.counts.total }} post · {{ status.counts.exported }} diekspor · {{ status.counts.uploaded }} diunggah ·
      AI {{ status.ai.credentials ? (status.ai.enabled ? `aktif · ${status.ai.label}` : 'mati') : 'belum terhubung' }}
    </p>
  </div>
</template>

<style scoped>
.home {
  padding-top: 46px;
}
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 48px;
  align-items: start;
}
.hero h1 {
  font-size: clamp(44px, 6.2vw, 86px);
  margin: 22px 0 0;
}
.hero h1 mark {
  padding: 0 0.08em;
}
.hero .page-sub {
  margin-top: 22px;
}
.hero-import {
  margin-top: 30px;
  max-width: 880px;
}
.kirim-strip {
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 880px;
  margin-top: 14px;
  padding: 10px 14px;
  border: 1px dashed var(--line-2);
  border-radius: 3px;
  font-size: 13.5px;
  color: var(--paper-2);
}
.kirim-strip p {
  flex: 1;
  margin: 0;
  line-height: 1.9;
}
.ks-tag {
  flex: none;
  padding: 3px 6px 2px;
  border: 1px solid var(--line-2);
  border-radius: 2px;
  font-size: 10px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--muted);
}
.ks-more {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--paper);
  font-weight: 650;
  text-decoration: none;
  white-space: nowrap;
}
.ks-more:hover {
  color: var(--hl);
}
.rot {
  padding: 18px 18px 18px;
  margin-top: 8px;
}
.rot-sub {
  margin: 14px 0 8px;
  font-size: 13px;
  color: var(--paper-2);
}
.rot-list {
  list-style: none;
  margin: 0 0 14px;
  padding: 0;
}
.rot-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
  font-weight: 560;
}
.rot-list li:first-child .nm {
  color: var(--hl);
}
.idx {
  font-size: 10px;
  color: var(--muted);
}
.rot .hint {
  margin: 0 0 14px;
}
.steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1px;
  margin-top: 64px;
  background: var(--line);
  border: 1px solid var(--line);
}
.step {
  background: var(--bg);
  padding: 22px 22px 26px;
}
.step .num {
  font-size: 11px;
  color: var(--hl);
}
.step h3 {
  margin: 14px 0 8px;
  font-size: 22px;
  font-weight: 760;
  letter-spacing: -0.02em;
}
.step p {
  margin: 0;
  color: var(--paper-2);
  font-size: 14px;
}
.block {
  margin-top: 64px;
}
.block-head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 22px;
}
.block-head h2 {
  margin: 0;
}
.count {
  display: inline-block;
  margin-left: 8px;
  padding: 2px 6px;
  background: var(--hl);
  color: var(--hl-ink);
  border-radius: 2px;
  letter-spacing: 0.04em;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 34px 26px;
}
.grid.small {
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
}
.foot {
  margin-top: 70px;
  font-size: 10.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
@media (max-width: 1050px) {
  .hero {
    grid-template-columns: 1fr;
  }
  .ks-tag {
    display: none;
  }
  .rot {
    max-width: 420px;
  }
}
</style>
