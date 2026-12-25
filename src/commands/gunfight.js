const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

module.exports.help = {
  name: 'gunfight',
  usage: 'gunfight [@user]',
  description: 'Duel with the specified user',
  category: 'Fun',
  cooldown: 5,
};

module.exports.execute = async (bot, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'gunfight', key, placeholders);

  if (!args[0]) {
    await message.channel.send(await t('error_no_mention'));
    return;
  }

  let opponent =
    message.mentions.members.first() ||
    message.guild.members.cache.get(args[0]) ||
    message.guild.members.cache.find(
      (r) => r.user.username.toLowerCase() === args.join(" ").toLowerCase()
    ) ||
    message.guild.members.cache.find(
      (r) => r.displayName.toLowerCase() === args.join(" ").toLowerCase()
    );

  if (!opponent) {
    await message.channel.send(await t('error_invalid_user'));
    return;
  }
  if (opponent.user.bot) {
    await message.channel.send(await t('error_bot'));
    return;
  }
  if (opponent.user.id === message.author.id) {
    await message.channel.send(await t('error_self'));
    return;
  }

  if (!bot.games) bot.games = new Map(); 

  const current = bot.games.get(message.channel.id);
  if (current) {
    await message.channel.send(await t('error_game_active', { game: current.name }));
    return;
  }

  bot.games.set(message.channel.id, { name: "gunfight" });

  try {
    await message.channel.send(await t('challenge_prompt', { opponent }));
    const verification = await verify(message.channel, opponent);

    if (!verification) {
      bot.games.delete(message.channel.id);
      await message.channel.send(await t('challenge_declined', { opponent }));
      return;
    }

    await message.channel.send(await t('get_ready'));
    await delay(randomRange(1000, 10000));

    const words = [
      "fire", "shoot", "bang", "pow", "boom",
      "crash", "clash", "spark", "flash", "blast",
      "strike", "hit", "kick", "punch", "smash",
      "crush", "shatter", "explode", "roar", "growl",
      "scream", "whisper", "laugh", "cry", "shout",
      "yell", "whistle", "hush", "silence", "echo",
      "rumble", "thunder", "storm", "rain", "snow",
      "wind", "quake", "tremor", "shake", "glow",
      "shine", "sparkle", "glimmer", "flicker", "flare",
      "blaze", "ember", "flame", "heat", "cold"
    ];
    const word = words[Math.floor(Math.random() * words.length)];

    await message.channel.send(await t('type_fast', { word: word.toUpperCase() }));

    const filter = (res) =>
      [opponent.user.id, message.author.id].includes(res.author.id) &&
      res.content.toLowerCase() === word.toLowerCase();
    const winner = await message.channel.awaitMessages({
      filter,
      max: 1,
      time: 30000,
    });

    bot.games.delete(message.channel.id);
    if (!winner.size) {
      await message.channel.send(await t('no_winner'));
      return;
    }
    await message.channel.send(await t('winner', { winner: winner.first().author }));
  } catch (err) {
    bot.games.delete(message.channel.id);
    console.error(err);
  }
};

async function verify(channel, user) {
  const filter = (res) =>
    res.author.id === user.id &&
    ["evet", "hayır", "yes", "no"].includes(res.content.toLowerCase());
  const response = await channel.awaitMessages({ filter, max: 1, time: 30000 });
  return response.size && ["evet", "yes"].includes(response.first().content.toLowerCase());
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomRange(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
