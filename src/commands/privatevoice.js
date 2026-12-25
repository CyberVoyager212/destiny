const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getLang } = require('../utils/helpers/languageHelper');

module.exports = {
  help: {
    name: 'privatevoice',
    usage: 'privatevoice <create|delete|listen|setup> [hub-name] [category-name]',
    description: 'Private voice channel system management.',
    category: 'Tools',
    cooldown: 5,
    permissions: ['MANAGE_CHANNELS'],
  },


  execute: async (client, message, args) => {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'privatevoice', key, placeholders);

    const sub = args[0]?.toLowerCase();
    if (!sub)
      return message.channel.send(await t('usage'));

    const actions = {
      create: ['create'],
      delete: ['delete', 'remove'],
      dinle: ['dinle', 'takip', 'listen', 'watch'],
      setup: ['setup', 'configure'],
    };

    let resolvedAction = null;
    for (const [key, aliases] of Object.entries(actions))
      if (aliases.includes(sub)) resolvedAction = key;
    if (!resolvedAction) return message.reply(await t('invalid_subcommand'));

    const guild = message.guild;

    const hubName = args.slice(1, 2).join(' ') || await t('default_hub_name');
    const categoryName = args.slice(2).join(' ') || await t('default_category_name');

    if (resolvedAction === 'setup' || resolvedAction === 'create') {
      let category = guild.channels.cache.find(
        (c) => c.type === 'GUILD_CATEGORY' && c.name === categoryName,
      );
      if (!category)
        category = await guild.channels.create(categoryName, {
          type: 'GUILD_CATEGORY',
          reason: await t('reason_category'),
        });

      let hub = guild.channels.cache.find(
        (c) =>
          c.type === 'GUILD_VOICE' &&
          c.name === hubName &&
          c.parentId === category.id,
      );

      if (resolvedAction === 'create' && hub)
        return message.channel.send(await t('hub_exists'));

      if (!hub)
        hub = await guild.channels.create(hubName, {
          type: 'GUILD_VOICE',
          parent: category.id,
          permissionOverwrites: [
            { id: guild.roles.everyone.id, allow: ['CONNECT', 'VIEW_CHANNEL'] },
          ],
          reason: await t('reason_hub'),
        });

      await client.db.set(`privateses_${guild.id}`, {
        categoryId: category.id,
        hubId: hub.id,
      });

      if (resolvedAction === 'setup') {
        const embed = new MessageEmbed()
          .setTitle(await t('setup_embed_title'))
          .setDescription(
            await t('setup_embed_desc', { category: category.name, hub: hub.name }),
          )
          .setColor('#2f3136');

        return message.channel.send({ embeds: [embed] });
      } else {
        return message.channel.send(await t('create_success', { channel: `<#${hub.id}>` }));
      }
    }

    if (resolvedAction === 'delete') {
      const data = await client.db.get(`privateses_${guild.id}`);
      if (!data?.hubId)
        return message.channel.send(await t('no_hub_to_delete'));
      const hub = guild.channels.cache.get(data.hubId);
      if (hub) await hub.delete(await t('reason_delete'));
      await client.db.delete(`privateses_${guild.id}`);
      return message.channel.send(await t('delete_success'));
    }

    if (resolvedAction === 'dinle') {
      let hub;

      if (args[1] && /^\d{17,19}$/.test(args[1])) {
        hub = guild.channels.cache.get(args[1]);
      }

      if (!hub) {
        const hubNameFull = args.slice(1).join(' ');
        hub = guild.channels.cache.find(
          (c) =>
            c.type === 'GUILD_VOICE' &&
            c.name.toLowerCase().includes(hubNameFull.toLowerCase()),
        );
      }

      if (!hub) {
        return message.channel.send(await t('listen_not_found'));
      }

      await client.db.set(`privateses_${guild.id}`, {
        hubId: hub.id,
        categoryId: hub.parentId,
      });

      return message.channel.send(await t('listen_success', { channel: `<#${hub.id}>` }));
    }
  },
};
