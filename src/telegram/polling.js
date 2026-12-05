import { ringkasError } from '../logger.js';
import { ekstrakUpdate } from './payload.js';

const TIMEOUT_POLLING_DETIK = 30;
const JEDA_SETELAH_GAGAL_MS = 3000;

const tunggu = (ms, signal) =>
  new Promise((selesai) => {
    const timer = setTimeout(selesai, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      selesai();
    }, { once: true });
  });

/**
 * Menjalankan bot dengan long polling (getUpdates), untuk mencoba bot dari
 * laptop tanpa domain HTTPS maupun tunnel. Tidak bisa berjalan bersamaan dengan
 * webhook: Telegram menolak getUpdates (409) selama webhook terpasang.
 *
 * @param {object} opsi
 * @param {{ panggil: Function }} opsi.client hasil createTelegramClient
 * @param {{ prosesSemua: Function }} opsi.pemroses hasil createPemroses
 * @param {{ info: Function, warn: Function, error: Function }} opsi.logger
 * @param {AbortSignal} [opsi.signal] hentikan polling
 * @returns {Promise<void>} selesai saat signal dibatalkan
 * @throws {Error} bila webhook masih terpasang (409)
 */
export async function jalankanPolling({ client, pemroses, logger, signal }) {
  let offset = 0;

  while (!signal?.aborted) {
    let daftar;
    try {
      daftar = await client.panggil(
        'getUpdates',
        { offset, timeout: TIMEOUT_POLLING_DETIK, allowed_updates: ['message', 'callback_query'] },
        { timeoutMs: (TIMEOUT_POLLING_DETIK + 10) * 1000 },
      );
    } catch (err) {
      if (signal?.aborted) break;
      if (err?.status === 409) {
        throw new Error('Webhook masih terpasang. Lepas dulu dengan "pnpm telegram lepas", lalu jalankan polling lagi.');
      }
      logger.warn('polling_gagal', ringkasError(err));
      await tunggu((err?.retryAfter ?? 0) * 1000 || JEDA_SETELAH_GAGAL_MS, signal);
      continue;
    }

    for (const update of Array.isArray(daftar) ? daftar : []) {
      if (Number.isSafeInteger(update?.update_id)) offset = Math.max(offset, update.update_id + 1);
      const { ctx, alasan } = ekstrakUpdate(update);
      if (ctx) await pemroses.prosesSemua([ctx]);
      else logger.info('update_dilewati', { alasan });
    }
  }
}
