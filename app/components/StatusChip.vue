<script setup lang="ts">
import type { PostStatus } from '~~/shared/types'

defineProps<{ status: PostStatus }>()
</script>

<template>
  <span class="chip" :class="status">{{ STATUS_LABEL[status] }}</span>
</template>
