const { MessageAttachment, MessageActionRow, MessageButton } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const botConfig = require("../botConfig.js");
const emojis = require("../emoji.json");

module.exports = {
  name: "deletedmessages",
  description: "Shows recently deleted messages with deletion times or delete specific records",
  usage: "deletedmessages | dmsgs delete <user> [time] | dmsgs download",
  permissions: ["MANAGE_MESSAGES"],

  async execute(client, message, args) {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'deletedmessages', key, placeholders);

    if (!message.guild) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_guild_only', { user: message.member.displayName })}`, 8000);
      return;
    }

    let guildKey = `deletedMessages_${message.guild.id}`;
    let deletedMessages = (await client.db.get(guildKey)) || [];

    if (!deletedMessages.length) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_messages', { user: message.member.displayName })}`, 8000);
      return;
    }

    if (args[0] && (args[0].toLowerCase() === "indir" || args[0].toLowerCase() === "download")) {
      const fileContent = deletedMessages.join("\n");
      const buffer = Buffer.from(fileContent, "utf-8");
      const attachment = new MessageAttachment(buffer, "deletedMessages.txt");

      return message.channel.send({
        content: `${emojis.bot.succes} | ${await t('success_download', { user: message.member.displayName })}`,
        files: [attachment],
      });
    }

    if (args[0] && (args[0].toLowerCase() === "delete")) {
      if (!botConfig.admins.includes(message.author.id)) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_no_permission', { user: message.member.displayName })}`, 8000);
        return;
      }

      const num = parseInt(args[1]);
      const username = args[1] && isNaN(args[1]) ? args.slice(1).join(" ") : null;

      if (num && !isNaN(num)) {
        const globalIndex = num - 1;
        if (globalIndex < 0 || globalIndex >= deletedMessages.length) {
          await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_number')}`, 8000);
          return;
        }

        deletedMessages.splice(globalIndex, 1);
        await client.db.set(guildKey, deletedMessages);
        return message.reply(
          `${emojis.bot.succes} | ${await t('success_deleted_single', { num })}`
        );
      } else if (username) {
        const newDeletedMessages = deletedMessages.filter((msg) => {
          return !msg.includes(`**${username}**`);
        });

        if (newDeletedMessages.length === deletedMessages.length) {
          await errorReply(message, `${emojis.bot.error} | ${await t('error_user_not_found')}`, 8000);
          return;
        }

        const deletedCount = deletedMessages.length - newDeletedMessages.length;
        await client.db.set(guildKey, newDeletedMessages);
        return message.reply(
          `${emojis.bot.succes} | ${await t('success_deleted_user', { username, count: deletedCount })}`
        );
      } else {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_no_target')}`, 8000);
        return;
      }
    }

    const PAGE_SIZE = 10;
    const totalPages = Math.ceil(deletedMessages.length / PAGE_SIZE);
    let currentPage = 0;

    const generatePage = async (page) => {
      const start = page * PAGE_SIZE;
      const end = start + PAGE_SIZE;
      const pageMessages = deletedMessages.slice(start, end);

      const numberedMessages = pageMessages.map((msg, index) => {
        const globalNum = start + index + 1;
        return `**${globalNum}.** ${msg}`;
      }).join("\n\n");

      let content = `${emojis.bot.succes} | ${await t('page_header', {
        user: message.member.displayName,
        current: page + 1,
        total: totalPages,
        count: deletedMessages.length
      })}\n\n${await t('usage_info')}\n\n${numberedMessages}`;
      if (content.length > 2000) content = content.slice(0, 2000) + '…';

      return { content };
    };

    const msg = await message.channel.send(await generatePage(currentPage));

    if (totalPages > 1) {
      const row = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId("dmsgs_first")
          .setLabel(await t('button_first'))
          .setStyle("SECONDARY")
          .setDisabled(true),
        new MessageButton()
          .setCustomId("dmsgs_prev")
          .setLabel(await t('button_prev'))
          .setStyle("SECONDARY")
          .setDisabled(true),
        new MessageButton()
          .setCustomId("dmsgs_page_info")
          .setLabel(`${currentPage + 1}/${totalPages}`)
          .setStyle("SECONDARY")
          .setDisabled(true),
        new MessageButton()
          .setCustomId("dmsgs_next")
          .setLabel(await t('button_next'))
          .setStyle("SECONDARY")
          .setDisabled(totalPages === 1),
        new MessageButton()
          .setCustomId("dmsgs_last")
          .setLabel(await t('button_last'))
          .setStyle("SECONDARY")
          .setDisabled(totalPages === 1)
      );

      await msg.edit({ components: [row] });

      const filter = (interaction) => interaction.user.id === message.author.id;
      const collector = msg.createMessageComponentCollector({ filter, time: 120000 });

      collector.on("collect", async (interaction) => {
        if (interaction.customId === "dmsgs_first") {
          currentPage = 0;
        } else if (interaction.customId === "dmsgs_prev") {
          if (currentPage > 0) currentPage--;
        } else if (interaction.customId === "dmsgs_next") {
          if (currentPage < totalPages - 1) currentPage++;
        } else if (interaction.customId === "dmsgs_last") {
          currentPage = totalPages - 1;
        } else if (interaction.customId === "dmsgs_page_info") {
          return;
        }

        const newRow = new MessageActionRow().addComponents(
          new MessageButton()
            .setCustomId("dmsgs_first")
            .setLabel(await t('button_first'))
            .setStyle("SECONDARY")
            .setDisabled(currentPage === 0),
          new MessageButton()
            .setCustomId("dmsgs_prev")
            .setLabel(await t('button_prev'))
            .setStyle("SECONDARY")
            .setDisabled(currentPage === 0),
          new MessageButton()
            .setCustomId("dmsgs_page_info")
            .setLabel(`${currentPage + 1}/${totalPages}`)
            .setStyle("SECONDARY")
            .setDisabled(true),
          new MessageButton()
            .setCustomId("dmsgs_next")
            .setLabel(await t('button_next'))
            .setStyle("SECONDARY")
            .setDisabled(currentPage === totalPages - 1),
          new MessageButton()
            .setCustomId("dmsgs_last")
            .setLabel(await t('button_last'))
            .setStyle("SECONDARY")
            .setDisabled(currentPage === totalPages - 1)
        );

        await interaction.update({
          ...(await generatePage(currentPage)),
          components: [newRow],
        });
      });

      collector.on("end", () => {
        msg.edit({ components: [] }).catch(() => {});
      });
    }
  },

  help: {
    name: "deletedmessages",
    usage: "deletedmessages | dmsgs delete <user> | dmsgs download",
    description: "Shows recently deleted messages with deletion times or delete specific records",
    category: "Moderation",
    cooldown: 3,
    permissions: ["MANAGE_MESSAGES"],
  },
};
