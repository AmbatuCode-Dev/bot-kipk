import { keHtmlTelegram } from './format.js';
import { PREFIX_GANTI } from './payload.js';

const PANJANG_BODY_MAKS = 4096;
const PANJANG_CALLBACK_MAKS = 64;
const POLA_ID_CHAT = /^-?\d{1,20}$/;
const TIMEOUT_BAWAAN_MS = 10_000;
const PANJANG_PESAN_MAKS = 200;

export class TelegramError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, code?: number | string, retryAfter?: number, cause?: unknown }} [rincian]
   */
  constructor(message, { status, code, retryAfter, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'TelegramError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function sanitasi(pesan) {
  return String(pesan ?? '')
    .replace(/\d{6,}/g, '[angka]')
    .slice(0, PANJANG_PESAN_MAKS);
}

function periksaBody(body) {
  if (typeof body !== 'string' || body.trim() === '') {
    throw new TelegramError('Body pesan kosong', { code: 'BODY_KOSONG' });
  }
  if ([...body].length > PANJANG_BODY_MAKS) {
    throw new TelegramError(`Body pesan melebihi ${PANJANG_BODY_MAKS} karakter`, { code: 'BODY_TERLALU_PANJANG' });
  }
}

function periksaIdChat(idChat) {
  if (typeof idChat !== 'string' || !POLA_ID_CHAT.test(idChat)) {
    throw new TelegramError('ID chat tujuan tidak valid', { code: 'ID_CHAT_TIDAK_VALID' });
  }
}

/**
 * Mengubah tombol dari handler percakapan menjadi inline_keyboard Telegram.
 * @param {ReadonlyArray<ReadonlyArray<{ label: string, aksi: string, ganti?: boolean }>> | undefined} tombol
 * @returns {{ inline_keyboard: Array<Array<{ text: string, callback_data: string }>> } | undefined}
 */
export function keKeyboard(tombol) {
  if (tombol === undefined || tombol === null) return undefined;
  if (!Array.isArray(tombol)) throw new TelegramError('Tombol harus berupa array baris', { code: 'TOMBOL_TIDAK_VALID' });

  const keyboard = tombol
    .map((baris) => {
      if (!Array.isArray(baris)) throw new TelegramError('Baris tombol harus berupa array', { code: 'TOMBOL_TIDAK_VALID' });
      return baris.map(({ label, aksi, ganti } = {}) => {
        const data = `${ganti ? PREFIX_GANTI : ''}${aksi}`;
        if (typeof label !== 'string' || label.trim() === '' || typeof aksi !== 'string' || Buffer.byteLength(data) > PANJANG_CALLBACK_MAKS) {
          throw new TelegramError('Tombol tidak valid', { code: 'TOMBOL_TIDAK_VALID' });
        }
        return { text: label, callback_data: data };
      });
    })
    .filter((baris) => baris.length > 0);

  return keyboard.length > 0 ? { inline_keyboard: keyboard } : undefined;
}

/**
 * Klien minimal Telegram Bot API.
 *
 * Token bot ada di URL endpoint, jadi pesan error di sini tidak pernah memuat
 * URL maupun error asli dari fetch.
 *
 * @param {object} opsi
 * @param {string} opsi.botToken
 * @param {typeof fetch} [opsi.fetchImpl]
 * @param {number} [opsi.timeoutMs]
 */
export function createTelegramClient({ botToken, fetchImpl = fetch, timeoutMs = TIMEOUT_BAWAAN_MS }) {
  const basis = `https://api.telegram.org/bot${botToken}`;

  /**
   * Memanggil satu method Bot API.
   * @param {string} method misalnya "sendMessage"
   * @param {object} [isi]
   * @param {{ timeoutMs?: number }} [opsi]
   * @returns {Promise<unknown>} field result dari respons
   * @throws {TelegramError}
   */
  async function panggil(method, isi = {}, opsi = {}) {
    let respons;
    try {
      respons = await fetchImpl(`${basis}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isi),
        signal: AbortSignal.timeout(opsi.timeoutMs ?? timeoutMs),
      });
    } catch (err) {
      const habisWaktu = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new TelegramError(habisWaktu ? 'Telegram tidak merespons tepat waktu' : 'Gagal menghubungi Telegram', {
        code: habisWaktu ? 'TIMEOUT' : 'JARINGAN',
      });
    }

    const data = await respons.json().catch(() => null);
    if (!respons.ok || data?.ok !== true) {
      throw new TelegramError(`Telegram menolak ${method} (HTTP ${respons.status}): ${sanitasi(data?.description)}`, {
        status: respons.status,
        code: data?.error_code ?? respons.status,
        retryAfter: data?.parameters?.retry_after,
      });
    }
    return data.result;
  }

  return Object.freeze({
    panggil,

    /**
     * Mengirim pesan teks, dengan tombol bila ada.
     * @param {string} idChat
     * @param {string} body teks bergaya WhatsApp (*tebal*), maksimal 4096 karakter
     * @param {{ tombol?: ReadonlyArray<ReadonlyArray<object>> }} [opsi]
     * @returns {Promise<{ messageId: number | null }>}
     */
    async sendText(idChat, body, { tombol } = {}) {
      periksaIdChat(idChat);
      periksaBody(body);
      const replyMarkup = keKeyboard(tombol);
      const hasil = await panggil('sendMessage', {
        chat_id: idChat,
        text: keHtmlTelegram(body),
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      return { messageId: hasil?.message_id ?? null };
    },

    /**
     * Mengganti isi pesan bot yang sudah terkirim (untuk navigasi menu).
     * Isi yang sama persis dengan sebelumnya dianggap berhasil.
     */
    async editText(idChat, idPesan, body, { tombol } = {}) {
      periksaIdChat(idChat);
      periksaBody(body);
      if (!Number.isSafeInteger(idPesan)) throw new TelegramError('ID pesan tidak valid', { code: 'ID_PESAN_TIDAK_VALID' });
      const replyMarkup = keKeyboard(tombol);
      try {
        await panggil('editMessageText', {
          chat_id: idChat,
          message_id: idPesan,
          text: keHtmlTelegram(body),
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
          reply_markup: replyMarkup ?? { inline_keyboard: [] },
        });
      } catch (err) {
        if (err instanceof TelegramError && err.status === 400 && /not modified/i.test(err.message)) return;
        throw err;
      }
    },

    /** Menghentikan animasi loading pada tombol yang ditekan. */
    async jawabCallback(idCallback) {
      await panggil('answerCallbackQuery', { callback_query_id: idCallback });
    },
  });
}
