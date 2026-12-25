const { MessageEmbed } = require("discord.js");
const botConfig = require("../../../botConfig.js");
const { getEventLang } = require('../eventLang');

module.exports = async (client, guild) => {
  const toplamSunucu = client.guilds.cache.size;
  const toplamKullanici = client.users.cache.size;
  const langUserId = guild.ownerId || client.user.id;

  const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${client.user.id}&permissions=8&scope=bot`;

  const embedTitle = await getEventLang(langUserId, 'guild_leave_title');
  const embedDesc = await getEventLang(langUserId, 'guild_leave_desc', {
    guildName: guild.name,
    owner: guild.ownerId,
    memberCount: guild.memberCount,
    guildId: guild.id,
    totalGuilds: toplamSunucu,
    totalUsers: toplamKullanici,
    inviteUrl,
  });
  const embedFooter = await getEventLang(langUserId, 'guild_leave_footer');

  const EmbedCikis = new MessageEmbed()
    .setColor("RED")
    .setTitle(`❌ ${embedTitle}`)
    .setDescription(embedDesc)
    .setThumbnail(
      guild.iconURL({ dynamic: true }) || client.user.displayAvatarURL()
    )
    .setFooter({
      text: embedFooter,
      iconURL: client.user.displayAvatarURL(),
    })
    .setTimestamp();

  try {
    const logKanal = await client.channels.fetch(botConfig.logChannelId);
    if (logKanal) {
      logKanal.send({ embeds: [EmbedCikis] });
    }
  } catch (hata) {
    console.error("Channel not found or message could not be sent:", hata);
  }
};
