const PANJANG_TEKS_MAKS = 4096;
const POLA_ID_CHAT = /^\d{1,20}$/;
const POLA_AKSI = /^(menu|kategori:\d{1,4}|faq:\d{1,9})$/;

/** Prefix callback_data untuk tombol yang menggantikan pesan asalnya. */
export const PREFIX_GANTI = 'g:';

/** Perintah Telegram yang dianggap sama dengan mengetik "menu". */
const PERINTAH_MENU = new Set(['/start', '/menu', '/help', '/bantuan']);

function idChat(chat) {
  if (chat?.type !== 'private') return null;
  const id = String(chat.id ?? '');
  return POLA_ID_CHAT.test(id) ? id : null;
}

/**
 * Mengubah callback_data menjadi aksi untuk handler percakapan.
 * @param {unknown} data
 * @returns {{ aksi: string, ganti: boolean }}
 */
export function bacaCallbackData(data) {
  const mentah = typeof data === 'string' ? data : '';
  const ganti = mentah.startsWith(PREFIX_GANTI);
  const aksi = ganti ? mentah.slice(PREFIX_GANTI.length) : mentah;
  return { aksi: POLA_AKSI.test(aksi) ? aksi : 'menu', ganti };
}

function teksPesan(teks) {
  const potong = teks.slice(0, PANJANG_TEKS_MAKS);
  const perintah = potong.trim().split(/[\s@]/)[0].toLowerCase();
  return PERINTAH_MENU.has(perintah) ? 'menu' : potong;
}

/**
 * Mengubah satu Update Telegram menjadi ctx untuk handler percakapan.
 *
 * - Pesan teks menjadi ctx bertipe 'text'. /start dan perintah sejenis
 *   diperlakukan seperti mengetik "menu", jadi mahasiswa yang baru menekan
 *   tombol Mulai langsung mendapat sapaan dan menu.
 * - Pesan selain teks (stiker, foto, suara) menjadi ctx bertipe 'other'.
 * - Tombol yang ditekan (callback_query) menjadi ctx bertipe 'pilihan'.
 * - Hanya chat pribadi yang dilayani. Grup, channel, pesan yang diedit, dan
 *   pesan dari bot lain diabaikan.
 *
 * ctx.telegram memuat data khusus Telegram untuk pengirim balasan, dan tidak
 * dipakai oleh handler percakapan.
 *
 * @param {unknown} update hasil JSON.parse dari body webhook atau getUpdates
 * @returns {{ ctx: object | null, alasan?: string }}
 */
export function ekstrakUpdate(update) {
  if (!Number.isSafeInteger(update?.update_id)) return { ctx: null, alasan: 'update_tidak_valid' };
  const messageId = `tg.${update.update_id}`;

  if (update.callback_query) {
    const kueri = update.callback_query;
    const chat = idChat(kueri.message?.chat);
    if (!chat || typeof kueri.id !== 'string' || kueri.from?.is_bot) return { ctx: null, alasan: 'callback_diabaikan' };
    const { aksi, ganti } = bacaCallbackData(kueri.data);
    return {
      ctx: {
        messageId,
        from: chat,
        type: 'pilihan',
        text: '',
        aksi,
        timestamp: Number.isFinite(kueri.message?.date) ? kueri.message.date : 0,
        telegram: { callbackId: kueri.id, idPesan: kueri.message?.message_id, ganti },
      },
    };
  }

  const pesan = update.message;
  if (!pesan) return { ctx: null, alasan: 'jenis_update_diabaikan' };

  const chat = idChat(pesan.chat);
  if (!chat || pesan.from?.is_bot) return { ctx: null, alasan: 'bukan_chat_pribadi' };

  const adaTeks = typeof pesan.text === 'string';
  return {
    ctx: {
      messageId,
      from: chat,
      type: adaTeks ? 'text' : 'other',
      text: adaTeks ? teksPesan(pesan.text) : '',
      timestamp: Number.isFinite(pesan.date) ? pesan.date : 0,
      telegram: {},
    },
  };
}
