const fetch = require('node-fetch');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { MessageEmbed } = require('discord.js');
const emojis = require('../emoji.json');

exports.help = {
  name: 'weather',
  usage: 'weather <city>',
  description: 'Shows 7-day weather forecast',
  category: 'Tools',
  cooldown: 10,
};

const WMO_ICONS = {
  0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️',
  45: '🌫️', 48: '🌫️',
  51: '🌦️', 53: '🌦️', 55: '🌧️',
  61: '🌧️', 63: '🌧️', 65: '🌊',
  71: '🌨️', 73: '🌨️', 75: '❄️',
  80: '🌦️', 81: '🌧️', 82: '⛈️',
  95: '⛈️', 96: '⛈️', 99: '⛈️',
};

const WIND_DIRS = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];

function windDir(deg) {
  return WIND_DIRS[Math.round(deg / 45) % 8];
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
}

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'weather', key, placeholders);

  if (!args.length) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_no_city', { user: message.member.displayName })}`, 8000);
    return;
  }

  const city = args.join(' ');

  try {
    // Geocoding
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=tr&format=json`
    );
    const geoData = await geoRes.json();

    if (!geoData.results?.length) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_city_notfound', { user: message.member.displayName, city })}`, 8000);
      return;
    }

    const { latitude, longitude, name, country } = geoData.results[0];

    // Weather forecast API
    const weatherRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      `&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_sum,windspeed_10m_max,winddirection_10m_dominant` +
      `&current_weather=true&timezone=Europe/Istanbul`
    );
    const data = await weatherRes.json();

    const cw = data.current_weather;
    const daily = data.daily;

    // Daily rows
    const rows = daily.time.map((timeStr, i) => {
      const icon = WMO_ICONS[daily.weathercode[i]] || '🌡️';
      const max = daily.temperature_2m_max[i];
      const min = daily.temperature_2m_min[i];
      const rain = daily.precipitation_sum[i];
      const wind = daily.windspeed_10m_max[i];
      const dir = windDir(daily.winddirection_10m_dominant[i]);
      return (
        `${icon} **${formatDate(timeStr)}**\n` +
        `🌡️ \`${max}°C / ${min}°C\`  ☔ \`${rain} mm\`  💨 \`${wind} km/h ${dir}\``
      );
    });

    const cwIcon = WMO_ICONS[cw.weathercode] || '🌡️';
    const cwDir = windDir(cw.winddirection);

    const forecastTitle = await t('forecast_title');

    const embedFields = rows.map((r, i) => ({
      name: i === 0 ? forecastTitle : '\u200b',
      value: r,
      inline: false,
    }));

    const embed = new MessageEmbed()
      .setTitle(await t('embed_title', { icon: cwIcon, name, country }))
      .setColor('#5DADE2')
      .setDescription(
        await t('current_weather', { temp: cw.temperature, wind: cw.windspeed, dir: cwDir }) + '\n\u200b'
      )
      .addFields(embedFields)
      .setFooter({
        text: await t('embed_footer', { requester: message.member.displayName }),
        iconURL: message.author.displayAvatarURL({ dynamic: true }),
      })
      .setTimestamp();

    return message.channel.send({ embeds: [embed] });

  } catch (error) {
    console.error('Weather error:', error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_fetch', { user: message.member.displayName })}`, 8000);
  }
};
