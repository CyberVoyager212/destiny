const { MessageEmbed, MessageSelectMenu, MessageActionRow } = require('discord.js');
const { SUPPORTED_LANGS, getUserLang, setUserLang, getCommandLang, formatText } = require('../utils/helpers/languageHelper');
const { errorReply } = require('../utils/helpers/errorReply');
const emojis = require('../emoji.json');

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const currentLang = await getUserLang(userId);
  const texts = getCommandLang(currentLang, 'language');

  // Build language options for select menu
  const options = Object.entries(SUPPORTED_LANGS).map(([code, info]) => ({
    label: `${info.flag} ${info.name}`,
    value: code,
    description: code === currentLang ? texts.current_language || 'Current Language' : '',
    default: code === currentLang,
  }));

  const selectMenu = new MessageSelectMenu()
    .setCustomId(`lang_select_${userId}`)
    .setPlaceholder(texts.select_placeholder || 'Choose a language...')
    .addOptions(options);

  const row = new MessageActionRow().addComponents(selectMenu);

  const currentLangInfo = SUPPORTED_LANGS[currentLang];
  const embed = new MessageEmbed()
    .setTitle(texts.embed_title || '🌍 Language Settings')
    .setDescription(texts.embed_description || 'Choose your preferred language for bot interactions.')
    .addField(
      texts.current_language || 'Current Language',
      `${currentLangInfo.flag} **${currentLangInfo.name}** (\`${currentLang}\`)`,
      false
    )
    .setColor('#5865F2')
    .setFooter({ text: texts.embed_footer || 'Your choice is saved permanently' })
    .setTimestamp();

  const msg = await message.channel.send({ embeds: [embed], components: [row] });

  const collector = msg.createMessageComponentCollector({
    filter: (i) => i.customId === `lang_select_${userId}` && i.user.id === userId,
    time: 60000,
  });

  collector.on('collect', async (interaction) => {
    try {
      const selectedLang = interaction.values[0];
      
      if (!SUPPORTED_LANGS[selectedLang]) {
        await errorReply(interaction, `${emojis.bot.error} | Invalid language selection.`, 8000);
        return;
      }

      await setUserLang(userId, selectedLang);
      
      // Get texts in NEW language
      const newTexts = getCommandLang(selectedLang, 'language');
      const selectedLangInfo = SUPPORTED_LANGS[selectedLang];

      const successMsg = formatText(
        newTexts.success_changed || '✅ Language successfully changed to **{language}**!',
        { language: selectedLangInfo.name }
      );

      const previewEmbed = new MessageEmbed()
        .setTitle(newTexts.preview_title || 'Preview')
        .setDescription(
          formatText(
            newTexts.preview_message || 'Hello! This is how messages will look in {language}.',
            { language: selectedLangInfo.name }
          )
        )
        .setColor('#57F287')
        .setFooter({ text: `${selectedLangInfo.flag} ${selectedLangInfo.name}` });

      await interaction.reply({
        content: successMsg,
        embeds: [previewEmbed],
        ephemeral: true,
      });

      // Update main message with new language
      const updatedOptions = Object.entries(SUPPORTED_LANGS).map(([code, info]) => ({
        label: `${info.flag} ${info.name}`,
        value: code,
        description: code === selectedLang ? newTexts.current_language || 'Current Language' : '',
        default: code === selectedLang,
      }));

      selectMenu.setOptions(updatedOptions);
      selectMenu.setPlaceholder(newTexts.select_placeholder || 'Choose a language...');

      const updatedEmbed = new MessageEmbed()
        .setTitle(newTexts.embed_title || '🌍 Language Settings')
        .setDescription(newTexts.embed_description || 'Choose your preferred language.')
        .addField(
          newTexts.current_language || 'Current Language',
          `${selectedLangInfo.flag} **${selectedLangInfo.name}** (\`${selectedLang}\`)`,
          false
        )
        .setColor('#5865F2')
        .setFooter({ text: newTexts.embed_footer || 'Your choice is saved permanently' })
        .setTimestamp();

      await msg.edit({ embeds: [updatedEmbed], components: [row] });

    } catch (err) {
      console.error('Language selection error:', err);
      await interaction.reply({
        content: `${emojis.bot.error} | An error occurred: ${err.message}`,
        ephemeral: true,
      }).catch(() => {});
    }
  });

  collector.on('end', async () => {
    try {
      const disabledRow = new MessageActionRow().addComponents(
        selectMenu.setDisabled(true)
      );
      await msg.edit({ components: [disabledRow] }).catch(() => {});
    } catch (err) {
      console.error('Collector end error:', err);
    }
  });
};

exports.help = {
  name: 'language',
  usage: 'language',
  description: 'Change and save your preferred bot language',
  category: 'Tools',
  cooldown: 5,
  extraFields: [
    {
      name: 'Supported Languages',
      value: '🇹🇷 Turkish, 🇬🇧 English, 🇩🇪 German, 🇫🇷 French, 🇪🇸 Spanish, 🇷🇺 Russian, 🇮🇹 Italian, 🇨🇳 Chinese, 🇸🇦 Arabic',
      inline: false,
    },
  ],
};
