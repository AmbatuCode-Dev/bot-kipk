// Tampilan berbasis tombol untuk kanal yang mendukungnya (Telegram). Mahasiswa
// cukup menekan tombol, tanpa mengetik nomor atau perintah. Mengetik bebas
// tetap dilayani oleh handleMessage seperti biasa.
//
// Bentuk tombol tidak bergantung kanal:
//   { label: string, aksi: string, ganti?: boolean }
// - aksi: 'menu', 'kategori:<indeks>', atau 'faq:<id>'. Saat ditekan, Dev A
//   mengembalikannya sebagai ctx { type: 'pilihan', aksi }.
// - ganti: true bila tampilan tujuan sebaiknya menggantikan pesan yang tombolnya
//   ditekan (navigasi menu), bukan dikirim sebagai pesan baru (jawaban).

import { BATAS_PANJANG, batasiPanjang, formatJawaban } from './messages.js';

/** Panjang maksimal label tombol. Label yang lebih panjang dipotong dengan "…". */
export const PANJANG_LABEL_MAKS = 48;

/** Batas jumlah tombol pilihan dalam satu pesan, di bawah batas Telegram (100). */
export const MAKS_TOMBOL = 60;

const KATEGORI_CADANGAN = 'Lainnya';

export const LABEL = Object.freeze({
  menu: '📋 Menu utama',
  kembaliMenu: '⬅️ Kembali ke menu',
  cobaLagi: '🔄 Coba lagi',
});

export const PENGANTAR_TOMBOL = 'Pilih topik di bawah, atau tulis pertanyaanmu langsung.';
export const PENGANTAR_MENU = `📋 *Menu FAQ*\n${PENGANTAR_TOMBOL}`;
export const PENUTUP_JAWABAN_TOMBOL = 'Ada pertanyaan lain? Pilih tombol di bawah atau tulis pertanyaanmu langsung.';
export const PESAN_BUKAN_TEKS_TOMBOL =
  'Maaf, bot ini hanya bisa membaca pesan teks. Tekan tombol di bawah untuk melihat daftar pertanyaan, atau tulis pertanyaanmu.';
export const PESAN_PILIHAN_KEDALUWARSA = 'Daftar pertanyaan baru saja diperbarui. Silakan pilih lagi dari menu terbaru.';
export const PEMBUKA_TIDAK_DIKENALI_TOMBOL =
  'Maaf, bot belum mengerti pertanyaanmu. Coba tulis dengan kata lain, atau pilih topik di bawah.';

function potongLabel(teks) {
  const karakter = [...teks];
  if (karakter.length <= PANJANG_LABEL_MAKS) return teks;
  return `${karakter.slice(0, PANJANG_LABEL_MAKS - 1).join('')}…`;
}

const tombol = (label, aksi, ganti = false) => Object.freeze({ label: potongLabel(label), aksi, ...(ganti ? { ganti: true } : {}) });
const baris = (...isi) => Object.freeze(isi);

/** Tombol tunggal menuju menu utama, untuk pesan yang tidak punya tombol lain. */
export const TOMBOL_MENU = Object.freeze([baris(tombol(LABEL.menu, 'menu'))]);
export const TOMBOL_COBA_LAGI = Object.freeze([baris(tombol(LABEL.cobaLagi, 'menu'))]);

/**
 * Mengelompokkan FAQ per kategori, urut menurut kemunculan pertama (sama dengan
 * formatMenu). Indeks hasil inilah yang dipakai pada aksi 'kategori:<indeks>'.
 * @param {ReadonlyArray<{ id: number, kategori: string, pertanyaan: string }>} faqs
 * @returns {Array<{ nama: string, faqs: object[] }>}
 */
export function kelompokkanKategori(faqs) {
  const kelompok = new Map();
  for (const faq of faqs) {
    const nama = faq.kategori || KATEGORI_CADANGAN;
    if (!kelompok.has(nama)) kelompok.set(nama, []);
    kelompok.get(nama).push(faq);
  }
  return [...kelompok].map(([nama, isi]) => ({ nama, faqs: isi }));
}

function daftarPertanyaan(faqs) {
  return faqs.map((faq) => `${faq.id}. ${faq.pertanyaan}`).join('\n');
}

function tombolPertanyaan(faqs) {
  return faqs.slice(0, MAKS_TOMBOL).map((faq) => baris(tombol(`${faq.id}. ${faq.pertanyaan}`, `faq:${faq.id}`)));
}

function susun(bagian) {
  return batasiPanjang(bagian.filter((teks) => teks !== '').join('\n\n'), BATAS_PANJANG);
}

/**
 * Menu utama. Bila hanya ada satu kategori, langsung menampilkan pertanyaan
 * supaya mahasiswa tidak perlu menekan dua kali.
 *
 * @param {ReadonlyArray<object>} faqs hasil faqStore.getAll()
 * @param {{ pembuka: string, ganti?: boolean }} opsi
 *   ganti: tombol kategori menggantikan pesan ini saat ditekan. Diisi true hanya
 *   bila pesan ini murni menu, supaya sapaan dan notice privasi tidak tertimpa.
 * @returns {{ body: string, tombol: ReadonlyArray<ReadonlyArray<object>> }}
 */
export function tampilanMenu(faqs, { pembuka, ganti = false }) {
  const kelompok = kelompokkanKategori(faqs);
  if (kelompok.length === 0) {
    return { body: susun([pembuka, 'Saat ini belum ada pertanyaan yang tersedia.']), tombol: [] };
  }
  if (kelompok.length === 1) {
    return { body: susun([pembuka, daftarPertanyaan(kelompok[0].faqs)]), tombol: tombolPertanyaan(kelompok[0].faqs) };
  }
  return {
    body: susun([pembuka]),
    tombol: kelompok
      .slice(0, MAKS_TOMBOL)
      .map(({ nama, faqs: isi }, indeks) => baris(tombol(`${nama} (${isi.length})`, `kategori:${indeks}`, ganti))),
  };
}

/**
 * Daftar pertanyaan dalam satu kategori. Teks lengkap pertanyaan ada di body,
 * karena label tombol bisa terpotong di layar HP.
 *
 * @param {ReadonlyArray<object>} faqs
 * @param {number} indeks indeks dari kelompokkanKategori
 */
export function tampilanKategori(faqs, indeks) {
  const kelompok = kelompokkanKategori(faqs);
  const dipilih = kelompok[indeks];
  if (!dipilih) return tampilanMenu(faqs, { pembuka: PESAN_PILIHAN_KEDALUWARSA, ganti: true });

  const tombolKembali = kelompok.length > 1 ? [baris(tombol(LABEL.kembaliMenu, 'menu', true))] : [];
  return {
    body: susun([`📂 *${dipilih.nama}*`, daftarPertanyaan(dipilih.faqs), 'Tekan pertanyaan yang ingin kamu lihat jawabannya.']),
    tombol: [...tombolPertanyaan(dipilih.faqs), ...tombolKembali],
  };
}

/**
 * Jawaban satu FAQ, dengan tombol kembali ke kategorinya dan ke menu utama.
 * @param {ReadonlyArray<object>} faqs
 * @param {{ id: number, kategori: string, jawaban: string }} faq
 */
export function tampilanJawaban(faqs, faq) {
  const kelompok = kelompokkanKategori(faqs);
  const indeks = kelompok.findIndex(({ faqs: isi }) => isi.some((item) => item.id === faq.id));
  const tombolKategori =
    kelompok.length > 1 && indeks >= 0
      ? [baris(tombol(`⬅️ Pertanyaan lain: ${kelompok[indeks].nama}`, `kategori:${indeks}`))]
      : [];
  return {
    body: formatJawaban(faq, PENUTUP_JAWABAN_TOMBOL),
    tombol: [...tombolKategori, baris(tombol(LABEL.menu, 'menu'))],
  };
}

const POLA_AKSI = /^(menu|kategori:(\d{1,4})|faq:(\d{1,9}))$/;

/**
 * Menerjemahkan aksi tombol yang ditekan menjadi tampilan.
 * Aksi yang tidak dikenal atau sudah kedaluwarsa (misalnya FAQ-nya dinonaktifkan
 * Humas setelah menu dikirim) diarahkan kembali ke menu.
 *
 * @param {string} aksi
 * @param {ReadonlyArray<object>} faqs
 */
export function tampilanPilihan(aksi, faqs) {
  const cocok = POLA_AKSI.exec(typeof aksi === 'string' ? aksi : '');
  if (!cocok || cocok[1] === 'menu') return tampilanMenu(faqs, { pembuka: PENGANTAR_MENU, ganti: true });
  if (cocok[2] !== undefined) return tampilanKategori(faqs, Number(cocok[2]));

  const faq = faqs.find((item) => item.id === Number(cocok[3]));
  return faq ? tampilanJawaban(faqs, faq) : tampilanMenu(faqs, { pembuka: PESAN_PILIHAN_KEDALUWARSA });
}
