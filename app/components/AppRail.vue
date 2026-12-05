<script setup lang="ts">
const route = useRoute()
const { status } = useStudioStatus()

const items = [
  { to: '/', label: 'Studio', icon: 'image', match: (p: string) => p === '/' || p.startsWith('/post') },
  { to: '/batch', label: 'Batch', icon: 'grid', match: (p: string) => p.startsWith('/batch') },
  { to: '/riwayat', label: 'Riwayat', icon: 'clock', match: (p: string) => p.startsWith('/riwayat') },
  { to: '/template', label: 'Template', icon: 'layers', match: (p: string) => p.startsWith('/template') },
  { to: '/pengaturan', label: 'Atur', icon: 'sliders', match: (p: string) => p.startsWith('/pengaturan') },
]
</script>

<template>
  <nav class="rail" aria-label="Navigasi">
    <NuxtLink to="/" class="mark" title="Studio Post · neotivee">
      <span>neo</span>
    </NuxtLink>
    <ul>
      <li v-for="it in items" :key="it.to">
        <NuxtLink :to="it.to" class="item" :class="{ on: it.match(route.path) }">
          <UiIcon :name="it.icon" :size="20" />
          <span class="lbl">{{ it.label }}</span>
          <span v-if="it.to === '/riwayat' && status?.counts.draft" class="badge">{{ status.counts.draft }}</span>
        </NuxtLink>
      </li>
    </ul>
    <div class="foot">
      <span class="ai" :class="{ on: status?.ai.credentials && status?.ai.enabled }" :title="status?.ai.credentials ? (status.ai.enabled ? `AI aktif: ${status.ai.label} (${status.ai.model})` : 'AI dimatikan di Pengaturan') : 'AI belum terhubung (opsional)'">
        <UiIcon name="sparkle" :size="16" />
      </span>
    </div>
  </nav>
</template>

<style scoped>
.rail {
  position: fixed;
  inset: 0 auto 0 0;
  width: var(--rail);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16px 0 14px;
  border-right: 1px solid var(--line);
  background: var(--bg);
  z-index: 20;
}
.mark {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  background: #0b0b0b;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  text-decoration: none;
  position: relative;
  overflow: hidden;
}
.mark span {
  font: 800 15px/1 'Montserrat', var(--ui);
  color: #fff;
  letter-spacing: -0.02em;
  position: relative;
  z-index: 1;
}
.mark::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 5px;
  background: var(--hl);
}
ul {
  list-style: none;
  margin: 26px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}
.item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 11px 0 10px;
  color: var(--muted);
  text-decoration: none;
  transition: color 0.15s;
}
.item:hover {
  color: var(--paper);
}
.item.on {
  color: var(--paper);
}
.item.on::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  background: var(--hl);
}
.lbl {
  font: 500 9.5px/1 var(--mono);
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.badge {
  position: absolute;
  top: 6px;
  right: 18px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9px;
  background: var(--hl);
  color: var(--hl-ink);
  font: 700 10px/17px var(--mono);
  text-align: center;
}
.foot {
  margin-top: auto;
}
.ai {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px dashed var(--line-2);
  color: var(--muted);
}
.ai.on {
  border: 1px solid #6b5cff;
  color: #b7afff;
}
</style>
