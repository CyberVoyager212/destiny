const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  MessageSelectMenu,
} = require("discord.js");

const emojis = require("../../emoji.json");
const { getLang } = require('../helpers/languageHelper');

function chooseEmoji(amount) {
  const money = emojis.money || {};
  if (amount > 100000) return money.high || "💰";
  if (amount > 10000) return money.medium || "💵";
  return money.low || "🪙";
}

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const isVip = !!(await client.db.get(`vips.${userId}`));
  const displayName = message.member?.displayName || message.author.username;
  const t = async (key, ph = {}) => await getLang(userId, 'games', `roulette_${key}`, ph);
  const tS = async (key, ph = {}) => await getLang(userId, 'games', key, ph);
  let balData;
  try {
    balData = await client.eco.fetchMoney(userId);
  } catch (e) {
    console.error("fetchMoney hata:", e);
    return message.channel.send(`${emojis.bot?.error || "❌"} | ${await tS('fetch_error')}`);
  }

  let userBalance =
    typeof balData === "object" && balData.amount != null
      ? balData.amount
      : Number(balData) || 0;

  if (userBalance < 10) {
    return message.channel.send(
      `${emojis.bot?.error || "❌"} | ${await tS('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`
    );
  }

  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot?.succes || "✅"} ${await t('title')}`)
    .setDescription(
      await t('bet_desc', {
        balance: userBalance.toLocaleString(),
        emoji: chooseEmoji(userBalance),
        minmax: await tS('bet_minmax'),
      })
    )
    .setColor("BLUE");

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

  let gameMessage = await message.channel.send({
    embeds: [embed],
    components: [row],
  });

  const filter = (i) => i.user.id === userId && i.customId === "bet_amount";

  let selectionInteraction;
  let betAmount;

  while (true) {
    try {
      selectionInteraction = await gameMessage.awaitMessageComponent({
        filter,
        componentType: "SELECT_MENU",
        time: 60000,
      });

      const rawChoice = selectionInteraction.values[0];

      const refreshed = await client.eco.fetchMoney(userId);
      userBalance =
        typeof refreshed === "object" && refreshed.amount != null
          ? refreshed.amount
          : Number(refreshed) || 0;

      betAmount = rawChoice === "all" ? Math.min(userBalance, 250000) : parseInt(rawChoice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await selectionInteraction.reply({
          content: `${emojis.bot?.error || "❌"} | ${await t('bet_invalid', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      if (betAmount > userBalance) {
        await selectionInteraction.reply({
          content: `${emojis.bot?.error || "❌"} | ${await t('bet_insufficient', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      break;
    } catch (err) {
      try {
        await gameMessage.edit({
          content: `${emojis.bot?.error || "❌"} | ${await t('bet_timeout', { user: displayName })}`,
          embeds: [],
          components: [],
        });
      } catch (e) {
        console.error("menu edit hata:", e);
      }
      return;
    }
  }

  const gameEmbed = new MessageEmbed()
    .setTitle(`${emojis.bot?.succes || "✅"} ${await t('title')}`)
    .setDescription(
      await t('game_desc', {
        bet: betAmount.toLocaleString(),
        emoji: chooseEmoji(betAmount),
      })
    )
    .setColor("DARK_RED");

  const gameRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId("shoot").setLabel(await t('btn_shoot')).setStyle("DANGER"),
    new MessageButton().setCustomId("leave").setLabel(await t('btn_leave')).setStyle("SECONDARY")
  );

  try {
    await selectionInteraction.update({ embeds: [gameEmbed], components: [gameRow] });
  } catch (e) {
    console.error("selectionInteraction.update hata:", e);
    try {
      await gameMessage.edit({ embeds: [gameEmbed], components: [gameRow] });
    } catch (e2) {
      console.error("gameMessage.edit fallback hata:", e2);
      return message.channel.send(`${emojis.bot?.error || "❌"} | ${await t('generic_error')}`);
    }
  }

  const gameFilter = (i) => i.user.id === userId;
  const gameCollector = gameMessage.createMessageComponentCollector({
    filter: gameFilter,
    time: 60000,
  });

  let roundsSurvived = 0;

  gameCollector.on("collect", async (gameInteraction) => {
    if (gameInteraction.customId === "leave") {
      gameCollector.stop("user_left");
      try {
        return await gameInteraction.update({
          content: `${emojis.bot?.succes || "✅"} | ${await t('left', { user: displayName })}`,
          embeds: [],
          components: [],
        });
      } catch (e) {
        return await gameInteraction.reply({ content: await t('left_short'), ephemeral: true });
      }
    }

    await gameInteraction.deferUpdate();

    const shot = Math.random() < (isVip ? 0.35 : 0.5); 

    if (shot) {
      gameCollector.stop("shot");
      try {
        await client.eco.removeMoney(userId, betAmount);
      } catch (e) {
        console.error("removeMoney hata:", e);
      }
      return gameInteraction.editReply({
        content: `${emojis.bot?.error || "❌"} ${emojis.guns?.ates || ""} **${await t('bang')}** ${await t('shot_lost', {
          bet: betAmount.toLocaleString(),
          emoji: chooseEmoji(betAmount),
        })}`,
        embeds: [],
        components: [],
      });
    } else {
      roundsSurvived++;
      betAmount *= 2;

      if (roundsSurvived >= 3) {
        gameCollector.stop("won");
        const winnings = betAmount * 5;
        try {
          await client.eco.addMoney(userId, winnings);
        } catch (e) {
          console.error("addMoney hata:", e);
        }
        return gameInteraction.editReply({
          content: isVip
            ? await t('win_vip', { user: displayName, rounds: roundsSurvived, winnings: winnings.toLocaleString(), emoji: chooseEmoji(winnings) })
            : await t('win', { user: displayName, rounds: roundsSurvived, winnings: winnings.toLocaleString(), emoji: chooseEmoji(winnings) }),
          embeds: [],
          components: [],
        });
      }

      const newGameEmbed = new MessageEmbed()
        .setTitle(`${emojis.bot?.succes || "✅"} ${await t('title')}`)
        .setDescription(
          `${emojis.guns?.bos || ""} ${await t('survived_desc', {
            bet: betAmount.toLocaleString(),
            emoji: chooseEmoji(betAmount),
          })}`
        )
        .setColor("GOLD");

      const newGameRow = new MessageActionRow().addComponents(
        new MessageButton().setCustomId("shoot").setLabel(await t('btn_shoot')).setStyle("DANGER"),
        new MessageButton().setCustomId("leave").setLabel(await t('btn_leave')).setStyle("SECONDARY")
      );

      return gameInteraction.editReply({
        embeds: [newGameEmbed],
        components: [newGameRow],
      });
    }
  });

  gameCollector.on("end", async (_, reason) => {
    if (reason === "time") {
      try {
        await gameMessage.edit({
          content: `${emojis.bot?.error || "❌"} | ${await t('timeout_msg', { user: displayName })}`,
          embeds: [],
          components: [],
        });
      } catch (e) {
        console.error("gameMessage.edit end hata:", e);
      }
    }
  });
};
