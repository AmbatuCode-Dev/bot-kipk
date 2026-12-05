import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { ConfigError, loadConfig } from '../../src/config.js';
import { KOLOM_HEADER } from '../../src/data/parseFaq.js';
import { createPengirimTelegram } from '../../src/telegram/balas.js';
import { jalankanPolling } from '../../src/telegram/polling.js';
import { RAHASIA_WEBHOOK_UJI, TOKEN_BOT_UJI, envTelegramUji, envUji } from '../helpers/env.js';

const config = loadConfig(envTelegramUji());
const BARIS_SHEET = [
  [...KOLOM_HEADER],
  ['1', 'Pencairan', 'Kapan dana KIP-K cair?', 'cair', 'Pencairan dilakukan *bertahap*.', 'TRUE'],
  ['2', 'Syarat', 'Apa syarat daftar ulang?', 'syarat', 'Siapkan berkas.', 'TRUE'],
];

function loggerUji() {
  const catatan = [];
  const rekam = (level) => (pesan, field = {}) => catatan.push({ level, pesan, ...field });
  return { info: rekam('info'), warn: rekam('warn'), error: rekam('error'), catatan };
}

function telegramPalsu() {
  const panggilan = [];
  const fetchImpl = vi.fn(async (url, init) => {
    const method = url.split('/').pop();
    panggilan.push({ method, isi: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true, result: method === 'sendMessage' ? { message_id: 1 } : true }));
  });
  return { fetchImpl, panggilan };
}

function siapkan() {
  const logger = loggerUji();
  const { fetchImpl, panggilan } = telegramPalsu();
  const app = createApp({ config, logger, ambilBaris: async () => BARIS_SHEET, fetchImpl });
  return { app, logger, panggilan };
}

const post = (update, rahasia = RAHASIA_WEBHOOK_UJI) =>
  new Request('https://bot.contoh.id/api/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(rahasia === null ? {} : { 'x-telegram-bot-api-secret-token': rahasia }) },
    body: typeof update === 'string' ? update : JSON.stringify(update),
  });

const pesanTeks = (id, text) => ({ update_id: id, message: { message_id: id, date: 1, chat: { id: 555123, type: 'private' }, from: { id: 555123, is_bot: false }, text } });
const tekanTombol = (id, data) => ({ update_id: id, callback_query: { id: `cb-${id}`, from: { id: 555123, is_bot: false }, data, message: { message_id: 77, date: 1, chat: { id: 555123, type: 'private' } } } });

describe('loadConfig kanal Telegram', () => {
  it('hanya mewajibkan variabel Telegram dan Google', () => {
    expect(config.kanal).toBe('telegram');
    expect(config.wa).toBeUndefined();
    expect(config.telegram).toEqual({ botToken: TOKEN_BOT_UJI, webhookSecret: RAHASIA_WEBHOOK_UJI });
  });

  it('memakai WhatsApp bila CHANNEL kosong, demi kompatibilitas', () => {
    expect(loadConfig(envUji()).kanal).toBe('whatsapp');
  });

  it.each([
    ['CHANNEL', 'line'],
    ['TELEGRAM_BOT_TOKEN', 'bukan-token'],
    ['TELEGRAM_WEBHOOK_SECRET', 'pendek'],
    ['TELEGRAM_WEBHOOK_SECRET', 'ada spasi di dalam rahasia ini'],
  ])('menolak %s = %s', (nama, nilai) => {
    expect(() => loadConfig(envTelegramUji({ [nama]: nilai }))).toThrow(nama);
  });

  it('melaporkan variabel Telegram yang kosong tanpa meminta variabel WhatsApp', () => {
    const err = (() => {
      try {
        loadConfig(envTelegramUji({ TELEGRAM_BOT_TOKEN: '' }));
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(ConfigError);
    expect(err.message).toContain('TELEGRAM_BOT_TOKEN');
    expect(err.message).not.toContain('WA_');
  });

  it('menyamarkan token dan rahasia pada JSON.stringify', () => {
    const json = JSON.stringify(config);
    expect(json).not.toContain(TOKEN_BOT_UJI);
    expect(json).not.toContain(RAHASIA_WEBHOOK_UJI);
    expect(json).toContain('"kanal":"telegram"');
  });
});

describe('webhook Telegram', () => {
  it('membalas pesan teks dengan HTML dan tombol', async () => {
    const { app, panggilan } = siapkan();

    const res = await app.webhook(post(pesanTeks(1, 'kapan cair')));

    expect(res.status).toBe(200);
    expect(panggilan).toHaveLength(1);
    expect(panggilan[0].method).toBe('sendMessage');
    expect(panggilan[0].isi.chat_id).toBe('555123');
    expect(panggilan[0].isi.text).toContain('Pencairan dilakukan <b>bertahap</b>.');
    expect(panggilan[0].isi.reply_markup.inline_keyboard.flat().map((t) => t.callback_data)).toEqual(['kategori:0', 'menu']);
  });

  it('menjawab callback lalu mengganti pesan menu saat tombol navigasi ditekan', async () => {
    const { app, panggilan } = siapkan();

    await app.webhook(post(tekanTombol(2, 'g:kategori:1')));

    expect(panggilan.map((p) => p.method)).toEqual(['answerCallbackQuery', 'editMessageText']);
    expect(panggilan[1].isi).toMatchObject({ chat_id: '555123', message_id: 77 });
    expect(panggilan[1].isi.text).toContain('<b>Syarat</b>');
  });

  it('mengirim pesan baru saat tombol jawaban ditekan', async () => {
    const { app, panggilan } = siapkan();

    await app.webhook(post(tekanTombol(3, 'faq:2')));

    expect(panggilan.map((p) => p.method)).toEqual(['answerCallbackQuery', 'sendMessage']);
    expect(panggilan[1].isi.text).toContain('Siapkan berkas.');
  });

  it.each([
    ['tanpa header rahasia', null],
    ['header rahasia salah', 'rahasia-yang-salah-sekali-1234'],
  ])('menolak permintaan %s sebelum memproses apa pun', async (_kasus, rahasia) => {
    const { app, panggilan, logger } = siapkan();

    const res = await app.webhook(post(pesanTeks(4, 'halo'), rahasia));

    expect(res.status).toBe(401);
    expect(panggilan).toHaveLength(0);
    expect(logger.catatan.some((c) => c.pesan === 'rahasia_webhook_salah')).toBe(true);
  });

  it('mengembalikan 400 untuk body bukan JSON', async () => {
    const { app } = siapkan();
    expect((await app.webhook(post('bukan json'))).status).toBe(400);
  });

  it('mengembalikan 200 tanpa membalas untuk update yang diabaikan', async () => {
    const { app, panggilan } = siapkan();
    const res = await app.webhook(post({ update_id: 5, edited_message: {} }));
    expect(res.status).toBe(200);
    expect(panggilan).toHaveLength(0);
  });

  it('tidak membalas dua kali untuk update_id yang sama', async () => {
    const { app, panggilan } = siapkan();
    await app.webhook(post(pesanTeks(6, 'halo')));
    await app.webhook(post(pesanTeks(6, 'halo')));
    expect(panggilan).toHaveLength(1);
  });

  it('menolak GET', async () => {
    const { app } = siapkan();
    expect((await app.webhook(new Request('https://bot.contoh.id/api/webhook'))).status).toBe(405);
  });

  it('tidak mencatat ID chat asli maupun isi pesan di log', async () => {
    const { app, logger } = siapkan();
    await app.webhook(post(pesanTeks(7, 'pertanyaan rahasia')));
    const log = JSON.stringify(logger.catatan);
    expect(log).not.toContain('555123');
    expect(log).not.toContain('pertanyaan rahasia');
  });
});

describe('createPengirimTelegram', () => {
  const ctx = { messageId: 'tg.1', from: '555', telegram: { callbackId: 'cb', idPesan: 9, ganti: true } };

  it('mengirim pesan baru bila mengganti pesan gagal', async () => {
    const client = {
      jawabCallback: vi.fn(async () => {}),
      editText: vi.fn(async () => { throw Object.assign(new Error('message to edit not found'), { status: 400, code: 400 }); }),
      sendText: vi.fn(async () => ({})),
    };
    const logger = loggerUji();

    await createPengirimTelegram(client, logger)(ctx, { body: 'isi', tombol: [] });

    expect(client.sendText).toHaveBeenCalledWith('555', 'isi', { tombol: [] });
    expect(logger.catatan.map((c) => c.pesan)).toContain('edit_pesan_gagal');
  });

  it('tetap membalas walaupun callback gagal dijawab', async () => {
    const client = {
      jawabCallback: vi.fn(async () => { throw new Error('query is too old'); }),
      editText: vi.fn(async () => {}),
      sendText: vi.fn(),
    };

    await createPengirimTelegram(client, loggerUji())(ctx, { body: 'isi' });

    expect(client.editText).toHaveBeenCalled();
  });

  it('meneruskan error body ditolak agar pemroses mengirim pesan darurat', async () => {
    const client = {
      jawabCallback: vi.fn(async () => {}),
      editText: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'BODY_TERLALU_PANJANG' }); }),
      sendText: vi.fn(),
    };
    await expect(createPengirimTelegram(client, loggerUji())(ctx, { body: 'x' })).rejects.toMatchObject({ code: 'BODY_TERLALU_PANJANG' });
    expect(client.sendText).not.toHaveBeenCalled();
  });
});

describe('jalankanPolling', () => {
  it('memproses update, menaikkan offset, dan berhenti saat dibatalkan', async () => {
    const pengendali = new AbortController();
    const diproses = [];
    const offsets = [];
    const client = {
      panggil: vi.fn(async (_m, isi) => {
        offsets.push(isi.offset);
        if (offsets.length === 1) return [pesanTeks(40, 'halo'), { update_id: 41, edited_message: {} }];
        pengendali.abort();
        return [];
      }),
    };

    await jalankanPolling({ client, pemroses: { prosesSemua: async (d) => diproses.push(...d) }, logger: loggerUji(), signal: pengendali.signal });

    expect(diproses.map((c) => c.messageId)).toEqual(['tg.40']);
    expect(offsets).toEqual([0, 42]);
  });

  it('memberi petunjuk jelas bila webhook masih terpasang', async () => {
    const client = { panggil: vi.fn(async () => { throw Object.assign(new Error('Conflict'), { status: 409 }); }) };
    await expect(jalankanPolling({ client, pemroses: {}, logger: loggerUji() })).rejects.toThrow('pnpm telegram lepas');
  });
});
