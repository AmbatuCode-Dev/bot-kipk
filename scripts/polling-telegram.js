/**
 * Menjalankan bot Telegram dari laptop dengan long polling: tidak perlu domain
 * HTTPS, tunnel, maupun deploy. Memakai alur percakapan, Google Sheets, dan
 * pengirim balasan yang sama dengan mode webhook.
 *
 * Pemakaian: pnpm dev:telegram
 * Webhook harus dilepas dulu (pnpm telegram lepas). Ctrl+C untuk berhenti.
 */
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger, ringkasError } from '../src/logger.js';
import { jalankanPolling } from '../src/telegram/polling.js';

const logger = createLogger();

let app;
try {
  const config = loadConfig({ ...process.env, CHANNEL: 'telegram' });
  app = createApp({ config, logger });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const pengendali = new AbortController();
for (const sinyal of ['SIGINT', 'SIGTERM']) {
  process.on(sinyal, () => {
    logger.info('polling_berhenti', { sinyal });
    pengendali.abort();
    process.exit(0);
  });
}

try {
  const saya = await app.telegram.panggil('getMe');
  logger.info('polling_berjalan', { bot: saya.username });
  console.log(`\nBot aktif. Buka https://t.me/${saya.username} lalu tekan Mulai. Ctrl+C untuk berhenti.\n`);
  app.faqStore.getAll().catch((err) => logger.warn('startup_faq_gagal', ringkasError(err)));
  await jalankanPolling({ client: app.telegram, pemroses: app.pemroses, logger, signal: pengendali.signal });
} catch (err) {
  console.error(`Gagal: ${err.message}`);
  process.exit(1);
}
