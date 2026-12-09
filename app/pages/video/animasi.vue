<script setup lang="ts">
// Video animasi baru: an animated video that belongs to no post, most often an ad made to the creator's own
// voice-over. The same form, voice-over upload and production queue as a post's Video animasi tab.
import '~/assets/css/video-editor.css'

const { load } = useBrand()
const toast = useToasts()
onMounted(() => load().catch(err => toast.err(apiError(err))))
</script>

<template>
  <div class="page vid vid-ed">
    <header class="head">
      <div class="head-row">
        <NuxtLink to="/video" class="back mono" title="Semua video"><UiIcon name="back" :size="14" /> Video</NuxtLink>
        <div class="who">
          <p class="slug">Video animasi baru · tanpa post</p>
          <h1 class="title">Upload VO-mu, gambarnya dibuat mengikuti suaramu</h1>
        </div>
      </div>
    </header>
    <VideoAnimasiTab solo />
  </div>
</template>
