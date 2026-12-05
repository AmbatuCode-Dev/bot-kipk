/**
 * Simulator chat lokal: mencoba alur percakapan bot di terminal, tanpa WhatsApp,
 * tanpa Telegram, dan tanpa kredensial. FAQ dibaca dari CSV hasil
 * "File > Download > CSV" pada tab FAQ, lalu diproses parseFaq dan handleMessage
 * yang sama dengan bot asli.
 *
 * Pemakaian:
 *   pnpm chat                       gaya WhatsApp, memakai scripts/contoh-faq.csv
 *   pnpm chat --telegram            gaya Telegram, lengkap dengan tombol
 *   pnpm chat path/ke/faq.csv       memakai ekspor Sheet sendiri (bisa digabung --telegram)
 *
 * Ketik /bukan-teks untuk meniru stiker atau gambar, dan keluar untuk berhenti.
 * Pada mode Telegram, ketik #1, #2, dan seterusnya untuk menekan tombol.
 */
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseFaq } from '../src/data/parseFaq.js';
import { handleMessage } from '../src/flow/handleMessage.js';
import { parseCsv } from './csv.js';

const argumen = process.argv.slice(2);
const modeTelegram = argumen.includes('--telegram');
const berkas = argumen.find((a) => !a.startsWith('--')) ?? fileURLToPath(new URL('./contoh-faq.csv', import.meta.url));

let faqs;
try {
  faqs = parseFaq(parseCsv(await readFile(berkas, 'utf8')), {
    logger: { warn: (pesan, data) => console.warn(`Peringatan: ${pesan} ${JSON.stringify(data)}`) },
  });
} catch (err) {
  console.error(`Gagal membaca ${berkas}: ${err.message}`);
  process.exit(1);
}

console.log(`${faqs.length} FAQ aktif dibaca dari ${berkas} (mode ${modeTelegram ? 'Telegram' : 'WhatsApp'})`);
console.log(
  modeTelegram
    ? 'Ketik pesan seperti mahasiswa, atau #nomor untuk menekan tombol. /bukan-teks meniru stiker, keluar untuk berhenti.\n'
    : 'Ketik pesan seperti mahasiswa. /bukan-teks meniru stiker atau gambar, keluar untuk berhenti.\n',
);

const deps = Object.freeze({ faqStore: Object.freeze({ getAll: async () => faqs }), kanal: modeTelegram ? 'telegram' : 'whatsapp' });
const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: 'Kamu> ' });
let nomor = 0;
let tombolTerakhir = [];

function buatCtx(baris) {
  nomor += 1;
  const dasar = { messageId: `lokal.${nomor}`, from: '6280000000000', timestamp: Math.floor(Date.now() / 1000) };
  const teks = baris.trim();

  if (teks === '/bukan-teks') return { ...dasar, type: 'other', text: '' };
  if (modeTelegram && teks === '/start') return { ...dasar, type: 'text', text: 'menu' };

  const tekan = /^#(\d+)$/.exec(teks);
  if (modeTelegram && tekan) {
    const dipilih = tombolTerakhir[Number(tekan[1]) - 1];
    if (!dipilih) return null;
    console.log(`(menekan "${dipilih.label}")`);
    return { ...dasar, type: 'pilihan', text: '', aksi: dipilih.aksi };
  }
  return { ...dasar, type: 'text', text: baris };
}

rl.prompt();
for await (const baris of rl) {
  if (baris.trim().toLowerCase() === 'keluar') break;

  const ctx = buatCtx(baris);
  if (!ctx) {
    console.log('\nTombol itu tidak ada di pesan terakhir.\n');
    rl.prompt();
    continue;
  }

  const { body, tombol = [] } = await handleMessage(ctx, deps);
  console.log(`\nBot>\n${body}`);

  tombolTerakhir = tombol.flat();
  if (tombolTerakhir.length > 0) {
    console.log('');
    tombolTerakhir.forEach((t, i) => console.log(`  [#${i + 1}] ${t.label}`));
  }
  console.log('');
  rl.prompt();
}
rl.close();
