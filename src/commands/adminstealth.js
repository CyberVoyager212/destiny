const { Permissions } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang, formatText } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

function parseDuration(timeString) {
  if (!timeString) return null;
  const str = timeString.trim().toLowerCase();
  const regex = /^(\d+)\s*([a-zà-ÿа-яё0-9_äöüß秒分钟小時小时時天日月年ثانيةثوانيدقيقةدقائقساعةساعاتيومايامأيامشهرأشهرسنةسنوات]+)$/iu;
  const match = str.match(regex);
  if (!match) return null;

  const value = parseInt(match[1], 10);
  const unit = match[2];

  const sUnits = ['s', 'sec', 'second', 'seconds', 'saniye', 'sek', 'sekunde', 'sekunden', 'segundo', 'segundos', 'seconde', 'secondes', 'secondo', 'secondi', 'секунда', 'секунды', 'секунд', 'сек', '秒', 'ثانية', 'ثواني'];
  const mUnits = ['m', 'min', 'minute', 'minutes', 'dakika', 'dk', 'minuten', 'minuto', 'minutos', 'минута', 'минуты', 'минут', 'мин', '分', '分钟', 'دقيقة', 'دقائق'];
  const hUnits = ['h', 'hr', 'hrs', 'hour', 'hours', 'saat', 'st', 'stunde', 'stunden', 'std', 'hora', 'horas', 'heure', 'heures', 'ora', 'ore', 'час', 'часа', 'часов', 'ч', '小時', '小时', '時', 'ساعة', 'ساعات'];
  const dUnits = ['d', 'day', 'days', 'gün', 'gun', 'g', 'tag', 'tage', 't', 'día', 'días', 'dia', 'dias', 'jour', 'jours', 'j', 'giorno', 'giorni', 'день', 'дня', 'дней', 'д', '天', '日', 'يوم', 'أيام', 'ايام'];
  const moUnits = ['mo', 'month', 'months', 'ay', 'monat', 'monate', 'mes', 'meses', 'mois', 'mese', 'mesi', 'месяц', 'месяца', 'месяцев', 'мес', '月', 'شهر', 'أشهر'];
  const yUnits = ['y', 'year', 'years', 'yıl', 'yil', 'jahr', 'jahre', 'j', 'año', 'años', 'ano', 'anos', 'annee', 'annees', 'ans', 'anno', 'anni', 'год', 'года', 'лет', 'г', '年', 'سنة', 'سنوات'];

  if (sUnits.includes(unit)) return value * 1000;
  if (mUnits.includes(unit)) return value * 60 * 1000;
  if (hUnits.includes(unit)) return value * 60 * 60 * 1000;
  if (dUnits.includes(unit)) return value * 24 * 60 * 60 * 1000;
  if (moUnits.includes(unit)) return value * 30 * 24 * 60 * 60 * 1000;
  if (yUnits.includes(unit)) return value * 365 * 24 * 60 * 60 * 1000;

  return null;
}



exports.help = {
  name: 'adminstealth',
  aliases: ['stealth'],
  usage: 'adminstealth [duration]',
  description: 'Puts admin in stealth mode, makes channels invisible, and restores original roles after the duration.',
  category: 'Moderation',
  cooldown: 10,
  permissions: ['ADMINISTRATOR'],
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => {
    return await getLang(userId, 'adminstealth', key, placeholders);
  };

  const input = args.join(' ') || '20 seconds';
  const duration = parseDuration(input);

  if (!duration) {
    await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_invalid_duration')}`, 8000);
    return;
  }

  const member = message.member;
  const guild = message.guild;

  if (message.guild.me.roles.highest.position <= member.roles.highest.position) {
    await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_hierarchy')}`, 8000);
    return;
  }

  const savedRoles = member.roles.cache.filter((r) => r.name !== '@everyone');

  let stealthRole = guild.roles.cache.find((r) => r.name === 'Stealth Mode');
  if (!stealthRole) {
    try {
      stealthRole = await guild.roles.create({
        name: 'Stealth Mode',
        color: '#2C2F33',
        permissions: [],
        reason: 'AdminStealth command created stealth role.',
      });

      for (const channel of guild.channels.cache.values()) {
        try {
          await channel.permissionOverwrites.edit(stealthRole, {
            VIEW_CHANNEL: false,
            SEND_MESSAGES: false,
            CONNECT: false,
          });
        } catch (e) {
          console.error(`Error updating channel permissions: ${channel.name}`, e);
        }
      }
    } catch (err) {
      console.error('Stealth Mode role creation failed:', err);
      await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_role_create')}`, 8000);
      return;
    }
  }

  try {
    await member.roles.set([stealthRole]);
  } catch (err) {
    console.error('Error setting roles:', err);
    await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_role_set')}`, 8000);
    return;
  }

  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | **${message.member.displayName}**, ${await t('success_activated', { duration: input })}`
  );

  setTimeout(() => {
    message.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);

  setTimeout(async () => {
    if (guild.me.roles.highest.position <= member.roles.highest.position) {
      const errMsg = await message.channel.send(
        `${emojis.bot.error} | **${member.displayName}**, ${await t('error_restore_hierarchy')}`
      );
      setTimeout(() => errMsg.delete().catch(() => {}), 8000);
      return;
    }

    try {
      await member.roles.set(savedRoles.map((r) => r.id));
      const endMsg = await message.channel.send(
        `${emojis.bot.succes} | **${member.displayName}**, ${await t('success_restored')}`
      );
      setTimeout(() => endMsg.delete().catch(() => {}), 8000);
    } catch (err) {
      console.error('Error restoring roles:', err);
      const errMsg = await message.channel.send(
        `${emojis.bot.error} | **${member.displayName}**, ${await t('error_restore_failed')}`
      );
      setTimeout(() => errMsg.delete().catch(() => {}), 8000);
    }
  }, duration);
};
