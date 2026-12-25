const { QuickDB } = require('quick.db');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const db = new QuickDB();

const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  MessageSelectMenu,
  MessageAttachment,
} = require('discord.js');
const emojis = require('../emoji.json');
const {
  FEATURES,
  defaultConfig,
  buildStatusEmbed,
  makeMainComponents,
  makeFeatureDetailComponents,
  buildFeatureDetailEmbed,
  parseFeatureConfigInput,
  getFeatureConfigHelp,
} = require('../utils/helpers/otomodHelper.js');

exports.execute = async (client, message, args) => {
  const guildId = message.guild.id;
  const t = async (key, ph = {}) => await getLang(message.author.id, 'otomod', key, ph);
  let cfg = (await db.get(`otomod_${guildId}`)) || defaultConfig();

  const embed = await buildStatusEmbed(message.guild, cfg, t);
  const components = await makeMainComponents(cfg, t);

  const panelMsg = await message.channel.send({ embeds: [embed], components });

  const collector = panelMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === message.author.id,
    time: 5 * 60 * 1000,
  });

  collector.on('collect', async (interaction) => {
    try {
      if (interaction.isButton && interaction.isButton()) {
        const id = interaction.customId;

        if (id === 'toggle_enabled') {
          await interaction.deferUpdate();
          cfg.enabled = !cfg.enabled;
          await db.set(`otomod_${guildId}`, cfg);
          const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
          const newComponents = await makeMainComponents(cfg, t);
          await panelMsg.edit({
            embeds: [newEmbed],
            components: newComponents,
          });
          return;
        }

        if (id === 'close_panel') {
          await interaction.deferUpdate();
          await panelMsg.edit({
            content: `${emojis.bot.succes} | ${await t('panel_closed')}`,
            components: [],
          });
          collector.stop('closed');
          return;
        }

        if (id === 'reset_confirm') {
          await interaction.deferUpdate();
          const confirmYes = new MessageButton()
            .setCustomId('reset_yes')
            .setLabel(await t('btn_reset_yes'))
            .setStyle('DANGER');
          const confirmNo = new MessageButton()
            .setCustomId('reset_no')
            .setLabel(await t('btn_no'))
            .setStyle('SECONDARY');
          const confirmRow = new MessageActionRow().addComponents(
            confirmYes,
            confirmNo,
          );
          await panelMsg.edit({
            content: `${emojis.bot.error} | ${await t('reset_confirm')}`,
            components: [confirmRow],
            embeds: [],
          });

          const filter = (i) => i.user.id === message.author.id;
          const reply = await panelMsg
            .awaitMessageComponent({
              filter,
              componentType: 'BUTTON',
              time: 30000,
            })
            .catch(() => null);
          if (!reply) {
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            const newComponents = await makeMainComponents(cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: newComponents,
            });
            return;
          }
          await reply.deferUpdate();
          if (reply.customId === 'reset_yes') {
            await db.delete(`otomod_${guildId}`);
            cfg = defaultConfig();
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            const newComponents = await makeMainComponents(cfg, t);
            await panelMsg.edit({
              content: `${emojis.bot.succes} | ${await t('reset_done')}`,
              embeds: [newEmbed],
              components: newComponents,
            });
            return;
          } else {
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            const newComponents = await makeMainComponents(cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: newComponents,
            });
            return;
          }
        }

        if (id === 'export_config') {
          await interaction.deferReply({ ephemeral: true });
          const file = new MessageAttachment(
            Buffer.from(JSON.stringify(cfg, null, 2)),
            `otomod-${message.guild.id}.json`,
          );
          await interaction.followUp({
            content: `${emojis.bot.succes} | ${await t('export_ready')}`,
            files: [file],
            ephemeral: true,
          });
          return;
        }

        if (id === 'import_config') {
          await interaction.reply({
            ephemeral: true,
            content: await t('import_prompt'),
          });
          const filter = (m) => m.author.id === message.author.id;
          const collected = await message.channel.awaitMessages({
            filter,
            max: 1,
            time: 30000,
          });
          if (!collected.size) {
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_timeout')}`,
              ephemeral: true,
            });
          }
          const msg = collected.first();
          let data = null;
          try {
            if (msg.attachments.size) {
              await interaction.followUp({
                content: `${emojis.bot.error} | ${await t('import_file_warn')}`,
                ephemeral: true,
              });
              return;
            } else {
              data = JSON.parse(msg.content);
            }
          } catch (err) {
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_json_parse', { error: err.message })}`,
              ephemeral: true,
            });
          }
          if (!data || typeof data !== 'object')
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_invalid_json')}`,
              ephemeral: true,
            });
          cfg = Object.assign(defaultConfig(), data);
          await db.set(`otomod_${guildId}`, cfg);
          const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
          const newComponents = await makeMainComponents(cfg, t);
          await panelMsg.edit({
            content: `${emojis.bot.succes} | ${await t('import_loaded')}`,
            embeds: [newEmbed],
            components: newComponents,
          });
          return interaction.followUp({
            content: `${emojis.bot.succes} | ${await t('import_success')}`,
            ephemeral: true,
          });
        }

        if (id === 'ignore_manage') {
          await interaction.deferUpdate();
          const imbed = new MessageEmbed()
            .setTitle(`${emojis.bot.succes} ${await t('ignore_title')}`)
            .setDescription(await t('ignore_desc'))
            .setFooter({ text: await t('footer_30s') });
          const row = new MessageActionRow().addComponents(
            new MessageButton()
              .setCustomId('ignore_example')
              .setLabel(await t('btn_example'))
              .setStyle('SECONDARY'),
          );
          await panelMsg.edit({
            embeds: [imbed],
            components: [row],
            content: null,
          });

          const filter = (m) => m.author.id === message.author.id;
          const collected = await message.channel.awaitMessages({
            filter,
            max: 1,
            time: 30000,
          });
          if (!collected.size) {
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            const newComponents = await makeMainComponents(cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: newComponents,
            });
            return;
          }
          const resp = collected.first().content.trim();
          const [cmd, target] = resp.split(/\s+/);
          if (cmd.toLowerCase() === 'addrole') {
            const match = target && target.match(/^<@&(\d+)>$/);
            const id = match
              ? match[1]
              : target && /^\d+$/.test(target)
                ? target
                : null;
            if (!id)
              return message.channel.send(
                `${emojis.bot.error} | ${await t('error_invalid_role')}`,
              );
            if (!message.guild.roles.cache.get(id))
              return message.channel.send(
                `${emojis.bot.error} | ${await t('error_role_notfound')}`,
              );
            cfg.ignoreRoles = Array.from(
              new Set([...(cfg.ignoreRoles || []), id]),
            );
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: await makeMainComponents(cfg, t),
            });
            return message.channel.send(
              `${emojis.bot.succes} | ${await t('role_added', { id: `<@&${id}>` })}`,
            );
          }
          if (cmd.toLowerCase() === 'removerole') {
            const match = target && target.match(/^<@&(\d+)>$/);
            const id = match
              ? match[1]
              : target && /^\d+$/.test(target)
                ? target
                : null;
            if (!id)
              return message.channel.send(
                `${emojis.bot.error} | ${await t('error_invalid_role')}`,
              );
            cfg.ignoreRoles = (cfg.ignoreRoles || []).filter((r) => r !== id);
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: await makeMainComponents(cfg, t),
            });
            return message.channel.send(
              `${emojis.bot.succes} | ${await t('role_removed', { id: `<@&${id}>` })}`,
            );
          }
          if (cmd.toLowerCase() === 'addchan') {
            const match = target && target.match(/^<#(\d+)>$/);
            const id = match
              ? match[1]
              : target && /^\d+$/.test(target)
                ? target
                : null;
            if (!id)
              return message.channel.send(
                `${emojis.bot.error} | ${await t('error_invalid_channel')}`,
              );
            if (!message.guild.channels.cache.get(id))
              return message.channel.send(
                `${emojis.bot.error} | ${await t('error_channel_notfound')}`,
              );
            cfg.ignoreChannels = Array.from(
              new Set([...(cfg.ignoreChannels || []), id]),
            );
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: await makeMainComponents(cfg, t),
            });
            return message.channel.send(
              `${emojis.bot.succes} | ${await t('channel_added', { id: `<#${id}>` })}`,
            );
          }
          if (cmd.toLowerCase() === 'removechan') {
            const match = target && target.match(/^<#(\d+)>$/);
            const id = match
              ? match[1]
              : target && /^\d+$/.test(target)
                ? target
                : null;
            if (!id)
              return message.channel.send(
                `${emojis.bot.error} | ${await t('error_invalid_channel')}`,
              );
            cfg.ignoreChannels = (cfg.ignoreChannels || []).filter(
              (c) => c !== id,
            );
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            await panelMsg.edit({
              content: null,
              embeds: [newEmbed],
              components: await makeMainComponents(cfg, t),
            });
            return message.channel.send(
              `${emojis.bot.succes} | ${await t('channel_removed', { id: `<#${id}>` })}`,
            );
          }

          const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
          await panelMsg.edit({
            content: null,
            embeds: [newEmbed],
            components: await makeMainComponents(cfg, t),
          });
          return message.channel.send(
            `${emojis.bot.error} | ${await t('error_invalid_cmd')}`,
          );
        }

        if (id === 'profanity_manage') {
          await interaction.reply({
            content: `${emojis.bot.succes} | ${await t('profanity_prompt')}`,
            ephemeral: true,
          });
          const filter = (m) => m.author.id === message.author.id;
          const collected = await message.channel.awaitMessages({
            filter,
            max: 1,
            time: 30000,
          });
          if (!collected.size)
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_timeout')}`,
              ephemeral: true,
            });
          const resp = collected.first().content.trim();
          const [sub, ...rest] = resp.split(/\s+/);
          if (sub.toLowerCase() === 'add') {
            const word = rest.join(' ');
            if (!word)
              return interaction.followUp({
                content: `${emojis.bot.error} | ${await t('error_no_word_add')}`,
                ephemeral: true,
              });
            cfg.features.profanity.words = cfg.features.profanity.words || [];
            cfg.features.profanity.words.push(word.toLowerCase());
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            await panelMsg.edit({ embeds: [newEmbed] });
            return interaction.followUp({
              content: `${emojis.bot.succes} | ${await t('word_added', { word })}`,
              ephemeral: true,
            });
          } else if (
            sub.toLowerCase() === 'remove' ||
            sub.toLowerCase() === 'rm'
          ) {
            const word = rest.join(' ');
            if (!word)
              return interaction.followUp({
                content: `${emojis.bot.error} | ${await t('error_no_word_remove')}`,
                ephemeral: true,
              });
            cfg.features.profanity.words = (
              cfg.features.profanity.words || []
            ).filter((w) => w !== word.toLowerCase());
            await db.set(`otomod_${guildId}`, cfg);
            const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
            await panelMsg.edit({ embeds: [newEmbed] });
            return interaction.followUp({
              content: `${emojis.bot.succes} | ${await t('word_removed', { word })}`,
              ephemeral: true,
            });
          } else if (
            sub.toLowerCase() === 'list' ||
            sub.toLowerCase() === 'liste'
          ) {
            let list =
              (cfg.features.profanity.words || []).join(', ') || (await t('none'));
            if (list.length > 1800) list = list.slice(0, 1800) + '…';
            return interaction.followUp({
              content: `${emojis.bot.succes} | ${await t('profanity_list', { list })}`,
              ephemeral: true,
            });
          } else {
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_invalid_action')}`,
              ephemeral: true,
            });
          }
        }

        if (id.startsWith('feature_toggle::')) {
          await interaction.deferUpdate();
          const feature = id.split('::')[1];
          cfg.features[feature] = cfg.features[feature] || {};
          cfg.features[feature].enabled = !cfg.features[feature].enabled;
          await db.set(`otomod_${guildId}`, cfg);
          const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
          const newComponents = await makeMainComponents(cfg, t);
          await panelMsg.edit({
            embeds: [newEmbed],
            components: newComponents,
            content: null,
          });
          return interaction.followUp({
            content: `${emojis.bot.succes} | ${await t('feature_toggled', {
              feature,
              state: cfg.features[feature].enabled ? await t('state_on') : await t('state_off'),
            })}`,
            ephemeral: true,
          });
        }

        if (id.startsWith('feature_config::')) {
          await interaction.reply({
            content: await getFeatureConfigHelp(id.split('::')[1], cfg, t),
            ephemeral: true,
          });
          const feature = id.split('::')[1];
          const filter = (m) => m.author.id === message.author.id;
          const collected = await message.channel.awaitMessages({
            filter,
            max: 1,
            time: 30000,
          });
          if (!collected.size) {
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_timeout_config')}`,
              ephemeral: true,
            });
          }

          const configMessage = collected.first();
          try {
            cfg.features[feature] = await parseFeatureConfigInput(
              feature,
              configMessage.content,
              cfg.features[feature] || {},
              t,
            );
            await db.set(`otomod_${guildId}`, cfg);
            const detailEmbed = await buildFeatureDetailEmbed(feature, cfg, t);
            await panelMsg.edit({
              embeds: [detailEmbed],
              components: await makeFeatureDetailComponents(feature, cfg, t),
              content: null,
            });
            await configMessage.delete().catch(() => {});
            return interaction.followUp({
              content: `${emojis.bot.succes} | ${await t('config_updated', { feature })}`,
              ephemeral: true,
            });
          } catch (err) {
            await configMessage.delete().catch(() => {});
            return interaction.followUp({
              content: `${emojis.bot.error} | ${await t('error_config', { error: err.message })}`,
              ephemeral: true,
            });
          }
        }

        if (id === 'back_main') {
          await interaction.deferUpdate();
          const newEmbed = await buildStatusEmbed(message.guild, cfg, t);
          const newComponents = await makeMainComponents(cfg, t);
          await panelMsg.edit({
            embeds: [newEmbed],
            components: newComponents,
            content: null,
          });
          return;
        }
      }

      if (interaction.isSelectMenu && interaction.isSelectMenu()) {
        if (interaction.customId === 'feature_select') {
          await interaction.deferUpdate();
          const selected = interaction.values && interaction.values[0];
          if (!selected) return;
          const embed = await buildFeatureDetailEmbed(selected, cfg, t);
          const comps = await makeFeatureDetailComponents(selected, cfg, t);
          await panelMsg.edit({
            embeds: [embed],
            components: comps,
            content: null,
          });
          return;
        }
      }
    } catch (err) {
      console.error('otomod-v2 hata:', err);
      try {
        const animeErr = `${emojis.bot.error} | ${await t('error_generic', { error: err.message || await t('error_unknown') })}`;
        if (!interaction.replied && !interaction.deferred) {
          await interaction
            .reply({ content: animeErr, ephemeral: true })
            .catch(() => null);
        } else {
          await interaction
            .followUp({ content: animeErr, ephemeral: true })
            .catch(() => null);
        }
      } catch {}
    }
  });

  collector.on('end', async (collected, reason) => {
    if (reason === 'closed') return;
    try {
      const mainRows = await makeMainComponents(cfg, t);
      const disabledRows = mainRows.map((row) => {
        row.components = row.components.map((c) => {
          try {
            c.setDisabled(true);
          } catch (e) {}
          return c;
        });
        return row;
      });
      await panelMsg.edit({
        content: `${emojis.bot.error} | ${await t('panel_expired')}`,
        components: disabledRows,
      });
    } catch (err) {}
  });
};

exports.help = {
  name: 'automod',
  usage: 'automod',
  description: 'Manage server auto-moderation settings from advanced panel.',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_GUILD'],
};

