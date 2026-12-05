import { describe, expect, it } from 'vitest';
import { bacaCallbackData, ekstrakUpdate } from '../../src/telegram/payload.js';

const chatPribadi = { id: 555123, type: 'private' };
const pesan = (ubah = {}) => ({ update_id: 10, message: { message_id: 7, date: 1763433600, chat: chatPribadi, from: { id: 555123, is_bot: false }, text: 'kapan cair', ...ubah } });

describe('ekstrakUpdate', () => {
  it('mengubah pesan teks menjadi ctx', () => {
    expect(ekstrakUpdate(pesan()).ctx).toEqual({
      messageId: 'tg.10',
      from: '555123',
      type: 'text',
      text: 'kapan cair',
      timestamp: 1763433600,
      telegram: {},
    });
  });

  it.each(['/start', '/start kampanye-ig', '/menu', '/START', '/start@FaqKipkBot'])('memperlakukan %s seperti mengetik menu', (teks) => {
    expect(ekstrakUpdate(pesan({ text: teks })).ctx.text).toBe('menu');
  });

  it('menandai stiker dan foto sebagai other', () => {
    const { ctx } = ekstrakUpdate(pesan({ text: undefined, sticker: { file_id: 'x' } }));
    expect(ctx).toMatchObject({ type: 'other', text: '' });
  });

  it('memotong teks yang lebih dari 4096 karakter', () => {
    expect(ekstrakUpdate(pesan({ text: 'a'.repeat(5000) })).ctx.text).toHaveLength(4096);
  });

  it('mengubah tombol yang ditekan menjadi ctx pilihan', () => {
    const update = {
      update_id: 11,
      callback_query: { id: 'cb-1', from: { id: 555123, is_bot: false }, data: 'g:kategori:2', message: { message_id: 42, date: 5, chat: chatPribadi } },
    };
    expect(ekstrakUpdate(update).ctx).toEqual({
      messageId: 'tg.11',
      from: '555123',
      type: 'pilihan',
      text: '',
      aksi: 'kategori:2',
      timestamp: 5,
      telegram: { callbackId: 'cb-1', idPesan: 42, ganti: true },
    });
  });

  it.each([
    ['grup', pesan({ chat: { id: -100123, type: 'supergroup' } }), 'bukan_chat_pribadi'],
    ['pesan dari bot', pesan({ from: { id: 1, is_bot: true } }), 'bukan_chat_pribadi'],
    ['pesan yang diedit', { update_id: 3, edited_message: pesan().message }, 'jenis_update_diabaikan'],
    ['tanpa update_id', { message: pesan().message }, 'update_tidak_valid'],
    ['bukan objek', null, 'update_tidak_valid'],
    ['callback di grup', { update_id: 4, callback_query: { id: 'x', data: 'menu', message: { chat: { id: -1, type: 'group' } } } }, 'callback_diabaikan'],
  ])('mengabaikan %s', (_kasus, update, alasan) => {
    expect(ekstrakUpdate(update)).toEqual({ ctx: null, alasan });
  });
});

describe('bacaCallbackData', () => {
  it.each([
    ['menu', { aksi: 'menu', ganti: false }],
    ['g:menu', { aksi: 'menu', ganti: true }],
    ['faq:12', { aksi: 'faq:12', ganti: false }],
    ['faq:abc', { aksi: 'menu', ganti: false }],
    ['<script>', { aksi: 'menu', ganti: false }],
    [undefined, { aksi: 'menu', ganti: false }],
  ])('%s', (data, hasil) => {
    expect(bacaCallbackData(data)).toEqual(hasil);
  });
});
