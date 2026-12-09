<script setup lang="ts">
// One post (or sky event) as four kinds of TikTok video: the fact video (paper collage, never with the yellow cart),
// the cart video (the creator's own footage of the real product, filmed from a script, with fact cards on top), the
// animated video (made by the secret-animation pipeline through the production queue, never with the cart), and the
// motion video (the creator's own video with UI motion graphics on the beat of a song, through the same queue).
import '~/assets/css/video-editor.css'

const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.id))
const editor = createVideoEditor(id)
provide(VIDEO_EDITOR, editor)
const { state, doc, saving } = editor
const { load } = useBrand()
const failed = ref('')

type Tab = 'fakta' | 'keranjang' | 'animasi' | 'motion'
const tab = computed<Tab>({
  get: () => (route.query.tab === 'keranjang' || route.query.tab === 'animasi' || route.query.tab === 'motion' ? route.query.tab : 'fakta'),
  set: (v) => {
    router.replace({ query: { ...route.query, tab: v === 'fakta' ? undefined : v } })
  },
})
const { list: anims, refresh: refreshAnims } = useAnimations(id)
const { list: motions, refresh: refreshMotions } = useMotion(id)

onMounted(async () => {
  try {
    await load()
    await editor.fetchState()
  } catch (err) {
    failed.value = apiError(err)
  }
  // only for the counts on their tabs: the tabs read them themselves
  refreshAnims().catch(() => undefined)
  refreshMotions().catch(() => undefined)
})

onBeforeUnmount(() => editor.dispose())

const title = computed(() => state.value?.moment?.title ?? (state.value ? plainHeadline(state.value.post) : ''))
const dateText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <!-- like the Studio's editor: one line of head, then the stage and the settings filling the window -->
  <div class="page vid vid-ed">
    <p v-if="failed" class="fail panel"><UiIcon name="alert" :size="16" /> {{ failed }} <NuxtLink to="/video" class="btn sm">Kembali</NuxtLink></p>
    <p v-else-if="!doc || !state" class="muted mono loading">Memuat…</p>

    <template v-else>
      <header class="head">
        <div class="head-row">
          <NuxtLink to="/video" class="back mono" title="Semua video"><UiIcon name="back" :size="14" /> Video</NuxtLink>
          <div class="who">
            <p class="slug">{{ state.moment ? `Momen fenomena · ${state.moment.when}` : `Video TikTok · ${doc.topic}` }}</p>
            <h1 class="title" :title="title">{{ title || '(tanpa judul)' }}</h1>
          </div>
          <div class="tabs" role="tablist" aria-label="Video">
            <button role="tab" :aria-selected="tab === 'fakta'" :class="{ on: tab === 'fakta' }" @click="tab = 'fakta'">
              <b><UiIcon name="film" :size="15" /> Video fakta</b>
              <small>kolase · tanpa keranjang · {{ doc.renders.length }} video</small>
            </button>
            <button role="tab" :aria-selected="tab === 'keranjang'" :class="{ on: tab === 'keranjang' }" @click="tab = 'keranjang'">
              <b><UiIcon name="cart" :size="15" /> Video keranjang</b>
              <small>rekaman sendiri · {{ doc.cart.clips.length }} rekaman · {{ doc.cart.renders.length }} video</small>
            </button>
            <button role="tab" :aria-selected="tab === 'animasi'" :class="{ on: tab === 'animasi' }" @click="tab = 'animasi'">
              <b><UiIcon name="layers" :size="15" /> Video animasi</b>
              <small>secret-animation · tanpa keranjang · {{ anims?.items.length ?? 0 }} video</small>
            </button>
            <button role="tab" :aria-selected="tab === 'motion'" :class="{ on: tab === 'motion' }" @click="tab = 'motion'">
              <b><UiIcon name="cursor" :size="15" /> Video motion</b>
              <small>videomu + UI ikut ketukan · {{ motions?.items.length ?? 0 }} video</small>
            </button>
          </div>
          <span class="save mono" :class="{ on: saving }">{{ saving ? 'menyimpan…' : state.saved ? 'tersimpan' : 'draf baru' }}</span>
        </div>

        <!-- the event and the plan's notes: one line until opened, so the stage keeps the height -->
        <details v-if="state.moment || doc.notes.length" class="about">
          <summary class="mono">
            <UiIcon :name="state.moment ? 'clock' : 'alert'" :size="13" />
            <span>{{ state.moment ? `${state.moment.title}, ${state.moment.when}` : 'Catatan' }}{{ doc.notes.length ? ` · ${doc.notes.length} catatan` : '' }}</span>
          </summary>
          <div v-if="state.moment" class="banner">
            <UiIcon name="clock" :size="16" />
            <div>
              <p><b>{{ state.moment.title }}, {{ state.moment.when }}.</b> {{ state.moment.summary }} Ada di menu Video sampai {{ dateText(state.moment.until) }}.</p>
              <p class="sources">
                <span class="muted">Sumber fakta:</span>
                <a v-for="s in state.moment.sources" :key="s.url" :href="s.url" target="_blank" rel="noopener">{{ s.label }}</a>
              </p>
            </div>
          </div>
          <ul v-if="doc.notes.length" class="notes">
            <li v-for="(n, i) in doc.notes" :key="i">{{ n }}</li>
          </ul>
        </details>
      </header>

      <VideoFaktaTab v-if="tab === 'fakta'" />
      <VideoKeranjangTab v-else-if="tab === 'keranjang'" />
      <VideoAnimasiTab v-else-if="tab === 'animasi'" />
      <VideoMotionTab v-else />
    </template>
  </div>
</template>
