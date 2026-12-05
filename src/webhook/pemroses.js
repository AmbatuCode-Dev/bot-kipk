import { createHash, timingSafeEqual } from 'node:crypto';
import { ringkasError } from '../logger.js';

export const PESAN_DARURAT = 'Maaf, sedang terjadi gangguan. Silakan coba lagi beberapa saat lagi.';

/**
 * Kode error klien untuk balasan yang ditolak sebelum dikirim ke jaringan,
 * sehingga pesan darurat aman dikirim sebagai gantinya.
 */
export const KODE_BODY_DITOLAK = new Set(['BODY_KOSONG', 'BODY_TERLALU_PANJANG', 'TOMBOL_TIDAK_VALID']);

/** Perbandingan string yang waktunya tidak bergantung pada letak karakter yang berbeda. */
export function samaAman(a, b) {
  const hashA = createHash('sha256').update(String(a)).digest();
  const hashB = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}

/**
 * Inti pemrosesan pesan yang dipakai bersama oleh semua kanal (WhatsApp,
 * Telegram webhook, dan Telegram polling): penjaga pesan ganda, memanggil
 * handleMessage, pesan darurat bila handler gagal, lalu mengirim balasan.
 *
 * @param {object} opsi
 * @param {(ctx: object, deps: object) => Promise<{ body: string, tombol?: unknown }>} opsi.handleMessage
 * @param {object} opsi.deps dependensi yang dipinjamkan ke handleMessage
 * @param {(ctx: object, balasan: { body: string, tombol?: unknown }) => Promise<unknown>} opsi.kirim pengirim balasan khusus kanal
 * @param {(id: string) => string} opsi.samarkan penyamar nomor atau ID pengirim untuk log
 * @param {{ info: Function, warn: Function, error: Function }} opsi.logger
 * @param {{ tandai: (id: string) => boolean }} opsi.penjagaDuplikat
 * @param {() => number} [opsi.now]
 */
export function createPemroses({ handleMessage, deps, kirim, samarkan, logger, penjagaDuplikat, now = Date.now }) {
  async function prosesPesan(ctx) {
    if (!penjagaDuplikat.tandai(ctx.messageId)) {
      logger.info('pesan_duplikat', { messageId: ctx.messageId });
      return;
    }

    const mulai = now();
    const pengirim = samarkan(ctx.from);
    let balasan;
    let jalur = 'handler';

    try {
      const hasil = await handleMessage(Object.freeze({ ...ctx }), deps);
      if (typeof hasil?.body !== 'string' || hasil.body.trim() === '') {
        throw new TypeError('handleMessage harus mengembalikan { body } berisi teks');
      }
      balasan = hasil;
    } catch (err) {
      logger.error('handler_gagal', { messageId: ctx.messageId, pengirim, ...ringkasError(err) });
      balasan = { body: PESAN_DARURAT };
      jalur = 'darurat';
    }

    await kirimBalasan(ctx, pengirim, balasan, jalur, mulai);
  }

  /**
   * Mengirim balasan. Bila balasan ditolak sebelum sampai ke jaringan (kosong,
   * terlalu panjang, atau tombolnya tidak valid), mahasiswa menerima pesan
   * darurat agar tidak dibiarkan tanpa jawaban. Kegagalan jaringan tidak dicoba
   * lagi dengan pesan darurat, karena permintaan pertama bisa saja sudah terkirim.
   */
  async function kirimBalasan(ctx, pengirim, balasan, jalur, mulai) {
    try {
      await kirim(ctx, balasan);
      logger.info('balasan_terkirim', { messageId: ctx.messageId, pengirim, tipe: ctx.type, jalur, durasiMs: now() - mulai });
      return;
    } catch (err) {
      logger.error('balasan_gagal', { messageId: ctx.messageId, pengirim, jalur, ...ringkasError(err) });
      if (jalur === 'darurat' || !KODE_BODY_DITOLAK.has(err?.code)) return;
    }

    try {
      await kirim(ctx, { body: PESAN_DARURAT });
      logger.info('balasan_terkirim', { messageId: ctx.messageId, pengirim, tipe: ctx.type, jalur: 'darurat', durasiMs: now() - mulai });
    } catch (err) {
      logger.error('balasan_gagal', { messageId: ctx.messageId, pengirim, jalur: 'darurat', ...ringkasError(err) });
    }
  }

  /** Memproses berurutan. Error satu pesan tidak menghentikan pesan berikutnya. */
  async function prosesSemua(daftarPesan) {
    for (const ctx of daftarPesan) {
      try {
        await prosesPesan(ctx);
      } catch (err) {
        logger.error('proses_pesan_gagal', { messageId: ctx.messageId, ...ringkasError(err) });
      }
    }
  }

  return Object.freeze({ prosesSemua });
}
