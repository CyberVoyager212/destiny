const axios = require('axios');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const emojis = require('../emoji.json');
const { SERPER_API_KEY } = require('../botConfig');

exports.help = {
  name: 'search',
  aliases: ['websearch'],
  usage: 'search <query>',
  description: 'Searches Google and displays results',
  category: 'Tools',
  cooldown: 5,
};

const RESULTS_PER_PAGE = 5;

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'search', key, placeholders);

  const query = args.join(' ');
  if (!query) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_no_query')}`, 8000);
    return;
  }

  const loadingMsg = await message.channel.send(
    `🔍 | **${message.member.displayName}**, ${await t('searching', { query })}`
  );

  try {
    const response = await axios.post(
      'https://google.serper.dev/search',
      { q: query, num: 10, hl: userLang === 'tr' ? 'tr' : 'en' },
      {
        headers: {
          'X-API-KEY': SERPER_API_KEY,
          'Content-Type': 'application/json',
        },
      },
    );

    const results = response.data.organic || [];
    const answerBox = response.data.answerBox;
    const knowledgeGraph = response.data.knowledgeGraph;

    if (!results.length) {
      await loadingMsg.delete().catch(() => {});
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_results', { query })}`, 8000);
      return;
    }

    const pages = [];
    for (let i = 0; i < results.length; i += RESULTS_PER_PAGE) {
      const chunk = results.slice(i, i + RESULTS_PER_PAGE);

      const embed = new MessageEmbed()
        .setTitle(await t('title', { query }))
        .setColor('#4285F4')
        .setThumbnail(
          'https://upload.wikimedia.org/wikipedia/commons/thumb/5/53/Google_%22G%22_Logo.svg/120px-Google_%22G%22_Logo.svg.png',
        )
        .setFooter({
          text: await t('footer', {
            current: Math.floor(i / RESULTS_PER_PAGE) + 1,
            total: Math.ceil(results.length / RESULTS_PER_PAGE),
            username: message.member.displayName
          }),
          iconURL: message.author.displayAvatarURL({ dynamic: true }),
        })
        .setTimestamp();

      if (i === 0 && answerBox) {
        const answer = (answerBox.answer || answerBox.snippet || '').slice(0, 300);
        embed.setDescription(await t('quick_answer', { answer }));
      } else if (i === 0 && knowledgeGraph) {
        const description = (knowledgeGraph.description || '').slice(0, 200);
        embed.setDescription(await t('knowledge_graph', {
          title: knowledgeGraph.title || '',
          type: knowledgeGraph.type || '',
          description
        }));
      }

      chunk.slice(0, 25).forEach((r, idx) => {
        const num = i + idx + 1;
        const domain = (() => {
          try {
            return new URL(r.link).hostname;
          } catch {
            return r.link;
          }
        })();
        embed.addField(
          `${num}. ${r.title.slice(0, 60)}`,
          `🔗 [${domain}](${r.link})\n${r.snippet ? `> ${r.snippet.slice(0, 150)}` : ''}`,
          false,
        );
      });

      pages.push(embed);
    }

    await loadingMsg.delete().catch(() => {});

    const closeOnlyRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('close')
        .setLabel(await t('button_close'))
        .setStyle('DANGER'),
    );

    if (pages.length === 1) {
      const msg = await message.channel.send({
        embeds: [pages[0]],
        components: [closeOnlyRow],
      });

      const collector = msg.createMessageComponentCollector({
        filter: (i) => i.user.id === message.author.id,
      });

      collector.on('collect', async (i) => {
        if (i.customId === 'close') {
          collector.stop('user');
          await i.deferUpdate().catch(() => {});
          await msg.delete().catch(() => {});
          await message.delete().catch(() => {});
        }
      });

      return;
    }

    let currentPage = 0;

    const buildRow = async (page) =>
      new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId('prev')
          .setLabel(await t('button_prev'))
          .setStyle('SECONDARY')
          .setDisabled(page === 0),
        new MessageButton()
          .setCustomId('close')
          .setLabel(await t('button_close'))
          .setStyle('DANGER'),
        new MessageButton()
          .setCustomId('next')
          .setLabel(await t('button_next'))
          .setStyle('SECONDARY')
          .setDisabled(page === pages.length - 1),
      );

    const msg = await message.channel.send({
      embeds: [pages[0]],
      components: [await buildRow(0)],
    });

    const collector = msg.createMessageComponentCollector({
      filter: (i) => i.user.id === message.author.id,
    });

    collector.on('collect', async (i) => {
      if (i.customId === 'prev') currentPage = Math.max(0, currentPage - 1);
      else if (i.customId === 'next')
        currentPage = Math.min(pages.length - 1, currentPage + 1);
      else if (i.customId === 'close') {
        collector.stop('user');
        await i.deferUpdate().catch(() => {});
        await msg.delete().catch(() => {});
        await message.delete().catch(() => {});
        return;
      }
      await i.update({
        embeds: [pages[currentPage]],
        components: [await buildRow(currentPage)],
      });
    });

    collector.on('end', (_, reason) => {
      if (reason !== 'user') msg.edit({ components: [] }).catch(() => {});
    });
  } catch (error) {
    console.error('search command error:', error);
    await loadingMsg.delete().catch(() => {});
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};
