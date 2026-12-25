const { Permissions, MessageAttachment } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const fs = require('fs');
const path = require('path');
const emojis = require('../emoji.json');

exports.help = {
  name: 'showmembers',
  usage: 'showmembers',
  description: 'List all member tags and ID information',
  category: 'Moderation',
  cooldown: 10,
  permissions: ['VIEW_AUDIT_LOG'],
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'showmembers', key, placeholders);
  
  const infoMsg = await message.reply(
    `${emojis.bot.succes} | ${await t('loading', { user: message.member.displayName })}`,
  );

  try {
    const membersCollection = await message.guild.members.fetch();
    const members = membersCollection.map((m) => `${m.user.tag} (${m.id})`);

    if (!members.length) {
      return infoMsg.edit(
        `${emojis.bot.error} | ${await t('error_no_members')}`,
      );
    }

    const fileName = `members_${message.guild.id}.txt`;
    const filePath = path.join(__dirname, '..', 'temp', fileName);

    const tempDir = path.join(__dirname, '..', 'temp');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

    fs.writeFileSync(filePath, members.join('\n'), 'utf8');

    const attachment = new MessageAttachment(filePath);

    await message.channel.send({
      content: `${emojis.bot.succes} | ${await t('success', { count: members.length })}`,
      files: [attachment],
    });

    await infoMsg.delete();

    setTimeout(() => {
      fs.unlink(filePath, (err) => {
        if (err) console.error(`${emojis.bot.error} | File could not be deleted:`, err);
      });
    }, 10000);
  } catch (err) {
    console.error(err);
    infoMsg.edit(
      `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
    );
  }
};
