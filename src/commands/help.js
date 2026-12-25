const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  MessageSelectMenu,
} = require('discord.js');
const emojis = require('../emoji.json');
const { errorReply, errorSend } = require('../utils/helpers/errorReply');
const { getUserLang, getCommandLang, formatText, loadCommandLang } = require('../utils/helpers/languageHelper');
const { getUserPrefs, canonicalName } = require('../utils/helpers/userPrefs');

// Komut adı → dil dosyası adı farklılıkları
const LANG_FILE_MAP = { registersystem: 'kayitsistemi', automod: 'otomod' };
function langFileName(commandName) {
  const n = String(commandName || '').toLowerCase();
  return LANG_FILE_MAP[n] || n;
}

// Aktif menüleri takip et
const activeMenus = new Map();

// Helper to get command description from language files
function getCommandDescription(commandName, lang, fallback) {
  const fileName = langFileName(commandName);
  const langData = loadCommandLang(fileName, lang);
  if (langData && langData.command_description) {
    return langData.command_description;
  }
  // Fallback to English
  const enData = loadCommandLang(fileName, 'en');
  if (enData && enData.command_description) {
    return enData.command_description;
  }
  // Final fallback
  return fallback || 'No description';
}

function getCommandGuide(commandName, lang) {
  const fileName = langFileName(commandName);
  const langData = loadCommandLang(fileName, lang);
  if (langData && langData.command_guide) return langData.command_guide;
  const enData = loadCommandLang(fileName, 'en');
  return enData?.command_guide || null;
}

exports.help = {
  name: 'help',
  usage: 'help [command]',
  description: 'Discover commands! Shows category menu or command details',
  category: 'Bot',
};

exports.execute = async (client, message, args = []) => {
  try {
    const userId = message.author.id;
    const prefix = client.config?.prefix || '';
    const ownerId = client.config?.ownerId || '';
    const admins = client.config?.admins || [];

    // Get user's language
    const userLang = await getUserLang(userId);
    const t = getCommandLang(userLang, 'help');

    const isOwner = message.author.id === ownerId;
    const isAdmin = admins.includes(message.author.id);

    const memberHasAnyPerm = (perms = []) => {
      if (!message.member || !message.member.permissions) return false;
      if (!Array.isArray(perms)) perms = [perms];
      return perms.some((p) => message.member.permissions.has(p));
    };

    const db = client.db;
    const userPrefs = await getUserPrefs(db, userId).catch(() => ({
      prefix: null,
      disabled: [],
      renames: {},
    }));
    const userDisabledSet = new Set(
      (userPrefs.disabled || []).map((x) => String(x).toLowerCase()),
    );
    let disabledSet = new Set();
    if (db) {
      try {
        const allRows = await db.all();
        const disabledNames = allRows
          .filter((row) => row.id.startsWith('kapaliKomut_'))
          .map((row) => row.id.replace('kapaliKomut_', ''));
        disabledNames.forEach((name) => disabledSet.add(name.toLowerCase()));
      } catch (e) {}
    }

    const allCmds = Array.from(client.commands.values()).filter((cmd) => {
      const help = cmd.help || {};
      const name = help.name?.toLowerCase();
      const aliases = (help.aliases || []).map((a) => a.toLowerCase());
      if (userDisabledSet.has(name)) return false;
      if (disabledSet.has(name)) return false;
      if (aliases.some((a) => disabledSet.has(a))) return false;

      if (help.admin && !isOwner && !isAdmin) return false;
      if (
        help.permissions &&
        Array.isArray(help.permissions) &&
        help.permissions.length
      ) {
        if (!memberHasAnyPerm(help.permissions) && !isOwner && !isAdmin)
          return false;
      }

      return true;
    });

    const findCommand = (query) => {
      const term = String(query || '')
        .trim()
        .toLowerCase();
      if (!term) return null;
      return (
        allCmds.find((cmd) => {
          const help = cmd.help || {};
          const name = String(help.name || '').toLowerCase();
          const aliases = (help.aliases || []).map((a) =>
            String(a).toLowerCase(),
          );
          return name === term || aliases.includes(term);
        }) ||
        // Kullanıcının kendi verdiği komut isimleri
        allCmds.find((cmd) => {
          const canon = canonicalName(cmd);
          const trig = userPrefs.renames?.[canon];
          return trig && String(trig).toLowerCase() === term;
        }) ||
        null
      );
    };

    // Tek komut detayı
    const requestedCommand = args[0] ? findCommand(args[0]) : null;
    if (args[0]) {
      if (!requestedCommand) {
        const emb = new MessageEmbed()
          .setTitle(`${emojis.bot.error} | ${t.command_not_found_title || 'Command Not Found'}`)
          .setDescription(
            formatText(t.command_not_found_desc || "I couldn't find a command for **{query}**.\n\n💡 Use `{prefix}help` to see all commands!", {
              query: args[0],
              prefix
            })
          )
          .setColor('#E74C3C')
          .setFooter({
            text: `${message.member?.displayName || message.author.username}`,
            iconURL: message.author.displayAvatarURL({ dynamic: true })
          })
          .setTimestamp();
        const errorMsg = await message.channel.send({ embeds: [emb] });
        setTimeout(async () => {
          await message.delete().catch(() => {});
          await errorMsg.delete().catch(() => {});
        }, 8000);
        return;
      }
      
      const cmdHelp = requestedCommand.help || {};
      if (
        cmdHelp.permissions &&
        Array.isArray(cmdHelp.permissions) &&
        cmdHelp.permissions.length
      ) {
        if (!memberHasAnyPerm(cmdHelp.permissions) && !isOwner && !isAdmin) {
          const emb = new MessageEmbed()
            .setTitle(`${emojis.bot.error} | ${t.no_permission_title || 'Command Not Found'}`)
            .setDescription(
              formatText(t.no_permission_desc || "I couldn't find a command for **{query}**.\n\n💡 Use `{prefix}help` to see all commands!", {
                query: args[0],
                prefix
              })
            )
            .setColor('#E74C3C')
            .setFooter({
              text: `${message.member?.displayName || message.author.username}`,
              iconURL: message.author.displayAvatarURL({ dynamic: true })
            })
            .setTimestamp();
          const errorMsg = await message.channel.send({ embeds: [emb] });
          setTimeout(async () => {
            await message.delete().catch(() => {});
            await errorMsg.delete().catch(() => {});
          }, 8000);
          return;
        }
      }

      const aliases = (cmdHelp.aliases || []).length
        ? (cmdHelp.aliases || []).map((a) => `\`${a}\``).join(' • ')
        : `\`${t.command_detail_none || 'None'}\``;
      const permissions =
        Array.isArray(cmdHelp.permissions) && cmdHelp.permissions.length
          ? cmdHelp.permissions.map((p) => `\`${p}\``).join(' • ')
          : `\`${t.command_detail_none || 'None'}\``;
      const examples =
        Array.isArray(cmdHelp.examples) && cmdHelp.examples.length
          ? cmdHelp.examples.map((e) => `\`${prefix}${e}\``).join('\n')
          : null;

      const userRename = userPrefs.renames?.[canonicalName(requestedCommand)];
      const guideText = getCommandGuide(cmdHelp.name, userLang);
      const guideBlock = guideText
        ? `\n\n**📖 ${t.command_detail_guide || 'Guide'}**\n${formatText(guideText, { prefix })}`
        : '';
      const renameBlock = userRename
        ? `\n**🔁 ${t.command_detail_renamed || 'Also answers to'}:** \`${prefix}${userRename}\``
        : '';

      const emb = new MessageEmbed()
        .setAuthor({
          name: `${cmdHelp.name?.toUpperCase() || args[0].toUpperCase()} ${t.command_detail_category || 'Command'}`,
          iconURL: client.user.displayAvatarURL({ dynamic: true })
        })
        .setColor('#3498DB')
        .setDescription(
          `> ${getCommandDescription(cmdHelp.name, userLang, cmdHelp.description)}${guideBlock}${renameBlock}\n\n` +
          `**📝 ${t.command_detail_usage || 'Usage'}**\n\`\`\`${prefix}${cmdHelp.usage || cmdHelp.name || args[0]}\`\`\`\n` +
          `**📂 ${t.command_detail_category || 'Category'}:** ${cmdHelp.category || 'Other'}\n` +
          `**⏱️ ${t.command_detail_cooldown || 'Cooldown'}:** ${cmdHelp.cooldown || 0} ${t.command_detail_seconds || 'seconds'}\n` +
          `**🔑 ${t.command_detail_aliases || 'Aliases'}:** ${aliases}\n` +
          `**🛡️ ${t.command_detail_permissions || 'Required Permissions'}:** ${permissions}`
        )
        .setFooter({
          text: formatText(t.command_detail_requested_by || 'requested by {user}', {
            user: message.member?.displayName || message.author.username
          }),
          iconURL: message.author.displayAvatarURL({ dynamic: true })
        })
        .setTimestamp();

      if (examples) {
        emb.addField(`📌 ${t.command_detail_examples || 'Examples'}`, examples, false);
      }

      if (Array.isArray(cmdHelp.extraFields) && cmdHelp.extraFields.length) {
        cmdHelp.extraFields.slice(0, 5).forEach((field) => {
          if (!field || !field.name) return;
          emb.addField(
            String(field.name),
            String(field.value || '-'),
            Boolean(field.inline),
          );
        });
      }

      return message.channel.send({ embeds: [emb] });
    }

    // Zaten açık menü varsa eski menüyü temizle
    if (activeMenus.has(userId)) {
      const oldMenu = activeMenus.get(userId);
      if (oldMenu.timeout) clearTimeout(oldMenu.timeout);
      if (oldMenu.collector) oldMenu.collector.stop();
      try {
        if (oldMenu.message) await oldMenu.message.delete().catch(() => {});
        if (oldMenu.commandMessage) await oldMenu.commandMessage.delete().catch(() => {});
      } catch (err) {}
      activeMenus.delete(userId);
    }

    // Ana menü
    const buildCategories = (cmdList) => {
      const cats = {};
      cmdList.forEach((cmd) => {
        const cat = cmd.help?.category || 'Diğer';
        if (!cats[cat]) cats[cat] = [];
        cats[cat].push(cmd);
      });
      return cats;
    };

    const visibleCommands = allCmds;
    let categories = buildCategories(visibleCommands);
    let categoryNames = Object.keys(categories).sort();

    const getCategoryEmoji = (category) => {
      const emojiMap = {
        'Moderation': '🛡️',
        'Fun': '🎮',
        'Economy': '💰',
        'Bot': '🤖',
        'Music': '🎵',
        'User': '👤',
        'Server': '🏛️',
        'Tools': '🔧',
        'AI': '🤖',
        'Other': '📁',
        // Turkish fallbacks
        'Moderasyon': '🛡️',
        'Eğlence': '🎮',
        'Ekonomi': '💰',
        'Müzik': '🎵',
        'Kullanıcı': '👤',
        'Sunucu': '🏛️',
        'Araçlar': '🔧',
        'Diğer': '📁'
      };
      return emojiMap[category] || '📁';
    };

    const makeHeroEmbed = () => {
      const total = visibleCommands.length;
      const categoryList = categoryNames
        .map(cat => `${getCategoryEmoji(cat)} **${cat}** • \`${categories[cat].length}\` ${formatText(t.category_available || '{count} commands available', { count: '' }).replace(/\d+\s*/, '')}`)
        .join('\n');
      
      const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
      
      const emb = new MessageEmbed()
        .setAuthor({
          name: `${client.user.username} — ${t.hero_categories_title || 'Command Center'}`,
          iconURL: client.user.displayAvatarURL({ dynamic: true })
        })
        .setDescription(
          formatText(t.hero_greeting || 'Hello {user}! 👋', { user: message.member?.displayName || message.author.username }) + '\n\n' +
          `> ${formatText(t.hero_total_commands || 'Choose from **{total}** commands!', { total })}\n\n` +
          `**📚 ${t.hero_categories_title || 'Categories'}**\n${categoryList}\n\n` +
          `🔹 ${t.hero_select_category || 'Select a category below'}\n` +
          `🔹 ${formatText(t.hero_help_detail || '`{prefix}help <command>` for details', { prefix })}\n` +
          `🔹 ${t.hero_search_button || '🔎 **Search** to find commands'}\n\n` +
          `> ${formatText(t.hero_menu_delete || 'Menu will be deleted <t:{timestamp}:R>', { timestamp: deleteTimestamp })}`
        )
        .setColor('#5865F2')
        .setThumbnail(client.user.displayAvatarURL({ dynamic: true, size: 512 }))
        .setFooter({
          text: formatText(t.hero_prefix_footer || 'Prefix: {prefix} • {guild}', {
            prefix,
            guild: message.guild?.name || 'DM'
          }),
          iconURL: message.guild?.iconURL({ dynamic: true }) || undefined
        })
        .setTimestamp();

      return emb;
    };

    const makeCategorySelect = () => {
      const options = categoryNames.map((cat) => ({
        label: cat,
        value: `help_select_${encodeURIComponent(cat)}`,
        description: formatText(t.category_available || '{count} commands available', { count: categories[cat].length }),
        emoji: getCategoryEmoji(cat),
      }));
      const select = new MessageSelectMenu()
        .setCustomId('help_select')
        .setPlaceholder(t.category_select_placeholder || '🎯 Select a category...')
        .addOptions(options.slice(0, 25));
      return new MessageActionRow().addComponents(select);
    };

    const makeMainButtons = () =>
      new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId('help_search')
          .setLabel(t.button_search || 'Search')
          .setEmoji('🔎')
          .setStyle('SUCCESS'),
        new MessageButton()
          .setCustomId('help_home')
          .setLabel(t.button_home || 'Home')
          .setEmoji('🏠')
          .setStyle('PRIMARY')
          .setDisabled(true),
        new MessageButton()
          .setCustomId('help_close')
          .setLabel(t.button_close || 'Close')
          .setEmoji('❌')
          .setStyle('DANGER'),
      );

    const buildCategoryPage = (category, page = 0) => {
      const cmds = categories[category] || [];
      const perPage = 8;
      const totalPages = Math.max(1, Math.ceil(cmds.length / perPage));
      const slice = cmds.slice(page * perPage, page * perPage + perPage);

      const emb = new MessageEmbed()
        .setAuthor({
          name: formatText(t.category_page_title || '{emoji} {category} Category', {
            emoji: getCategoryEmoji(category),
            category
          }),
          iconURL: client.user.displayAvatarURL({ dynamic: true })
        })
        .setColor('#9B59B6')
        .setDescription(
          formatText(t.category_page_desc || 'Contains **{count}** commands\n\nFor details: `{prefix}help <command>`\n━━━━━━━━━━━━━━━━━━━━━━', {
            count: cmds.length,
            prefix
          })
        )
        .setFooter({
          text: formatText(t.category_page_footer || 'Page {page}/{total} • {user}', {
            page: page + 1,
            total: totalPages,
            user: message.member?.displayName || message.author.username
          }),
          iconURL: message.author.displayAvatarURL({ dynamic: true })
        })
        .setTimestamp();

      slice.forEach((c, i) => {
        const index = page * perPage + i + 1;
        const cooldown = c.help?.cooldown ? `⏱️ ${c.help.cooldown}s` : '';
        const perms = Array.isArray(c.help?.permissions) && c.help.permissions.length
          ? `🔒 ${c.help.permissions[0]}`
          : '';
        const meta = [cooldown, perms].filter(Boolean).join(' • ');
        
        // Get localized description if available
        const desc = (() => {
          const langData = loadCommandLang(c.help.name, userLang);
          if (langData && langData.command_description) {
            return langData.command_description;
          }
          return c.help?.description || t.category_no_description || 'No description';
        })();
        
        emb.addField(
          `\`${index}.\` ${prefix}${c.help.name}`,
          `> ${desc}\n${meta ? `*${meta}*` : ''}`,
          true,
        );
      });

      // Field sayısını çift yapmak için boş field ekle
      if (slice.length % 2 !== 0) {
        emb.addField('\u200b', '\u200b', true);
      }

      return { embed: emb, totalPages };
    };

    const makeCategoryNav = (category, page, totalPages) => {
      const row = new MessageActionRow();
      row.addComponents(
        new MessageButton()
          .setCustomId(`help_prev_${encodeURIComponent(category)}_${page}`)
          .setLabel(t.button_prev || '◀️')
          .setStyle('SECONDARY')
          .setDisabled(page === 0),
        new MessageButton()
          .setCustomId('help_home')
          .setLabel(t.button_home || 'Home')
          .setEmoji('🏠')
          .setStyle('PRIMARY'),
        new MessageButton()
          .setCustomId(`help_next_${encodeURIComponent(category)}_${page}`)
          .setLabel(t.button_next || '▶️')
          .setStyle('SECONDARY')
          .setDisabled(page >= totalPages - 1),
        new MessageButton()
          .setCustomId('help_close')
          .setLabel(t.button_close || 'Close')
          .setEmoji('❌')
          .setStyle('DANGER'),
      );
      return row;
    };

    const initialRows = [makeCategorySelect(), makeMainButtons()];
    const helpMsg = await message.channel.send({
      embeds: [makeHeroEmbed()],
      components: initialRows,
    });

    const collector = helpMsg.createMessageComponentCollector({
      filter: (i) => i.user.id === message.author.id,
      time: 5 * 60 * 1000,
    });

    let currentCategory = null;
    let currentPage = 0;

    collector.on('collect', async (interaction) => {
      await interaction.deferUpdate().catch(() => {});

      const cid = interaction.customId;

      if (cid === 'help_search') {
        await interaction.followUp({
          content: `${emojis.bot.succes} | ${t.search_mode_active || '**Search mode active!** Please type your search term (30s)'}`,
          ephemeral: true,
        });
        const filter = (m) => m.author.id === message.author.id;
        const collected = await message.channel.awaitMessages({
          filter,
          max: 1,
          time: 30_000,
        });
        const term = collected.first()?.content?.trim();
        const termMessage = collected.first();
        if (termMessage) {
          setTimeout(() => {
            termMessage.delete().catch(() => {});
          }, 4000);
        }
        if (!term) {
          await interaction.followUp({
            content: `${emojis.bot.error} | ${t.search_timeout || 'Timeout!'}`,
            ephemeral: true,
          });

          return interaction.editReply({
            embeds: [makeHeroEmbed()],
            components: [makeCategorySelect(), makeMainButtons()],
          });
        }

        const termLower = term.toLowerCase();
        const found = visibleCommands.filter((cmd) => {
          const help = cmd.help || {};
          return (
            help.name?.toLowerCase().includes(termLower) ||
            (help.description &&
              help.description.toLowerCase().includes(termLower)) ||
            (help.usage && help.usage.toLowerCase().includes(termLower)) ||
            (help.aliases && help.aliases.some(a => a.toLowerCase().includes(termLower)))
          );
        });

        if (!found.length) {
          const resEmb = new MessageEmbed()
            .setAuthor({
              name: formatText(t.search_results_title || 'Search Results: "{term}"', { term }),
              iconURL: client.user.displayAvatarURL({ dynamic: true })
            })
            .setColor('#E74C3C')
            .setDescription(
              `${emojis.bot.error} ${formatText(t.search_no_results || '**No results found!**\n\nI couldn\'t find any commands for "{term}".\nTry a different term or browse categories.', { term })}`
            )
            .setFooter({ text: formatText(t.search_results_footer || '{count} results • {user}', { count: 0, user: message.member?.displayName || message.author.username }) })
            .setTimestamp();

          return interaction.editReply({
            content: null,
            embeds: [resEmb],
            components: [makeCategorySelect(), makeMainButtons()],
          });
        }

        const resEmb = new MessageEmbed()
          .setAuthor({
            name: formatText(t.search_results_title || 'Search Results: "{term}"', { term }),
            iconURL: client.user.displayAvatarURL({ dynamic: true })
          })
          .setColor('#2ECC71')
          .setDescription(
            `${emojis.bot.succes} ${formatText(t.search_results_desc || '**{count} commands found!**\n\nFor details: `{prefix}help <command>`\n━━━━━━━━━━━━━━━━━━━━━━', { count: found.length, prefix })}`
          )
          .setFooter({
            text: formatText(t.search_results_footer || '{count} results • {user}', {
              count: found.length,
              user: message.member?.displayName || message.author.username
            }),
            iconURL: message.author.displayAvatarURL({ dynamic: true })
          })
          .setTimestamp();

        found.slice(0, 15).forEach((c, i) => {
          const idx = i + 1;
          const cat = c.help?.category || 'Other';
          // Get localized description if available
          const desc = (() => {
            const langData = loadCommandLang(c.help.name, userLang);
            if (langData && langData.command_description) {
              return langData.command_description;
            }
            return c.help.description || t.category_no_description || 'No description';
          })();
          
          resEmb.addField(
            `\`${idx}.\` ${prefix}${c.help.name}`,
            `> ${desc}\n*${getCategoryEmoji(cat)} ${cat}*`,
            true,
          );
        });

        if (found.length % 2 !== 0) {
          resEmb.addField('\u200b', '\u200b', true);
        }

        return interaction.editReply({
          content: null,
          embeds: [resEmb],
          components: [makeCategorySelect(), makeMainButtons()],
        });
      }

      if (cid === 'help_home') {
        currentCategory = null;
        currentPage = 0;
        categories = buildCategories(visibleCommands);
        categoryNames = Object.keys(categories).sort();
        return interaction.editReply({
          embeds: [makeHeroEmbed()],
          components: [makeCategorySelect(), makeMainButtons()],
        });
      }

      if (cid === 'help_close') {
        try {
          await helpMsg.delete();
        } catch (e) {}
        try {
          await message.delete();
        } catch (e) {}
        collector.stop();
        return;
      }

      if (cid === 'help_select') {
        const raw = interaction.values?.[0];
        if (!raw) return;
        const encoded = raw.replace(/^help_select_/, '');
        const cat = decodeURIComponent(encoded);
        if (!categories[cat]) {
          categories = buildCategories(visibleCommands);
          if (!categories[cat])
            return interaction.editReply({
              content: `${emojis.bot.error} | ${t.error_category_not_found || 'Category not found.'}`,
              embeds: [],
              components: [],
            });
        }
        currentCategory = cat;
        currentPage = 0;
        const { embed, totalPages } = buildCategoryPage(
          currentCategory,
          currentPage,
        );
        const nav = makeCategoryNav(currentCategory, currentPage, totalPages);
        return interaction.editReply({ embeds: [embed], components: [nav] });
      }

      if (cid.startsWith('help_prev_') || cid.startsWith('help_next_')) {
        const parts = cid.split('_');
        const action = parts[1];
        const encodedCat = parts[2];
        const pageParam = Number(parts[3]) || 0;
        const cat = decodeURIComponent(encodedCat);

        if (!categories[cat]) {
          categories = buildCategories(visibleCommands);
          if (!categories[cat])
            return interaction.editReply({
              content: `${emojis.bot.error} | ${t.error_category_not_found || 'Category not found.'}`,
              embeds: [],
              components: [],
            });
        }

        const perPage = 8;
        const totalPages = Math.max(
          1,
          Math.ceil((categories[cat] || []).length / perPage),
        );
        currentPage =
          action === 'prev'
            ? Math.max(0, pageParam - 1)
            : Math.min(totalPages - 1, pageParam + 1);

        const { embed, totalPages: tp } = buildCategoryPage(cat, currentPage);
        const nav = makeCategoryNav(cat, currentPage, tp);
        return interaction.editReply({ embeds: [embed], components: [nav] });
      }
    });

    collector.on('end', () => {
      activeMenus.delete(userId);
      message.delete().catch(() => {});
      helpMsg.delete().catch(() => {});
    });
    
    const deleteTimeout = setTimeout(() => {
      collector.stop();
    }, 5 * 60 * 1000);
    
    activeMenus.set(userId, {
      message: helpMsg,
      commandMessage: message,
      collector,
      timeout: deleteTimeout
    });
  } catch (err) {
    console.error('Help komutu hata:', err);
    const userLang = await getUserLang(message.author.id).catch(() => 'en');
    const t = getCommandLang(userLang, 'help');
    message.channel.send(`${emojis.bot.error} | ${t.error_loading_menu || 'An error occurred while loading the help menu.'}`);
  }
};
