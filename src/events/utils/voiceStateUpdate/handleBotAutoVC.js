const { joinVoiceChannel, getVoiceConnection } = require('@discordjs/voice');

module.exports = async (client, oldState, newState) => {
  const member = newState.member || oldState.member;
  if (!member || member.id !== client.user.id) return;

  const guild = newState.guild;
  const dbData = await client.db.get(`autoVC_${guild.id}`);
  if (!dbData || !dbData.id) return;

  const targetChannelId = dbData.id;

  if (newState.channelId !== targetChannelId) {
    const channel = guild.channels.cache.get(targetChannelId);
    if (!channel || !channel.isVoice()) return;

    const existing = getVoiceConnection(guild.id);
    if (existing) {
      try {
        existing.destroy();
      } catch {}
    }

    try {
      const connection = joinVoiceChannel({
        channelId: channel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
      });

      connection.on('stateChange', (oldVoiceState, newVoiceState) => {
        if (
          newVoiceState.status === 'disconnected' ||
          newVoiceState.status === 'destroyed'
        ) {
          try {
            connection.rejoin();
          } catch (rejoinErr) {
            console.error(
              `[AutoVC] Rejoin failed: ${guild.id}`,
              rejoinErr,
            );
          }
        }
      });

      connection.on('error', (err) => {
        console.error(`[AutoVC] Connection error: ${guild.id}`, err);
      });
    } catch (err) {
      console.error(
        `[AutoVC] Failed to reconnect: ${guild.id}`,
        err,
      );
    }
  }
};
