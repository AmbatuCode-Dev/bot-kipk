/**
 * Alat bantu bot Telegram. Membaca TELEGRAM_BOT_TOKEN dan TELEGRAM_WEBHOOK_SECRET
 * dari .env, jadi bisa dipakai sebelum Google Sheets disiapkan.
 *
 * Pemakaian:
 *   pnpm telegram cek             cek token dan status webhook
 *   pnpm telegram profil          isi deskripsi bot dan hapus daftar perintah "/"
 *   pnpm telegram pasang <url>    pasang webhook, misalnya https://<domain>/api/webhook
 *   pnpm telegram lepas           lepas webhook (wajib sebelum mode polling)
 */
import { createTelegramClient } from '../src/telegram/client.js';

/** Tampil di layar kosong sebelum mahasiswa menekan tombol Mulai. Maksimal 512 karakter. */
const DESKRIPSI =
  'Halo! Ini bot FAQ Forum KIP-Kuliah UNJ.\n\nTekan tombol Mulai, lalu pilih topik untuk melihat jawaban seputar KIP-K: pencairan, syarat, dan lainnya. Kamu juga bisa langsung menulis pertanyaanmu.';

/** Tampil di profil bot dan saat link bot dibagikan. Maksimal 120 karakter. */
const DESKRIPSI_SINGKAT = 'Jawaban cepat seputar KIP-Kuliah UNJ, 24 jam. Tinggal pilih topik, tanpa perlu mengetik perintah.';

const [perintah, argumen] = process.argv.slice(2);
const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
const rahasia = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

function berhenti(pesan) {
  console.error(pesan);
  process.exit(1);
}

if (!botToken) berhenti('TELEGRAM_BOT_TOKEN belum diisi di .env. Buat bot lewat @BotFather lalu salin tokennya.');
const klien = createTelegramClient({ botToken });

async function cek() {
  const saya = await klien.panggil('getMe');
  console.log(`Token valid. Bot: ${saya.first_name} (@${saya.username})`);
  console.log(`Link untuk mahasiswa: https://t.me/${saya.username}`);
  const info = await klien.panggil('getWebhookInfo');
  if (info.url) {
    console.log(`Webhook terpasang: ${info.url}`);
    console.log(`Update menunggu: ${info.pending_update_count}`);
    if (info.last_error_message) console.log(`Error terakhir dari Telegram: ${info.last_error_message}`);
  } else {
    console.log('Webhook belum terpasang (siap untuk mode polling: pnpm dev:telegram).');
  }
}

async function profil() {
  await klien.panggil('setMyDescription', { description: DESKRIPSI });
  await klien.panggil('setMyShortDescription', { short_description: DESKRIPSI_SINGKAT });
  await klien.panggil('deleteMyCommands');
  console.log('Deskripsi bot diperbarui dan daftar perintah "/" dikosongkan.');
  console.log('Foto profil diatur manual lewat @BotFather: /mybots > pilih bot > Edit Bot > Edit Botpic.');
}

async function pasang(url) {
  if (!url || !url.startsWith('https://')) berhenti('Pemakaian: pnpm telegram pasang https://<domain>/api/webhook');
  if (!rahasia) berhenti('TELEGRAM_WEBHOOK_SECRET belum diisi di .env. Buat dengan: openssl rand -hex 32');
  await klien.panggil('setWebhook', {
    url,
    secret_token: rahasia,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true,
    max_connections: 10,
  });
  console.log(`Webhook terpasang ke ${url}`);
  console.log('Pastikan TELEGRAM_WEBHOOK_SECRET di hosting sama persis dengan di .env ini.');
}

async function lepas() {
  await klien.panggil('deleteWebhook', { drop_pending_updates: false });
  console.log('Webhook dilepas. Sekarang bot bisa dijalankan dengan polling: pnpm dev:telegram');
}

const daftar = { cek, profil, pasang: () => pasang(argumen), lepas };

if (!Object.hasOwn(daftar, perintah ?? '')) {
  berhenti('Pemakaian: pnpm telegram <cek | profil | pasang <url> | lepas>');
}

try {
  await daftar[perintah]();
} catch (err) {
  berhenti(`Gagal: ${err.message}`);
}
