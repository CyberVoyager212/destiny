const { MessageCollector } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'clear',
  usage: 'clear <amount>',
  description: 'Delete specified number of messages',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_MESSAGES'],
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'clear', key, placeholders);
  
  let amount = parseInt(args[0]);
  if (!amount || amount < 1) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_amount')}`, 8000);
    return;
  }

  try {
    await message.delete().catch(() => {});

    let totalDeleted = 0;
    const now = Date.now();
    const twoWeeks = 14 * 24 * 60 * 60 * 1000;

    while (amount > 0) {
      const fetchAmount = amount > 100 ? 100 : amount;
      const fetched = await message.channel.messages.fetch({
        limit: fetchAmount,
      });

      const bulkDeletable = fetched.filter(
        (msg) => now - msg.createdTimestamp < twoWeeks,
      );
      const oldMessages = fetched.filter(
        (msg) => now - msg.createdTimestamp >= twoWeeks,
      );

      try {
        const deleted = await message.channel.bulkDelete(bulkDeletable, true);
        totalDeleted += deleted.size;
      } catch {}

      if (oldMessages.size > 0) {
        const confirmWord = (await t('confirm_word')).toLowerCase();
        const cancelWord = (await t('cancel_word')).toLowerCase();
        const validWords = [confirmWord, cancelWord, 'onaylıyorum', 'onaylamıyorum', 'confirm', 'cancel'];
        
        const infoMsg = await message.channel.send(
          `${emojis.bot.error} | ${await t('error_old_messages_confirm', { user: message.member.displayName, count: oldMessages.size })}`,
        );

        const filter = (m) =>
          m.author.id === message.author.id &&
          validWords.includes(m.content.toLowerCase());

        const collector = new MessageCollector(message.channel, {
          filter,
          time: 30000,
          max: 1,
        });

        const collected = await new Promise((resolve) => {
          collector.on('end', (collected) => resolve(collected));
        });

        const response = collected.first();
        if (!response) {
          await infoMsg
            .edit(`${emojis.bot.error} | ${await t('timeout')}`)
            .catch(() => {});
          setTimeout(() => infoMsg.delete().catch(() => {}), 2000);
          return;
        }

        await response.delete().catch(() => {});
        const responseText = response.content.toLowerCase();
        if ([confirmWord, 'onaylıyorum', 'confirm'].includes(responseText)) {
          let deletedCount = 0;
          for (const msg of oldMessages.values()) {
            try {
              await msg.delete();
              deletedCount++;
            } catch {}
          }
          await infoMsg.edit(
            `${emojis.bot.succes} | ${await t('success_old_deleted', { count: deletedCount })}`,
          );
          setTimeout(() => infoMsg.delete().catch(() => {}), 4000);
        } else {
          await infoMsg.edit(`${emojis.bot.error} | ${await t('cancelled')}`);
          setTimeout(() => infoMsg.delete().catch(() => {}), 2000);
          return;
        }
      }

      amount -= fetchAmount;
    }

    const finalMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success', { count: totalDeleted })}`,
    );
    setTimeout(() => finalMsg.delete().catch(() => {}), 4000);
  } catch (err) {
    console.error(err);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`, 8000);
  }
};
