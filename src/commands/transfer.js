const { MessageActionRow, MessageButton } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { formatCurrency } = require("../utils/helpers/formatCurrency");
const emojis = require("../emoji.json");

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.help = {
  name: 'transfer',
  usage: 'transfer <member> <amount>',
  description: 'Transfer money to specified user',
  category: 'Economy',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  try {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'transfer', key, placeholders);
    
    const member = message.mentions.members.first() || message.guild.members.cache.get(args[0]);
    if (!member) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_member', { user: message.member.displayName })}`, 8000);
      return;
    }

    let amount = args[1];
    if (!amount || isNaN(amount) || amount <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_amount')}`, 8000);
      return;
    }

    amount = Math.floor(amount);

    const authordata = (await client.db.get(`money_${message.author.id}`)) || 0;
    const loanData = (await client.db.get(`loan_${message.author.id}`)) || { amount: 0 };

    if (loanData.amount > 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_has_loan')}`, 8000);
      return;
    }

    if (authordata < amount) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_insufficient_balance')}`, 8000);
      return;
    }

    const emoji = chooseEmoji(amount);

    const row = new MessageActionRow().addComponents(
      new MessageButton().setCustomId("confirm").setLabel(await t('btn_confirm')).setStyle("SUCCESS"),
      new MessageButton().setCustomId("cancel").setLabel(await t('btn_cancel')).setStyle("DANGER")
    );

    const sentMessage = await message.channel.send({
      content: `${emojis.bot.succes} | ${await t('success', {
        user: message.member.displayName,
        emoji,
        amount: formatCurrency(amount),
        target: member.user.tag
      })}`,
      components: [row],
    });

    const filter = (i) => i.user.id === message.author.id;
    const collector = sentMessage.createMessageComponentCollector({ filter, time: 15000 });

    collector.on("collect", async (interaction) => {
      try {
        if (interaction.customId === "confirm") {
          // Re-check balance at confirm time before transferring
          const currentBalance = (await client.db.get(`money_${message.author.id}`)) || 0;
          if (currentBalance < amount) {
            await interaction.deferUpdate().catch(() => {});
            await interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_insufficient_balance')}`,
              ephemeral: true,
            }).catch(() => {});
            collector.stop();
            return;
          }
          await client.db.add(`money_${member.id}`, amount);
          await client.db.add(`money_${message.author.id}`, -amount);
          await interaction.deferUpdate().catch(() => {});
          await interaction.followUp({
            content: `${emojis.bot.succes} | ${await t('confirm')}`,
            ephemeral: true,
          }).catch(() => {});
        } else if (interaction.customId === "cancel") {
          await interaction.deferUpdate().catch(() => {});
          await interaction.followUp({
            content: `${emojis.bot.error} | ${await t('cancel')}`,
            ephemeral: true,
          }).catch(() => {});
        }
      } catch (err) {
        console.error('transfer confirm error:', err);
      }
      collector.stop();
    });

    collector.on("end", async (collected, reason) => {
      if (reason === "time") {
        message.channel.send(`${emojis.bot.error} | ${await t('timeout')}`);
      }
    });
  } catch (error) {
    console.error(error);
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'transfer', key, placeholders);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};
