<script setup lang="ts">
// Brand settings: page identity (name, address, logo), palette, default font, caption habits, source credit,
// the optional AI writer, and where files are kept.
import { AI_MODELS, AI_PROVIDERS, AUTO_ORDER, providerLabel } from '~~/shared/ai'
import { normalizeTag } from '~~/shared/brand'
import { LANGS } from '~~/shared/copy/lang'
import { FONT_FAMILIES } from '~~/shared/fonts'
import type { RenderDoc } from '~~/shared/render/draw'
import { EXPORT_SIZES } from '~~/shared/render/export'
import type { AiProvider, Brand, PostDoc } from '~~/shared/types'

const { brand, load, save } = useBrand()
const { status, refresh } = useStudioStatus()
const toast = useToasts()
const confirm = useConfirmDialog()

const form = ref<Brand | null>(null)
const tagText = ref('')
const ctaText = ref('')
const saving = ref(false)
const uploading = ref(false)
const sample = ref<PostDoc | null>(null)
const logoInput = ref<HTMLInputElement | null>(null)

function fill(b: Brand) {
  form.value = JSON.parse(JSON.stringify(b)) as Brand
  tagText.value = b.hashtags.join(' ')
  ctaText.value = b.ctas.join('\n')
}

// ---------- AI service ----------

/** The service the form's choice comes down to: the chosen one, or on "auto" the first one with a key. */
const aiShown = computed<AiProvider | null>(() => {
  const f = form.value
  if (!f) return null
  if (f.aiProvider !== 'auto') return f.aiProvider
  return AUTO_ORDER.find(p => status.value?.ai.ready[p]) ?? null
})
const aiShownReady = computed(() => !!aiShown.value && !!status.value?.ai.ready[aiShown.value])
/** Which setup steps to show: the chosen service without a key, or all of them on "auto" when none has one. */
const aiSetup = computed<AiProvider | 'auto' | null>(() => {
  const f = form.value
  if (!f || !status.value) return null
  if (f.aiProvider === 'auto') return aiShown.value ? null : 'auto'
  return status.value.ai.ready[f.aiProvider] ? null : f.aiProvider
})

const aiModelOptions = computed(() => {
  const p = aiShown.value
  if (!p) return []
  const def = status.value?.ai.defaults[p] ?? ''
  const opts = [{ value: '', label: `Bawaan: ${AI_MODELS[p].find(m => m.id === def)?.label ?? def}` }]
  for (const m of AI_MODELS[p]) if (m.id !== def) opts.push({ value: m.id, label: m.note ? `${m.label} (${m.note})` : m.label })
  const cur = form.value?.aiModels[p]
  if (cur && cur !== def && !AI_MODELS[p].some(m => m.id === cur)) opts.push({ value: cur, label: cur })
  return opts
})

/** The model picked for the shown service; "" = the default. Choosing the default removes the entry. */
const aiModel = computed({
  get: () => {
    const p = aiShown.value
    const v = p ? form.value?.aiModels[p] ?? '' : ''
    return p && v === status.value?.ai.defaults[p] ? '' : v
  },
  set: (v: string) => {
    const f = form.value
    const p = aiShown.value
    if (!f || !p) return
    const next = { ...f.aiModels }
    if (v) next[p] = v
    else delete next[p]
    f.aiModels = next
  },
})

onMounted(async () => {
  try {
    fill(await load(true))
    refresh()
    const posts = await $fetch<PostDoc[]>('/api/posts')
    sample.value = posts.find(p => p.photo) ?? null
  } catch (err) {
    toast.err(apiError(err))
  }
})

const draft = computed<Brand | null>(() => {
  const f = form.value
  if (!f) return null
  return {
    ...f,
    hashtags: [...new Set(tagText.value.split(/[\s,]+/).map(normalizeTag).filter(Boolean))],
    ctas: ctaText.value.split('\n').map(s => s.trim()).filter(Boolean),
  }
})

const dirty = computed(() => !!draft.value && !!brand.value && JSON.stringify(draft.value) !== JSON.stringify(brand.value))

const previews = computed<RenderDoc[]>(() => {
  const d = draft.value
  if (!d) return []
  const base = {
    headline: sample.value?.headline || 'Contoh Judul dengan *Kata Disorot* di Template neotivee',
    label: sample.value?.label || 'INFO',
    credit: d.credit.enabled ? `${d.credit.prefix} Nama Sumber`.trim() : '',
    text: { font: d.font, weight: 900, scale: 1, uppercase: null },
    photo: sample.value?.photo ?? null,
  }
  return [
    { ...base, templateId: 'klasik', knobs: { accent: d.palette[0] ?? '#FFC800', logo: 'tr', side: 'left', panel: 0.5, tone: 'light', strip: true, highlight: true } },
    { ...base, templateId: 'malam', knobs: { accent: d.palette[1] ?? d.palette[0] ?? '#FF3B30', logo: 'tl', side: 'left', panel: 0.4, tone: 'dark', strip: false, highlight: true } },
  ]
})

async function submit() {
  const d = draft.value
  if (!d || saving.value) return
  saving.value = true
  try {
    fill(await save(d))
    toast.ok('Pengaturan tersimpan.')
    refresh()
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    saving.value = false
  }
}

function setColor(i: number, c: string) {
  if (form.value) form.value.palette[i] = c.toUpperCase()
}
function addColor() {
  if (form.value && form.value.palette.length < 8) form.value.palette.push('#FFFFFF')
}
function removeColor(i: number) {
  if (form.value && form.value.palette.length > 1) form.value.palette.splice(i, 1)
}

async function uploadLogo(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  uploading.value = true
  try {
    const fd = new FormData()
    fd.append('file', f, f.name)
    const saved = await $fetch<Brand>('/api/brand/logo', { method: 'POST', body: fd })
    brand.value = saved
    if (form.value) form.value.logo = { ...saved.logo }
    toast.ok('Logo gambar dipakai.')
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    uploading.value = false
  }
}

async function removeLogo() {
  try {
    const saved = await $fetch<Brand>('/api/brand/logo', { method: 'DELETE' })
    brand.value = saved
    if (form.value) form.value.logo = { ...saved.logo }
    toast.info('Kembali ke logo teks.')
  } catch (err) {
    toast.err(apiError(err))
  }
}

async function openOutput() {
  await $fetch('/api/open-output', { method: 'POST', body: {} }).catch(err => toast.err(apiError(err)))
}

onBeforeRouteLeave(() => (dirty.value ? confirm('Ada perubahan yang belum disimpan. Tinggalkan halaman?', { confirmText: 'Tinggalkan halaman' }) : true))
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="slug">Pengaturan</p>
        <h1 class="display page-title">Identitas halaman</h1>
        <p class="page-sub">Nama, alamat, logo, dan warna yang dipakai semua template. Perubahan langsung terlihat di pratinjau.</p>
      </div>
      <button class="btn primary lg" :disabled="!dirty || saving" @click="submit">
        <UiIcon :name="saving ? 'refresh' : 'check'" :size="17" :class="{ spin: saving }" /> {{ dirty ? 'Simpan' : 'Tersimpan' }}
      </button>
    </header>

    <div v-if="form && draft" class="layout">
      <div class="forms">
        <section class="sec">
          <h2 class="slug slug-rule">01 · Halaman</h2>
          <div class="two">
            <div>
              <label class="label" for="pn">Nama halaman</label>
              <input id="pn" v-model="form.pageName" class="field">
            </div>
            <div>
              <label class="label" for="pu">Alamat (tampil tegak di template)</label>
              <input id="pu" v-model="form.pageUrl" class="field mono">
            </div>
          </div>
          <div class="logo-row">
            <div class="grow">
              <label class="label" for="lt">Logo teks</label>
              <input id="lt" v-model="form.logo.text" class="field" :disabled="form.logo.mode === 'image'">
              <p class="hint">Huruf putih di kotak hitam, seperti tanda neotivee. Atau pakai gambar (PNG transparan paling bagus).</p>
            </div>
            <div class="logo-img">
              <img v-if="form.logo.mode === 'image' && form.logo.mediaId" :src="mediaUrl(form.logo.mediaId)" alt="Logo">
              <div class="row">
                <button class="btn sm" :disabled="uploading" @click="logoInput?.click()"><UiIcon name="upload" :size="14" /> {{ form.logo.mode === 'image' ? 'Ganti' : 'Logo gambar' }}</button>
                <button v-if="form.logo.mode === 'image'" class="btn sm ghost" @click="removeLogo">Pakai teks</button>
              </div>
              <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="uploadLogo">
            </div>
          </div>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">02 · Warna aksen</h2>
          <p class="hint">Rotasi memilih salah satu warna ini untuk tiap post (kata yang disorot, garis, label).</p>
          <div class="palette">
            <div v-for="(c, i) in form.palette" :key="i" class="pc">
              <label class="swatch" :style="{ background: c }">
                <input type="color" :value="c" @input="setColor(i, ($event.target as HTMLInputElement).value)">
              </label>
              <span class="mono">{{ c }}</span>
              <button class="x" :disabled="form.palette.length <= 1" title="Hapus warna" @click="removeColor(i)"><UiIcon name="x" :size="12" /></button>
            </div>
            <button v-if="form.palette.length < 8" class="btn sm add" @click="addColor"><UiIcon name="plus" :size="14" /> Warna</button>
          </div>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">03 · Huruf judul</h2>
          <div class="fonts">
            <button v-for="f in FONT_FAMILIES" :key="f.family" class="font-tile" :class="{ on: form.font === f.family }" :style="{ fontFamily: `'${f.family}'` }" @click="form.font = f.family">
              <span class="big" :style="{ fontWeight: f.family === 'Montserrat' || f.family === 'Poppins' ? 900 : 400 }">Judul Viral</span>
              <span class="mono">{{ f.label }}{{ f.note ? ` · ${f.note}` : '' }}</span>
            </button>
          </div>
          <p class="hint">Untuk post baru. Ketebalan bawaan paling tebal (Montserrat 900 = "Montserrat Bold" di Canva); bisa diubah per post.</p>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">04 · Caption</h2>
          <div>
            <p class="label">Bahasa judul &amp; caption post baru</p>
            <div class="seg">
              <button v-for="l in LANGS" :key="l.id" type="button" :class="{ on: form.copyLang === l.id }" @click="form.copyLang = l.id">{{ l.label }}</button>
            </div>
            <p class="hint">
              AI selalu menulis dua versi: bahasa Indonesia santai (tidak baku) dan bahasa Inggris. Di editor, pindah dengan tombol
              ID / EN di bagian Judul. Tanpa AI, judul mengikuti bahasa sumbernya.
            </p>
            <label class="switch" style="margin-top: 12px"><input v-model="form.autoTranslate" type="checkbox"> Terjemahkan otomatis deskripsi berbahasa lain</label>
            <p class="hint">Deskripsi foto yang dikirim lewat Kirim ke Studio, link, atau upload dengan teks, kalau bahasanya lain (Inggris, Jepang, Mandarin, …), langsung diterjemahkan ke bahasa di atas, bukan ditulis ulang. Butuh AI. Teks aslinya tetap ada di bagian Terjemahkan.</p>
          </div>
          <div>
            <label class="label" for="ht">Hashtag yang selalu ikut</label>
            <input id="ht" v-model="tagText" class="field mono" placeholder="#neotivee">
          </div>
          <div>
            <label class="label" for="ct">Ajakan sendiri (satu per baris, dicampur dengan bawaan)</label>
            <textarea id="ct" v-model="ctaText" class="area" rows="3" placeholder="Follow neotivee biar nggak ketinggalan info unik lainnya!" />
          </div>
          <label class="switch"><input v-model="form.emoji" type="checkbox"> Pakai emoji di caption</label>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">05 · Kredit sumber</h2>
          <label class="switch"><input v-model="form.credit.enabled" type="checkbox"> Tulis kredit sumber di gambar post baru</label>
          <div v-if="form.credit.enabled" class="credit">
            <label class="label" for="cp">Awalan</label>
            <input id="cp" v-model="form.credit.prefix" class="field" placeholder="Foto:">
            <p class="hint">Contoh hasil: "{{ form.credit.prefix }} NamaHalamanSumber". Bisa diubah atau dikosongkan per post.</p>
          </div>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">06 · Penulis AI (opsional)</h2>
          <div class="ai panel">
            <div class="row">
              <span class="chip" :class="{ ai: status?.ai.credentials }">{{ status?.ai.credentials ? `Terhubung · ${status.ai.label}` : 'Belum terhubung' }}</span>
              <span v-if="status?.ai.credentials" class="mono small">{{ status.ai.model }}</span>
            </div>
            <label class="switch">
              <input type="checkbox" :checked="form.ai === 'auto'" @change="form.ai = ($event.target as HTMLInputElement).checked ? 'auto' : 'off'">
              Tulis judul &amp; caption dengan AI saat impor
            </label>

            <div>
              <p class="label">Layanan</p>
              <div class="seg prov">
                <button type="button" :class="{ on: form.aiProvider === 'auto' }" @click="form.aiProvider = 'auto'">Otomatis</button>
                <button v-for="p in AI_PROVIDERS" :key="p.id" type="button" :class="{ on: form.aiProvider === p.id }" :title="`${p.label} (${p.by})`" @click="form.aiProvider = p.id">
                  <span class="key-dot" :class="{ ok: status?.ai.ready[p.id] }" />{{ p.label }}
                </button>
              </div>
              <p class="hint">Titik hijau = kuncinya sudah ada. Otomatis memakai yang pertama terhubung: Claude, lalu Gemini, lalu NVIDIA.</p>
            </div>

            <div v-if="aiShown && aiShownReady">
              <label class="label" for="ai-model">Model {{ providerLabel(aiShown) }}</label>
              <select id="ai-model" v-model="aiModel" class="field">
                <option v-for="o in aiModelOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
            </div>

            <p class="hint">
              Tanpa AI pun studio sudah menulis judul dan caption sendiri (kamus sinonim bahasa Indonesia).
              Dengan AI, model membaca gambar dan teksnya lalu menulis ulang dengan kata-kata sendiri.
            </p>

            <div v-if="aiSetup" class="setup">
              <p class="label">Cara menghubungkan {{ aiSetup === 'auto' ? 'salah satu layanan' : providerLabel(aiSetup) }}</p>
              <template v-if="aiSetup === 'gemini' || aiSetup === 'auto'">
                <pre class="mono">GEMINI_API_KEY=kunci-dari-google      # di file .env</pre>
                <p class="hint">
                  Gemini: buat kunci di aistudio.google.com/apikey. Ada tier gratis, tapi di tier gratis Google memakai isi yang
                  dikirim untuk meningkatkan produknya, jadi jangan kirim data pribadi.
                </p>
              </template>
              <template v-if="aiSetup === 'nvidia' || aiSetup === 'auto'">
                <pre class="mono">NVIDIA_API_KEY=kunci-dari-nvidia      # di file .env</pre>
                <p class="hint">NVIDIA: buka salah satu model di build.nvidia.com lalu klik "Get API Key".</p>
              </template>
              <template v-if="aiSetup === 'claude' || aiSetup === 'auto'">
                <pre class="mono">ant auth login     # atau isi ANTHROPIC_API_KEY di file .env</pre>
                <p class="hint">
                  Claude: <code>ant</code> untuk Windows ada di github.com/anthropics/anthropic-cli/releases (versi WSL tidak terbaca
                  oleh studio). Berbayar per pemakaian lewat akun Claude Console.
                </p>
              </template>
              <p class="hint">
                File <code>.env</code> ada di folder proyek (salin dari <code>.env.example</code>). Setelah mengisinya, jalankan ulang
                <code>npm run dev</code>.
              </p>
            </div>
          </div>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">07 · Folder</h2>
          <dl class="paths mono">
            <dt>Data (foto impor, post)</dt>
            <dd>{{ status?.paths.data }}</dd>
            <dt>Hasil ekspor</dt>
            <dd>{{ status?.paths.output }}</dd>
          </dl>
          <button class="btn sm" @click="openOutput"><UiIcon name="folder" :size="14" /> Buka folder hasil</button>
        </section>

        <section class="sec">
          <h2 class="slug slug-rule">08 · Ukuran ekspor</h2>
          <div>
            <p class="label">File yang dibuat saat ekspor</p>
            <div class="seg">
              <button v-for="s in EXPORT_SIZES" :key="s.id" type="button" :class="{ on: form.exportSize === s.id }" @click="form.exportSize = s.id">{{ s.label }}</button>
            </div>
            <p class="hint">
              HD 1080×1350 adalah ukuran feed Facebook. 4K 3072×3840 digambar ulang di ukuran itu: huruf dan bentuk tajam, dan foto
              diambil dari file aslinya, jadi detailnya sebanyak foto sumbernya (foto kecil tidak bisa jadi lebih detail). File 4K
              bernama <code>…-4k.png</code>, sekitar 5–30 MB. Berlaku juga untuk ZIP dan simpan semua di Batch.
            </p>
          </div>
        </section>
      </div>

      <aside class="prev">
        <p class="slug">Pratinjau</p>
        <div class="prev-grid">
          <MiniRender v-for="d in previews" :key="d.templateId" :doc="d" :brand="draft" :width="230" />
        </div>
        <p class="hint">{{ sample ? 'Memakai foto post terakhir.' : 'Impor satu post untuk melihat dengan foto.' }}</p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 48px;
  align-items: start;
}
/* the settings fill the width: sections side by side on a wide window, one under another on a narrow one */
.forms {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 560px), 1fr));
  gap: 48px 56px;
  align-items: start;
}
.sec {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sec h2 {
  margin: 0 0 4px;
}
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.logo-row {
  display: flex;
  gap: 20px;
  align-items: flex-start;
}
.logo-img {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  padding-top: 22px;
}
.logo-img img {
  max-height: 54px;
  max-width: 200px;
  background: repeating-conic-gradient(#2a2924 0% 25%, #1f1e1b 0% 50%) 0 0 / 12px 12px;
  padding: 6px;
  border-radius: 3px;
}
.palette {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.pc {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 6px 5px 5px;
  border: 1px solid var(--line-2);
  border-radius: 3px;
  background: var(--bg-deep);
}
.pc .mono {
  font-size: 12px;
  color: var(--paper-2);
}
.swatch {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 2px;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);
}
.swatch input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.x {
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;
  display: grid;
  place-items: center;
  padding: 2px;
}
.x:hover:not(:disabled) {
  color: var(--red);
}
.x:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
.fonts {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}
.font-tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--bg-deep);
  color: var(--paper);
  cursor: pointer;
  text-align: left;
}
.font-tile .big {
  font-size: 24px;
  line-height: 1;
}
.font-tile .mono {
  font-size: 10px;
  color: var(--muted);
}
.font-tile.on {
  border-color: var(--hl);
  background: #1d1b12;
}
.credit {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 320px;
}
.ai {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.small {
  font-size: 11px;
  color: var(--muted);
}
.setup pre {
  margin: 0;
  padding: 10px 12px;
  background: var(--bg-deep);
  border: 1px solid var(--line);
  border-radius: 3px;
  font-size: 13px;
  color: var(--paper);
  overflow-x: auto;
}
.setup .label {
  margin-bottom: 8px;
}
.setup .hint {
  margin: 8px 0 0;
}
.setup .hint + pre {
  margin-top: 14px;
}
.ai .label {
  display: block;
  margin-bottom: 7px;
}
.ai .seg + .hint {
  margin: 8px 0 0;
}
.ai select.field {
  width: 100%;
}
.key-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 7px;
  border-radius: 50%;
  background: var(--line-2);
  vertical-align: 1px;
}
.key-dot.ok {
  background: var(--green);
  box-shadow: 0 0 0 2px rgba(110, 231, 160, 0.18);
}
.hint code {
  font-family: var(--mono);
  color: var(--paper-2);
}
.paths {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 18px;
  margin: 0;
  font-size: 12px;
}
.paths dt {
  color: var(--muted);
}
.paths dd {
  margin: 0;
  color: var(--paper-2);
  word-break: break-all;
}
.prev {
  position: sticky;
  top: 86px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.prev-grid {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.prev-grid :deep(canvas) {
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
}
@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .prev {
    position: static;
  }
  .prev-grid {
    flex-direction: row;
  }
}
</style>
