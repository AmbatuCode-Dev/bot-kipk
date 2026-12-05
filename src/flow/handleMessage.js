import { findBestFaq } from './matcher.js';
import { normalize } from './normalize.js';
import {
  INFO_LAYANAN_HUMAS,
  PESAN_BUKAN_TEKS,
  PESAN_GANGGUAN,
  SALAM,
  formatJawaban,
  noticePrivasi,
  pesanSapaan,
  pesanTidakDikenali,
  profilKanal,
} from './messages.js';
import {
  PEMBUKA_TIDAK_DIKENALI_TOMBOL,
  PENGANTAR_TOMBOL,
  PESAN_BUKAN_TEKS_TOMBOL,
  TOMBOL_COBA_LAGI,
  TOMBOL_MENU,
  tampilanJawaban,
  tampilanMenu,
  tampilanPilihan,
} from './tampilan.js';

/** Pesan yang isinya hanya angka dianggap memilih nomor menu. */
const POLA_ANGKA = /^\d+$/;

/**
 * Kata yang membuat pesan dianggap sapaan atau permintaan menu, ditambah kata
 * panggilan yang biasa menyertainya. Draf, menunggu daftar final dari Analyst.
 * Ditulis dalam bentuk yang sudah dinormalisasi.
 */
const KATA_SAPAAN = new Set([
  'menu',
  'halo', 'hallo', 'helo', 'hai', 'hay', 'hi', 'hello', 'hei',
  'assalamualaikum', 'assalamu', 'alaikum', 'salam', 'wr', 'wb', 'warahmatullahi', 'wabarakatuh',
  'selamat', 'pagi', 'siang', 'sore', 'malam', 'permisi',
  'kak', 'ka', 'kakak', 'min', 'mimin', 'admin', 'bang', 'mas', 'mba', 'mbak',
]);

/** Sapaan bila setiap kata di pesan ada di KATA_SAPAAN, jadi "halo kak kapan cair" bukan sapaan. */
function adalahSapaan(teks) {
  return teks.split(' ').every((kata) => KATA_SAPAAN.has(kata));
}

/**
 * Pintu masuk alur percakapan (Dev B). Urutan pengecekan mengikuti canvas
 * bagian 3, dan setiap jalur berakhir dengan { body } untuk dikirim Dev A.
 *
 * Pada kanal yang mendukung tombol (deps.kanal 'telegram'), hasilnya juga
 * memuat `tombol`, dan ctx bertipe 'pilihan' berarti mahasiswa menekan tombol.
 * Pada WhatsApp hasilnya tetap { body } saja seperti sebelumnya.
 *
 * @param {{ messageId: string, from: string, type: 'text' | 'other' | 'pilihan', text: string, aksi?: string, timestamp: number }} ctx
 * @param {{ faqStore: { getAll(): Promise<ReadonlyArray<object>> }, kanal?: 'whatsapp' | 'telegram' }} deps
 * @returns {Promise<{ body: string, tombol?: ReadonlyArray<ReadonlyArray<{ label: string, aksi: string, ganti?: boolean }>> }>}
 */
export async function handleMessage(ctx, deps) {
  const kanal = profilKanal(deps.kanal);
  const pakaiTombol = kanal.tombol;

  if (ctx.type !== 'text' && ctx.type !== 'pilihan') {
    return pakaiTombol ? { body: PESAN_BUKAN_TEKS_TOMBOL, tombol: TOMBOL_MENU } : { body: PESAN_BUKAN_TEKS };
  }

  let faqs;
  try {
    faqs = await deps.faqStore.getAll();
  } catch {
    // Sesuai kesepakatan, error getAll() ditangkap di sini lalu mahasiswa diberi
    // tahu. Kontrak tidak meminjamkan logger, jadi pencatatan penyebabnya ada di Dev A.
    return pakaiTombol ? { body: PESAN_GANGGUAN, tombol: TOMBOL_COBA_LAGI } : { body: PESAN_GANGGUAN };
  }

  if (ctx.type === 'pilihan') {
    if (pakaiTombol) return tampilanPilihan(ctx.aksi, faqs);
    return { body: pesanSapaan(faqs) };
  }

  const teks = normalize(ctx.text);
  const jawab = (faq) => (pakaiTombol ? tampilanJawaban(faqs, faq) : { body: formatJawaban(faq) });

  if (adalahSapaan(teks)) {
    if (!pakaiTombol) return { body: pesanSapaan(faqs) };
    return tampilanMenu(faqs, { pembuka: [SALAM, noticePrivasi(kanal), PENGANTAR_TOMBOL].join('\n\n') });
  }

  if (POLA_ANGKA.test(teks)) {
    const dipilih = faqs.find((faq) => faq.id === Number(teks));
    if (dipilih) return jawab(dipilih);
  }

  const terbaik = findBestFaq(faqs, teks);
  if (terbaik) return jawab(terbaik);

  if (!pakaiTombol) return { body: pesanTidakDikenali(faqs) };
  return tampilanMenu(faqs, { pembuka: [PEMBUKA_TIDAK_DIKENALI_TOMBOL, INFO_LAYANAN_HUMAS].join('\n\n') });
}
