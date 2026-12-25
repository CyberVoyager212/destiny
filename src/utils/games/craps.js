const {
  MessageEmbed,
  MessageActionRow,
  MessageSelectMenu,
  MessageButton,
} = require("discord.js");

const emojis = require("../../emoji.json");
const { getLang } = require('../helpers/languageHelper');

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money?.high || "💰";
  if (amount > 10000) return emojis.money?.medium || "💵";
  return emojis.money?.low || "🪙";
}

async function getBalance(client, userId) {
  const b = await client.eco.fetchMoney(userId);
  return typeof b === "object" && b != null && b.amount != null
    ? Number(b.amount)
    : Number(b) || 0;
}

const SUCC = (emojis.bot && emojis.bot.succes) || "✅";
const ERR = (emojis.bot && emojis.bot.error) || "❌";

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const isVip = !!(await client.db.get(`vips.${userId}`));
  const displayName = message.member?.displayName || message.author.username;
  const t = async (key, ph = {}) => await getLang(userId, 'games', `craps_${key}`, ph);
  const tS = async (key, ph = {}) => await getLang(userId, 'games', key, ph);

  let balance = await getBalance(client, userId);
  if (balance < 10) {
    return message.channel.send(
      `${ERR} ${await t('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`
    );
  }

  const embed = new MessageEmbed()
    .setTitle(isVip ? `👑 [VIP] 🎲 ${await t('title')}` : `${SUCC} 🎲 ${await t('title')}`)
    .setDescription(
      await t('bet_desc', {
        balance: balance.toLocaleString(),
        emoji: chooseEmoji(balance),
        minmax: await tS('bet_minmax'),
      })
    )
    .setColor(isVip ? "#e1b12c" : "BLUE");

  const row = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId("bet_amount")
      .setPlaceholder(await tS('bet_placeholder'))
      .addOptions([
        { label: "10", value: "10" },
        { label: "50", value: "50" },
        { label: "100", value: "100" },
        { label: "1.000", value: "1000" },
        { label: "10.000", value: "10000" },
        { label: "50.000", value: "50000" },
        { label: "75.000", value: "75000" },
        { label: "100.000", value: "100000" },
        { label: "250.000", value: "250000" },
        { label: await tS('bet_all'), value: "all" },
      ])
  );

  const menuMsg = await message.channel.send({
    embeds: [embed],
    components: [row],
  });

  const filter = (i) => i.user.id === userId && i.customId === "bet_amount";

  let selectionInteraction;
  let betAmount;

  while (true) {
    try {
      selectionInteraction = await menuMsg.awaitMessageComponent({
        filter,
        componentType: "SELECT_MENU",
        time: 60000,
      });
      await selectionInteraction.deferUpdate();

      const choice = selectionInteraction.values[0];
      balance = await getBalance(client, userId);
      betAmount = choice === "all" ? Math.min(balance, 250000) : parseInt(choice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await selectionInteraction.followUp({
          content: `${ERR} ${await t('bet_invalid', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      if (betAmount > balance) {
        await selectionInteraction.followUp({
          content: `${ERR} ${await t('bet_insufficient', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      break;
    } catch (err) {
      await menuMsg.edit({
        content: `${ERR} ${await t('bet_timeout', { user: displayName })}`,
        embeds: [],
        components: [],
      });
      return;
    }
  }

  await client.eco.removeMoney(userId, betAmount);
  const betEmoji = chooseEmoji(betAmount);

  const gameEmbed = new MessageEmbed()
    .setTitle(isVip ? `👑 [VIP] 🎲 ${await t('title')}` : `${SUCC} 🎲 ${await t('title')}`)
    .setDescription(
      await t('game_desc', {
        bet: betAmount.toLocaleString(),
        emoji: betEmoji,
      })
    )
    .setColor(isVip ? "#e1b12c" : "BLUE");

  const gameRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId("roll").setLabel(await t('btn_roll')).setStyle("PRIMARY"),
    new MessageButton().setCustomId("leave").setLabel(await t('btn_leave')).setStyle("SECONDARY")
  );

  const gameMessage = await selectionInteraction.followUp({
    embeds: [gameEmbed],
    components: [gameRow],
    fetchReply: true,
  });

  let point = null;
  let gameOver = false;

  const gameCollector = gameMessage.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    componentType: "BUTTON",
    time: 60000,
  });

  gameCollector.on("collect", async (gameInteraction) => {
    const { customId } = gameInteraction;

    if (customId === "leave") {
      gameCollector.stop();
      await client.eco.addMoney(userId, betAmount);
      return gameInteraction.update({
        content: `${SUCC} ${await t('left', { user: displayName, bet: betAmount.toLocaleString(), emoji: betEmoji })}`,
        embeds: [],
        components: [],
      });
    }

    await gameInteraction.deferUpdate();
    if (gameOver) return;

    let dice1 = Math.floor(Math.random() * 6) + 1;
    let dice2 = Math.floor(Math.random() * 6) + 1;
    let roll = dice1 + dice2;

    if (point === null) {
      if ([2, 3, 12].includes(roll) && isVip && Math.random() < 0.25) {
        for (let attempt = 0; attempt < 10; attempt++) {
          dice1 = Math.floor(Math.random() * 6) + 1;
          dice2 = Math.floor(Math.random() * 6) + 1;
          roll = dice1 + dice2;
          if (![2, 3, 12].includes(roll)) break;
        }
      }

      if (roll === 7 || roll === 11) {
        gameOver = true;
        await client.eco.addMoney(userId, betAmount * 2);
        return gameInteraction.editReply({
          content: isVip
            ? `👑 ${await t('win_vip', { dice: `${dice1}+${dice2}=${roll}`, winnings: (betAmount * 2).toLocaleString(), emoji: chooseEmoji(betAmount * 2) })}`
            : `${SUCC} ${await t('win', { dice: `${dice1}+${dice2}=${roll}`, winnings: (betAmount * 2).toLocaleString(), emoji: chooseEmoji(betAmount * 2) })}`,
          embeds: [],
          components: [],
        });
      }
      if ([2, 3, 12].includes(roll)) {
        gameOver = true;
        return gameInteraction.editReply({
          content: `${ERR} 💀 ${await t('craps_lose_first', { dice: `${dice1}+${dice2}=${roll}`, bet: betAmount.toLocaleString(), emoji: betEmoji })}`,
          embeds: [],
          components: [],
        });
      }
      point = roll;
      return gameInteraction.editReply({
        embeds: [
          new MessageEmbed()
            .setTitle(isVip ? `👑 [VIP] ${await t('point_title_vip')}` : `🎯 ${await t('point_title')}`)
            .setDescription(
              await t('point_desc', { point })
            )
            .setColor(isVip ? "#e1b12c" : "GOLD"),
        ],
        components: [gameRow],
      });
    }

    if (roll === 7 && isVip && Math.random() < 0.25) {
      for (let attempt = 0; attempt < 10; attempt++) {
        dice1 = Math.floor(Math.random() * 6) + 1;
        dice2 = Math.floor(Math.random() * 6) + 1;
        roll = dice1 + dice2;
        if (roll !== 7) break;
      }
    }

    if (roll === point) {
      gameOver = true;
      await client.eco.addMoney(userId, betAmount * 2);
      return gameInteraction.editReply({
        content: isVip
          ? `👑 ${await t('win_vip', { dice: `${dice1}+${dice2}=${roll}`, winnings: (betAmount * 2).toLocaleString(), emoji: chooseEmoji(betAmount * 2) })}`
          : `${SUCC} ${await t('win_point', { dice: `${dice1}+${dice2}=${roll}`, winnings: (betAmount * 2).toLocaleString(), emoji: chooseEmoji(betAmount * 2) })}`,
        embeds: [],
        components: [],
      });
    }

    if (roll === 7) {
      gameOver = true;
      return gameInteraction.editReply({
        content: `${ERR} 💀 ${await t('craps_lose_seven', { dice: `${dice1}+${dice2}=${roll}`, bet: betAmount.toLocaleString(), emoji: betEmoji })}`,
        embeds: [],
        components: [],
      });
    }

    return gameInteraction.editReply({
      embeds: [
        new MessageEmbed()
          .setTitle(await t('rolled_title'))
          .setDescription(
            await t('rolled_desc', { dice: `${dice1}+${dice2}=${roll}`, point })
          )
          .setColor("YELLOW"),
      ],
      components: [gameRow],
    });
  });

  gameCollector.on("end", async (_, reason) => {
    if (reason === "time" && !gameOver) {
      await client.eco.addMoney(userId, betAmount);
      gameMessage.edit({
        content: `${ERR} ${await t('timeout_refund', { user: displayName })}`,
        embeds: [],
        components: [],
      });
    }
  });
};
