import { describe, expect, it, vi } from 'vitest';
import { TelegramError, createTelegramClient, keKeyboard } from '../../src/telegram/client.js';
import { keHtmlTelegram } from '../../src/telegram/format.js';

const TOKEN = '123456789:AAHrahasiaTokenBotUjiYangPanjangSekali';

function klienDengan(...respons) {
  const fetchImpl = vi.fn();
  for (const r of respons) fetchImpl.mockResolvedValueOnce(new Response(JSON.stringify(r.isi), { status: r.status ?? 200 }));
  return { klien: createTelegramClient({ botToken: TOKEN, fetchImpl }), fetchImpl };
}

const sukses = (result = { message_id: 99 }) => ({ isi: { ok: true, result } });

describe('keHtmlTelegram', () => {
  it('meng-escape HTML lalu mengubah *tebal* ala WhatsApp', () => {
    expect(keHtmlTelegram('Ketik *menu* <b>x</b> & a*b')).toBe('Ketik <b>menu</b> &lt;b&gt;x&lt;/b&gt; &amp; a*b');
  });

  it('tidak mengubah bintang yang dipakai sebagai poin daftar', () => {
    expect(keHtmlTelegram('* poin satu\n* poin dua')).toBe('* poin satu\n* poin dua');
  });
});

describe('keKeyboard', () => {
  it('mengubah tombol menjadi inline_keyboard dengan prefix ganti', () => {
    expect(keKeyboard([[{ label: 'A', aksi: 'menu', ganti: true }], [{ label: 'B', aksi: 'faq:1' }]])).toEqual({
      inline_keyboard: [[{ text: 'A', callback_data: 'g:menu' }], [{ text: 'B', callback_data: 'faq:1' }]],
    });
  });

  it('tidak membuat keyboard bila tombol kosong', () => {
    expect(keKeyboard(undefined)).toBeUndefined();
    expect(keKeyboard([])).toBeUndefined();
  });

  it.each([
    ['callback_data lebih dari 64 byte', [[{ label: 'A', aksi: 'x'.repeat(65) }]]],
    ['label kosong', [[{ label: ' ', aksi: 'menu' }]]],
    ['bukan array', 'menu'],
  ])('menolak %s', (_kasus, tombol) => {
    expect(() => keKeyboard(tombol)).toThrow(expect.objectContaining({ code: 'TOMBOL_TIDAK_VALID' }));
  });
});

describe('createTelegramClient', () => {
  it('mengirim sendMessage berformat HTML dengan tombol', async () => {
    const { klien, fetchImpl } = klienDengan(sukses());

    const hasil = await klien.sendText('555123', 'Halo *kak*', { tombol: [[{ label: 'Menu', aksi: 'menu' }]] });

    expect(hasil).toEqual({ messageId: 99 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(JSON.parse(init.body)).toEqual({
      chat_id: '555123',
      text: 'Halo <b>kak</b>',
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: 'Menu', callback_data: 'menu' }]] },
    });
  });

  it.each([
    ['BODY_KOSONG', '555', '  '],
    ['BODY_TERLALU_PANJANG', '555', 'x'.repeat(4097)],
    ['ID_CHAT_TIDAK_VALID', 'abc', 'halo'],
  ])('menolak %s sebelum menghubungi jaringan', async (kode, idChat, body) => {
    const { klien, fetchImpl } = klienDengan();
    await expect(klien.sendText(idChat, body)).rejects.toMatchObject({ code: kode });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('melempar TelegramError berisi kode dari Telegram tanpa membocorkan token', async () => {
    const { klien } = klienDengan({ status: 403, isi: { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' } });

    const err = await klien.sendText('555123', 'halo').catch((e) => e);

    expect(err).toBeInstanceOf(TelegramError);
    expect(err).toMatchObject({ status: 403, code: 403 });
    expect(err.message).toContain('blocked');
    expect(err.message).not.toContain(TOKEN);
  });

  it('membungkus kegagalan jaringan tanpa menyertakan URL bertoken', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError(`fetch failed https://api.telegram.org/bot${TOKEN}`));
    const klien = createTelegramClient({ botToken: TOKEN, fetchImpl });

    const err = await klien.sendText('555123', 'halo').catch((e) => e);

    expect(err).toMatchObject({ code: 'JARINGAN' });
    expect(err.message).not.toContain(TOKEN);
    expect(err.cause).toBeUndefined();
  });

  it('menganggap editText berhasil bila isi pesan tidak berubah', async () => {
    const { klien } = klienDengan({ status: 400, isi: { ok: false, error_code: 400, description: 'Bad Request: message is not modified' } });
    await expect(klien.editText('555123', 42, 'sama')).resolves.toBeUndefined();
  });

  it('mengosongkan tombol saat mengedit pesan tanpa tombol', async () => {
    const { klien, fetchImpl } = klienDengan(sukses(true));
    await klien.editText('555123', 42, 'isi baru');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).reply_markup).toEqual({ inline_keyboard: [] });
  });

  it('menjawab callback query', async () => {
    const { klien, fetchImpl } = klienDengan(sukses(true));
    await klien.jawabCallback('cb-1');
    expect(fetchImpl.mock.calls[0][0]).toMatch(/\/answerCallbackQuery$/);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ callback_query_id: 'cb-1' });
  });
});
