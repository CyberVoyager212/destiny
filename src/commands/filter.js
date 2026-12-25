const { QuickDB } = require("quick.db");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const db = new QuickDB();
const emojis = require("../emoji.json");

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'filter', key, placeholders);

  const sub = args[0]?.toLowerCase();
  const subCommands = {
    tr: ['add', 'remove', 'list'],
    en: ['add', 'remove', 'list']
  };
  
  const validSubs = [...subCommands.tr, ...subCommands.en];
  if (!validSubs.includes(sub)) {
    await errorReply(message, `${emojis.bot.error} ${await t('error_invalid_sub', { user: message.member.displayName })}`, 8000);
    return;
  }

  const guildKey = `mesajEngel_${message.guild.id}`;
  let all = (await db.get(guildKey)) || {};

  if (sub === "add") {
    const chan = message.mentions.channels.first() || message.channel;
    const list = args
      .slice(chan === message.channel ? 1 : 2)
      .join(" ")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (!list.length) {
      await errorReply(message, `${emojis.bot.error} ${await t('error_no_filters', { user: message.member.displayName })}`, 8000);
      return;
    }

    all[chan.id] = Array.from(new Set([...(all[chan.id] || []), ...list]));
    await db.set(guildKey, all);

    return message.reply(
      `${emojis.bot.succes} ${await t('success_added', { channel: chan, filters: all[chan.id].join("`, `") })}`
    );
  }

  if (sub === "remove") {
    const chan = message.mentions.channels.first() || message.channel;
    const cur = all[chan.id];
    if (!cur) {
      await errorReply(message, `${emojis.bot.error} ${await t('error_no_channel_filters', { channel: chan, user: message.member.displayName })}`, 8000);
      return;
    }

    const rem = args
      .slice(chan === message.channel ? 1 : 2)
      .join(" ")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (rem.length) {
      all[chan.id] = cur.filter((f) => !rem.includes(f));
      if (!all[chan.id].length) delete all[chan.id];
    } else {
      delete all[chan.id];
    }

    await db.set(guildKey, all);
    return message.reply(
      `${emojis.bot.succes} ${await t('success_removed', { channel: chan })}`
    );
  }

  if (sub === "list") {
    const chan = message.mentions.channels.first();
    if (chan) {
      const arr = all[chan.id];
      if (!arr) {
        await errorReply(message, `${emojis.bot.error} ${await t('error_no_channel_list', { channel: chan })}`, 8000);
        return;
      }
      return message.reply(
        `${emojis.bot.succes} ${await t('success_channel_list', { channel: chan, filters: arr.join("`, `") })}`
      );
    } else {
      if (!Object.keys(all).length) {
        await errorReply(message, `${emojis.bot.error} ${await t('error_no_server_filters')}`, 8000);
        return;
      }
      let lines = Object.entries(all)
        .map(([cid, arr]) => `<#${cid}> → \`${arr.join("`, `")}\``)
        .join("\n");
      if (lines.length > 1900) lines = lines.slice(0, 1900) + '…';
      return message.reply(
        `${emojis.bot.succes} ${await t('success_server_list', { filters: lines })}`
      );
    }
  }
};

exports.help = {
  name: 'filter',
  usage: 'filter <add|remove|list> [#channel] [filter1,filter2,…]',
  description: 'Provides special filtering in channels',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_CHANNELS'],
  extraFields: [
    {
      name: 'Filter Types',
      value: '#number#, #word#, #url#, word (! for reverse)',
      inline: false,
    },
  ],
};
