import { ringkasError } from '../logger.js';
import { KODE_BODY_DITOLAK } from '../webhook/pemroses.js';

/**
 * Membuat fungsi pengirim balasan Telegram untuk createPemroses.
 *
 * - Tombol yang ditekan selalu dijawab (answerCallbackQuery) supaya animasi
 *   loading di HP mahasiswa berhenti.
 * - Tombol navigasi (ctx.telegram.ganti) mengganti isi pesan menu yang ditekan,
 *   sehingga chat tidak dipenuhi menu. Bila penggantian gagal, misalnya pesannya
 *   sudah dihapus, balasan dikirim sebagai pesan baru.
 *
 * @param {{ sendText: Function, editText: Function, jawabCallback: Function }} client
 * @param {{ warn: Function }} logger
 * @returns {(ctx: object, balasan: { body: string, tombol?: unknown }) => Promise<void>}
 */
export function createPengirimTelegram(client, logger) {
  return async function kirim(ctx, balasan) {
    const info = ctx.telegram ?? {};

    if (info.callbackId) {
      await client.jawabCallback(info.callbackId).catch((err) => {
        logger.warn('callback_gagal_dijawab', { messageId: ctx.messageId, ...ringkasError(err) });
      });
    }

    if (info.ganti && Number.isSafeInteger(info.idPesan)) {
      try {
        await client.editText(ctx.from, info.idPesan, balasan.body, { tombol: balasan.tombol });
        return;
      } catch (err) {
        if (KODE_BODY_DITOLAK.has(err?.code)) throw err;
        logger.warn('edit_pesan_gagal', { messageId: ctx.messageId, ...ringkasError(err) });
      }
    }

    await client.sendText(ctx.from, balasan.body, { tombol: balasan.tombol });
  };
}
