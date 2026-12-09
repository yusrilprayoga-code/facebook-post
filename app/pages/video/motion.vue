<script setup lang="ts">
// Video motion baru: the creator's own video with UI motion graphics on it, belonging to no post. The same form,
// uploads, plan approval and production queue as a post's Video motion tab.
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
          <p class="slug">Video motion baru · tanpa post</p>
          <h1 class="title">Upload videomu, lalu beri motion graphics: ilustrasi, tulisan di belakangmu, transisi, dan subtitle</h1>
        </div>
      </div>
    </header>
    <VideoMotionTab solo />
  </div>
</template>
