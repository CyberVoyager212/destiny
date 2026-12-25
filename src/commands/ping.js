const { MessageEmbed } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");

exports.help = {
  name: 'ping',
  usage: 'ping',
  description: 'Measures bot API and client latency',
  category: 'Bot',
};

exports.execute = async (client, message, args) => {
  try {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'ping', key, placeholders);
    
    const gatewayLatency = Math.floor(client.ws.ping);
    const sentMsg = await message.channel.send(
      `⏱ | ${await t('loading_message', { user: message.member.displayName })}`
    );

    const clientLatency = sentMsg.createdTimestamp - message.createdTimestamp;

    let emoji;
    if (clientLatency <= 80) {
      emoji = emojis.wifi["4"];
    } else if (clientLatency <= 150) {
      emoji = emojis.wifi["3"];
    } else if (clientLatency <= 300) {
      emoji = emojis.wifi["2"];
    } else {
      emoji = emojis.wifi["1"];
    }

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} | ${await t('embed_title')}`)
      .setColor(
        clientLatency <= 80
          ? "#43B581"
          : clientLatency <= 150
          ? "#FAA61A"
          : "#F04747"
      )
      .addFields(
        { name: await t('api_latency'), value: `${gatewayLatency}ms`, inline: true },
        {
          name: await t('client_latency'),
          value: `${clientLatency}ms ${emoji}`,
          inline: true,
        }
      )
      .setDescription(`✨ | ${await t('embed_description', { user: message.member.displayName })}`)
      .setTimestamp()
      .setFooter({
        text: await t('footer', { user: message.member.displayName }),
        iconURL: message.author.displayAvatarURL({ dynamic: true }),
      });

    await sentMsg.edit({ content: null, embeds: [embed] });
  } catch (err) {
    console.error(err);
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'ping', key, placeholders);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
      8000
    );
  }
};
