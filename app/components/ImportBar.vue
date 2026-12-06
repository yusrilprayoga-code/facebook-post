<script setup lang="ts">
// The way in: paste a post link, or upload / paste the picture itself (with the post text, optionally).
const props = withDefaults(defineProps<{ hero?: boolean }>(), { hero: false })

const { busy, phase, importLink, importFile, sendToBatch } = useImporter()
const toast = useToasts()
const url = ref('')
const text = ref('')
const showText = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const looksLikeUrl = computed(() => /^https?:\/\/\S+$/i.test(url.value.trim()))

async function submit() {
  const u = url.value.trim()
  if (!u) {
    fileInput.value?.click()
    return
  }
  if (!looksLikeUrl.value) {
    toast.err('Itu bukan link. Tempel link lengkap yang diawali https://')
    return
  }
  const post = await importLink(u, text.value)
  if (post) {
    url.value = ''
    text.value = ''
  }
}

async function onFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])].filter(f => f.type.startsWith('image/'))
  input.value = ''
  if (!files.length) return
  if (files.length > 1) {
    await sendToBatch(files)
    return
  }
  const post = await importFile(files[0] as File, { kind: 'upload', url: looksLikeUrl.value ? url.value : undefined, text: text.value })
  if (post) {
    url.value = ''
    text.value = ''
  }
}
</script>

<template>
  <form class="imp" :class="{ big: props.hero, busy }" @submit.prevent="submit">
    <div class="bar">
      <UiIcon name="link" :size="props.hero ? 22 : 18" class="lead" />
      <input
        v-model="url"
        class="url"
        type="text"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        :placeholder="props.hero ? 'Tempel link postingan Facebook' : 'Tempel link postingan, lalu Enter'"
        :disabled="busy"
        aria-label="Link postingan"
      >
      <button v-if="props.hero" type="button" class="btn ghost sm more" :class="{ on: showText }" title="Tambahkan teks postingan (opsional)" @click="showText = !showText">
        <UiIcon name="text" :size="16" /> Teks
      </button>
      <button type="button" class="btn ghost" :class="{ sm: !props.hero }" :disabled="busy" title="Upload gambar (bisa banyak sekaligus)" @click="fileInput?.click()">
        <UiIcon name="upload" :size="17" /> <span class="hide-s">Upload</span>
      </button>
      <button type="submit" class="btn primary" :class="{ lg: props.hero, sm: !props.hero }" :disabled="busy">
        <UiIcon v-if="busy" name="refresh" :size="16" class="spin" />
        <template v-else>Impor <UiIcon name="arrow" :size="16" /></template>
      </button>
      <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onFiles">
    </div>
    <div v-if="busy" class="busy-line" />
    <Transition name="fold">
      <div v-if="props.hero && showText" class="extra">
        <label class="label" for="imp-text">Teks postingan (opsional)</label>
        <textarea id="imp-text" v-model="text" class="area" rows="3" placeholder="Kalau linknya tidak bisa dibaca (atau saat upload gambar), tempel teks postingannya di sini supaya judul & caption tetap nyambung." />
      </div>
    </Transition>
    <p v-if="busy" class="phase mono"><span class="live-dot" /> {{ phase }} · memotong foto · membaca teks · menulis judul…</p>
    <p v-else-if="props.hero" class="tip">
      atau <kbd>Ctrl</kbd> + <kbd>V</kbd> gambar di mana saja · seret file ke jendela ini · banyak link sekaligus di
      <NuxtLink to="/batch">Batch</NuxtLink>
    </p>
  </form>
</template>

<style scoped>
.imp {
  width: 100%;
}
.bar {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-deep);
  border: 1px solid var(--line-2);
  border-radius: 4px;
  padding: 4px 4px 4px 12px;
  transition: border-color 0.15s var(--ease), box-shadow 0.15s var(--ease);
}
.bar:focus-within {
  border-color: var(--hl);
  box-shadow: 0 0 0 3px rgba(255, 212, 0, 0.12);
}
.lead {
  color: var(--muted);
  flex: none;
}
.url {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  outline: none;
  padding: 8px 4px;
  font-size: 14px;
  color: var(--paper);
}
.url::placeholder {
  color: #6f6a5f;
}
.big .bar {
  padding: 8px 8px 8px 16px;
  border-radius: 6px;
}
.big .url {
  font-size: 18px;
  padding: 12px 8px;
  font-weight: 400;
}
.more.on {
  color: var(--hl);
}
.busy-line {
  margin-top: -1px;
}
.extra {
  margin-top: 12px;
}
.phase {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--paper-2);
}
.tip {
  margin: 16px 0 0;
  color: var(--muted);
  font-size: 13px;
}
.tip a {
  color: var(--paper-2);
}
.fold-enter-active,
.fold-leave-active {
  transition: opacity 0.2s var(--ease), transform 0.2s var(--ease);
}
.fold-enter-from,
.fold-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
@media (max-width: 900px) {
  .hide-s {
    display: none;
  }
}
</style>
