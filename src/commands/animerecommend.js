const { MessageEmbed, MessageActionRow, MessageButton, Permissions } = require('discord.js');
const emojis = require('../emoji.json');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

const defaultAnimes = [
  'Fullmetal Alchemist: Brotherhood',
  'Death Note',
  'Attack on Titan',
  'Steins;Gate',
  'Hunter x Hunter',
  'Naruto: Shippuden',
  'One Piece',
  'Bleach',
  'Sword Art Online',
  'My Hero Academia',
  'Demon Slayer',
  'Jujutsu Kaisen',
  'Tokyo Ghoul',
  'One Punch Man',
  'Mob Psycho 100',
  'Cowboy Bebop',
  'Neon Genesis Evangelion',
  'Code Geass',
  'Gurren Lagann',
  'Fate/Zero',
  'No Game No Life',
  'Re:Zero',
  'Konosuba',
  'Overlord',
  'The Rising of the Shield Hero',
  'That Time I Got Reincarnated as a Slime',
  'Mushoku Tensei',
  'Vinland Saga',
  'Chainsaw Man',
  'Spy x Family',
  'Cyberpunk: Edgerunners',
  'Your Lie in April',
  'Violet Evergarden',
  'Clannad: After Story',
  'Toradora!',
  'Kaguya-sama: Love is War',
  'Fruits Basket',
  'Haikyuu!!',
  'Kuroko no Basket',
  'Blue Lock',
  'Death Parade',
  'Psycho-Pass',
  'Parasyte: The Maxim',
  'Made in Abyss',
  'Dr. Stone',
  'Black Clover',
  'Fairy Tail',
  "JoJo's Bizarre Adventure",
  'Hellsing Ultimate',
  'Gintama',
];

exports.help = {
  name: 'animerecommend',
  aliases: ['anime'],
  usage: 'animerecommend [remove]',
  description: 'Recommends anime from the server pool',
  category: 'Fun',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const db = client.db;
  const guildId = message.guild.id;
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'animerecommend', key, placeholders);

  if (args[0] && args[0].toLowerCase() === 'remove') {
    const existingChannelId = await db.get(`animeChannel_${guildId}`);
    if (!existingChannelId) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_system')}`, 8000);
      return;
    }

    const channelToDelete = message.guild.channels.cache.get(existingChannelId);
    if (channelToDelete) {
      await channelToDelete
        .delete('Anime recommendation system removed by admin.')
        .catch(() => null);
    }

    await db.delete(`animeChannel_${guildId}`);
    await db.delete(`animePool_${guildId}`);

    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success_system_deleted')}`
    );
    setTimeout(() => {
      message.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  const animeChannelId = await db.get(`animeChannel_${guildId}`);

  if (!animeChannelId || !message.guild.channels.cache.has(animeChannelId)) {
    const row = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('setup_anime_yes')
        .setLabel(await t('setup_button_yes'))
        .setStyle('SUCCESS'),
      new MessageButton()
        .setCustomId('setup_anime_no')
        .setLabel(await t('setup_button_no'))
        .setStyle('DANGER'),
    );

    const questionEmbed = new MessageEmbed()
      .setTitle(await t('setup_title'))
      .setDescription(await t('setup_description', { count: defaultAnimes.length }))
      .setColor('#5865F2');

    const questionMessage = await message.channel.send({
      embeds: [questionEmbed],
      components: [row],
    });

    const filter = (i) => i.user.id === userId;
    const collector = questionMessage.createMessageComponentCollector({
      filter,
      time: 30000,
      max: 1,
    });

    collector.on('collect', async (interaction) => {
      if (interaction.customId === 'setup_anime_yes') {
        try {
          const channelName = userLang === 'tr' ? '🔥┃anime・öneri' : '🔥┃anime・recommend';
          const newChannel = await message.guild.channels.create(channelName, {
            type: 'GUILD_TEXT',
            topic: userLang === 'tr' 
              ? 'Lütfen bu kanala sadece önermek istediğiniz anime isimlerini yazınız!'
              : 'Please only write anime names you want to recommend in this channel!',
            permissionOverwrites: [
              {
                id: message.guild.id,
                allow: [
                  Permissions.FLAGS.VIEW_CHANNEL,
                  Permissions.FLAGS.SEND_MESSAGES,
                ],
              },
            ],
          });

          await db.set(`animeChannel_${guildId}`, newChannel.id);

          const existingPool = (await db.get(`animePool_${guildId}`)) || [];
          if (existingPool.length === 0) {
            await db.set(`animePool_${guildId}`, defaultAnimes);
          }

          await interaction.update({
            embeds: [
              new MessageEmbed()
                .setTitle(await t('setup_success_title'))
                .setDescription(await t('setup_success_description', { 
                  channel: newChannel,
                  count: defaultAnimes.length 
                }))
                .setColor('GREEN'),
            ],
            components: [],
          });
        } catch (err) {
          console.error(err);
          await interaction.update({
            content: await t('setup_error'),
            embeds: [],
            components: [],
          });
        }
      } else {
        await interaction.update({
          content: await t('setup_cancelled'),
          embeds: [],
          components: [],
        });
      }
    });

    collector.on('end', async (collected, reason) => {
      if (reason === 'time') {
        questionMessage
          .edit({
            content: await t('setup_timeout'),
            embeds: [],
            components: [],
          })
          .catch(() => null);
      }
    });

    return;
  }

  try {
    const animePool = (await db.get(`animePool_${guildId}`)) || [];
    const userHistory = (await db.get(`animeHistory_${userId}`)) || [];

    if (animePool.length === 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_empty_pool', { channelId: animeChannelId })}`, 8000);
      return;
    }

    const availableAnimes = animePool.filter(
      (anime) => !userHistory.includes(anime.toLowerCase()),
    );

    if (availableAnimes.length === 0) {
      await errorReply(message, `${emojis.bot.succes} | ${await t('error_all_watched')}`, 8000);
      return;
    }

    const randomAnime =
      availableAnimes[Math.floor(Math.random() * availableAnimes.length)];

    userHistory.push(randomAnime.toLowerCase());
    await db.set(`animeHistory_${userId}`, userHistory);

    const embed = new MessageEmbed()
      .setTitle(await t('recommend_title'))
      .setDescription(await t('recommend_description', { anime: randomAnime }))
      .setColor('#00FFAA')
      .setFooter({
        text: await t('recommend_footer', { 
          botName: client.user.username,
          remaining: availableAnimes.length - 1 
        }),
      })
      .setTimestamp();

    return message.channel.send({ embeds: [embed] });
  } catch (error) {
    console.error(error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};
