const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
} = require('discord.js');
const emojis = require('../emoji.json');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

exports.help = {
  name: 'casino',
  usage: 'casino',
  description: 'Opens casino main menu.',
  category: 'Economy',
  cooldown: 5,
};

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'casino', key, placeholders);

  const isVip = !!(await client.db.get(`vips.${message.author.id}`));
  const balData = await client.eco.fetchMoney(message.author.id);
  const userBalance =
    typeof balData === 'object' && balData.amount != null
      ? balData.amount
      : Number(balData) || 0;

  // ── Bilet kontrol ───────────────────────────────────────────────────────
  const ticketKey = `kumarhane_ticket_${message.author.id}`;
  const existingTicket = await client.db.get(ticketKey);
  
  if (existingTicket && existingTicket.expiresAt > Date.now()) {
    // Bilet hala geçerli — direk giriş
    const remainingMs = existingTicket.expiresAt - Date.now();
    const remainingMin = Math.ceil(remainingMs / 60000);
    const expiresAtUnix = Math.floor(existingTicket.expiresAt / 1000);
    
    await showGamesMenu(client, message, isVip, remainingMin, existingTicket.duration, expiresAtUnix, t);
    return;
  }

  // ── Bilet süresi dolmuş veya yok — yeni bilet al ─────────────────────────
  let baseFee = 500 + Math.floor(userBalance * 0.007);
  if (isVip) baseFee = Math.floor(baseFee * 0.5);

  const tickets = [
    { duration: '10dk',  multiplier: 1,    ms: 10 * 60 * 1000,  label: '10 Min', emoji: '🟢' },
    { duration: '30dk',  multiplier: 2,    ms: 30 * 60 * 1000,  label: '30 Min', emoji: '🟡' },
    { duration: '1saat', multiplier: 3,    ms: 60 * 60 * 1000,  label: '1 Hour', emoji: '🔴' },
  ];

  const menuExpiresAt = Math.floor((Date.now() + 60000) / 1000);

  const ticketEmbed = new MessageEmbed()
    .setAuthor({ 
      name: `${message.member.displayName}${isVip ? ' 👑' : ''}`, 
      iconURL: message.author.displayAvatarURL({ dynamic: true }) 
    })
    .setTitle(isVip ? await t('ticket_menu_title_vip') : await t('ticket_menu_title'))
    .setColor(isVip ? '#FFD700' : '#9B59B6')
    .setThumbnail(client.user.displayAvatarURL({ size: 256 }))
    .setDescription(
      `${await t('ticket_menu_welcome', { emoji: isVip ? '✨' : '🎟️' })}\n\n` +
      (isVip 
        ? `${await t('ticket_vip_advantages')}\n\n`
        : `${await t('ticket_info')}\n\n`) +
      `${await t('ticket_select_prompt')}\n\n` +
      `⏱️ *<t:${menuExpiresAt}:R>*`
    );

  tickets.forEach(tItem => {
    const price = Math.floor(baseFee * tItem.multiplier);
    const emoji = price >= 100000 ? emojis.money.high : price >= 10000 ? emojis.money.medium : emojis.money.low;
    ticketEmbed.addField(
      `${tItem.emoji} ${tItem.label}`,
      `> ${emoji} **${price}** coin\n> ⏱️ ${tItem.label}`,
      true
    );
  });

  ticketEmbed.addField('\u200B', '\u200B', false);
  ticketEmbed.addField(
    isVip ? '🌟 VIP' : '💡 Info',
    isVip 
      ? await t('ticket_why_vip')
      : await t('ticket_why_ticket'),
    false
  );

  if (!isVip) {
    ticketEmbed.addField(
      '👑 VIP',
      await t('ticket_become_vip'),
      false
    );
  }

  ticketEmbed.setFooter({ 
    text: `${client.user.username} Casino™`, 
    iconURL: client.user.displayAvatarURL() 
  });

  const ticketRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('ticket_10').setLabel('🟢 10 Min').setStyle('SUCCESS'),
    new MessageButton().setCustomId('ticket_30').setLabel('🟡 30 Min').setStyle('PRIMARY'),
    new MessageButton().setCustomId('ticket_60').setLabel('🔴 1 Hour').setStyle('DANGER'),
  );

  const cancelRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('ticket_cancel').setLabel('❌ Cancel').setStyle('SECONDARY')
  );

  const ticketMsg = await message.channel.send({ embeds: [ticketEmbed], components: [ticketRow, cancelRow] });

  const ticketTimer = setTimeout(() => {
    ticketMsg.delete().catch(() => {});
    message.delete().catch(() => {});
  }, 60000);

  const filter = (i) => i.user.id === message.author.id;
  const ticketCollector = ticketMsg.createMessageComponentCollector({ filter, time: 60000 });

  ticketCollector.on('collect', async (interaction) => {
    clearTimeout(ticketTimer);

    if (interaction.customId === 'ticket_cancel') {
      ticketCollector.stop('cancelled');
      await ticketMsg.delete().catch(() => {});
      await message.delete().catch(() => {});
      return await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_cancelled', { user: message.member.displayName })}`,
        8000
      );
    }

    const ticketMap = {
      ticket_10: 0,
      ticket_30: 1,
      ticket_60: 2,
    };

    const ticketIndex = ticketMap[interaction.customId];
    const selectedTicket = tickets[ticketIndex];
    const finalPrice = Math.floor(baseFee * selectedTicket.multiplier);

    // Bakiye tekrar kontrol
    const freshBalance = await client.eco.fetchMoney(message.author.id);
    const currentBalance = typeof freshBalance === 'object' ? freshBalance.amount : Number(freshBalance) || 0;

    if (currentBalance < finalPrice) {
      ticketCollector.stop('insufficient');
      await ticketMsg.delete().catch(() => {});
      await message.delete().catch(() => {});
      const priceEmoji = finalPrice >= 100000 ? emojis.money.high : finalPrice >= 10000 ? emojis.money.medium : emojis.money.low;
      return await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_insufficient_balance', {
          user: message.member.displayName,
          required: finalPrice,
          emoji: priceEmoji,
          current: currentBalance
        })}`,
        8000
      );
    }

    // Bilet al
    await client.eco.removeMoney(message.author.id, finalPrice);
    const expiresAt = Date.now() + selectedTicket.ms;
    const expiresAtUnix = Math.floor(expiresAt / 1000);
    
    await client.db.set(ticketKey, {
      duration: selectedTicket.duration,
      expiresAt: expiresAt,
      purchasedAt: Date.now(),
    });

    ticketCollector.stop('purchased');
    
    const priceEmoji = finalPrice >= 100000 ? emojis.money.high : finalPrice >= 10000 ? emojis.money.medium : emojis.money.low;

    const successEmbed = new MessageEmbed()
      .setAuthor({ 
        name: `${message.member.displayName}${isVip ? ' 👑' : ''}`, 
        iconURL: message.author.displayAvatarURL({ dynamic: true }) 
      })
      .setTitle(await t('ticket_purchased_title'))
      .setColor('#2ecc71')
      .setThumbnail(message.author.displayAvatarURL({ dynamic: true, size: 256 }))
      .setDescription(
        `${await t('ticket_purchased_welcome')}\n\n` +
        `${await t('ticket_purchased_info', {
          emoji: selectedTicket.emoji,
          duration: selectedTicket.label,
          price: finalPrice,
          priceEmoji: priceEmoji,
          expiresAt: expiresAtUnix
        })}\n\n` +
        `${await t('ticket_what_can_do')}\n\n` +
        `${await t('ticket_loading')}`
      )
      .setFooter({ text: `${client.user.username} Casino™`, iconURL: client.user.displayAvatarURL() })
      .setTimestamp();

    await interaction.update({ embeds: [successEmbed], components: [] });

    setTimeout(async () => {
      await ticketMsg.delete().catch(() => {});
      const durationMin = selectedTicket.ms / 60000;
      await showGamesMenu(client, message, isVip, durationMin, selectedTicket.duration, expiresAtUnix, t);
    }, 2000);
  });

  ticketCollector.on('end', (_, reason) => {
    clearTimeout(ticketTimer);
    if (reason === 'time') {
      ticketMsg.delete().catch(() => {});
      message.delete().catch(() => {});
    }
  });
};

async function showGamesMenu(client, message, isVip, remainingMin, ticketDuration, expiresAtUnix, t) {
  const menuExpiresAt = Math.floor((Date.now() + 120000) / 1000);

  const gamesEmbed = new MessageEmbed()
    .setAuthor({ 
      name: `${message.member.displayName}${isVip ? ' 👑 VIP' : ''}`, 
      iconURL: message.author.displayAvatarURL({ dynamic: true }) 
    })
    .setTitle(isVip ? await t('games_menu_title_vip') : await t('games_menu_title'))
    .setColor(isVip ? '#FFD700' : '#E74C3C')
    .setThumbnail(client.user.displayAvatarURL({ size: 256 }))
    .setDescription(
      `${await t('games_menu_prompt')}\n\n` +
      `${await t('games_menu_info', {
        duration: ticketDuration,
        expiresAt: expiresAtUnix
      })}\n` +
      (isVip ? `${await t('games_vip_active')}\n\n` : `\n`) +
      `${await t('games_select_prompt')}`
    )
    .addFields(
      { name: '🎰 Slot', value: '> Slot Machine', inline: true },
      { name: '🎡 Color', value: '> Color Bet', inline: true },
      { name: '🃏 Poker', value: "> Texas Hold'em", inline: true },
      { name: '🎲 Roulette', value: '> Roulette', inline: true },
      { name: '🎲 Craps', value: '> Craps Dice', inline: true },
      { name: '🂡 BJ', value: '> Blackjack 21', inline: true },
      { name: '🎴 Baccarat', value: '> Baccarat', inline: true },
      { name: '🔢 Keno', value: '> Keno Lottery', inline: true },
      { name: '🎲 Sic Bo', value: '> Sic Bo Dice', inline: true },
      { name: '🤑 Big Six', value: '> Wheel of Fortune', inline: true }
    )
    .setFooter({ 
      text: `${client.user.username} Casino™`, 
      iconURL: client.user.displayAvatarURL() 
    })
    .setTimestamp();

  const row1 = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('slot').setLabel('🎰 Slot').setStyle('SUCCESS'),
    new MessageButton().setCustomId('bahis').setLabel('🎡 Color').setStyle('DANGER'),
    new MessageButton().setCustomId('poker').setLabel('🃏 Poker').setStyle('PRIMARY'),
    new MessageButton().setCustomId('roulette').setLabel('🎲 Roulette').setStyle('SECONDARY'),
    new MessageButton().setCustomId('craps').setLabel('🎲 Craps').setStyle('SECONDARY')
  );

  const row2 = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('blackjack').setLabel('🂡 Blackjack').setStyle('PRIMARY'),
    new MessageButton().setCustomId('baccarat').setLabel('🎴 Baccarat').setStyle('PRIMARY'),
    new MessageButton().setCustomId('keno').setLabel('🔢 Keno').setStyle('SUCCESS'),
    new MessageButton().setCustomId('sicbo').setLabel('🎲 Sic Bo').setStyle('SECONDARY'),
    new MessageButton().setCustomId('bigsix').setLabel('🤑 Big Six').setStyle('DANGER')
  );

  const menuMsg = await message.channel.send({ embeds: [gamesEmbed], components: [row1, row2] });

  const menuTimer = setTimeout(() => {
    menuMsg.delete().catch(() => {});
    message.delete().catch(() => {});
  }, 120000);

  const gameNames = {
    slot:       '🎰 Slot Machine',
    bahis:      '🎡 Color Bet',
    poker:      '🃏 Poker',
    roulette:   '🎲 Roulette',
    craps:      '🎲 Craps',
    blackjack:  '🂡 Blackjack',
    baccarat:   '🎴 Baccarat',
    keno:       '🔢 Keno',
    sicbo:      '🎲 Sic Bo',
    bigsix:     '🤑 Big Six Wheel',
  };

  const filter = (i) => i.user.id === message.author.id;
  const gameCollector = menuMsg.createMessageComponentCollector({ filter, time: 120000 });

  gameCollector.on('collect', async (gameInteraction) => {
    clearTimeout(menuTimer);
    const selectedGame = gameInteraction.customId;
    gameCollector.stop('selected');

    const loadingEmbed = new MessageEmbed()
      .setTitle(await t('game_loading_title'))
      .setColor('#3498db')
      .setDescription(
        `${await t('game_loading_info', { game: gameNames[selectedGame], player: message.member.displayName })}\n\n` +
        `${await t('game_loading_soon')}`
      )
      .setThumbnail(message.author.displayAvatarURL({ dynamic: true }))
      .setFooter({ text: `${client.user.username} Casino™`, iconURL: client.user.displayAvatarURL() })
      .setTimestamp();

    await gameInteraction.update({ embeds: [loadingEmbed], components: [] });

    setTimeout(async () => {
      await menuMsg.delete().catch(() => {});
      
      try {
        require(`../utils/games/${selectedGame}.js`).execute(client, message);
      } catch (err) {
        console.error(`kumarhane ${selectedGame} error:`, err);
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_game_failed', { user: message.member.displayName })}`,
          8000
        );
      }
    }, 1500);
  });

  gameCollector.on('end', (_, reason) => {
    clearTimeout(menuTimer);
    if (reason === 'time') {
      menuMsg.delete().catch(() => {});
      message.delete().catch(() => {});
    }
  });
}


