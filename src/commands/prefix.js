const emojis = require('../emoji.json');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

exports.help = {
  name: 'prefix',
  usage: 'prefix [new|remove|reset]',
  description: 'Add multiple prefixes to server',
  category: 'Tools',
  cooldown: 10,
  permissions: ['MANAGE_GUILD'],
};

exports.execute = async (client, message, args) => {
  try {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'prefix', key, placeholders);
    const guildId = message.guild.id;
    const db = client.db;
    const defaultPrefix = client.config.prefix || '!';

    // DB'den kayıtlı prefix listesini al
    let prefixes = (await db.get(`prefixes_${guildId}`)) || [];
    // Geriye dönük uyumluluk: eski tek prefix varsa listeye al
    const legacyPrefix = await db.get(`prefix_${guildId}`);
    if (legacyPrefix && !prefixes.includes(legacyPrefix)) {
      prefixes.push(legacyPrefix);
      await db.delete(`prefix_${guildId}`);
      await db.set(`prefixes_${guildId}`, prefixes);
    }

    const allPrefixes = [...new Set([defaultPrefix, ...prefixes])];
    const sub = args[0]?.toLowerCase();

    // ── prefix (argümansız) ─────────────────────────────────────────────
    if (!args[0]) {
      const botMsg = await message.channel.send(
        `ℹ️ | ${await t('info_current', {
          prefixes: allPrefixes.map((p) => `\`${p}\``).join(', '),
          prefix: allPrefixes[0]
        })}`
      );
      setTimeout(() => {
        message.delete().catch(() => {});
        botMsg.delete().catch(() => {});
      }, 8000);
      return;
    }

    // ── prefix sıfırla/reset ────────────────────────────────────────────
    if (['reset'].includes(sub)) {
      await db.set(`prefixes_${guildId}`, []);
      const botMsg = await message.channel.send(
        `${emojis.bot.succes} | ${await t('success_reset', { prefix: defaultPrefix })}`
      );
      setTimeout(() => {
        message.delete().catch(() => {});
        botMsg.delete().catch(() => {});
      }, 8000);
      return;
    }

    // ── prefix sil/remove <pref> ────────────────────────────────────────
    if (['remove'].includes(sub)) {
      const target = args[1];
      if (!target) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_no_prefix')}`, 8000);
        return;
      }

      if (target === defaultPrefix) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_cannot_delete_default', { prefix: defaultPrefix })}`,
          8000
        );
        return;
      }

      const newList = prefixes.filter((p) => p !== target);
      if (newList.length === prefixes.length) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_not_in_list', { prefix: target })}`, 8000);
        return;
      }

      await db.set(`prefixes_${guildId}`, newList);
      const remaining = [...new Set([defaultPrefix, ...newList])];
      const botMsg = await message.channel.send(
        `${emojis.bot.succes} | ${await t('success_remove', {
          prefix: target,
          remaining: remaining.map((p) => `\`${p}\``).join(', ')
        })}`
      );
      setTimeout(() => {
        message.delete().catch(() => {});
        botMsg.delete().catch(() => {});
      }, 8000);
      return;
    }

    // ── prefix <yeni> ────────────────────────────────────────────────────
    const newPrefix = args[0];

    if (newPrefix.length > 5) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_too_long')}`, 8000);
      return;
    }

    if (prefixes.includes(newPrefix) || newPrefix === defaultPrefix) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_already_exists', { prefix: newPrefix })}`, 8000);
      return;
    }

    prefixes.push(newPrefix);
    await db.set(`prefixes_${guildId}`, prefixes);

    const allNow = [...new Set([defaultPrefix, ...prefixes])];
    const botMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success_add', {
        prefix: newPrefix,
        all: allNow.map((p) => `\`${p}\``).join(', '),
        default: defaultPrefix
      })}`
    );
    setTimeout(() => {
      message.delete().catch(() => {});
      botMsg.delete().catch(() => {});
    }, 8000);
  } catch (error) {
    console.error('prefix komutu hata:', error);
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'prefix', key, placeholders);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};
