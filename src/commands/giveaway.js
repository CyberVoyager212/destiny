const { MessageEmbed } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const ms = require("ms");
const emojis = require("../emoji.json");

exports.help = {
  name: 'giveaway',
  usage: 'giveaway <start|end|cancel|list> [args]',
  description: 'Giveaway management',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_GUILD'],
  extraFields: [
    {
      name: 'Subcommands',
      value: 'start, end, cancel, list',
      inline: false,
    },
    {
      name: 'Duration',
      value: 's (seconds), m (minutes), h (hours), d (days)',
      inline: false,
    },
  ],
};

function formatDate(date) {
  return `<t:${Math.floor(date.getTime() / 1000)}:F>`;
}

exports.execute = async (client, message, args) => {
  const db = client.db;
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'giveaway', key, placeholders);

  const subcommand = args[0]?.toLowerCase();
  const validSub = ["start", "end", "cancel", "list"];
  if (!subcommand || !validSub.includes(subcommand)) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_subcommand', { user: message.member.displayName })}`, 8000);
    return;
  }

  if (subcommand === "start") {
    if (args.length < 4) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_missing_args')}`, 8000);
      return;
    }

    const duration = ms(args[1]);
    if (!duration) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_duration', { duration: args[1] })}`, 8000);
      return;
    }

    const winnerCount = parseInt(args[2]);
    if (isNaN(winnerCount) || winnerCount < 1) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_winner_count')}`, 8000);
      return;
    }

    const prize = args.slice(3).join(" ");
    if (!prize) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_prize')}`, 8000);
      return;
    }

    const embed = new MessageEmbed()
      .setTitle(await t('start_title'))
      .setDescription(await t('start_description', { prize, winnerCount, duration: args[1] }))
      .setFooter({ text: await t('start_footer', { user: message.member.displayName }) })
      .setTimestamp(Date.now() + duration)
      .setColor("GREEN");

    const sentMessage = await message.channel.send({ embeds: [embed] });
    await sentMessage.react("🎉");

    const giveaways = (await db.get(`cekilisler_${message.guild.id}`)) || [];
    giveaways.push({
      messageId: sentMessage.id,
      channelId: message.channel.id,
      prize,
      winnerCount,
      endTime: Date.now() + duration,
      winners: [],
      ended: false,
    });
    await db.set(`cekilisler_${message.guild.id}`, giveaways);

    const successMsg = await message.reply(
      `${emojis.bot.succes} | ${await t('start_success', { messageId: sentMessage.id })}`
    );
    
    setTimeout(() => { message.delete().catch(() => {}); }, 8000);

    setTimeout(async () => {
      const storedGiveaways = (await db.get(`cekilisler_${message.guild.id}`)) || [];
      const giveaway = storedGiveaways.find((g) => g.messageId === sentMessage.id);
      if (!giveaway || giveaway.ended) return;

      const channel = message.guild.channels.cache.get(giveaway.channelId);
      if (!channel) return;

      const giveawayMessage = await channel.messages.fetch(giveaway.messageId).catch(() => null);
      if (!giveawayMessage) return;

      const reaction = giveawayMessage.reactions.cache.get("🎉");
      if (!reaction) {
        channel.send(`${emojis.bot.error} | ${await t('error_no_participation')}`);
        giveaway.ended = true;
        await db.set(`cekilisler_${message.guild.id}`, storedGiveaways);
        successMsg.delete().catch(() => {});
        return;
      }

      const users = await reaction.users.fetch();
      const participants = users.filter((u) => !u.bot).map((u) => u.id);
      if (participants.length === 0) {
        channel.send(`${emojis.bot.error} | ${await t('error_no_participants')}`);
        giveaway.ended = true;
        await db.set(`cekilisler_${message.guild.id}`, storedGiveaways);
        successMsg.delete().catch(() => {});
        return;
      }

      const winners = [];
      while (winners.length < giveaway.winnerCount && participants.length > 0) {
        const randIndex = Math.floor(Math.random() * participants.length);
        winners.push(participants.splice(randIndex, 1)[0]);
      }

      giveaway.winners = winners;
      giveaway.ended = true;
      await db.set(`cekilisler_${message.guild.id}`, storedGiveaways);

      const winnerMentionsRaw = winners.map((id) => `<@${id}>`).join(", ");
      const winnerMentions = winnerMentionsRaw.length > 1800 ? winnerMentionsRaw.slice(0, 1800) + '…' : winnerMentionsRaw;
      
      const endedMenuEmbed = new MessageEmbed()
        .setTitle(await t('end_menu_title'))
        .setDescription(await t('end_menu_description', {
          prize: giveaway.prize,
          winnerLabel: await t(winners.length > 1 ? 'winners_label' : 'winner_label'),
          winners: winnerMentions
        }))
        .setColor("RED")
        .setTimestamp();
      
      await giveawayMessage.edit({ embeds: [endedMenuEmbed] }).catch(() => {});
      await giveawayMessage.reactions.removeAll().catch(() => {});

      const endEmbed = new MessageEmbed()
        .setTitle(await t('end_title'))
        .setDescription(await t('end_description', { prize: giveaway.prize, winners: winnerMentions }))
        .setColor("BLUE")
        .setTimestamp();

      const resultMsg = await channel.send({
        content: `${emojis.bot.succes} | ${await t('end_success_message', { winners: winnerMentions })}`,
        embeds: [endEmbed],
      });

      setTimeout(() => { resultMsg.delete().catch(() => {}); }, 8000);
      successMsg.delete().catch(() => {});
    }, duration);
  }

  else if (subcommand === "end") {
    const messageId = args[1];
    if (!messageId) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_message_id')}`, 8000);
      return;
    }

    const giveaways = (await db.get(`cekilisler_${message.guild.id}`)) || [];
    const giveaway = giveaways.find((g) => g.messageId === messageId);
    if (!giveaway) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_giveaway_not_found')}`, 8000);
      return;
    }
    if (giveaway.ended) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_already_ended')}`, 8000);
      return;
    }

    const channel = message.guild.channels.cache.get(giveaway.channelId);
    if (!channel) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_channel_not_found')}`, 8000);
      return;
    }

    const giveawayMessage = await channel.messages.fetch(messageId).catch(() => null);
    if (!giveawayMessage) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_message_not_found')}`, 8000);
      return;
    }

    const reaction = giveawayMessage.reactions.cache.get("🎉");
    if (!reaction) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_participation')}`, 8000);
      return;
    }

    const users = await reaction.users.fetch();
    const participants = users.filter((u) => !u.bot).map((u) => u.id);
    if (participants.length === 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_participants')}`, 8000);
      return;
    }

    const winners = [];
    while (winners.length < giveaway.winnerCount && participants.length > 0) {
      const randIndex = Math.floor(Math.random() * participants.length);
      winners.push(participants.splice(randIndex, 1)[0]);
    }

    giveaway.winners = winners;
    giveaway.ended = true;
    await db.set(`cekilisler_${message.guild.id}`, giveaways);

    const winnerMentionsRaw = winners.map((id) => `<@${id}>`).join(", ");
    const winnerMentions = winnerMentionsRaw.length > 1800 ? winnerMentionsRaw.slice(0, 1800) + '…' : winnerMentionsRaw;
    
    const endedMenuEmbed = new MessageEmbed()
      .setTitle(await t('end_menu_title'))
      .setDescription(await t('end_menu_description', {
        prize: giveaway.prize,
        winnerLabel: await t(winners.length > 1 ? 'winners_label' : 'winner_label'),
        winners: winnerMentions
      }))
      .setColor("RED")
      .setTimestamp();
    
    await giveawayMessage.edit({ embeds: [endedMenuEmbed] }).catch(() => {});
    await giveawayMessage.reactions.removeAll().catch(() => {});

    const endEmbed = new MessageEmbed()
      .setTitle(await t('end_title'))
      .setDescription(await t('end_description', { prize: giveaway.prize, winners: winnerMentions }))
      .setColor("BLUE")
      .setTimestamp();

    const resultMsg = await channel.send({
      content: `${emojis.bot.succes} | ${await t('end_success_message', { winners: winnerMentions })}`,
      embeds: [endEmbed],
    });

    setTimeout(() => { resultMsg.delete().catch(() => {}); }, 8000);

    const successMsg = await message.reply(`${emojis.bot.succes} | ${await t('end_success')}`);
    setTimeout(() => {
      message.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  }

  else if (subcommand === "cancel") {
    const messageId = args[1];
    if (!messageId) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_message_id')}`, 8000);
      return;
    }

    const giveaways = (await db.get(`cekilisler_${message.guild.id}`)) || [];
    const index = giveaways.findIndex((g) => g.messageId === messageId);

    if (index === -1) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_giveaway_not_found')}`, 8000);
      return;
    }

    if (giveaways[index].ended) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_cannot_cancel_ended')}`, 8000);
      return;
    }

    const channel = message.guild.channels.cache.get(giveaways[index].channelId);
    if (channel) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg) await msg.delete().catch(() => {});
    }

    giveaways.splice(index, 1);
    await db.set(`cekilisler_${message.guild.id}`, giveaways);

    const successMsg = await message.reply(`${emojis.bot.succes} | ${await t('cancel_success')}`);
    setTimeout(() => {
      message.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  }

  else if (subcommand === "list") {
    const giveaways = (await db.get(`cekilisler_${message.guild.id}`)) || [];
    if (giveaways.length === 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('list_empty')}`, 8000);
      return;
    }

    const entries = [];
    for (const g of giveaways) {
      const status = g.ended ? await t('list_status_ended') : await t('list_status_ongoing');
      entries.push(await t('list_entry', {
        prize: g.prize,
        messageId: g.messageId,
        endTime: formatDate(new Date(g.endTime)),
        winnerCount: g.winnerCount,
        status
      }));
    }

    const embed = new MessageEmbed()
      .setTitle(await t('list_title'))
      .setColor("YELLOW")
      .setDescription(entries.join("\n\n"));

    message.channel.send({ embeds: [embed] });
    setTimeout(() => { message.delete().catch(() => {}); }, 8000);
  }
};
