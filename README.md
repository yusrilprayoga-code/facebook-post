# Studio Post · neotivee

Studio lokal untuk membuat post foto halaman Facebook **neotivee**:

1. kirim postingan Facebook dengan bookmark **Kirim ke Studio**, tempel link (berita, foto publik), atau tempel/seret gambarnya;
2. area foto dipotong otomatis (panel teks dari gambar sumber dibuang);
3. foto masuk ke salah satu template neotivee, berganti otomatis supaya feed tidak seragam;
4. judul, caption, dan hashtag langsung ditulis dengan kata-kata baru, dalam bahasa Indonesia santai dan (dengan AI) bahasa Inggris;
5. ekspor PNG 1080×1350 + caption, tinggal upload.

Dibuat dengan Nuxt 4.7 (Vue 3.5, Nitro). Gambar digambar oleh satu renderer Canvas yang sama di browser dan di server, jadi pratinjau = hasil akhir.

## Menjalankan

Butuh Node.js 22.22+ atau 24.15+ (di laptop ini sudah 24.23).

```powershell
cd E:\facebook-project\photo-post
npm install
npm run dev
```

Buka http://localhost:3000.

Kalau muncul error tentang `@rolldown/binding-…`, jalankan `npm install -O @rolldown/binding-win32-x64-msvc`.

Versi produksi (lebih ringan, tanpa hot reload):

```powershell
npm run build
npm start          # http://localhost:3000 · port lain: isi PORT di .env
```

## Alur harian

1. **Impor.**
   - **Dari Facebook:** buka postingannya di browser lalu klik bookmark **Kirim ke Studio** (lihat bagian di bawah). Menempel link Facebook hanya berhasil untuk sebagian foto publik, karena Facebook tidak memberikan halamannya ke studio yang tidak login.
   - **Link lain** (berita, gambar langsung): tempel di halaman Studio lalu Enter.
   - **Gambar:** tekan Ctrl+V di mana saja, atau seret file gambar ke jendela. Upload beberapa gambar sekaligus otomatis masuk ke Batch.
   - Tempel juga teks postingannya lewat tombol **Teks**, supaya judul & caption nyambung.
   - Link yang sudah pernah diimpor diberi tanda, jadi tidak posting dobel.
2. **Rapikan di editor.**
   - Geser foto dengan drag, zoom dengan scroll.
   - Pilih salah satu judul atau tulis sendiri. Kata di antara bintang, misalnya `*288 Meter*`, diberi sorotan.
   - Tombol **ID / EN** di bagian Judul memindah judul dan caption antara bahasa Indonesia dan Inggris.
   - Di panel kanan bisa ganti font, ketebalan, ukuran, huruf kapital, warna aksen, posisi logo, ukuran panel, label, dan kredit.
   - Semua perubahan tersimpan otomatis.
3. **Ekspor** dengan Ctrl+Enter.
   - PNG terunduh dan tersimpan di `output/<tanggal>/`, bersama file `.txt` berisi caption + hashtag.
   - Caption sekaligus tersalin ke clipboard.
   - Upload ke Facebook, lalu tandai **Diunggah**.

### Pintasan

| Tombol | Fungsi |
|---|---|
| Ctrl+V | tempel gambar atau link (di halaman mana saja) |
| R | template lain (urutan rotasi berikutnya) |
| V | variasi lain dari template yang sama (warna, posisi, panel) |
| Ctrl+Enter | ekspor PNG + salin caption |
| drag · scroll | geser · zoom foto |
| panah · `+` `-` | geser · zoom foto dengan keyboard (saat foto dipilih) |
| klik dua kali di foto | pusatkan lagi |

## Kirim ke Studio (bookmark untuk Facebook)

Facebook menyusun halaman postingan hanya untuk orang yang login, jadi studio (yang tidak login) sering tidak mendapat fotonya. Bookmark **Kirim ke Studio** berjalan di browser kamu sendiri yang sudah login. Ia mengambil foto terbesar yang sedang tampil di layar, caption, dan link postingannya, lalu membuka studio dengan data itu. Datanya hanya dikirim ke studio di laptop ini.

**Memasang (sekali saja):**

1. Buka halaman **Kirim** di studio (http://localhost:3000/kirim), atau lihat strip "Facebook" di halaman Studio.
2. Seret tombol kuning **Kirim ke Studio** ke bookmark bar browser. Kalau bookmark bar tidak kelihatan, tekan Ctrl+Shift+B.
3. Tidak bisa diseret? Klik **Salin kodenya**, lalu klik kanan bookmark bar → *Tambahkan halaman…*, beri nama `Kirim ke Studio`, dan tempel kodenya di kolom URL.

**Memakai:**

1. Di Facebook, buka postingannya atau klik fotonya sampai tampil besar. Kalau captionnya panjang, klik *Lihat selengkapnya* dulu.
2. Klik bookmark **Kirim ke Studio**. Studio terbuka di tab baru dan langsung masuk ke editor.
3. Mau memakai sebagian teks saja? Blok teksnya dulu sebelum klik. Teks yang diblok dipakai sebagai teks postingan.

**Kalau gagal:** halaman Kirim menampilkan alasannya. Klik kanan fotonya di Facebook → **Salin gambar**, kembali ke tab studio itu, lalu tekan Ctrl+V. Caption dan link dari bookmark tetap dipakai.

Catatan:

- Bookmark membawa kunci yang hanya dikenal browser ini. Kiriman tanpa kunci yang cocok (bookmark lama, atau halaman yang dibuka situs lain) ditanyakan dulu sebelum diimpor. Kalau data browser untuk localhost dihapus, pasang ulang tombolnya.
- Kalau studio dibuka di port lain, pasang tombolnya dari port itu.
- Bookmark ini juga jalan di situs lain (berita, Instagram, X). Yang diambil selalu foto terbesar yang terlihat di layar.

## Halaman

- **Studio**: tempel link, antrean draft, pratinjau template berikutnya.
- **Kirim** (`/kirim`): tempat bookmark Kirim ke Studio mendarat, sekaligus cara memasangnya.
- **Batch**: banyak link/gambar sekaligus. Unduh semuanya sebagai ZIP (PNG + `.txt` per post), atau simpan semua ke `output/`.
- **Riwayat**: semua post dengan statusnya (Draft, Siap, Diekspor, Diunggah). Ada pencarian, filter, dan tombol buka folder hasil.
- **Template**: lihat semua template, matikan yang tidak mau dipakai, atur seberapa sering muncul (1–5).
- **Atur**: nama & alamat halaman, logo (teks atau gambar), palet warna, font bawaan, hashtag tetap, kalimat ajakan, emoji, kredit sumber, AI.

## Template & rotasi

Tersedia 13 template 1080×1350 (4:5, ukuran yang tampil paling besar di feed):

| Template | Ciri |
|---|---|
| Klasik Putih | gaya neotivee sekarang: foto di atas, panel putih, alamat halaman tegak di kiri |
| Malam | panel hitam bertekstur halus, garis aksen |
| Sorot | foto penuh, judul putih di atas gradasi gelap |
| Bingkai | foto berbingkai di atas kertas, judul rata tengah |
| Judul di Atas | panel judul di atas, foto di bawah |
| Foto Kotak | foto persegi utuh, judul ringkas di bawah |
| Pita Label | label kategori di batas foto, kata kunci bergaris bawah |
| Kartu | foto penuh, judul di kartu membulat yang melayang di bawah |
| Siaran | gaya berita TV: tab label, bilah judul, pita alamat halaman |
| Miring | panel bertepi miring dengan garis aksen diagonal |
| Stiker | foto penuh, tiap baris judul berlatar kotak |
| Blok Tegas | kotak judul bergaris tebal dengan bayangan blok warna |
| Blok Warna | panel penuh warna aksen, kata kunci diblok warna kebalikannya |

Template yang tidak cocok bisa dimatikan di halaman **Template**.

Aturan rotasi ada di `shared/rotation.ts`:

1. Dua template terakhir tidak dipakai lagi. Kalau template yang aktif tinggal sedikit, jedanya lebih pendek.
2. Dari template sisanya, peluang terpilih = bobot template × lama tidak dipakai.
3. Dalam template yang sama, warna aksen, posisi logo, ukuran panel, terang/gelap, dan lainnya dibuat sejauh mungkin dari post-post terakhir. Warna aksen tidak sama dengan dua post terakhir.

Pilihan acaknya memakai seed, jadi tombol Variasi selalu memberi hasil baru dan hasil itu bisa diulang.

Untuk melihat semua template dengan foto contoh, jalankan `npm run contoh` lalu buka folder `test-output/`. File `_lembar-kontak.png` berisi semuanya dalam satu gambar.

**Menambah template:** salin satu blok di `shared/templates.ts`, beri `id` baru, ubah layer-nya, lalu masukkan ke daftar `TEMPLATES`. Cek hasilnya dengan `npm run contoh`.

## Font

Font yang tersedia: Montserrat, Poppins, Anton, dan Bebas Neue. File TTF-nya ada di `public/fonts`, lisensi OFL.

Bawaannya Montserrat **Black (900)**. "Montserrat" + Bold di Canva tampil lebih tebal daripada Montserrat Bold versi sekarang, dan yang paling mirip adalah Black. Perbandingannya ada di `test-output/_banding-klasik.png`: paling kiri post asli, lalu 700, 800, 900.

**Menambah font:**

1. Taruh file TTF di `public/fonts`.
2. Tambahkan entrinya di `shared/fonts.ts`.
3. Tambahkan blok `@font-face` di `app/assets/css/fonts.css`.

## Judul & caption

**Tanpa AI (bawaan, gratis)**

- Teks di gambar dibaca dengan OCR (Tesseract, bahasa Indonesia + Inggris).
- Data bahasanya diunduh sekali ke `data/tessdata`, jadi impor pertama butuh internet.
- Dari teks itu ditulis beberapa judul, caption dengan ajakan berkomentar, dan hashtag.
- Kamus sinonim dan kata-katanya ada di `shared/copy/kamus.ts`, boleh ditambah sendiri.

**Dengan AI (opsional)**

- Model AI membaca gambar dan teks sumber, lalu menulis 5 judul dengan gaya berbeda + caption + hashtag.
- Model diberi aturan untuk tidak menambah fakta yang tidak ada di sumber. Tetap baca ulang sebelum upload.
- Kalau model pilihanmu sedang sibuk atau down (misalnya HTTP 503), studio mencoba sekali lagi dengan model bawaan layanan itu. Kalau pilihannya "Otomatis", studio memakai layanan berikutnya yang terhubung.
- Kalau AI tetap gagal (kunci salah, kuota habis), studio memakai penulis offline dan menulis alasannya di catatan post.

**Dua bahasa**

- AI menulis judul dan caption dua kali dalam satu panggilan: bahasa Indonesia santai (tidak baku, seperti admin yang ngobrol dengan pengikutnya) dan bahasa Inggris yang natural.
- Sumber berbahasa Inggris (atau bahasa lain) diterjemahkan maknanya, bukan kata per kata.
- Di editor, tombol **ID / EN** di bagian Judul menukar judul, caption, hashtag, dan label sekaligus. Editanmu di kedua bahasa tetap tersimpan.
- Post lama, atau yang ditulis tanpa AI, belum punya versi bahasa satunya. Menekan tombolnya akan meminta AI menuliskannya.
- Bahasa yang tampil pertama untuk post baru dipilih di **Atur → Caption**.
- Penulis offline tidak bisa menerjemahkan. Sumber berbahasa Inggris tetap ditulis dalam bahasa Inggris, tanpa kata pembuka bahasa Indonesia yang ditempel.

Ada tiga layanan. Pilih di **Atur → Penulis AI**. Pilihan "Otomatis" memakai yang pertama terhubung: Claude, lalu Gemini, lalu NVIDIA.

| Layanan | Kunci | Model bawaan | Catatan |
|---|---|---|---|
| Gemini (Google) | `GEMINI_API_KEY` | `gemini-3.6-flash`, ±4 detik per post | Ada tier gratis. Di tier gratis, Google memakai isi yang dikirim untuk meningkatkan produknya. |
| NVIDIA (build.nvidia.com) | `NVIDIA_API_KEY` | `mistralai/mistral-large-4-1t-a52b` | Kunci dibuat di halaman model → "Get API Key". |
| Claude (Anthropic) | `ant auth login` atau `ANTHROPIC_API_KEY` | `claude-opus-5-5` | Berbayar per pemakaian lewat akun Claude Console. |

Cara menghubungkan (cukup sekali):

- **Gemini/NVIDIA:** isi kuncinya di file `.env` (salin dari `.env.example`) atau sebagai environment variable Windows, lalu jalankan ulang `npm run dev`. Kunci Gemini dibuat di https://aistudio.google.com/apikey.
- **Claude:** jalankan `ant auth login` (atau isi `ANTHROPIC_API_KEY` di `.env`). `ant` untuk Windows bisa diunduh di https://github.com/anthropics/anthropic-cli/releases. Versi yang dipasang di WSL menyimpan login-nya di dalam WSL, jadi tidak terbaca oleh studio.

Setelah itu nyalakan **AI** di halaman Atur. Model lain bisa dipilih di sana per layanan. Model bawaannya bisa diganti juga dengan `NUXT_GEMINI_MODEL`, `NUXT_NVIDIA_MODEL`, dan `NUXT_AI_MODEL` (lihat `.env.example`).

## Folder

| Folder | Isi |
|---|---|
| `data/posts.json`, `data/brand.json` | semua post dan pengaturan |
| `data/media/` | foto sumber yang diimpor |
| `data/tessdata/` | data bahasa OCR (jangan dihapus, nanti diunduh ulang) |
| `output/YYYY-MM-DD/` | hasil ekspor: `neotivee-<judul>-<id>.png` + `.txt` |
| `test-output/` | contoh render dari `npm run contoh` |

`data/` dan `output/` bisa dipindah dengan `NUXT_DATA_DIR` dan `NUXT_OUTPUT_DIR` (lihat `.env.example`).

## Pengecekan

```powershell
npm test             # semua tes, termasuk render contoh
npm run contoh       # render semua template ke test-output/
npm run typecheck    # cek tipe TypeScript (app + server)
```

Contoh postingan halaman lain (`tests/fixtures/contoh-sumber-kucing.png`) hanya ada di laptop studio dan tidak ikut di repo. Tanpa file itu, tes yang memakainya dilewati.

## Catatan soal konten

- **Watermark.** Studio ini tidak menghapus watermark atau logo kreator lain secara otomatis. Yang otomatis hanya memotong panel teks dari gambar sumber. Ada pilihan kredit sumber (Atur → Kredit sumber) untuk menuliskan asal foto di gambar.
- **Konten tidak orisinal.** Facebook menurunkan jangkauan dan monetisasi halaman yang kebanyakan isinya repost konten orang lain tanpa tambahan berarti. Mengganti template dan menulis ulang caption tidak mengubah penilaian itu. Yang dinilai adalah apakah kamu punya hak atas fotonya dan menambahkan sesuatu yang memang milikmu, seperti informasi, konteks, atau sudut pandang.
