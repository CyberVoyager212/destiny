const { MessageEmbed } = require('discord.js');
const { getUserLang, loadCommandLang } = require('./languageHelper');

const AD_KEYS = [
  {
    title: 'ad_1_title',
    subtitle: 'ad_1_subtitle',
    section: 'ad_1_section',
    lines: ['ad_1_line1', 'ad_1_line2', 'ad_1_line3'],
  },
  {
    title: 'ad_2_title',
    subtitle: 'ad_2_subtitle',
    section: 'ad_2_section',
    lines: ['ad_2_line1', 'ad_2_line2', 'ad_2_line3'],
  },
  {
    title: 'ad_3_title',
    subtitle: 'ad_3_subtitle',
    section: 'ad_3_section',
    lines: ['ad_3_line1', 'ad_3_line2', 'ad_3_line3'],
  },
  {
    title: 'ad_4_title',
    subtitle: 'ad_4_subtitle',
    section: 'ad_4_section',
    lines: ['ad_4_line1', 'ad_4_line2', 'ad_4_line3'],
  },
  {
    title: 'ad_5_title',
    subtitle: 'ad_5_subtitle',
    section: 'ad_5_section',
    lines: ['ad_5_line1', 'ad_5_line2', 'ad_5_line3'],
  },
];

function buildAdText(texts, adKey) {
  const t = (key) => texts[key] || '';
  return [
    t(adKey.title),
    '',
    t(adKey.subtitle),
    '',
    t(adKey.section),
    ...adKey.lines.map((l) => t(l)),
    '',
    t('cta'),
  ].join('\n');
}

module.exports = {
  async sendAd(messageOrInteraction) {
    if (Math.random() < 0.4) return;

    const channel = messageOrInteraction.channel;
    if (!channel) return;

    // Get the user who triggered the command
    const userId =
      messageOrInteraction.author?.id || messageOrInteraction.user?.id;
    const lang = userId ? await getUserLang(userId) : 'en';

    // Load language file, fallback to en
    let texts = loadCommandLang('vipAd', lang);
    if (!texts) texts = loadCommandLang('vipAd', 'en');
    if (!texts) return;

    const randomAd = AD_KEYS[Math.floor(Math.random() * AD_KEYS.length)];
    const adText = buildAdText(texts, randomAd);
    const footer = texts['footer'] || '✨ VIP Exclusive Club • buyvip';

    const embed = new MessageEmbed()
      .setColor('#FFD700')
      .setDescription(adText)
      .setFooter({ text: footer })
      .setTimestamp();

    setTimeout(() => {
      channel
        .send({ embeds: [embed] })
        .then((adMsg) => {
          setTimeout(() => {
            adMsg.delete().catch(() => {});
          }, 10000);
        })
        .catch(() => {});
    }, 1200);
  },
};
