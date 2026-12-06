<script setup lang="ts">
// The side navigation. Open: icons and names; closed: icons only, the names in tooltips. Ctrl+\ switches it.
const route = useRoute()
const { status } = useStudioStatus()
const { open, toggle } = useRail()
const { brand } = useBrand()

const items = [
  { to: '/', label: 'Studio', icon: 'image', match: (p: string) => p === '/' || p.startsWith('/post') },
  { to: '/batch', label: 'Batch', icon: 'grid', match: (p: string) => p.startsWith('/batch') },
  { to: '/riwayat', label: 'Riwayat', icon: 'clock', match: (p: string) => p.startsWith('/riwayat') },
  { to: '/video', label: 'Video', icon: 'film', match: (p: string) => p.startsWith('/video') },
  { to: '/afiliasi', label: 'Afiliasi', icon: 'cart', match: (p: string) => p.startsWith('/afiliasi') },
  { to: '/template', label: 'Template', icon: 'layers', match: (p: string) => p.startsWith('/template') },
  { to: '/pengaturan', label: 'Atur', icon: 'sliders', match: (p: string) => p.startsWith('/pengaturan') },
]

const aiOn = computed(() => !!(status.value?.ai.credentials && status.value.ai.enabled))
const aiText = computed(() => (status.value?.ai.credentials
  ? (status.value.ai.enabled ? `AI aktif: ${status.value.ai.label} (${status.value.ai.model})` : 'AI dimatikan di Pengaturan')
  : 'AI belum terhubung (opsional)'))
const drafts = computed(() => status.value?.counts.draft ?? 0)
</script>

<template>
  <nav class="rail" :class="{ open }" aria-label="Navigasi">
    <div class="head">
      <NuxtLink v-tip.right="open ? '' : 'Studio post · neotivee'" to="/" class="mark" aria-label="Studio post · neotivee">
        <span>neo</span>
      </NuxtLink>
      <div v-if="open" class="brand">
        <b>Studio post</b>
        <span class="mono">{{ brand?.pageName ?? 'neotivee' }}</span>
      </div>
    </div>
    <ul>
      <li v-for="it in items" :key="it.to">
        <NuxtLink
          v-tip.right="open ? '' : (it.to === '/riwayat' && drafts ? `${it.label} · ${drafts} draf` : it.label)"
          :to="it.to"
          class="item"
          :class="{ on: it.match(route.path) }"
          :aria-label="open ? undefined : it.label"
        >
          <UiIcon :name="it.icon" :size="18" />
          <span v-if="open" class="lbl">{{ it.label }}</span>
          <span v-if="it.to === '/riwayat' && drafts" class="badge mono">{{ drafts }}</span>
        </NuxtLink>
      </li>
    </ul>
    <div class="foot">
      <!-- the AI's state as a status dot and a word, not a sparkle -->
      <span v-tip.right="aiText" class="ai mono" :class="{ on: aiOn }">
        <i class="pip" aria-hidden="true" /> {{ open ? `AI ${aiOn ? status?.ai.label ?? '' : 'mati'}` : 'AI' }}
      </span>
      <button
        v-tip.right="{ text: open ? 'Tutup sidebar' : 'Buka sidebar', keys: 'Ctrl+\\' }"
        type="button"
        class="toggle"
        :aria-label="open ? 'Tutup sidebar' : 'Buka sidebar'"
        :aria-expanded="open"
        @click="toggle"
      >
        <UiIcon name="panel-left" :size="18" />
        <span v-if="open" class="lbl">Tutup</span>
      </button>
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
  padding: 16px 12px;
  border-right: 1px solid var(--line);
  background: var(--bg);
  z-index: 20;
}
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
}
.mark {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  background: #0b0b0b;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  text-decoration: none;
  position: relative;
  overflow: hidden;
}
.mark span {
  font: 800 13px/1 'Montserrat', var(--ui);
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
  height: 4px;
  background: var(--hl);
}
.brand {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.brand b {
  font: 500 14px/20px var(--ui);
  color: var(--paper);
}
.brand span {
  font-size: 12px;
  line-height: 16px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
ul {
  list-style: none;
  margin: 24px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
  padding: 0 11px;
  border-radius: 4px;
  color: var(--muted);
  text-decoration: none;
  transition: color 0.15s var(--ease), background-color 0.15s var(--ease);
}
.item:hover {
  color: var(--paper);
  background: var(--panel);
}
.item.on {
  color: var(--paper);
  background: var(--raise);
}
.item.on::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 8px;
  bottom: 8px;
  width: 3px;
  background: var(--hl);
}
.lbl {
  font: 500 14px/20px var(--ui);
  white-space: nowrap;
}
/* drafts waiting: a quiet count, at the row's end when open, on the icon when closed */
.badge {
  margin-left: auto;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--panel-2);
  border: 1px solid var(--line-2);
  color: var(--paper);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
}
.rail:not(.open) .badge {
  position: absolute;
  top: 0;
  right: 0;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  font-size: 10px;
  line-height: 14px;
}
.foot {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ai {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 14px;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
}
.ai .pip {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--line-2);
}
.ai.on {
  color: var(--paper-2);
}
.ai.on .pip {
  background: var(--green);
}
.toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
  padding: 0 11px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: color 0.15s var(--ease), background-color 0.15s var(--ease);
}
.toggle:hover {
  color: var(--paper);
  background: var(--panel);
}
/* closed: a column of icons, centred */
.rail:not(.open) {
  align-items: center;
  padding: 16px 8px;
}
.rail:not(.open) .head,
.rail:not(.open) ul,
.rail:not(.open) .foot {
  width: 100%;
  align-items: center;
}
.rail:not(.open) .item,
.rail:not(.open) .toggle {
  justify-content: center;
  width: 44px;
  padding: 0;
  margin: 0 auto;
}
.rail:not(.open) .item.on::before {
  left: -8px;
}
.rail:not(.open) .ai {
  justify-content: center;
  padding: 0;
}
</style>
