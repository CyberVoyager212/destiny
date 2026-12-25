const { getEventLang } = require('../eventLang');

module.exports = async (client, interaction, member) => {
  const { customId, guild, user } = interaction;
  const userId = user.id;
  
  const roleId = customId.split('_')[1];
  const role = guild.roles.cache.get(roleId);
  if (!role) {
    const text = await getEventLang(userId, 'role_not_found');
    return interaction.reply({
      content: text,
      ephemeral: true,
    });
  }

  if (member.roles.cache.has(roleId)) {
    await member.roles.remove(roleId);
    const text = await getEventLang(userId, 'role_removed', { roleId });
    return interaction.reply({
      content: text,
      ephemeral: true,
    });
  } else {
    await member.roles.add(roleId);
    const text = await getEventLang(userId, 'role_added', { roleId });
    return interaction.reply({
      content: text,
      ephemeral: true,
    });
  }
};
