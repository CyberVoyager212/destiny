const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang, formatText } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'afk',
  aliases: [],
  usage: 'afk [reason] | afk list',
  description: 'Enters AFK mode or lists AFK users.',
  category: 'Tools',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const db = client.db;
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  
  const t = async (key, placeholders = {}) => {
    return await getLang(userId, 'afk', key, placeholders);
  };

  // List subcommand
  const sub = args[0]?.toLowerCase();
  if (sub === 'list') {
    try {
      const allEntries = await db.all();
      const afkUsers = allEntries.filter((e) => e.id.startsWith('afk_'));

      if (!afkUsers.length) {
        await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('list_no_users')}`, 8000);
        return;
      }

      const embed = new MessageEmbed()
        .setTitle(`${emojis.bot.succes} | ${await t('list_title')}`)
        .setColor('YELLOW')
        .setDescription(
          (
            await Promise.all(
              afkUsers.map(async ({ id, value }, index) => {
                const userId = id.split('_')[1];
                const sebep = value.reason || (await t('list_reason_none'));
                const since = value.start
                  ? `<t:${Math.floor(value.start / 1000)}:R>`
                  : '';
                return `**${index + 1}.** <@${userId}> — ${sebep} ${since}`;
              })
            )
          ).join('\n')
        )
        .setFooter({ text: await t('list_footer', { count: afkUsers.length }) });

      const botMsg = await message.channel.send({ embeds: [embed] });
      setTimeout(() => {
        message.delete().catch(() => {});
        botMsg.delete().catch(() => {});
      }, 8000);
      return;
    } catch (err) {
      console.error('afk list command error:', err);
      await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('list_error')}`, 8000);
      return;
    }
  }

  // Enter AFK mode
  try {
    const sebep = args.join(' ') || null;
    const afkKey = `afk_${message.author.id}`;
    const now = Date.now();

    await db.set(afkKey, { reason: sebep, start: now });

    const reasonText = sebep ? await t('success_afk_reason', { reason: sebep }) : '';
    const botMsg = await message.reply(
      `${emojis.bot.succes} | **${message.member.displayName}**, ${await t('success_afk', { reason: reasonText })}`
    );
    
    setTimeout(() => {
      message.delete().catch(() => {});
      botMsg.delete().catch(() => {});
    }, 8000);
    return;
  } catch (err) {
    console.error('AFK command error:', err);
    await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_afk')}`, 8000);
    return;
  }
};
