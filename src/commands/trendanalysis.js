const { MessageEmbed } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");

module.exports = {
  help: {
    name: "trendanalysis",
    usage: "trendanalysis",
    description: "Analyze message activity in the server",
    category: "Moderation",
    cooldown: 5,
  },

  async execute(client, message, args) {
    try {
      const userId = message.author.id;
      const t = async (key, placeholders = {}) => await getLang(userId, 'trendanalysis', key, placeholders);
      
      if (!message.guild) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_guild_only', { user: message.member.displayName })}`, 8000);
        return;
      }

      let guildKey = `messageLogs_${message.guild.id}`;
      let messageLogs = (await client.db.get(guildKey)) || [];

      if (!messageLogs.length) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_no_data', { user: message.member.displayName })}`, 8000);
        return;
      }

      let hourlyActivity = new Array(24).fill(0);

      messageLogs.forEach((log) => {
        let hour = (new Date(log.timestamp).getUTCHours() + 3) % 24;
        hourlyActivity[hour]++;
      });

      const activityText = hourlyActivity
        .map((count, hour) => `${hour}:00 - ${hour + 1}:00 ➝ **${count}** messages`)
        .join("\n");

      const embed = new MessageEmbed()
        .setTitle(`${emojis.bot.succes} ${await t('embed_title')}`)
        .setDescription(activityText)
        .setColor("#00FF00")
        .setFooter({ text: await t('footer', { user: message.member.displayName }) })
        .setTimestamp();

      return message.channel.send({ embeds: [embed] });
    } catch (err) {
      console.error("TrendAnalysis Error:", err);
      const userId = message.author.id;
      const t = async (key, placeholders = {}) => await getLang(userId, 'trendanalysis', key, placeholders);
      await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`, 8000);
    }
  },
};
