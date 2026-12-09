# Studio Post · neotivee

Studio lokal untuk membuat post foto halaman Facebook **neotivee**:

1. kirim postingan Facebook dengan bookmark **Kirim ke Studio**, tempel link (berita, foto publik), atau tempel/seret gambarnya;
2. area foto dipotong otomatis (panel teks dari gambar sumber dibuang);
3. foto masuk ke salah satu template neotivee, berganti otomatis supaya feed tidak seragam;
4. judul, caption, dan hashtag langsung ditulis dengan kata-kata baru, dalam bahasa Indonesia santai dan (dengan AI) bahasa Inggris;
5. ekspor PNG HD 1080×1350 dan/atau 4K 3072×3840 + caption, tinggal upload.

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

Untuk merender video TikTok (menu **Video**) butuh ffmpeg: `winget install ffmpeg`, lalu jalankan ulang studio. Tanpa ffmpeg, naskah dan pratinjau video tetap jalan.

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
   - Papan tempat gambar bisa digeser dan di-zoom seperti kanvas: seret area kosong (atau tahan Spasi lalu seret), Ctrl+scroll untuk zoom, tombol di kanan bawah untuk −, 100% dan pas di layar.
   - Pilih salah satu judul atau tulis sendiri. Kata di antara bintang, misalnya `*288 Meter*`, diberi sorotan.
   - Tombol **ID / EN** di bagian Judul memindah judul dan caption antara bahasa Indonesia dan Inggris.
   - Di panel kanan bisa ganti font, ketebalan, ukuran, huruf kapital, warna aksen, posisi logo, ukuran panel, label, dan kredit.
   - Butuh lebih bebas? Tombol **Edit** di atas kanvas membuka edit bebas seperti di Canva (lihat bagian di bawah).
   - Semua perubahan tersimpan otomatis.
3. **Ekspor** dengan Ctrl+Enter.
   - Pilih ukurannya di atas tombol Ekspor: **HD** (1080×1350, ukuran feed Facebook), **4K** (3072×3840), atau **HD + 4K** (bawaan, dua file sekaligus). Pilihan ini diingat, dan juga bisa diatur di Atur → Ukuran ekspor.
   - File 4K digambar ulang di ukurannya sendiri, bukan HD yang diperbesar: huruf dan bentuk tetap tajam, dan foto diambil dari file aslinya. Detail foto tidak bisa melebihi foto sumbernya. Namanya `…-4k.png`, sekitar 5–30 MB.
   - PNG terunduh dan tersimpan di `output/<tanggal>/`, bersama file `.txt` berisi caption + hashtag. Ekspor ulang menggantikan ekspor sebelumnya, jadi tidak ada file 4K lama di samping HD yang baru.
   - Kalau Chrome bertanya "unduh beberapa file?", pilih **Izinkan**. Cukup sekali, karena HD + 4K mengunduh dua file.
   - Caption sekaligus tersalin ke clipboard. **Salin gambar** menyalin ukuran paling tajam yang dipilih.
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
| E | buka edit bebas |
| seret area kosong · Spasi+seret · scroll | geser papan |
| Ctrl+scroll · Ctrl+= · Ctrl+- | zoom papan |
| Shift+1 · Ctrl+0 · klik dua kali di papan | papan pas di layar |
| Shift+0 | papan ukuran asli (100%) |
| Ctrl+\ | buka atau tutup sidebar (di halaman mana saja) |

## Edit bebas (opsional, seperti Canva)

Tombol **Edit** di atas kanvas (atau tekan E) membuka mode edit bebas. Kalau tidak diklik, editor tetap bekerja seperti biasa dengan template.

- Desain post dibekukan jadi lapisan: foto, panel, judul, label, logo, alamat halaman. Judul, label, kredit, dan alamat halaman tetap tersambung ke post, jadi mengetik judul di kanvas juga mengubah judul post-nya.
- **Pilih dan pindah:** klik untuk memilih, seret untuk memindah. Lapisan menempel ke tepi gambar dan ke lapisan lain; tahan Alt supaya bebas.
- **Ukuran dan putaran:** pegangan sudut mengubah ukuran dengan proporsi tetap (teks ikut membesar), pegangan sisi meregang, pegangan bulat memutar (menempel tiap 45°, dengan Shift tiap 15°).
- **Ketik dan atur isi:** klik dua kali di teks untuk mengetik langsung (Ctrl+Enter simpan, Esc batal). Klik dua kali di foto atau gambar untuk mengatur isinya (scroll untuk zoom).
- **Bilah atas:** tambah Teks, Kotak, Lingkaran, Garis, atau Gambar; font, ukuran, warna, sorotan, rata; transparansi; Posisi (rata dan urutan lapisan); urungkan dan ulangi; **Kembali ke template**; **Selesai**.
- **Panel kanan "Edit bebas":** daftar lapisan (sembunyikan, kunci) dan semua angkanya: X, Y, lebar, tinggi, putaran, tepi, bayangan, dan lain-lain.
- **Pintasan:** Delete hapus, panah geser (Shift = 10 px), Ctrl+Z dan Ctrl+Y, Ctrl+D gandakan, Enter mulai mengetik, Esc lepas pilihan.
- Ekspor memakai desain bebas itu. **Kembali ke template** membuang editan bebas setelah ditanya dulu. Ganti template atau variasi juga bertanya dulu.

## Kirim ke Studio (bookmark untuk Facebook)

Facebook menyusun halaman postingan hanya untuk orang yang login, jadi studio (yang tidak login) sering tidak mendapat fotonya. Bookmark **Kirim ke Studio** berjalan di browser kamu sendiri yang sudah login. Ia mengambil foto terbesar yang sedang tampil di layar, caption, dan link postingannya, lalu membuka studio dengan data itu. Datanya hanya dikirim ke studio di laptop ini.

**Memasang (sekali saja):**

1. Buka halaman **Kirim** di studio (http://localhost:3000/kirim), atau lihat strip "Facebook" di halaman Studio.
2. Seret tombol **Kirim ke Studio** (yang berpita kuning) ke bookmark bar browser. Kalau bookmark bar tidak kelihatan, tekan Ctrl+Shift+B.
3. Tidak bisa diseret? Klik **Salin kodenya**, lalu klik kanan bookmark bar → *Tambahkan halaman…*, beri nama `Kirim ke Studio`, dan tempel kodenya di kolom URL.

**Memakai:**

1. Di Facebook, buka postingannya atau klik fotonya sampai tampil besar. Kalau captionnya panjang, klik *Lihat selengkapnya* dulu.
2. Klik bookmark **Kirim ke Studio**. Studio terbuka di tab baru dan langsung masuk ke editor.
   - Deskripsinya ikut terbaca: di feed dari teks postingan, di penampil foto dari deskripsi di samping foto (komentar dan tombol tidak ikut). Deskripsi yang terpotong dibuka dulu lewat *Lihat selengkapnya*, jadi yang terkirim utuh.
   - Kalau deskripsinya berbahasa lain (Inggris, Jepang, Mandarin, …), studio langsung **menerjemahkannya** ke bahasa Indonesia: judul dan caption adalah terjemahannya, bukan tulisan ulang. Di editor muncul tanda *terjemahan · Inggris*, dan teks aslinya tetap bisa dilihat di bagian Terjemahkan. Ini berlaku juga untuk link dan upload dengan teks. Butuh AI; bisa dimatikan di Atur → Caption.
3. Mau memakai sebagian teks saja? Blok teksnya dulu sebelum klik. Teks yang diblok dipakai sebagai teks postingan.

**Kalau gagal:** halaman Kirim menampilkan alasannya. Klik kanan fotonya di Facebook → **Salin gambar**, kembali ke tab studio itu, lalu tekan Ctrl+V. Caption dan link dari bookmark tetap dipakai.

Catatan:

- Bookmark membawa kunci yang hanya dikenal browser ini. Kiriman tanpa kunci yang cocok (bookmark lama, atau halaman yang dibuka situs lain) ditanyakan dulu sebelum diimpor. Kalau data browser untuk localhost dihapus, pasang ulang tombolnya.
- Kalau studio dibuka di port lain, pasang tombolnya dari port itu.
- Bookmark ini juga jalan di situs lain (berita, Instagram, X). Yang diambil selalu foto terbesar yang terlihat di layar.

## Halaman

Sidebar di kiri bisa dibuka (ikon dan nama) atau ditutup (ikon saja, namanya muncul saat mouse di atas ikon) lewat tombol di bawahnya atau Ctrl+\. Pilihannya diingat browser. Semua halaman memenuhi lebar jendela, juga di layar yang sangat lebar: kartu post dan template menambah kolom, bagian Pengaturan berjajar.

- **Studio**: tempel link, antrean draft, pratinjau template berikutnya.
- **Kirim** (`/kirim`): tempat bookmark Kirim ke Studio mendarat, sekaligus cara memasangnya.
- **Batch**: banyak link/gambar sekaligus. Unduh semuanya sebagai ZIP (PNG + `.txt` per post), atau simpan semua ke `output/`. Keduanya memakai ukuran ekspor dari Atur (HD, 4K, atau keduanya).
- **Video**: dari satu post, video fakta (kolase kertas, tanpa keranjang), video keranjang (rekaman sendiri + kartu fakta), video animasi (dibuat secret-animation lewat antrean Ruang Produksi), dan video motion (rekamanmu + motion graphics UI yang mengikuti ketukan lagu), plus momen fenomena alam siap pakai (lihat bagian Video TikTok).
- **Afiliasi**: video keranjang untuk seminggu sekaligus: etalase produkmu, rencana mingguan, sesi rekam dengan upload sekaligus, antrian render, paket posting, dan hasilnya (lihat bagian Afiliasi).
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

Video TikTok memakai Instrument Serif (OFL) dan Permanent Marker (Apache 2.0), ditambah Montserrat, Anton, dan Bebas Neue.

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

**Terjemahkan teks dari halaman lain** (editor → bagian **06 Terjemahkan**, perlu AI)

- Tempel judul dan/atau deskripsi aslinya, dalam bahasa apa saja (Inggris, Mandarin, Korea, Jepang, …). Pilih **Terjemahkan ke**: Indonesia (santai) atau English. Tekan **Terjemahkan**, atau Ctrl+Enter di kotaknya.
- Bedanya dengan tombol AI biasa: ini terjemahan, bukan tulisan baru. Semua fakta, nama, angka, dan urutan cerita tetap ada; kalimatnya disusun ulang supaya enak dibaca. Hashtag, tautan, dan ajakan follow dari halaman asal dibuang.
- Hasilnya mengganti judul dan caption post: 5 pilihan judul (yang pertama paling dekat dengan judul asli) dan caption terjemahan deskripsi lengkap. Ditulis sekalian dalam bahasa Indonesia dan Inggris, jadi tombol **ID / EN** langsung bisa dipakai.
- Bahasa asal yang dikenali dan model yang menerjemahkan tertulis di bawah tombol dan di catatan post.
- Kalau post belum punya teks sumber, teks yang ditempel disimpan sebagai **Teks postingan** di bagian Sumber. *Ambil dari sumber* mengisi kotak deskripsi dengan teks sumber yang sudah ada.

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

## Video TikTok (afiliasi)

Menu **Video** membuat tiga jenis video dari satu post. Alasannya aturan TikTok Shop Indonesia: *"Kami melarang konten yang bersumber dari pengguna lain, platform lain, atau materi berhak cipta, serta konten yang tidak direkam secara langsung"*. Konten yang isinya sebagian besar gambar diam atau adegan statis tanpa interaksi suara juga dihitung berkualitas rendah.

| | Video fakta | Video keranjang | Video animasi |
|---|---|---|---|
| Isi | kolase kertas dari post: judul, fakta, pertanyaan | rekamanmu sendiri dengan produk asli + kartu fakta dari studio | animasi 3D buatan sendiri dari fakta post |
| Keranjang kuning | **tidak boleh** (animasi, foto dari halaman lain) | boleh | **tidak boleh** (animasi) |
| Gunanya | jangkauan dan pengikut | penjualan afiliasi | jangkauan dan pengikut |
| Dibuat oleh | studio, penuh | kamu merekam, studio menulis naskah dan menyusun videonya | Claude Code dengan secret-animation, lewat antrean Ruang Produksi |

Editor video ditata seperti editor video di komputer dan memenuhi jendela: panel media di kiri, pratinjau 9:16 di tengah, properti dan rencana di kanan, lalu alat dan timeline selebar layar di bawah. Garis di atas timeline bisa ditarik naik-turun: timeline makin tinggi, frame dan gambar kecil di dalamnya ikut membesar (pratinjau mengecil, dan sebaliknya). Panah atas/bawah saat garisnya dipilih juga menggesernya, klik dua kali mengembalikan tinggi awal, dan tingginya diingat per tab.

**Video fakta** (tab pertama)

- Naskah awal langsung jadi tanpa AI. **Tulis dengan AI** menulis ulang naskah, ide produk, dan caption dalam bahasa Indonesia santai.
- Jenis adegan: Judul, Fakta, Angka, Zoom, Tanggal (sobekan kalender), Daftar (kertas bergaris dengan centang), dan Penutup. Teks di layar pakai `*bintang*` untuk stabilo.
- Panel kiri berisi jenis adegan; klik salah satunya untuk menambah adegan itu setelah adegan yang dipilih.
- **Timeline adegan** di bawah: klik untuk memilih, seret untuk mengubah urutan, tarik ujung kanan untuk mengubah lamanya (1,5–12 detik). Panah kiri/kanan pindah adegan.
- Tampilan: warna kertas, foto berwarna atau cetak koran, stempel, akun di akhir, kredit foto, dan suara kertas.
- **Render video** menghasilkan MP4 1080×1920 24 fps di `output/tiktok/<tanggal>/`, plus `.txt` berisi caption dan naskah suara.

**Video keranjang** (tab kedua)

1. **Produk.** Pilih satu ide. Ide ditulis dengan konsep *alat untuk melihat atau merasakan fakta itu sendiri*. Kata kuncinya bisa diklik untuk disalin, lalu cari produknya di TikTok Shop. Tulis nama produk persis seperti di keranjang.
2. **Naskah rekam.** Pilih cara merekam:
   - **Buktikan sendiri**: pakai produknya untuk melihat faktanya.
   - **Coba di rumah**: kit atau eksperimen.
   - **Jawab pertanyaan**: balas komentar penonton dengan video.
   - **Hasil asli di kamarku**: review jujur.
   - **Momen fenomena**: siapkan perlengkapan sebelum fenomena alam.

   Studio menulis daftar shot: apa yang direkam, apa yang diucapkan, dan teks di layar. Pilihannya offline atau AI. Bagian "(isi sendiri: …)" diisi dengan pengalamanmu sendiri.
3. **Rekam** dengan HP. Bacakan naskahnya lewat **Teleprompter**: spasi untuk mulai, panah untuk kecepatan, Esc untuk tutup. Bisa juga **Salin** naskahnya ke aplikasi teleprompter di HP.
4. **Impor rekamannya.** Tekan **Impor** di panel Media, atau seret file ke panel Media atau langsung ke timeline. Maksimal 8 file dan 1 GB per file. Formatnya MP4, MOV, M4V, WEBM, atau MKV. Rekaman tersimpan di `data/clips/`.
   - Video mendatar dipotong ke tengah jadi 9:16.
   - Video HDR dari iPhone diubah ke warna biasa.
   - Saat upload, ffmpeg mencari bagian yang ada suaramu.
5. **Edit otomatis.** Tiga sakelar, semuanya menyala dari awal (Potong jeda dan Ratakan suara ada di tab **Properti** saat tidak ada yang dipilih, Subtitle di tab **Subtitle** panel Media):
   - **Potong jeda**: bagian diam di awal dan akhir rekaman dibuang. Jeda di tengah yang lebih dari ±0,7 detik dipendekkan jadi tarikan napas singkat; jeda pendek dibiarkan supaya irama bicaramu tetap. Berapa detik yang terpotong tertulis di tiap rekaman.
   - **Ratakan suara** ke sekitar −14 LUFS, kira-kira sekeras kebanyakan video TikTok.
   - **Subtitle dari ucapanmu**: tekan *Buat subtitle dari ucapan*. Gemini mendengarkan rekamanmu (hanya suaranya, sebagai MP3 kecil; perlu `GEMINI_API_KEY`) dan menulis subtitle per 4 kata. Periksa ejaannya di *Ucapan di …* sebelum render. Sekalian, kartu fakta dipindah ke saat kata-katanya kamu ucapkan, dengan jeda baca minimal 1,2 detik per kartu. *Samakan kartu dengan ucapan* mengulang pemindahan itu saja.
6. **Teks di layar.** Kartu fakta diambil dari naskah. Tab **Teks** di panel Media menambah kartu atas atau bawah di playhead dan mengisi ulang dari naskah. Tiap kartu bisa diatur waktunya dan diletakkan di pita atas atau bawah, supaya produk di tengah tetap terlihat. Subtitle otomatis naik ke atas kartu yang sedang di bawah.
7. **Edit di timeline**, seperti editor video di komputer. Timeline punya empat lajur: Video, Teks, Subtitle, dan Musik. Arahkan mouse ke tombol mana pun untuk melihat namanya dan pintasannya; tekan **?** untuk daftar semua pintasan.
   - **Putar** dengan Spasi atau tombol putar di bawah pratinjau. Rekamanmu diputar potongan demi potongan dengan kecepatan, volume, dan cerminnya, lengkap dengan kartu, subtitle, dan musik. Saat dijeda, layar menampilkan gambar persis seperti hasil render. Panah kiri/kanan maju-mundur 1 frame (Shift: 1 detik), panah atas/bawah melompat ke potongan sebelumnya/berikutnya, Home/End ke awal/akhir. Timecode tertulis jam:menit:detik:frame.
   - **Klip dari panel Media**: seret ke timeline untuk menaruhnya di titik itu, atau tekan **+** di kliknya untuk menaruhnya setelah potongan di playhead. Satu rekaman boleh dipakai berkali-kali.
   - **Alat**: Pilih (A) untuk menggeser dan memangkas, Pisau (B) untuk membelah di titik yang diklik.
   - **Belah** (Ctrl+B atau S) di playhead. **Hapus kiri** (Q) dan **Hapus kanan** (W) membuang bagian sebelum atau sesudah playhead. **Tarik tepi** potongan untuk memangkas, **seret** potongan untuk mengubah urutan. **Hapus** (Delete), **Gandakan** (Ctrl+D), **Cerminkan**.
   - **Urungkan** (Ctrl+Z) dan **Ulangi** (Ctrl+Shift+Z atau Ctrl+Y), sampai 100 langkah.
   - **Penanda** (M) di playhead tampil di penggaris; klik untuk ke sana, klik dua kali untuk menghapus.
   - **Snap** (N, ikon magnet): tepi yang ditarik menempel ke playhead, potongan, kartu, dan penanda.
   - **Kepala lajur**: matikan suara rekaman atau musik, sembunyikan kartu atau subtitle (berlaku juga di hasil render), dan kunci lajur supaya tidak tergeser tanpa sengaja.
   - **Properti** (panel kanan) menampilkan yang dipilih: potongan (kecepatan 0,5×–2×, volume suara 0–200%, cermin), kartu (teks, pita atas/bawah, mulai, lama), atau musik (volume). Tanpa pilihan, isinya data proyek dan edit otomatis. Naskah, produk, caption, dan daftar cek ada di tab **Rencana**.
   - **Musik** (tab Audio; MP3, M4A, AAC, WAV, OGG) diputar berulang di bawah suaramu, dengan fade di awal dan akhir. Untuk video keranjang, pakai hanya musik yang boleh kamu pakai untuk promosi. Paling aman tambahkan musik dari pustaka musik komersial TikTok di aplikasinya saat posting.
   - Zoom timeline dengan slider, tombol − +, Ctrl+scroll, atau Ctrl+= / Ctrl+- (Ctrl+0 pas di layar).
   - Begitu diedit, timeline tidak lagi mengikuti urutan rekaman. Rekaman baru ditambahkan di ujungnya. **Atur ulang** mengembalikan timeline ke urutan rekaman (potong jeda tetap berlaku).
8. **Render.** Hasilnya MP4 1080×1920 30 fps dengan suaramu sendiri (dan musik, kalau ada), persis seperti timeline, plus `.txt` berisi caption, produk, naskah, dan daftar cek.
9. **Di TikTok:** unggah, lalu **Tambahkan tautan → Produk**, dan pilih produk yang sama persis.

**Momen fenomena alam**

- Di menu Video ada momen siap pakai, misalnya hujan meteor Geminid 13–14 Desember 2026.
- Gambar langit malamnya digambar studio sendiri, jadi tidak memakai foto siapa pun.
- Sumber faktanya ada di halaman momen.
- Momen hilang dari menu setelah tanggalnya lewat.

**Video animasi** (tab ketiga, lewat secret-animation)

Animasi buatan sendiri, dari post atau tanpa post. Videonya dibuat oleh secret-animation (mesin animasi di WSL) lewat antrean yang sama dengan tombol Produksi di Ruang Produksi (`E:\facebook-project\transform-ui`).

Ada dua tempat untuk membuatnya:

- **Dari post**: buka post di menu Video, lalu tab **Video animasi**.
- **Tanpa post**: tombol **Video animasi baru** di kepala menu Video (`/video/animasi`). Bawaannya **Umum** + **VO saya**, jadi cukup upload VO lalu kirim.

Semua video animasi, dari post maupun tanpa post, terdaftar di menu Video bagian **Video animasi** beserta statusnya.

1. Pilih **jenis video**:
   - **Penjelas fakta**: cek **Isi yang diceritakan**. Isinya diambil dari judul dan adegan video fakta (atau dari caption), satu fakta per baris. Tanpa post, tulis faktanya sendiri. Hanya yang tertulis di sini yang boleh masuk video, jadi cek angka dan namanya. **Ambil dari post** mengisinya ulang.
   - **Iklan produk**: cerita animasi yang memperkenalkan produk (masalah, jalan keluar, cara pakai, hasil, ajakan). Isi **Produk**, **Poin produk**, **Untuk siapa**, dan **Jangan diklaim**. Isiannya diambil dari produk video keranjang post itu kalau sudah ada.
   - **Umum**: cerita bebas, tanpa produk dan tanpa keranjang. Dengan VO saya tidak ada yang wajib diisi, karena ceritanya ikut VO. **Ide cerita** boleh diisi untuk gambaran adegan. Tanpa VO, tulis idenya, lalu Claude Code menulis narasi dan adegannya. Judulnya diambil dari baris pertama ide, kata pertama VO, atau nama file VO.
2. Pilih **suara**:
   - **VO saya**: upload rekaman suaramu (MP3, M4A, WAV, OGG, FLAC, atau video yang dipakai suaranya saja, paling panjang 3 menit). Videonya dibuat mengikuti VO itu: panjangnya, kata-katanya, dan jeda napasnya. Claude Code mendengarkannya, mengukur waktu tiap kata, lalu membayangkan satu adegan untuk tiap kalimat. Suaramu dipakai apa adanya, tanpa suara AI.
   - **Kata-kata di VO** boleh dikosongkan. Tempel naskahmu, atau klik **Tulis dengan Gemini** supaya Gemini menuliskannya beserta waktunya. Ini hanya dijalankan kalau diklik, karena suaranya dikirim ke Google.
   - Atau suara AI: **VO AI + tanpa VO** (dua file), **VO AI**, atau **Tanpa VO**.
3. Pilih tampilannya:
   - **gaya**: Motion graphics 3D seperti E01, Diorama 3D, atau Cerita dengan tokoh (tokoh 3D mengalami masalahnya lalu menemukan jalan keluarnya);
   - **rasio**: 9:16, 1:1, atau 4:5;
   - **durasi**: 20–60 detik, atau ikut VO;
   - **bahasa** dan **warna** (palet halaman atau bebas);
   - **subtitle di gambar**: file SRT selalu ikut, jadi teksnya tetap bisa diunggah sebagai CC.

   Brief dan pilihan ini diingat browser per post. VO yang belum dikirim disimpan studio di `data\animasi\_draft\<post>\`.
4. **Kirim ke produksi** menulis `hasil-render\_antrian\E02.json` (seri video penjelas: E02, E03, …). VO-nya ikut pindah ke `data\animasi\E02\`. Isi permintaannya prompt lengkap: brief, pilihan, VO dan transkripnya, sumber, foto post sebagai referensi, aturan halaman fakta atau iklan, dan perintah `status.py` untuk mencatat progres.
5. **Claude Code di VS Code** yang memantau antrean mengambilnya dan membuat videonya. Belum ada yang memantau? Minta ke Claude Code: "pantau antrean produksi". Bisa juga **Salin prompt**, lalu tempel di chat Claude Code.
6. Tab ini mengikuti langkahnya: Naskah, Suara, Cek, Sampul, Render, Catatan, Salin. Selama dikerjakan, layar tengah menampilkan prosesnya dan memperbaruinya sendiri setiap beberapa detik:
   - frame terakhir yang selesai dirender;
   - jumlah frame, persentase, dan perkiraan sisa waktu;
   - tahap yang sedang jalan (misalnya "Menempel subtitle ke gambar");
   - riwayat langkah beserta jamnya.

   Pipeline menulisnya ke `hasil-render\E02\data\progress.json` (frame dari `frames_progress.py`). Setelah selesai, tab ini memutar hasilnya dari `hasil-render\E02\`, lengkap dengan sampul, caption siap salin, SRT, dan tombol unduh. VO yang dikirim juga bisa diputar di sana. Kalau Ruang Produksi sedang jalan, ada tautan ke halaman videonya di sana.

Permintaan yang belum diambil bisa **dibatalkan**. VO-nya kembali ke form, jadi bisa langsung dikirim lagi. Permintaan yang dibatalkan dari Ruang Produksi tampil "Tidak ada di antrean" dan bisa dihapus dari daftar.

Studio hanya menulis permintaan di `_antrian`. Folder `hasil-render\E0x\` ditulis pipeline.

Aturan di promptnya:

- penjelas fakta: fakta hanya dari brief, VO, dan sumbernya;
- iklan produk: klaim hanya dari VO dan poin produk, tanpa "pasti", "paling", atau janji kesehatan, dan tanpa yang ada di Jangan diklaim. Produknya digambar sendiri, tanpa foto resmi atau logo merek lain;
- gambar buatan sendiri, foto post hanya referensi;
- **tanpa keranjang kuning**, juga untuk iklan. TikTok Shop tidak mengizinkan konten animasi membawa keranjang. Pakai iklan animasi untuk memperkenalkan produknya, lalu arahkan penonton ke video rekaman produkmu yang berkeranjang;
- hook di 2 detik pertama;
- penutup: pertanyaan (fakta) atau kartu produk dengan ajakan (iklan), lalu nama akun.

**Video motion** (tab keempat: videomu + motion graphics)

Rekamanmu sendiri diberi motion graphics. Yang mengerjakan Claude Code, lewat antrean yang sama dengan Video animasi. Ada tiga gaya:

- **Editorial** (bawaan, dari contoh video yang kamu kirim):
  - rekamanmu berselang dengan ilustrasi motion graphics penuh layar yang menunjukkan isi ucapanmu (mockup HP, bar prompt yang mengetik, panel kode, diagram, kata besar di latar lime atau gelap);
  - tulisan raksasa berdiri **di belakangmu**, karena orangnya dipotong per frame;
  - kartu UI kecil melayang di dada;
  - transisi sapuan lengkung, kartu yang membesar dengan latar blur, atau geser cepat;
  - subtitle Poppins putih di bawah dagu.

  Contoh jadinya M01.
- **Podcast** (dari contoh video podcast yang kamu kirim):
  - caption kinetik: satu kata kunci per potongan ditulis besar dengan huruf miring emas, kata lainnya kecil, tebal, putih;
  - di bagian penting videomu mengecil ke jendela membulat di atas kertas krem, dengan stiker ilustrasi di lingkaran lime;
  - chip lime ("Langkah 1", kata kunci), halo stiker di belakang kepala, dan sesekali judul penuh layar di kertas krem.
- **UI motion**: satu bentuk yang terus berubah, misalnya tombol → loader → centang → dynamic island → music player → slider → toggle → tab → grafik → ⌘K → toast, lalu kembali ke tombol. Bentuknya berubah di setiap ketukan lagu dan digerakkan kursor dengan klik dan drag sungguhan.

Ada dua tempat untuk membuatnya:

- **Dari post**: buka post di menu Video, lalu tab **Video motion**.
- **Tanpa post**: tombol **Video motion baru** di kepala menu Video (`/video/motion`).

0. **Gaya**: Editorial, Podcast, atau UI motion (lihat di atas). Bagian State UI dan Cara gabung hanya muncul untuk UI motion.

   Editorial dan Podcast dibuat dengan skill `video-motion` di `animation-skills`: satu berkas `edit.json` per video dan satu perintah per langkah. Efek visual dan color grading dipilih di nomor 8b dan 8c.
1. **Video**: MP4, MOV, M4V, WEBM, atau MKV, paling panjang 10 menit.
2. **Lagu** bebas royalti, misalnya dari Mixkit (tombol **Cari di Mixkit**): MP3, M4A, WAV, OGG, atau FLAC. Untuk UI motion pilih sekitar 120 BPM: ketukannya diukur, dan di setiap ketukan ada gerakan. Tanpa lagu, ketukannya 120 BPM tetap dan tanpa musik. Untuk editorial, lagu opsional dan diletakkan pelan di bawah suaramu.
3. **8–12 state UI** (UI motion). Urutannya tetap seperti rantai di skill dan kembali ke state pertama, jadi videonya bisa diulang mulus. Geser progress dan volume slider selalu ikut music player.
4. **Warna**:
   - **Hitam-putih**: hitam dan putih murni, seperti contoh skill.
   - **Satu aksen**: hitam-putih dengan satu warna.
   - **Bebas**: pilih sampai 6 warna, urutannya dari yang paling banyak dipakai. Kalau tidak memilih, Claude Code menyusun palet dari warna videomu. Warnanya tetap rata, tanpa gradien atau glow.
5. **Cara gabung**:
   - **UI di atas video**: bentuknya melayang di bagian rekaman yang kosong, tidak menutupi wajah atau produk.
   - **Video di dalam bentuk**: kanvas abu-abu hangat, dan rekamanmu diputar di dalam bentuk saat jadi player atau island.
6. **Ukuran** (ikut video, 9:16, atau 1:1 1440×1440) dan **suara asli video** (pelan di bawah lagu, asli, atau mati).
7. **Penempatan**:
   - **Awal sampai akhir**: UI ikut dari detik pertama sampai videonya habis.
   - **Di awal**: satu putaran 7 bar (sekitar 14 detik), lalu video berlanjut tanpa UI.
   - **Rentang**: dari detik sekian sampai detik sekian. Di luar rentang itu video tampil bersih.

   Rentang yang panjang punya pilihan isi:
   - **Satu alur**: state disebar mengikuti isi videomu tanpa pengulangan, paling panjang 64 bar (sekitar 2 menit). Rentang yang lebih panjang mengulang alur itu.
   - **Diulang**: putaran 7 bar yang sama berulang dengan sambungan mulus.

   Di bawah pilihannya tertulis rentang dan jumlah bar pada 120 BPM.
8. **Subtitle** dari ucapan di videomu (muncul kalau videonya bersuara):
   - **Pakai**: ditulis di layar, rendah dan tidak menabrak UI, dengan kata yang sedang diucapkan diberi warna aksen.
   - **Tanpa**: hanya UI.
   - **Keduanya**: dua file dari render yang sama, dengan dan tanpa subtitle.

   Subtitle mengikuti persis yang terdengar dan ikut sebagai file .srt.

   8b. **Color grading**:
   - **Tanpa** (bawaan): warna rekamanmu tetap seperti aslinya.
   - **Pakai**: grade sinematik. Sorotannya hangat, bayangannya teal, dan kontrasnya filmik. Hanya rekamanmu yang di-grade; ilustrasi dan teks tidak.

   8c. **Efek visual**: tombol yang bisa dinyalakan atau dimatikan satu per satu. Efeknya mengikuti potongan dan bunyi.
   - **Glare transisi** (nyala): sapuan cahaya diagonal yang hangat melintas di setiap potongan.
   - **Zoom blur** (nyala): blur radial singkat tepat di potongan.
   - **Glitch** (nyala): warna RGB terbelah sesaat di kata ancaman.
   - **Getar** (mati): layar bergetar saat kata besar atau cap mendarat.
   - **Kilat** (mati): kilatan putih singkat saat kata besar mendarat.
9. **Teks di UI** (opsional): hanya kata yang kamu tulis dan kata UI umum. Kalau di catatan kamu minta UI "berdasarkan video", kata-katanya diambil dari ucapanmu, tanpa klaim tambahan.

Lalu **Kirim ke produksi**. Prosesnya dua tahap:

1. **Rencana**:
   - **Editorial dan Podcast**: daftar segmen. Tiap segmen berisi kapan kamu tampil, kapan ilustrasi apa, kata yang berdiri di belakangmu, kartu, dan transisinya.
   - **UI motion**: daftar state di grid ketukan lagu, satu putaran (7 bar, atau sepanjang rentang kalau memilih satu alur).

   Belum ada render di tahap ini. Rencananya tampil di tab ini dengan tombol **Setujui & render** dan **Minta ubah rencana**.
2. **Render** (setelah disetujui): Claude Code menulis animasinya dan mengecek satu frame per ketukan (tampil di tab ini). Setelah itu ia merender 60 fps dengan motion blur dan menggabungkannya dengan videomu. Kalau subtitle dibuat keduanya, di atas pemutar ada pilihan **Dengan subtitle / Tanpa subtitle**.

ID-nya seri M (`hasil-render\_antrian\M01.json`, hasil di `hasil-render\M01\`). Video dan lagu yang belum dikirim disimpan di `data\motion\_draft\<post>\`, lalu pindah ke `data\motion\M01\`. Permintaan yang belum dikerjakan, atau rencana yang belum disetujui, bisa dibatalkan; video dan lagunya kembali ke form.

**Aturan TikTok yang perlu diingat.** Aturannya sering berubah, jadi cek lagi di aplikasi.

- **Syarat keranjang.** Minimal 600 pengikut untuk video (1.000 untuk LIVE), 18 tahun ke atas dengan KTP, dan aktif posting dalam 28 hari terakhir. Di bawah 5.000 pengikut, maksimal 3 video berkeranjang per hari.
- **Video berkeranjang.** Direkam sendiri, produk fisik terlihat, suaramu sendiri. Teks tidak menutupi produk, tidak ada klaim berlebihan, dan tidak ada ajakan beli di luar TikTok Shop.
- **Label AI.** Konten dengan suara atau visual AI wajib diberi label AIGC.
- **Topik sensitif.** Topik bencana, perang, atau korban tidak dibuatkan produk.

## Afiliasi (video keranjang seminggu sekaligus)

Menu **Afiliasi** mengotomatiskan semua langkah video keranjang, kecuali dua yang memang harus kamu lakukan sendiri: merekam produk aslinya dan memasang link produk saat posting.

1. **Etalase.** Isi produk yang kamu punya atau sampelnya:
   - nama persis seperti di keranjang;
   - **kata kunci pencarian**, yaitu yang diketik pembeli di TikTok, misalnya "mainan kucing";
   - kata kunci di TikTok Shop;
   - **topik** yang cocok (Kucing, Satwa liar, Langit, …);
   - cara merekam.

   Bagian *Saran dari kontenmu* mengusulkan produk dari topik post-mu.
2. **Buat rencana.** Studio memasangkan post-mu (dan momen fenomena alam) dengan produk di etalase yang cocok topiknya:
   - satu video per hari;
   - satu produk paling banyak dua kali seminggu;
   - momen bertenggat diposting lebih dulu;
   - post yang sensitif, sudah punya rekaman, atau sudah punya video keranjang dilewati.

   Setiap video langsung mendapat naskah rekam yang dibuka kata kunci pencarian: diucapkan di kalimat pertama ("Lagi cari …?"), muncul di kartu pertama, dan membuka caption. **Tulis semua naskah dengan AI** menulis ulang semuanya satu per satu.
3. **Sesi rekam.** Video dikelompokkan per produk. Teleprompter bisa dijalankan per video atau untuk semua video satu produk, dan naskahnya bisa disalin untuk aplikasi teleprompter di HP.
4. **Upload sekaligus.** Selesai merekam, seret semua file sesi itu ke kotak upload produknya (atau tekan *Pilih rekaman*):
   - file diurutkan menurut nama dari HP (IMG_0007 sebelum IMG_0012), yaitu urutan rekam;
   - satu file per video, atau satu file per shot kalau jumlah file sama dengan jumlah shot; selain itu dibagi rata berurutan;
   - tujuan tiap file bisa diubah (atau *Lewati*) sebelum upload, dan satu video paling banyak 8 rekaman;
   - upload berjalan satu per satu; yang gagal bisa dicoba lagi.

   Upload satu per satu di editor tiap video juga tetap bisa. Edit otomatisnya (potong jeda, ratakan suara, subtitle) ada di editor itu.
5. **Render semua yang ada rekamannya.** Render berjalan di antrian, satu per satu. Antrian yang sama dipakai menu Video.
6. **Siap posting.** Unduh MP4, salin caption, dan salin kata kunci produk untuk *Tambahkan tautan → Produk*. Setelah diunggah, tekan **Sudah diposting**.
7. **Hasil.** Angka tiap video setelah tayang, dan apa artinya:
   - **Impor** file dari TikTok apa adanya (CSV atau XLSX; kolomnya dikenali dari judulnya, bahasa Indonesia atau Inggris):
     - *view per video*: TikTok Studio di komputer → Analitik → Konten → Unduh data;
     - *view harian akun*: Analitik → Ikhtisar → Unduh data (pilih 60 hari supaya ada masa sebelum video keranjang);
     - *klik produk, pesanan, komisi*: ekspor data video dari TikTok Shop (Pusat Afiliasi/Kreator).
   - Baris dicocokkan dengan video keranjangmu lewat tautan atau ID video, kalau tidak ada lewat caption. Tanggal saja tidak dipakai, karena video fakta dari post yang sama sering tayang di hari yang sama. Video yang cocok tapi belum ditandai otomatis jadi *Diposting*. Video lain di file yang sama jadi pembanding: berapa view video biasamu.
   - Tiap impor hanya mengisi angka yang ada di filenya (file Studio tidak punya pesanan, file TikTok Shop tidak punya suka), angka lain tetap.
   - **Isi sendiri** di tabel *Per video* juga bisa (boleh "12,3rb"), termasuk tautan videonya supaya impor berikutnya cocok pasti.
   - Yang ditampilkan: total view, klik, pesanan, dan komisi; grafik view harian akun dengan hari video keranjang tayang dan rata-rata sebelum vs sesudah video keranjang pertama (ada tampilan tabelnya); peringkat per produk, cara rekam, dan kata kunci; serta saran dalam kalimat biasa.
   - **Rencana berikutnya belajar dari hasil.** Produk yang sudah menghasilkan pesanan didahulukan; yang penontonnya banyak klik (≥1%) dinaikkan; yang sudah 2 video dengan banyak view tapi tanpa klik dikurangi. Tetap hanya untuk post yang cocok topiknya.

Data menu ini ada di `data/affiliate.json`. Videonya sendiri tersimpan di rencana video tiap post, jadi tab Video keranjang di menu Video menampilkan video yang sama. Produk dari etalase tetap dipilih walaupun naskah video fakta ditulis ulang.

## Folder

| Folder | Isi |
|---|---|
| `data/posts.json`, `data/brand.json` | semua post dan pengaturan |
| `data/media/` | foto sumber yang diimpor |
| `data/tessdata/` | data bahasa OCR (jangan dihapus, nanti diunduh ulang) |
| `output/YYYY-MM-DD/` | hasil ekspor: `neotivee-<judul>-<id>.png` (HD), `…-4k.png` (4K) + `.txt` |
| `data/video/` | rencana video TikTok per post atau momen (`<id>.json`) |
| `data/clips/<id>/` | rekaman sendiri untuk video keranjang, musiknya, dan buatan editor: salinan ringan untuk pemutar (`.proxy.mp4`) serta deretan gambar kecil untuk timeline (`.strip-54x96.jpg`) |
| `data/affiliate.json` | menu Afiliasi: etalase produk, rencana mingguan, hasil tiap video, view harian akun, dan pembanding video biasa |
| `output/tiktok/YYYY-MM-DD/` | video TikTok: `<judul>-<jam>.mp4` (fakta) dan `<judul>-keranjang-<jam>.mp4`, masing-masing dengan `.txt` |
| `data/animasi.json` | video animasi tiap post: ID (E02, E03, …), pilihan, dan prompt yang dikirim |
| `data/animasi/` | VO dari kamu: `_draft/<post>/` selama belum dikirim (`_draft/mandiri/` untuk video tanpa post), `E0x/` setelah dikirim (dibaca Claude Code dari WSL) |
| `data/motion.json` | video motion tiap post: ID (M01, M02, …), pilihan, tahap (rencana atau render), dan prompt terakhir yang dikirim |
| `data/motion/` | video dan lagu dari kamu: `_draft/<post>/` selama belum dikirim, `M0x/` setelah dikirim (dibaca Claude Code dari WSL) |
| `..\hasil-render\_antrian\E0x.json` | permintaan produksi ke secret-animation, dibaca Claude Code dan Ruang Produksi |
| `..\hasil-render\E0x\` | hasil video animasi (ditulis pipeline, dibaca studio) |
| `test-output/` | contoh render dari `npm run contoh` |

`data/` dan `output/` bisa dipindah dengan `NUXT_DATA_DIR` dan `NUXT_OUTPUT_DIR`. Folder hasil-render diatur dengan `NUXT_HASIL_DIR`, dan alamat Ruang Produksi dengan `NUXT_PRODUKSI_URL` (bawaan `http://localhost:3001`, karena port 3000 dipakai studio). Lihat `.env.example`.

## Pengecekan

```powershell
npm test             # semua tes, termasuk render contoh
npm run contoh       # render semua template ke test-output/
npm run typecheck    # cek tipe TypeScript (app + server)
```

Contoh postingan halaman lain (`tests/fixtures/contoh-sumber-kucing.png`) hanya ada di laptop studio dan tidak ikut di repo. Tanpa file itu, tes yang memakainya dilewati.

## Tampilan studio

Tampilan studio dirapikan dengan aturan [unslop](https://github.com/heydamir/unslop) karya Damir Sokolovsky ([@heydamir](https://x.com/heydamir), CC BY 4.0). Arahnya meja redaksi malam: tinta hangat, teks warna kertas, dan satu stabilo kuning seperti kata yang disorot di post neotivee. Aturan yang dipakai, supaya tampilan baru tetap seragam:

- **Kuning** hanya untuk kata yang disorot, satu aksi utama per layar, dan yang sedang dipilih. Angka urut, jumlah, dan meta pakai warna teks yang tenang.
- **Huruf:** sentence case (tanpa label huruf kapital berspasi lebar), ketebalan 400–600, tanpa miring untuk penekanan, dan ukuran dari skala (12, 13, 14, 15, …), bukan setengah piksel.
- **Jarak** kelipatan 4 px.
- **Ikon** satu set: 16 px di tombol, 18 px di navigasi, garis 1,5. Tombol yang hanya berisi ikon punya tooltip (`v-tip`) dengan nama dan pintasannya.
- **Tanpa** grain, glow, bayangan berwarna, gradien antarwarna, atau ungu "AI". Kalau sesuatu dibuat AI, cukup ditulis.
- **Gerak:** hanya untuk hal yang sedang berjalan (menyimpan, merender). Saat ditekan, tombol mengecil sedikit.
- **Judul tombol, label, dan judul halaman** tidak diakhiri titik, dan placeholder pendek tanpa elipsis.

Isi post dan video (template, kartu fakta, font Montserrat tebal) tidak ikut aturan ini, karena itu konten, bukan tampilan studio.

## Catatan soal konten

- **Watermark.** Studio ini tidak menghapus watermark atau logo kreator lain secara otomatis. Yang otomatis hanya memotong panel teks dari gambar sumber. Ada pilihan kredit sumber (Atur → Kredit sumber) untuk menuliskan asal foto di gambar.
- **Konten tidak orisinal.** Facebook menurunkan jangkauan dan monetisasi halaman yang kebanyakan isinya repost konten orang lain tanpa tambahan berarti. Mengganti template dan menulis ulang caption tidak mengubah penilaian itu. Yang dinilai adalah apakah kamu punya hak atas fotonya dan menambahkan sesuatu yang memang milikmu, seperti informasi, konteks, atau sudut pandang.
