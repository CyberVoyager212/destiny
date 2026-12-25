const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  Permissions,
} = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { QuickDB } = require('quick.db');
const db = new QuickDB();
const emojis = require('../emoji.json');

exports.help = {
  name: 'ticket',
  usage: 'ticket',
  description: 'Create and manage support tickets.',
  category: 'Tools',
  cooldown: 10,
};

exports.execute = async (client, message, args) => {
  const guild = message.guild;
  const user = message.author;
  const member = message.member;
  const userId = user.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'ticket', key, placeholders);

  try {
    const isAdmin = member.permissions.has(Permissions.FLAGS.ADMINISTRATOR);
    if (isAdmin) {
      await message.delete().catch(() => {});

      const ask = async (question, defaultVal) => {
        const qMsg = await message.channel.send(question);
        try {
          const collected = await message.channel.awaitMessages({
            filter: (m) => m.author.id === user.id,
            max: 1,
            time: 60000,
            errors: ['time'],
          });
          const answer = collected.first().content.trim();
          await qMsg.delete().catch(() => {});
          await collected
            .first()
            .delete()
            .catch(() => {});
          if (!answer || ['geç', 'skip'].includes(answer.toLowerCase())) return defaultVal;
          return answer;
        } catch {
          await qMsg.delete().catch(() => {});
          return defaultVal;
        }
      };

      const defaultTitle = await t('panel_default_title');
      const defaultDesc = await t('panel_default_description', { success: emojis.bot.succes });
      const defaultFooter = await t('panel_default_footer', { user: member.user.tag });

      const title = await ask(
        await t('panel_title_question'),
        defaultTitle,
      );
      const description = await ask(
        await t('panel_description_question'),
        defaultDesc,
      );
      let footerText = await ask(
        await t('panel_footer_question'),
        defaultFooter,
      );
      if (footerText.includes('?saat') || footerText.includes('?time')) {
        const now = new Date();
        const timeStr = now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        });
        footerText = footerText.replace(/\?(saat|time)/g, timeStr);
      }

      const panelButtons = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId('ticket_open')
          .setLabel('🎫 Open Ticket')
          .setStyle('PRIMARY'),
      );

      const panelEmbed = new MessageEmbed()
        .setTitle(title)
        .setDescription(description)
        .setColor('#57F287')
        .setFooter({ text: footerText })
        .setTimestamp();

      await message.channel.send({
        embeds: [panelEmbed],
        components: [panelButtons],
      });
      return;
    }

    const base = `ticket-${user.username.toLowerCase()}`.replace(
      /[^a-z0-9\-]/g,
      '',
    );
    const existing = guild.channels.cache.find(
      (ch) => (ch.name === base || ch.name.startsWith(`${base}-`)) && !ch.name.includes('arsiv'),
    );
    if (existing) {
      return await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_ticket_exists', { 
          user: message.member.displayName, 
          channel: existing 
        })}`,
        8000
      );
    }

    const prompt = await message.channel.send(
      `${emojis.bot.succes} | ${await t('confirm_prompt', { user: message.member.displayName })}`,
    );

    const confirmWord = (await getLang(userId, 'ticket', 'confirm_prompt')).includes('confirm') ? 'confirm' : 'onayla';
    const cancelWord = (await getLang(userId, 'ticket', 'confirm_prompt')).includes('cancel') ? 'cancel' : 'iptal';

    const filter = (m) =>
      m.author.id === user.id &&
      [confirmWord, cancelWord, 'onayla', 'onaylıyorum', 'confirm', 'iptal', 'cancel'].includes(m.content.toLowerCase()) &&
      m.channel.id === message.channel.id;

    let collected;
    try {
      collected = await message.channel.awaitMessages({
        filter,
        max: 1,
        time: 30000,
        errors: ['time'],
      });
    } catch {
      await prompt.delete().catch(() => {});
      return await errorReply(
        message,
        `${emojis.bot.error} | ${await t('confirm_timeout', { user: message.member.displayName })}`,
        8000
      );
    }

    const reply = collected.first();
    await prompt.delete().catch(() => {});
    await message.delete().catch(() => {});
    await reply.delete().catch(() => {});

    const replyLower = reply.content.toLowerCase();
    if (['iptal', 'cancel'].includes(replyLower)) {
      return await errorReply(
        message,
        `${emojis.bot.error} | ${await t('confirm_cancelled', { user: message.member.displayName })}`,
        8000
      );
    }

    let channelName = base;
    let idx = 1;
    while (guild.channels.cache.some((ch) => ch.name === channelName)) {
      idx++;
      channelName = `${base}-${idx}`;
    }

    const ticketChannel = await guild.channels.create(channelName, {
      type: 'GUILD_TEXT',
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [Permissions.FLAGS.VIEW_CHANNEL] },
        {
          id: user.id,
          allow: [
            Permissions.FLAGS.VIEW_CHANNEL,
            Permissions.FLAGS.SEND_MESSAGES,
          ],
        },
      ],
    });

    await db.set(`ticket_channel_${ticketChannel.id}`, user.id);

    const buttons = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('ticket_close')
        .setLabel('🗑 Close')
        .setStyle('DANGER'),
      new MessageButton()
        .setCustomId('ticket_adduser')
        .setLabel('➕ Add User')
        .setStyle('PRIMARY'),
    );

    const embed = new MessageEmbed()
      .setTitle(await t('ticket_created_title'))
      .setDescription(
        await t('ticket_created_description', { 
          success: emojis.bot.succes, 
          user 
        }),
      )
      .setColor('#5865F2')
      .setFooter({ text: `Ticket ID: ${ticketChannel.id}` })
      .setTimestamp();

    await ticketChannel.send({
      content: `${user}`,
      embeds: [embed],
      components: [buttons],
    });

    message.channel
      .send(
        `${emojis.bot.succes} | ${await t('ticket_channel_ready', { 
          user: message.member.displayName, 
          channel: ticketChannel 
        })}`,
      )
      .then((m) => setTimeout(() => m.delete().catch(() => {}), 8000));
  } catch (err) {
    console.error(err);
    return await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic', { 
        user: message.member.displayName, 
        error: err.message 
      })}`,
      8000
    );
  }
};

