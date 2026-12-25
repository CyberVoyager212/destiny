const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');
const config = require('../botConfig');
const botName = config.botname || 'Bot';

exports.help = {
  name: 'buyvip',
  usage: 'buyvip',
  description: 'Support server invite and VIP instructions',
  category: 'Bot',
  cooldown: 10,
};

exports.execute = async (client, message, args) => {
  try {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'buyvip', key, placeholders);
    
    message.delete().catch(() => {});

    const invite = config.supportServer || 'https://discord.gg/your-invite';

    const advantages = [
      await t('dm_advantage_1'),
      await t('dm_advantage_2'),
      await t('dm_advantage_3'),
      await t('dm_advantage_4'),
      await t('dm_advantage_5'),
      await t('dm_advantage_6')
    ].join('\n');

    const dmEmbed = new MessageEmbed()
      .setAuthor({ 
        name: await t('dm_title', { botName }),
        iconURL: client.user.displayAvatarURL({ dynamic: true })
      })
      .setDescription(
        `${await t('dm_welcome')}\n\n` +
        `${await t('dm_description', { botName, invite })}\n\n` +
        `${await t('dm_advantages_title')}\n${advantages}\n\n` +
        `${await t('dm_footer_text')}`
      )
      .setColor('#FFD700')
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true, size: 256 }))
      .setFooter({ text: await t('dm_footer', { botName }) })
      .setTimestamp();

    await message.author.send({ embeds: [dmEmbed] });

    const successEmbed = new MessageEmbed()
      .setDescription(`${await t('success', { user: message.author })}`)
      .setColor('#57F287');
    
    const successMsg = await message.channel.send({ embeds: [successEmbed] });
    setTimeout(() => {
      successMsg.delete().catch(() => {});
    }, 8000);

  } catch (error) {
    console.error('VIP buy error:', error);
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'buyvip', key, placeholders);
    
    if (error.code === 50007) {
      const errEmbed = new MessageEmbed()
        .setTitle(`${emojis.bot.error} | ${await t('error_dm_closed_title')}`)
        .setDescription(await t('error_dm_closed', { username: message.author.username }))
        .setColor('#E74C3C');
      
      const errMsg = await message.channel.send({ embeds: [errEmbed] });
      setTimeout(() => {
        errMsg.delete().catch(() => {});
      }, 8000);
    } else {
      const errEmbed = new MessageEmbed()
        .setTitle(`${emojis.bot.error} | ${await t('error_generic_title')}`)
        .setDescription(await t('error_generic'))
        .setColor('#E74C3C');
      
      const errMsg = await message.channel.send({ embeds: [errEmbed] });
      setTimeout(() => {
        errMsg.delete().catch(() => {});
      }, 8000);
    }
  }
};
