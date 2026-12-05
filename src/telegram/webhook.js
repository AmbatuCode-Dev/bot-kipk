import { samaAman } from '../webhook/pemroses.js';
import { ekstrakUpdate } from './payload.js';

const BATAS_BODY_BYTE = 1024 * 1024;
const HEADER_RAHASIA = 'x-telegram-bot-api-secret-token';

function respons(status, isi, header = {}) {
  return new Response(isi, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...header,
    },
  });
}

/**
 * Membuat handler webhook Telegram berbasis Request dan Response standar web,
 * sehingga bisa dipakai oleh entry Vercel maupun server Node.
 *
 * Keaslian permintaan dicek lewat header X-Telegram-Bot-Api-Secret-Token, yang
 * nilainya diisi saat setWebhook (`pnpm telegram pasang`). Telegram tidak
 * memakai verifikasi GET seperti Meta.
 *
 * @param {object} opsi
 * @param {object} opsi.config hasil loadConfig (kanal telegram)
 * @param {{ prosesSemua: (daftar: object[]) => Promise<void> }} opsi.pemroses hasil createPemroses
 * @param {{ info: Function, warn: Function }} opsi.logger
 * @param {boolean} [opsi.ackEarly=false] lihat createWebhook WhatsApp; harus false di serverless
 * @returns {(request: Request) => Promise<Response>}
 */
export function createTelegramWebhook({ config, pemroses, logger, ackEarly = false }) {
  async function terima(request) {
    const rahasia = request.headers.get(HEADER_RAHASIA);
    if (rahasia === null || !samaAman(rahasia, config.telegram.webhookSecret)) {
      logger.warn('rahasia_webhook_salah');
      return respons(401, 'Unauthorized');
    }

    const panjangDeklarasi = Number(request.headers.get('content-length'));
    if (Number.isFinite(panjangDeklarasi) && panjangDeklarasi > BATAS_BODY_BYTE) {
      return respons(413, 'Payload Too Large');
    }

    let raw;
    try {
      raw = Buffer.from(await request.arrayBuffer());
    } catch {
      return respons(400, 'Bad Request');
    }
    if (raw.length > BATAS_BODY_BYTE) return respons(413, 'Payload Too Large');

    let update;
    try {
      update = JSON.parse(raw.toString('utf8'));
    } catch {
      logger.warn('payload_bukan_json');
      return respons(400, 'Bad Request');
    }

    const { ctx, alasan } = ekstrakUpdate(update);
    if (!ctx) {
      logger.info('update_dilewati', { alasan });
      return respons(200, 'OK');
    }

    const kerja = pemroses.prosesSemua([ctx]);
    if (!ackEarly) await kerja;
    return respons(200, 'OK');
  }

  return async function webhook(request) {
    if (request.method === 'POST') return terima(request);
    return respons(405, 'Method Not Allowed', { Allow: 'POST' });
  };
}
