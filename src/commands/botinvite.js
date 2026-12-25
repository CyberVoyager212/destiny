const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'botinvite', key, placeholders);

  try {
    message.delete().catch(() => {});

    const botId = client.user.id;
    const inviteLink = `https://discord.com/oauth2/authorize?client_id=${botId}&permissions=8&scope=bot`;

    const dmEmbed = new MessageEmbed()
      .setAuthor({ 
        name: await t('dm_title', { botName: client.user.username }),
        iconURL: client.user.displayAvatarURL({ dynamic: true })
      })
      .setDescription(await t('dm_description', { link: inviteLink }))
      .setColor('#5865F2')
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true, size: 256 }))
      .setFooter({ text: await t('dm_footer') })
      .setTimestamp();

    await message.author.send({ embeds: [dmEmbed] });

    const successEmbed = new MessageEmbed()
      .setDescription(await t('success_sent', { user: message.author }))
      .setColor('#57F287');
    
    const successMsg = await message.channel.send({ embeds: [successEmbed] });
    setTimeout(() => {
      successMsg.delete().catch(() => {});
    }, 8000);

  } catch (error) {
    console.error('Bot invite error:', error);
    
    if (error.code === 50007) {
      const errEmbed = new MessageEmbed()
        .setTitle(`${emojis.bot.error} | ${await t('error_dm_closed_title')}`)
        .setDescription(await t('error_dm_closed_description', { username: message.author.username }))
        .setColor('#E74C3C');
      
      await errorReply(message, errEmbed, 8000);
    } else {
      const errEmbed = new MessageEmbed()
        .setTitle(`${emojis.bot.error} | ${await t('error_generic_title')}`)
        .setDescription(await t('error_generic_description'))
        .setColor('#E74C3C');
      
      await errorReply(message, errEmbed, 8000);
    }
  }
};

exports.help = {
  name: 'botinvite',
  aliases: ['invite'],
  usage: 'botinvite',
  description: 'Sends the bot invite link',
  category: 'Bot',
  cooldown: 10,
};
