const { MessageEmbed } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");

exports.help = {
  name: 'worldtime',
  usage: 'worldtime',
  description: 'Shows real-time clocks from different cities around the world',
  category: 'Fun',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'worldtime', key, placeholders);

  try {
    const timeData = {
      "city_istanbul": { timezone: "Europe/Istanbul", locale: "tr-TR" },
      "city_newyork": { timezone: "America/New_York", locale: "en-US" },
      "city_london": { timezone: "Europe/London", locale: "en-GB" },
      "city_tokyo": { timezone: "Asia/Tokyo", locale: "ja-JP" },
      "city_sydney": { timezone: "Australia/Sydney", locale: "en-AU" },
      "city_berlin": { timezone: "Europe/Berlin", locale: "de-DE" },
      "city_saopaulo": { timezone: "America/Sao_Paulo", locale: "pt-BR" },
    };

    const times = {};
    for (const [key, data] of Object.entries(timeData)) {
      const cityName = await t(key);
      const time = new Date().toLocaleString(data.locale, {
        timeZone: data.timezone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      times[cityName] = time;
    }

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('embed_title')}`)
      .setColor("RANDOM")
      .setDescription(
        Object.entries(times)
          .map(([city, time]) => `**${city}:** ${time}`)
          .join("\n")
      )
      .setFooter({ text: await t('embed_footer', { requester: message.member.displayName }) });

    message.channel.send({ embeds: [embed] });
  } catch (error) {
    console.error(error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_fetch', { user: message.member.displayName })}`, 8000);
  }
};
