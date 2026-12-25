const { getEventLang } = require('../eventLang');

const CHECK_INTERVAL_MS = 60 * 1000;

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
          console.error('[Reminder] DM send error:', e);
        }


        await client.db.delete(id).catch(() => {});
        console.log(`[Reminder] Sent and deleted: ${id}`);
      }
    }
  } catch (e) {
    console.error('[Reminder] Check error:', e);
  }
}

module.exports = async (client) => {

  await checkReminders(client);
  console.log('[Reminder] Reminder system started.');


  setInterval(() => checkReminders(client), CHECK_INTERVAL_MS);
};
