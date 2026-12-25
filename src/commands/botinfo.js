const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const os = require('os');
const process = require('process');
const emojis = require('../emoji.json');

exports.help = {
  name: 'botinfo',
  aliases: ['info', 'bi'],
  usage: 'botinfo',
  description: 'Shows detailed information and activity status about the bot',
  category: 'Bot',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'botinfo', key, placeholders);

  try {
    const totalSeconds = client.uptime / 1000;
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor(totalSeconds / 3600) % 24;
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const seconds = Math.floor(totalSeconds % 60);
    const uptimeStr = await t('uptime_format', { days, hours, minutes, seconds });

    const totalUsers = client.guilds.cache.reduce(
      (acc, guild) => acc + guild.memberCount,
      0
    );

    const discordJSVersion = require('discord.js').version;
    const nodeVersion = process.version;
    const createdAt = `<t:${Math.floor(client.user.createdTimestamp / 1000)}:D> (<t:${Math.floor(client.user.createdTimestamp / 1000)}:R>)`;
    const guildCount = client.guilds.cache.size;
    const commandCount = client.commands.size;
    const memoryUsageMB = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2);
    const cpuUsage = (os.loadavg()[0] * 100).toFixed(2);
    const ping = client.ws.ping;
    const systemUptimeMin = Math.floor(os.uptime() / 60);
    const websocketStatus = client.ws.status === 0 ? await t('websocket_connected') : await t('websocket_disconnected');

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} | ${await t('title')}`)
      .setColor('#00FFFF')
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: await t('field_users'), value: `${totalUsers.toLocaleString()}`, inline: true },
        { name: await t('field_servers'), value: `${guildCount.toLocaleString()}`, inline: true },
        { name: await t('field_channels'), value: `${client.channels.cache.size.toLocaleString()}`, inline: true },
        { name: await t('field_commands'), value: `${commandCount}`, inline: true },
        { name: await t('field_uptime'), value: uptimeStr, inline: true },
        { name: await t('field_ping'), value: `${ping} ms`, inline: true },
        { name: await t('field_created'), value: createdAt, inline: true },
        { name: await t('field_discordjs'), value: discordJSVersion, inline: true },
        { name: await t('field_nodejs'), value: nodeVersion, inline: true },
        { name: await t('field_os'), value: `${os.type()} ${os.arch()}`, inline: true },
        { name: await t('field_cpu_usage'), value: `${cpuUsage}%`, inline: true },
        { name: await t('field_ram_usage'), value: `${memoryUsageMB} MB`, inline: true },
        { name: await t('field_bot_id'), value: `${client.user.id}`, inline: true },
        { name: await t('field_owner'), value: `<@${client.config?.ownerId}>`, inline: true },
        { name: await t('field_platform'), value: process.platform, inline: true },
        { name: await t('field_cpu_model'), value: os.cpus()[0].model, inline: true },
        { name: await t('field_cpu_cores'), value: `${os.cpus().length}`, inline: true },
        { name: await t('field_system_uptime'), value: await t('system_uptime_format', { minutes: systemUptimeMin }), inline: true },
        { name: await t('field_process_id'), value: `${process.pid}`, inline: true },
        { name: await t('field_websocket'), value: websocketStatus, inline: true }
      )
      .setFooter({
        text: await t('footer', { username: message.member.displayName }),
        iconURL: message.author.displayAvatarURL(),
      })
      .setTimestamp();

    await message.channel.send({ embeds: [embed] });
  } catch (error) {
    console.error(error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};
