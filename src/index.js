require('events').EventEmitter.defaultMaxListeners = 400;
process.setMaxListeners(400);

// Patch quick.db to use sqlite3 driver instead of better-sqlite3
const Sqlite3Driver = require('./utils/database/sqliteDriver');
const OriginalQuickDB = require('quick.db').QuickDB;
const PatchedQuickDB = class extends OriginalQuickDB {
  constructor(options = {}) {
    options.driver = options.driver || new Sqlite3Driver(options.filePath || 'json.sqlite');
    super(options);
  }
};
require('quick.db').QuickDB = PatchedQuickDB;

const { Client, Collection, Intents, MessageEmbed } = require('discord.js');
MessageEmbed.prototype.addField = function (name, value, inline = false) {
  return this.addFields({ name, value, inline });
};
const fs = require('fs');

const { QuickDB } = require('quick.db');

const config = require('./botConfig.js');
const { reportError } = require('./events/utils/debug/reportError');
const debugHandler = require('./events/debug.js');

const client = new Client({

  intents: [
    Intents.FLAGS.GUILDS,
    Intents.FLAGS.GUILD_MESSAGES,
    Intents.FLAGS.GUILD_MEMBERS,
    Intents.FLAGS.GUILD_VOICE_STATES,
  ],
});

const originalLog = console.log;

console.log = function (...args) {
  if (config && config.debug === false) return;
  originalLog.apply(console, args);
};

console.error = function (...args) {
  if (config && config.debug === false) return;
  if (client) {
    const firstErr = args.find(a => a instanceof Error);
    const msg = args.map(a => (typeof a === 'object' && a !== null ? (a.stack || JSON.stringify(a)) : String(a))).join(' ');
    const err = firstErr || new Error(msg);
    reportError(client, err, { event: 'console.error', note: msg.slice(0, 200) });
  }
};

console.warn = function (...args) {
  if (config && config.debug === false) return;
  if (client) {
    const firstErr = args.find(a => a instanceof Error);
    const msg = args.map(a => (typeof a === 'object' && a !== null ? (a.stack || JSON.stringify(a)) : String(a))).join(' ');
    const err = firstErr || new Error(msg);
    reportError(client, err, { event: 'console.warn', note: msg.slice(0, 200) });
  }
};

client.setMaxListeners(200);

client.commands = new Collection();
client.aliases = new Collection();
client.games = new Map();


const db = new QuickDB();
client.db = db;

client.eco = {
  async fetchMoney(userId) {
    const value = await db.get(`money_${userId}`);
    return Number(value) || 0;
  },
  async addMoney(userId, amount) {
    const before = await this.fetchMoney(userId);
    const after = before + amount;
    await db.set(`money_${userId}`, after);
    return { before, after };
  },
  async removeMoney(userId, amount) {
    const before = await this.fetchMoney(userId);
    const after = Math.max(before - amount, 0);
    await db.set(`money_${userId}`, after);
    return { before, after };
  },
};

client.config = config;

global.botName = client.config?.botname || '';

function loadCommands() {
  client.commands.clear();
  client.aliases.clear();
  fs.readdir('./commands/', (err, files) => {
    if (err) return console.error('Could not read command files:', err);
    files
      .filter((f) => f.endsWith('.js'))
      .forEach((file) => {
        try {
          delete require.cache[require.resolve(`./commands/${file}`)];
          const command = require(`./commands/${file}`);
          if (command && command.help && command.help.name) {
            client.commands.set(command.help.name, command);
            if (Array.isArray(command.help.aliases)) {
              command.help.aliases.forEach((alias) => {
                client.aliases.set(alias, command.help.name);
              });
            }
          } else {
            console.warn(
              `[loadCommands] Skipping file ${file}: missing help.name`,
            );
          }
        } catch (err) {
          console.error(`[loadCommands] Error loading command ${file}:`, err);
        }
      });
  });
}

function loadEvents() {
  fs.readdir('./events/', (err, files) => {
    if (err) return console.error('Could not read event files:', err);
    files
      .filter((f) => f.endsWith('.js'))
      .forEach((file) => {
        delete require.cache[require.resolve(`./events/${file}`)];
        const event = require(`./events/${file}`);
        const eventName = file.split('.')[0];
        client.removeAllListeners(eventName);
        client.on(eventName, (...args) => event(client, ...args));
      });
  });
}

loadCommands();
loadEvents();

const path = require('path');

const restartFilePath = path.join(__dirname, 'restart.txt');
let _shuttingDownForRestart = false;

function _checkForRestartFileAndShutdown() {
  if (_shuttingDownForRestart) return;
  try {
    if (fs.existsSync(restartFilePath)) {
      _shuttingDownForRestart = true;
      console.log(
        '[index.js] restart.txt detected -> delete it, then graceful shutdown.',
      );

      try {
        fs.unlinkSync(restartFilePath);
        console.log('[index.js] restart.txt deleted by index.js.');
      } catch (e) {
        console.warn(
          '[index.js] could not delete restart.txt (ignored):',
          e.message,
        );
      }

      try {
        if (client && typeof client.destroy === 'function') {
          client.destroy();
          console.log('[index.js] client.destroy() called.');
        }
      } catch (err) {
        console.error('[index.js] error while destroying client:', err);
      }

      clearInterval(_restartPoll);
      setTimeout(() => {
        console.log(
          '[index.js] exiting process to allow launcher to restart cmd.',
        );
        process.exit(0);
      }, 500);
    }
  } catch (e) {
    console.warn('[index.js] restart watcher error (ignored):', e.message);
  }
}

const _restartPoll = setInterval(_checkForRestartFileAndShutdown, 1000);

process.on('exit', () => clearInterval(_restartPoll));
process.on('SIGINT', () => {
  clearInterval(_restartPoll);
  process.exit(0);
});
process.on('SIGTERM', () => {
  clearInterval(_restartPoll);
  process.exit(0);
});

client.once('ready', () => {
  console.log(`${client.user.tag} logged in successfully!`);

  const checkVips = async () => {
    try {
      const vips = (await db.get('vips')) || {};
      const now = Date.now();
      for (const [userId, data] of Object.entries(vips)) {
        if (data && data.expiresAt && data.expiresAt <= now) {
          await db.delete(`vips.${userId}`);
          console.log(
            `[VIP] Expiry: VIP for user ID ${userId} has expired and was removed.`,
          );
        }
      }
    } catch (e) {
      console.error('[VIP Check Error]:', e);
    }
  };
  checkVips();
  setInterval(checkVips, 60 * 60 * 1000);
});

client.ws.on('debug', (info) => {
  debugHandler(client, { debug: info, shardId: client.shard?.ids[0] ?? 0 });
});
client.login(client.config.token).catch((err) => {
  console.error('An error occurred while logging in the bot:', err);
});

