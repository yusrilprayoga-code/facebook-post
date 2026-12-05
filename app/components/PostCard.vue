<script setup lang="ts">
import type { Brand, PostDoc } from '~~/shared/types'

const props = withDefaults(defineProps<{ post: PostDoc; brand: Brand; width?: number }>(), { width: 210 })
const title = computed(() => plainHeadline(props.post) || '(belum ada judul)')
</script>

<template>
  <article class="card">
    <NuxtLink :to="`/post/${post.id}`" class="thumb" :aria-label="`Buka: ${title}`">
      <MiniRender :doc="post" :brand="brand" :width="width" lazy />
    </NuxtLink>
    <div class="meta">
      <div class="row top">
        <StatusChip :status="post.status" />
        <span class="chip" v-if="post.copyMode === 'ai'" title="Judul & caption ditulis AI">AI</span>
        <span class="slug grow tpl">{{ templateName(post.templateId) }}</span>
        <slot name="actions" />
      </div>
      <NuxtLink :to="`/post/${post.id}`" class="title">{{ title }}</NuxtLink>
      <p class="slug when">{{ timeAgo(post.createdAt) }} · {{ sourceLabel(post) }}</p>
    </div>
  </article>
</template>

<style scoped>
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
.meta {
  min-width: 0;
}
.top {
  gap: 6px;
}
.tpl {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 9px 0 6px;
  font-weight: 640;
  font-size: 14.5px;
  line-height: 1.3;
  letter-spacing: -0.01em;
  text-decoration: none;
  color: var(--paper);
}
.title:hover {
  text-decoration: underline;
  text-decoration-color: var(--hl);
  text-underline-offset: 3px;
}
.when {
  margin: 0;
  font-size: 9.5px;
  letter-spacing: 0.1em;
}
</style>
