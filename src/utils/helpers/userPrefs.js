// Per-user command preferences: custom prefix, renamed commands, disabled commands.
// Storage keys (all user-scoped):
//   upref_prefix_${userId}    -> string
//   upref_disabled_${userId}  -> array of canonical command names (lowercase)
//   upref_rename_${userId}    -> { canonicalName: newTrigger }

async function getUserPrefs(db, userId) {
  const [prefix, disabled, renames] = await Promise.all([
    db.get(`upref_prefix_${userId}`).catch(() => null),
    db.get(`upref_disabled_${userId}`).catch(() => null),
    db.get(`upref_rename_${userId}`).catch(() => null),
  ]);
  return {
    prefix: typeof prefix === 'string' && prefix.length ? prefix : null,
    disabled: Array.isArray(disabled)
      ? disabled.map((x) => String(x).toLowerCase())
      : [],
    renames:
      renames && typeof renames === 'object' && !Array.isArray(renames)
        ? renames
        : {},
  };
}

function canonicalName(cmd) {
  return String(cmd?.help?.name || '').toLowerCase();
}

// Find a command by typed name, honoring user renames. Disabled commands
// still resolve (caller decides whether to block them).
function resolveCommand(client, userPrefs, typedName) {
  const term = String(typedName || '')
    .trim()
    .toLowerCase();
  if (!term) return null;

  for (const cmd of client.commands.values()) {
    const help = cmd.help || {};
    const name = canonicalName(cmd);
    const triggers = [name, ...(help.aliases || []).map((a) =>
      String(a).toLowerCase(),
    )];
    if (triggers.includes(term)) return { cmd, canonical: name };
  }

  // User-defined renames
  for (const [canonical, trigger] of Object.entries(userPrefs.renames || {})) {
    if (String(trigger).toLowerCase() === term) {
      const cmd = client.commands.get(canonical) ||
        [...client.commands.values()].find(
          (c) => canonicalName(c) === canonical,
        );
      if (cmd) return { cmd, canonical: canonicalName(cmd) };
    }
  }
  return null;
}

module.exports = { getUserPrefs, canonicalName, resolveCommand };
