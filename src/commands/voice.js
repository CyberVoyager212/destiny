const { Permissions } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
let joinVoiceChannel, getVoiceConnection;
try {
  const voice = require('@discordjs/voice');
  joinVoiceChannel = voice.joinVoiceChannel;
  getVoiceConnection = voice.getVoiceConnection;
} catch (e) {}
const emojis = require('../emoji.json');

exports.help = {
  name: 'voice',
  usage: 'voice <join|leave|status>',
  description: 'Persistent voice channel join system',
  category: 'Tools',
  cooldown: 5,
  permissions: ['MANAGE_GUILD'],
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'voice', key, placeholders);
  
  if (!joinVoiceChannel || !getVoiceConnection) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_no_module', { user: message.member.displayName })}`, 8000);
    return;
  }
  
  try {
    const subAliases = {
      join: 'join',
      'katıl': 'join',
      'kati': 'join',
      leave: 'leave',
      'ayrıl': 'leave',
      'ayril': 'leave',
      status: 'status',
      'durum': 'status',
    };
    const sub = subAliases[args[0]?.toLowerCase()];
    const dbKey = `autoVC_${message.guild.id}`;

    if (sub === 'status') {
      const data = await client.db.get(dbKey);
      if (data?.id) {
        const chan = message.guild.channels.cache.get(data.id);
        await errorReply(message, `${emojis.bot.succes} | ${await t('status_active', { channel: chan?.name || data.id })}`, 8000);
      } else {
        await errorReply(message, `${emojis.bot.error} | ${await t('status_inactive')}`, 8000);
      }
      return;
    }

    if (!['join', 'leave'].includes(sub)) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_subcommand')}`, 8000);
      return;
    }

    if (sub === 'leave') {
      try {
        await client.db.delete(dbKey);
        const conn = getVoiceConnection(message.guild.id);
        if (conn) conn.destroy();
        await errorReply(message, `${emojis.bot.succes} | ${await t('success_leave')}`, 8000);
      } catch (err) {
        console.error(err);
        await errorReply(message, `${emojis.bot.error} | ${await t('error_leave')}`, 8000);
      }
      return;
    }

    if (sub === 'join') {
      const channel = message.member.voice.channel;
      if (!channel) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_not_in_voice')}`, 8000);
        return;
      }
      try {
        joinVoiceChannel({ channelId: channel.id, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator });
        await client.db.set(dbKey, { id: channel.id, name: channel.name });
        await errorReply(message, `${emojis.bot.succes} | ${await t('success_join', { channel: channel.name })}`, 8000);
      } catch (err) {
        console.error(err);
        await errorReply(message, `${emojis.bot.error} | ${await t('error_join')}`, 8000);
      }
      return;
    }

  } catch (error) {
    console.error('vc komutu çalıştırılırken hata oluştu:', error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};
