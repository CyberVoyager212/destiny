const { MessageEmbed } = require('discord.js');
const { errorReply, errorSend } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { QuickDB } = require('quick.db');
const db = new QuickDB();
const config = require('../botConfig.js');
const emojis = require('../emoji.json');

exports.help = {
  name: 'report',
  aliases: ['bildir'],
  usage: 'report <text> [photo] | report reply <id> <message> | report delete <id>',
  description: 'Reports issues about the bot',
  category: 'Tools',
  cooldown: 10,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'report', key, placeholders);
  
  const messagesToDelete = [message];

  try {
    const adminIds = Array.isArray(config.admins)
      ? config.admins
      : [config.admins];
    const sub = args[0]?.toLowerCase();

    if (sub === 'delete') {
      if (!adminIds.includes(message.author.id)) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_delete_no_permission', { user: message.member.displayName })}`,
          8000
        );
        return;
      }
      const id = args[1];
      if (!id) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_delete_no_id')}`,
          8000
        );
        return;
      }
      const report = await db.get(`report_${id}`);
      if (!report) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_delete_not_found')}`,
          8000
        );
        return;
      }
      await db.delete(`report_${id}`);
      await db.delete(`report_files_${id}`);
      await db.delete(`report_responses_${id}`);
      const successMsg = await message.channel.send(
        `${emojis.bot.succes} | ${await t('success_delete', { id })}`,
      );
      messagesToDelete.push(successMsg);
      setTimeout(async () => {
        for (const msg of messagesToDelete) {
          await msg?.delete().catch(() => {});
        }
      }, 5000);
      return;
    }

    if (sub === 'reply') {
      if (!adminIds.includes(message.author.id)) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_reply_no_permission')}`,
          8000
        );
        return;
      }
      const id = args[1];
      const replyText = args.slice(2).join(' ');
      if (!id || !replyText) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_reply_invalid_usage')}`,
          8000
        );
        return;
      }
      const report = await db.get(`report_${id}`);
      if (!report) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_reply_not_found')}`,
          8000
        );
        return;
      }

      const responses = (await db.get(`report_responses_${id}`)) || [];
      responses.push({
        by: message.author.id,
        text: replyText,
        date: Date.now(),
      });
      await db.set(`report_responses_${id}`, responses);

      const user = await client.users.fetch(report.author).catch(() => null);
      let responseMsg;
      if (user) {
        const replyUserLang = await getUserLang(report.author);
        const tUser = async (key, placeholders = {}) => await getLang(report.author, 'report', key, placeholders);
        
        await user
          .send(
            `${emojis.bot.succes} | ${await tUser('success_reply_sent', { id, reply: replyText })}`,
          )
          .catch(() => {});
        responseMsg = await message.channel.send(
          `${emojis.bot.succes} | ${await t('success_reply_delivered')}`,
        );
      } else {
        responseMsg = await errorSend(
          message.channel,
          `${emojis.bot.error} | ${await t('error_reply_user_not_found')}`,
          8000,
          message
        );
      }
      if (responseMsg) messagesToDelete.push(responseMsg);
      setTimeout(async () => {
        for (const msg of messagesToDelete) {
          await msg?.delete().catch(() => {});
        }
      }, 5000);
      return;
    }

    if (args.length && sub !== 'reply' && sub !== 'delete') {
      const reportText = args.join(' ');
      const id = Date.now().toString(36);

      await db.set(`report_${id}`, {
        author: message.author.id,
        text: reportText,
        date: Date.now(),
      });
      const files = message.attachments.map((att) => att.url);
      if (files.length) await db.set(`report_files_${id}`, files);

      const embed = new MessageEmbed()
        .setTitle(await t('embed_title', { id }))
        .setColor('#FFA500')
        .setTimestamp()
        .addFields(
          {
            name: await t('embed_field_user'),
            value: `${message.author} (\`${message.author.id}\`)`,
            inline: true,
          },
          { name: await t('embed_field_report'), value: reportText, inline: false },
          {
            name: await t('embed_field_admin'),
            value:
              (Array.isArray(config.admins) ? config.admins : [config.admins])
                .map((id) => `<@${id}>`)
                .join(', ') || await t('embed_admin_not_found'),
            inline: true,
          },
        );
      if (files.length) embed.setImage(files[0]);

      const confirmMsg = await message.channel.send({
        embeds: [embed],
        content: `${emojis.bot.succes} | ${await t('confirmation_prompt')}`,
      });

      let extraInfoMsg = null;
      if (files.length > 1) {
        extraInfoMsg = await message.channel.send(
          `${emojis.bot.succes} | ${await t('info_multiple_photos')}`,
        );
      }

      const filter = (m) =>
        m.author.id === message.author.id &&
        (['evet', 'hayır', 'yes', 'no'].includes(m.content.toLowerCase()));
      const collector = message.channel.createMessageCollector({
        filter,
        max: 1,
        time: 30000,
      });

      let choiceMessage = null;

      collector.on('collect', async (m) => {
        choiceMessage = m;
        const choice = m.content.toLowerCase();
        if (choice === 'evet' || choice === 'yes') {
          let sentToAny = false;

          for (const adminId of adminIds) {
            const admin = await client.users.fetch(adminId).catch(() => null);
            if (admin) {
              const mainEmbed = new MessageEmbed(embed);
              if (files.length) mainEmbed.setImage(files[0]);
              await admin.send({ embeds: [mainEmbed] }).catch(() => {});
              if (files.length > 1) {
                for (let index = 0; index < files.length - 1; index++) {
                  const url = files[index + 1];
                  const extraEmbed = new MessageEmbed()
                    .setTitle(await t('extra_photo_title', { number: index + 2 }))
                    .setImage(url)
                    .setColor('#FFA500');
                  await admin.send({ embeds: [extraEmbed] }).catch(() => {});
                }
              }
              sentToAny = true;
            }
          }

          if (sentToAny) {
            await message.author.send(
              `${emojis.bot.succes} | ${await t('success_report_sent', { user: message.member.displayName, id })}`,
            );
          } else {
            await message.author.send(
              `${emojis.bot.error} | ${await t('error_report_failed')}`,
            );
          }
        } else {
          await message.author.send(
            `${emojis.bot.error} | ${await t('info_report_cancelled')}`,
          );
          await db.delete(`report_${id}`);
          await db.delete(`report_files_${id}`);
        }

        setTimeout(() => {
          [message, confirmMsg, choiceMessage, extraInfoMsg].forEach((msg) =>
            msg?.delete().catch(() => {}),
          );
        }, 2000);
      });

      collector.on('end', async (collected) => {
        if (!collected.size) {
          const timeoutMsg = await t('error_timeout');
          message.author
            .send(
              `${emojis.bot.error} | ${timeoutMsg}`,
            )
            .catch(() => {});
          db.delete(`report_${id}`);
          db.delete(`report_files_${id}`);
          setTimeout(() => {
            [message, confirmMsg, extraInfoMsg].forEach((msg) =>
              msg?.delete().catch(() => {}),
            );
          }, 2000);
        }
      });

      return;
    }

    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_invalid_usage')}`,
      8000
    );
    return;
  } catch (err) {
    console.error('Report command error:', err);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic')}`,
      8000
    );
    return;
  }
};
