<script setup lang="ts">
// /kirim: where the "Kirim ke Studio" bookmark lands (/kirim#img=…&url=…&text=…). The photo, post text and
// link it sent are imported like a link. Opened without data, the page explains how to install the bookmark.
import { readKirimHash, textFromAlt, type KirimPayload } from '~~/shared/bookmarklet'

useHead({ title: 'Kirim ke Studio · Studio Post' })

const router = useRouter()
const { lastError, sourceHint, importFromPage } = useImporter()
const data = ref<KirimPayload | null>(null)
const state = ref<'idle' | 'ask' | 'busy' | 'failed'>('idle')
const failure = ref('')
const previewBroken = ref(false)

const text = computed(() => data.value?.text || textFromAlt(data.value?.alt))
const textLabel = computed(() => (data.value?.text ? 'Teks postingan' : 'Teks di foto, menurut Facebook'))
const from = computed(() => data.value?.author || data.value?.site || hostOf(data.value?.url) || 'halaman')

async function go() {
  const p = data.value
  if (!p) return
  state.value = 'busy'
  failure.value = ''
  if (await importFromPage(p)) return // the editor is open now
  failure.value = lastError.value || 'Impor gagal.'
  state.value = 'failed'
  // a picture pasted or dropped on this page next keeps the link and text the bookmark sent
  sourceHint.value = { url: p.url, text: text.value || undefined, author: p.author, site: p.site }
}

function take() {
  const p = readKirimHash(location.hash)
  if (!p) return
  // the data stays in the address bar (and history) only until it is read
  router.replace({ path: '/kirim' })
  data.value = p
  previewBroken.value = false
  // only a bookmark made by this studio imports straight away; anything else asks first
  if (p.key && p.key === kirimKey()) go()
  else state.value = 'ask'
}

function cancel() {
  data.value = null
  state.value = 'idle'
  sourceHint.value = null
}

onMounted(() => {
  take()
  window.addEventListener('hashchange', take)
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', take)
  sourceHint.value = null
})
</script>

<template>
  <div class="page kirim">
    <template v-if="data">
      <p class="slug slug-rule wire">
        <span v-if="state === 'busy'" class="live-dot" />
        Masuk dari {{ from }}
        <span v-if="data.url && hostOf(data.url) !== from.toLowerCase()" class="src mono">{{ hostOf(data.url) }}</span>
      </p>

      <div class="desk">
        <figure class="shot lighttable rise">
          <img v-if="!previewBroken" :src="data.imageUrl" alt="Foto yang dikirim" referrerpolicy="no-referrer" @error="previewBroken = true">
          <figcaption v-else class="mono">Pratinjau tidak bisa dimuat di sini.<br>Studio tetap mencoba mengunduhnya.</figcaption>
        </figure>

        <div class="side rise" style="animation-delay: 0.06s">
          <h1 class="display">
            <template v-if="state === 'busy'">Memasukkan<br>ke <mark>template…</mark></template>
            <template v-else-if="state === 'ask'">Impor foto<br>ini?</template>
            <template v-else-if="state === 'failed'">Fotonya belum<br>masuk.</template>
          </h1>

          <div v-if="state === 'busy'" class="status">
            <div class="busy-line" />
            <p class="mono">Mengunduh foto · memotong area foto · menulis judul &amp; caption</p>
          </div>

          <div v-else-if="state === 'ask'" class="status ask">
            <p>
              Kiriman ini tidak membawa kunci studio ini: dibuat dengan tombol lama, atau dibuka oleh situs lain.
              Impor hanya kalau kamu memang baru saja menekan tombol <b>Kirim ke Studio</b>.
            </p>
            <div class="row wrap">
              <button type="button" class="btn primary" @click="go">Impor foto ini <UiIcon name="arrow" :size="16" /></button>
              <button type="button" class="btn ghost" @click="cancel">Batal</button>
            </div>
            <p class="hint">Supaya berikutnya langsung masuk, pasang ulang tombolnya: seret <KirimBookmark /> ke bookmark bar (ganti yang lama).</p>
          </div>

          <div v-else-if="state === 'failed'" class="status failed">
            <p class="err"><UiIcon name="alert" :size="16" /> {{ failure }}</p>
            <div class="row wrap">
              <button type="button" class="btn primary" @click="go"><UiIcon name="refresh" :size="16" /> Coba lagi</button>
              <a v-if="data.url" :href="data.url" target="_blank" rel="noopener noreferrer" class="btn ghost">Buka postingan <UiIcon name="external" :size="15" /></a>
              <button type="button" class="btn ghost" @click="cancel">Batal</button>
            </div>
            <p class="hint">
              Cara lain: klik kanan fotonya di Facebook → <b>Salin gambar</b> → kembali ke tab ini → tekan <b>Ctrl+V</b>.
              Teks dan link dari tombol tetap dipakai.
            </p>
          </div>

          <div v-if="text" class="said">
            <p class="label">{{ textLabel }}</p>
            <blockquote>{{ text }}</blockquote>
          </div>
          <p v-else class="hint said">
            Tidak ada teks yang ikut. Judul ditulis dari isi foto; kalau mau, blok caption-nya dulu sebelum menekan tombol.
          </p>
        </div>
      </div>
    </template>

    <template v-else>
      <header class="intro rise">
        <p class="slug slug-rule">Kirim ke Studio · untuk postingan Facebook</p>
        <h1 class="display">Dari Facebook,<br><mark>satu klik.</mark></h1>
        <p class="page-sub">
          Facebook tidak memberikan fotonya ke studio, karena studio tidak login. Tombol ini berjalan di browser kamu
          sendiri yang sudah login: ia mengambil foto yang sedang tampil, caption, dan link postingannya, lalu
          membukanya di sini.
        </p>
      </header>
      <KirimGuide />
    </template>
  </div>
</template>

<style scoped>
.kirim {
  padding-top: 40px;
}
.intro h1 {
  font-size: clamp(42px, 5.6vw, 78px);
  margin: 22px 0 0;
}
.intro h1 mark {
  padding: 0 0.08em;
}
.intro .page-sub {
  margin: 22px 0 34px;
}

.wire {
  color: var(--paper-2);
}
.wire .live-dot {
  flex: none;
}
.src {
  color: var(--muted);
  letter-spacing: 0.06em;
  text-transform: none;
}
.desk {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 40px;
  margin-top: 26px;
  align-items: start;
}
.shot {
  margin: 0;
  display: grid;
  place-items: center;
  min-height: 320px;
  padding: 22px;
  border: 1px solid var(--line);
  border-radius: 4px;
}
.shot img {
  display: block;
  max-width: 100%;
  max-height: 64vh;
  object-fit: contain;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
}
.shot figcaption {
  color: var(--muted);
  font-size: 12px;
  text-align: center;
  line-height: 1.7;
}
.side h1 {
  font-size: clamp(36px, 4.2vw, 60px);
  margin: 4px 0 0;
}
.side h1 mark {
  padding: 0 0.06em;
}
.status {
  margin-top: 26px;
}
.status .busy-line {
  max-width: 420px;
}
.status > p {
  margin: 12px 0 0;
}
.status .mono {
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}
.status .row {
  margin-top: 16px;
}
.status .hint {
  margin-top: 14px;
  max-width: 56ch;
}
.ask > p:first-child {
  color: var(--paper-2);
  max-width: 56ch;
}
.err {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px;
  border-left: 4px solid var(--red);
  background: rgba(255, 77, 46, 0.08);
  color: #ffd9d0;
  font-size: 14px;
  line-height: 1.5;
  max-width: 62ch;
}
.err :deep(svg) {
  flex: none;
  margin-top: 2px;
  color: var(--red);
}
.said {
  margin-top: 30px;
}
.said blockquote {
  margin: 0;
  padding: 2px 0 2px 16px;
  border-left: 2px solid var(--hl);
  color: var(--paper);
  font-size: 15px;
  line-height: 1.55;
  white-space: pre-line;
  max-width: 62ch;
  display: -webkit-box;
  -webkit-line-clamp: 9;
  line-clamp: 9;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
@media (max-width: 980px) {
  .desk {
    grid-template-columns: 1fr;
  }
}
</style>
