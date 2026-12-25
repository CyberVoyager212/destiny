const { QuickDB } = require('quick.db');
const db = new QuickDB();

const handleTicket = require('./utils/interactionCreate/handleTicket');
const handleSocial = require('./utils/interactionCreate/handleSocial');
const handlePrivateSession = require('./utils/interactionCreate/handlePrivateSession');
const handleButtonRole = require('./utils/interactionCreate/handleButtonRole');
const { getEventLang } = require('./utils/eventLang');

module.exports = async (client, interaction) => {
  if (!interaction.isButton()) return;

  const { customId, user, guild } = interaction;
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;

  try {
    if (customId.startsWith('ticket_')) {
      await handleTicket(client, interaction, member);
    }
  } catch (err) {
    console.error('Ticket system error:', err);
    const errText = await getEventLang(user.id, 'interaction_error', { error: err.message || 'Unknown' });
    if (interaction.replied || interaction.deferred) {
      try { await interaction.editReply({ content: `❌ ${errText}` }); } catch {}
    } else {
      try { await interaction.reply({ content: `❌ ${errText}`, ephemeral: true }); } catch {}
    }
  }

  if (customId === 'gh_delete_channel') {
    const isOwner = guild.ownerId === user.id;
    const canManage = member.permissions.has('MANAGE_GUILD');
    if (!isOwner && !canManage) {
      return await interaction.reply({
        content: await getEventLang(user.id, 'guild_join_delete_no_perm'),
        ephemeral: true,
      });
    }
    await interaction.reply({
      content: await getEventLang(user.id, 'guild_join_delete_done'),
      ephemeral: true,
    });
    setTimeout(() => interaction.channel.delete().catch(() => {}), 1500);
    return;
  }

  if (customId.startsWith('social_ac_') || customId.startsWith('social_sil_')) {
    await handleSocial(client, interaction, member);
  }

  if (customId.startsWith('ps_')) {
    await handlePrivateSession(client, interaction, db);
  }

  if (customId.startsWith('butonrol_')) {
    await handleButtonRole(client, interaction, member);
  }
};
