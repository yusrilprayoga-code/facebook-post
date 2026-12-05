<script setup lang="ts">
// How to install and use the "Kirim ke Studio" bookmark (shown on /kirim).
import { bookmarkletHref } from '~~/shared/bookmarklet'

const toast = useToasts()

async function copyCode() {
  try {
    await navigator.clipboard.writeText(bookmarkletHref(location.origin, kirimKey()))
    toast.ok('Kode tersalin. Buat bookmark baru bernama "Kirim ke Studio" lalu tempel kodenya di kolom URL.')
  } catch {
    toast.err('Clipboard tidak bisa dipakai di sini. Seret saja tombol kuningnya ke bookmark bar.')
  }
}
</script>

<template>
  <div class="kg">
    <section class="install panel rise">
      <p class="slug"><span class="n">01</span> Pasang sekali</p>
      <div class="drag-row">
        <KirimBookmark big />
        <p class="drag-hint">
          <svg width="34" height="14" viewBox="0 0 34 14" aria-hidden="true"><path d="M33 7H3M8 1.5L2.5 7 8 12.5" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
          <span>Seret tombol kuning ini ke <b>bookmark bar</b> browser, jangan diklik.</span>
        </p>
      </div>

      <figure class="mock" aria-hidden="true">
        <div class="mock-top">
          <span class="lights"><i /><i /><i /></span>
          <span class="addr mono">facebook.com/neotivee/posts/…</span>
        </div>
        <div class="mock-bar">
          <span class="bm">Bookmark</span>
          <span class="bm">Kerja</span>
          <span class="bm slot">
            <svg width="10" height="12" viewBox="0 0 12 14"><path d="M1.5 1h9v12L6 9.8 1.5 13z" fill="currentColor" /></svg>
            Kirim ke Studio
          </span>
          <span class="mock-note mono">← jadinya begini</span>
        </div>
      </figure>

      <ul class="tips">
        <li>Bookmark bar tidak kelihatan? Tekan <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd>.</li>
        <li>
          Tidak bisa diseret? <button type="button" class="linkish" @click="copyCode">Salin kodenya</button>, klik kanan bookmark
          bar → <i>Tambahkan halaman…</i>, beri nama <b>Kirim ke Studio</b>, lalu tempel kodenya di kolom URL.
        </li>
      </ul>
    </section>

    <section class="use">
      <div class="st rise" style="animation-delay: 0.06s">
        <span class="n mono">02</span>
        <h3>Buka postingannya</h3>
        <p>Di Facebook, buka postingannya atau klik fotonya sampai tampil besar. Captionnya panjang? Klik <i>Lihat selengkapnya</i> dulu.</p>
      </div>
      <div class="st rise" style="animation-delay: 0.12s">
        <span class="n mono">03</span>
        <h3>Klik <span class="nm">Kirim ke Studio</span></h3>
        <p>Studio terbuka di tab baru: foto masuk template, judul dan caption langsung ditulis. Mau pakai sebagian teks saja? Blok teksnya sebelum klik.</p>
      </div>
    </section>

    <section class="fallback rise" style="animation-delay: 0.18s">
      <p class="slug slug-rule">Kalau tetap gagal</p>
      <p>Klik kanan fotonya di Facebook → <b>Salin gambar</b> → kembali ke Studio → tekan <kbd>Ctrl</kbd> + <kbd>V</kbd>.</p>
      <p class="hint">
        Tombol ini juga jalan di situs lain (berita, Instagram, X). Yang diambil selalu foto terbesar yang sedang tampil di layar,
        jadi pastikan fotonya kelihatan.
      </p>
    </section>
  </div>
</template>

<style scoped>
.kg {
  display: grid;
  gap: 18px;
  max-width: 980px;
}
.slug .n,
.st .n {
  color: var(--hl);
}
.install {
  padding: 22px 24px 20px;
}
.drag-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 18px;
  margin: 22px 0 24px;
}
.drag-hint {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  color: var(--paper-2);
  font-size: 15px;
}
.drag-hint svg {
  flex: none;
  color: var(--hl);
}
.drag-hint b {
  color: var(--paper);
}

/* a sketch of the browser's top: where the button ends up */
.mock {
  margin: 0;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  overflow: hidden;
  background: var(--bg-deep);
  max-width: 640px;
}
.mock-top {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line);
}
.lights {
  display: inline-flex;
  gap: 6px;
}
.lights i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--line-2);
}
.addr {
  flex: 1;
  min-width: 0;
  padding: 5px 10px;
  border-radius: 20px;
  background: var(--panel-2);
  color: var(--muted);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mock-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  background: var(--panel);
}
.bm {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 4px;
  font-size: 12px;
  color: var(--muted);
}
.bm.slot {
  color: var(--hl);
  outline: 1px dashed rgba(255, 212, 0, 0.55);
  outline-offset: -1px;
  background: rgba(255, 212, 0, 0.07);
  font-weight: 650;
}
.mock-note {
  margin-left: 8px;
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: var(--hl);
  white-space: nowrap;
}
.tips {
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 6px;
  font-size: 13.5px;
  color: var(--paper-2);
}
.tips li::before {
  content: '— ';
  color: var(--muted);
}
.linkish {
  padding: 0;
  border: 0;
  background: none;
  color: var(--hl);
  font: inherit;
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
kbd {
  display: inline-block;
  padding: 1px 6px 2px;
  border: 1px solid var(--line-2);
  border-bottom-width: 2px;
  border-radius: 3px;
  background: var(--panel-2);
  color: var(--paper);
  font: 500 11.5px/1.3 var(--mono);
}
.use {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 1px;
  background: var(--line);
  border: 1px solid var(--line);
}
.st {
  background: var(--bg);
  padding: 20px 22px 24px;
}
.st .n {
  font-size: 11px;
}
.st h3 {
  margin: 12px 0 8px;
  font-size: 21px;
  font-weight: 760;
  letter-spacing: -0.02em;
}
.st h3 .nm {
  color: var(--hl);
}
.st p {
  margin: 0;
  color: var(--paper-2);
  font-size: 14px;
}
.fallback {
  padding: 4px 2px 0;
}
.fallback p:not(.slug) {
  margin: 10px 0 0;
  font-size: 14px;
}
.fallback .hint {
  margin-top: 8px;
}
@media (max-width: 760px) {
  .use {
    grid-template-columns: 1fr;
  }
  .mock-note {
    display: none;
  }
}
</style>
