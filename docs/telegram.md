# Panduan Bot Telegram

Bot ini bisa berjalan di Telegram dengan alur percakapan dan Google Sheets yang sama dengan versi WhatsApp. Perbedaannya, di Telegram mahasiswa **cukup menekan tombol**, tanpa mengetik nomor atau perintah `/`. Mengetik pertanyaan bebas tetap bisa.

Kanal dipilih lewat variabel `CHANNEL` di `.env` (`telegram` atau `whatsapp`). Kode WhatsApp tetap ada, jadi bisa dipakai lagi kapan saja dengan mengganti satu variabel.

## Alur yang dilihat mahasiswa

```
Mahasiswa membuka t.me/<bot> dan menekan Mulai
  └─ Bot: salam + notice privasi + tombol per kategori
       [Pencairan (2)] [Syarat (1)] ...
          └─ tekan kategori: menu berganti menjadi daftar pertanyaan (tanpa pesan baru)
               [1. Kapan dana KIP-K cair?] [2. Kenapa dana belum masuk?] [⬅️ Kembali ke menu]
                  └─ tekan pertanyaan: jawaban dikirim sebagai pesan baru
                       [⬅️ Pertanyaan lain: Pencairan] [📋 Menu utama]
```

- Tombol navigasi (kategori, kembali ke menu) **mengganti isi pesan menu**, jadi chat tidak penuh menu berulang.
- Jawaban dikirim sebagai **pesan baru**, jadi tetap tersimpan di riwayat chat.
- Bila hanya ada satu kategori aktif, menu langsung menampilkan pertanyaan.
- Mengetik "halo", "menu", nomor FAQ, atau pertanyaan bebas tetap dilayani seperti versi WhatsApp.
- Daftar perintah `/` dikosongkan (`pnpm telegram profil`), jadi mahasiswa tidak melihat menu perintah.

## 1. Membuat bot (sekali saja)

1. Buka [@BotFather](https://t.me/BotFather) di Telegram, kirim `/newbot`.
2. Isi nama tampilan, misalnya `FAQ KIP-K UNJ`, lalu username yang berakhiran `bot`, misalnya `FaqKipkUnj_bot`.
3. Salin token yang diberikan ke `.env`:

   ```
   CHANNEL=telegram
   TELEGRAM_BOT_TOKEN=123456789:AA...
   ```

4. Buat rahasia webhook dan isi `TELEGRAM_WEBHOOK_SECRET`. Nilainya dipakai juga untuk menyamarkan ID chat di log, jadi tetap wajib walaupun belum memakai webhook.

   ```bash
   openssl rand -hex 32
   ```

5. Cek token, lalu isi deskripsi bot dan kosongkan daftar perintah `/`:

   ```bash
   pnpm telegram cek
   ```

   ```bash
   pnpm telegram profil
   ```

6. Foto profil diatur manual lewat @BotFather: `/mybots`, pilih bot, **Edit Bot**, **Edit Botpic**. Logo Forum KIP-K cocok dipakai.

Token bot setara kata sandi. Simpan hanya di `.env` dan di environment hosting. Bila bocor, minta token baru lewat @BotFather (`/mybots`, **API Token**, **Revoke**).

## 2. Mencoba dari laptop (mode polling)

Mode ini tidak butuh domain, HTTPS, tunnel, atau deploy. Cukup `.env` berisi variabel Telegram dan Google Sheets.

```bash
pnpm dev:telegram
```

Buka link yang tampil di terminal, tekan **Mulai**, lalu coba tombolnya. Bot berhenti dengan `Ctrl+C`.

Polling tidak bisa berjalan bersamaan dengan webhook. Bila muncul pesan "Webhook masih terpasang", lepas dulu webhook-nya:

```bash
pnpm telegram lepas
```

Tanpa token sama sekali, alurnya juga bisa dicoba di terminal. Tekan tombol dengan mengetik `#1`, `#2`, dan seterusnya:

```bash
pnpm chat --telegram
```

## 3. Deploy ke Vercel (mode webhook)

1. Ikuti langkah Vercel di [`deploy.md`](deploy.md), tetapi isi environment variable `CHANNEL=telegram`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `GOOGLE_SA_JSON`, dan `SHEET_ID`. Variabel `WA_*` tidak perlu diisi.
2. Setelah deploy, pasang webhook dari laptop (memakai `.env` dengan token dan rahasia yang **sama persis** dengan di Vercel):

   ```bash
   pnpm telegram pasang https://<domain-vercel>/api/webhook
   ```

3. Cek statusnya. Bila Telegram gagal menghubungi server, alasannya tampil di sini:

   ```bash
   pnpm telegram cek
   ```

VPS juga bisa dipakai: jalankan `server.js` seperti di `deploy.md`, lalu pasang webhook ke `https://<domain>/webhook`.

## 4. Menjembatani dari WhatsApp forum

Mahasiswa terbiasa menghubungi forum lewat WhatsApp. Supaya mereka tidak perlu diarahkan satu per satu, pakai fitur bawaan **WhatsApp Business** di HP forum (gratis, resmi, tanpa risiko blokir):

1. Pastikan HP forum memakai aplikasi **WhatsApp Business**. Nomor WhatsApp biasa bisa dipindah ke WhatsApp Business tanpa ganti nomor dan tanpa kehilangan chat.
2. Buka **Alat Bisnis**, **Pesan Sambutan**, aktifkan, lalu isi misalnya:

   > Halo! Untuk pertanyaan umum seputar KIP-K (pencairan, syarat, jadwal), langsung tanya bot FAQ kami, 24 jam: t.me/FaqKipkUnj_bot
   >
   > Kalau belum terjawab, balas di sini dan admin akan membantu.

3. Isi juga **Pesan Di Luar Jam Kerja** dengan kalimat serupa, supaya pesan malam hari tetap diarahkan ke bot.

Tempat lain untuk menyebar link atau QR code bot: deskripsi grup WhatsApp angkatan, bio Instagram forum, poster di sekretariat, dan pengumuman pencairan. QR code bisa dibuat dari link `t.me/<username>`, atau lewat menu profil bot di aplikasi Telegram.

Link juga bisa diberi penanda asal, misalnya `t.me/FaqKipkUnj_bot?start=wa` atau `?start=ig`. Bot tetap membalas dengan menu biasa.

## 5. Pemecahan masalah

| Gejala | Kemungkinan penyebab |
|---|---|
| `pnpm telegram cek` gagal dengan 401 | `TELEGRAM_BOT_TOKEN` salah atau sudah di-revoke |
| `pnpm dev:telegram` berhenti dengan "Webhook masih terpasang" | Jalankan `pnpm telegram lepas` dulu |
| Bot tidak membalas setelah deploy | Jalankan `pnpm telegram cek` dan lihat "Error terakhir dari Telegram" |
| Log Vercel memuat `rahasia_webhook_salah` | `TELEGRAM_WEBHOOK_SECRET` di Vercel berbeda dengan yang dipakai saat `pnpm telegram pasang`. Samakan, lalu pasang ulang |
| Log `balasan_gagal` dengan `kodeError` 403 | Mahasiswa memblokir bot. Tidak perlu tindakan |
| Tombol berputar lama lalu tidak terjadi apa-apa | Server mati atau lambat. Cek log dan status webhook |
| Bot di grup tidak membalas | Disengaja: bot hanya melayani chat pribadi |
