const { getEventLang } = require('../eventLang');

const CHECK_INTERVAL_MS = 60 * 1000; // 1 minute

async function checkReminders(client) {
  try {
    const all = await client.db.all();
    const now = Date.now();

    const remEntries = all.filter((e) => e.id.startsWith('reminder_'));

    for (const { id, value } of remEntries) {
      if (!value || !value.time) continue;

      if (value.time <= now) {
        try {
          const user = await client.users.fetch(value.userId).catch(() => null);
          if (user) {
            const timeStr = new Date(value.time).toLocaleString('en-US', { timeZone: 'Europe/Istanbul' });
            const dmText = await getEventLang(value.userId, 'reminder_dm', {
              message: value.message,
              time: timeStr,
            });
            await user.send(dmText).catch(() => {});
          }
        } catch (e) {
          console.error('[Reminder] DM gönderme hatası:', e);
        }

        // DB'den sil
        await client.db.delete(id).catch(() => {});
        console.log(`[Reminder] Gönderildi ve silindi: ${id}`);
      }
    }
  } catch (e) {
    console.error('[Reminder] Kontrol hatası:', e);
  }
}

module.exports = async (client) => {
  // Başlangıçta hemen kontrol et
  await checkReminders(client);
  console.log('[Reminder] Hatırlatıcı sistemi başlatıldı.');

  // Her dakika kontrol et
  setInterval(() => checkReminders(client), CHECK_INTERVAL_MS);
};
