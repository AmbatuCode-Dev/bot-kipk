import { describe, expect, it } from 'vitest';
import { handleMessage } from '../../src/flow/handleMessage.js';
import { PESAN_GANGGUAN, noticePrivasi, KANAL } from '../../src/flow/messages.js';
import {
  MAKS_TOMBOL,
  PANJANG_LABEL_MAKS,
  PENGANTAR_MENU,
  PESAN_BUKAN_TEKS_TOMBOL,
  PESAN_PILIHAN_KEDALUWARSA,
  kelompokkanKategori,
  tampilanJawaban,
  tampilanKategori,
  tampilanMenu,
  tampilanPilihan,
} from '../../src/flow/tampilan.js';

const FAQS = Object.freeze([
  { id: 1, kategori: 'Pencairan', pertanyaan: 'Kapan dana KIP-K cair?', keywords: ['cair'], jawaban: 'Dana cair bertahap.' },
  { id: 2, kategori: 'Syarat', pertanyaan: 'Apa syarat daftar ulang?', keywords: ['syarat'], jawaban: 'Siapkan berkas.' },
  { id: 3, kategori: 'Pencairan', pertanyaan: 'Kenapa dana belum masuk?', keywords: ['belum masuk'], jawaban: 'Tunggu konfirmasi bank.' },
  { id: 4, kategori: '', pertanyaan: 'Tanpa kategori?', keywords: ['lain'], jawaban: 'Ini lainnya.' },
]);

const semuaTombol = (hasil) => hasil.tombol.flat();
const ctx = (ubah) => ({ messageId: 'tg.1', from: '123', type: 'text', text: '', timestamp: 0, ...ubah });
const depsTelegram = (faqs = FAQS) => ({ faqStore: { getAll: async () => faqs }, kanal: 'telegram' });

describe('kelompokkanKategori', () => {
  it('mengelompokkan menurut kemunculan pertama, kategori kosong menjadi Lainnya', () => {
    expect(kelompokkanKategori(FAQS).map((k) => [k.nama, k.faqs.map((f) => f.id)])).toEqual([
      ['Pencairan', [1, 3]],
      ['Syarat', [2]],
      ['Lainnya', [4]],
    ]);
  });
});

describe('tampilanMenu', () => {
  it('menampilkan satu tombol per kategori beserta jumlah pertanyaannya', () => {
    const hasil = tampilanMenu(FAQS, { pembuka: 'Pilih', ganti: true });
    expect(hasil.body).toBe('Pilih');
    expect(semuaTombol(hasil)).toEqual([
      { label: 'Pencairan (2)', aksi: 'kategori:0', ganti: true },
      { label: 'Syarat (1)', aksi: 'kategori:1', ganti: true },
      { label: 'Lainnya (1)', aksi: 'kategori:2', ganti: true },
    ]);
  });

  it('tidak menandai ganti bila pesan menu memuat sapaan', () => {
    expect(semuaTombol(tampilanMenu(FAQS, { pembuka: 'Halo' })).some((t) => t.ganti)).toBe(false);
  });

  it('langsung menampilkan pertanyaan bila hanya ada satu kategori', () => {
    const satu = FAQS.filter((f) => f.kategori === 'Pencairan');
    const hasil = tampilanMenu(satu, { pembuka: 'Pilih' });
    expect(hasil.body).toContain('1. Kapan dana KIP-K cair?');
    expect(semuaTombol(hasil).map((t) => t.aksi)).toEqual(['faq:1', 'faq:3']);
  });

  it('memberi tahu bila belum ada FAQ, tanpa tombol', () => {
    expect(tampilanMenu([], { pembuka: 'Pilih' })).toEqual({ body: expect.stringContaining('belum ada pertanyaan'), tombol: [] });
  });

  it('membatasi jumlah tombol dan panjang label', () => {
    const banyak = Array.from({ length: 150 }, (_x, i) => ({ id: i + 1, kategori: `Kategori nomor ${i} ${'x'.repeat(80)}`, pertanyaan: 'p', keywords: [], jawaban: 'j' }));
    const tombol = semuaTombol(tampilanMenu(banyak, { pembuka: 'Pilih' }));
    expect(tombol).toHaveLength(MAKS_TOMBOL);
    expect(tombol.every((t) => [...t.label].length <= PANJANG_LABEL_MAKS)).toBe(true);
    expect(tombol[0].label.endsWith('…')).toBe(true);
  });
});

describe('tampilanKategori', () => {
  it('menampilkan pertanyaan lengkap di body, tombol per pertanyaan, dan tombol kembali yang mengganti pesan', () => {
    const hasil = tampilanKategori(FAQS, 0);
    expect(hasil.body).toContain('*Pencairan*');
    expect(hasil.body).toContain('3. Kenapa dana belum masuk?');
    expect(semuaTombol(hasil)).toEqual([
      { label: '1. Kapan dana KIP-K cair?', aksi: 'faq:1' },
      { label: '3. Kenapa dana belum masuk?', aksi: 'faq:3' },
      { label: '⬅️ Kembali ke menu', aksi: 'menu', ganti: true },
    ]);
  });

  it('kembali ke menu dengan pemberitahuan bila indeks kategori sudah tidak ada', () => {
    const hasil = tampilanKategori(FAQS, 9);
    expect(hasil.body).toBe(PESAN_PILIHAN_KEDALUWARSA);
    expect(semuaTombol(hasil)[0].aksi).toBe('kategori:0');
  });
});

describe('tampilanJawaban', () => {
  it('memuat jawaban, tombol kembali ke kategorinya, dan tombol menu utama', () => {
    const hasil = tampilanJawaban(FAQS, FAQS[2]);
    expect(hasil.body.startsWith('Tunggu konfirmasi bank.')).toBe(true);
    expect(semuaTombol(hasil)).toEqual([
      { label: '⬅️ Pertanyaan lain: Pencairan', aksi: 'kategori:0' },
      { label: '📋 Menu utama', aksi: 'menu' },
    ]);
  });

  it('memotong jawaban panjang agar body tetap ≤4096 karakter', () => {
    const panjang = { ...FAQS[0], jawaban: 'x'.repeat(6000) };
    expect([...tampilanJawaban([panjang], panjang).body].length).toBeLessThanOrEqual(4096);
  });
});

describe('tampilanPilihan', () => {
  it.each([
    ['menu', PENGANTAR_MENU],
    ['kategori:1', '*Syarat*'],
    ['faq:2', 'Siapkan berkas.'],
    ['faq:99', PESAN_PILIHAN_KEDALUWARSA],
    ['perintah aneh', PENGANTAR_MENU],
    [undefined, PENGANTAR_MENU],
  ])('aksi %s menghasilkan tampilan yang sesuai', (aksi, isi) => {
    expect(tampilanPilihan(aksi, FAQS).body).toContain(isi);
  });
});

describe('handleMessage pada kanal Telegram', () => {
  it('membalas sapaan dengan salam, notice privasi Telegram, dan tombol kategori', async () => {
    const hasil = await handleMessage(ctx({ text: 'menu' }), depsTelegram());
    expect(hasil.body).toContain(noticePrivasi(KANAL.telegram));
    expect(hasil.body).not.toContain('WhatsApp');
    expect(semuaTombol(hasil).map((t) => t.aksi)).toEqual(['kategori:0', 'kategori:1', 'kategori:2']);
  });

  it('menjawab tombol yang ditekan', async () => {
    const hasil = await handleMessage(ctx({ type: 'pilihan', aksi: 'faq:1' }), depsTelegram());
    expect(hasil.body).toContain('Dana cair bertahap.');
  });

  it.each([['kapan cair'], ['1']])('menjawab ketikan "%s" dengan jawaban dan tombol', async (teks) => {
    const hasil = await handleMessage(ctx({ text: teks }), depsTelegram());
    expect(hasil.body).toContain('Dana cair bertahap.');
    expect(semuaTombol(hasil).at(-1).aksi).toBe('menu');
  });

  it('membalas pertanyaan yang tidak dikenali dengan tombol kategori', async () => {
    const hasil = await handleMessage(ctx({ text: 'asdfgh' }), depsTelegram());
    expect(hasil.body).toContain('belum mengerti');
    expect(semuaTombol(hasil)).toHaveLength(3);
  });

  it('membalas pesan selain teks dengan tombol menu', async () => {
    expect(await handleMessage(ctx({ type: 'other' }), depsTelegram())).toEqual({
      body: PESAN_BUKAN_TEKS_TOMBOL,
      tombol: [[{ label: '📋 Menu utama', aksi: 'menu' }]],
    });
  });

  it('memberi tombol coba lagi saat data FAQ gagal diambil', async () => {
    const rusak = { faqStore: { getAll: async () => { throw new Error('x'); } }, kanal: 'telegram' };
    const hasil = await handleMessage(ctx({ type: 'pilihan', aksi: 'menu' }), rusak);
    expect(hasil.body).toBe(PESAN_GANGGUAN);
    expect(semuaTombol(hasil)[0].aksi).toBe('menu');
  });

  it('tetap mengembalikan { body } tanpa tombol pada WhatsApp', async () => {
    const hasil = await handleMessage(ctx({ text: 'menu' }), { faqStore: { getAll: async () => FAQS } });
    expect(Object.keys(hasil)).toEqual(['body']);
  });
});
