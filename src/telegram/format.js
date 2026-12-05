/**
 * Mengubah teks bergaya WhatsApp menjadi HTML Telegram (parse_mode HTML).
 *
 * Seluruh teks di-escape lebih dulu, sehingga isi jawaban dari Google Sheets
 * tidak pernah ditafsirkan sebagai tag. Setelah itu hanya tebal ala WhatsApp
 * (*teks*) yang diubah menjadi <b>teks</b>. Garis bawah sengaja tidak diubah
 * karena sering muncul di alamat email dan nama berkas.
 *
 * @param {string} teks
 * @returns {string}
 */
export function keHtmlTelegram(teks) {
  return String(teks)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*(\S(?:[^*\n]*\S)?)\*/g, '<b>$1</b>');
}
