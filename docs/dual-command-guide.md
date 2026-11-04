# Baaz ™ dual-command guide (prefix + slash coexist)

Every command file can serve **both** paths. Prefix/noprefix (`run`/`execute`)
keeps working untouched — slash is an extra path managed globally.

## 1. Global vs individual responsibilities

**GLOBAL — `src/handlers/slashManager.js` (don't duplicate this per command):**
- discovers every command's `data` + `slashRun`
- deploys global application commands (`Baaz.js` auto-deploys on boot, or `npm run deploy-slash`)
- routes `ChatInputCommand` interactions (`src/events/interactionCreate.js`)
- enforces shared guards, mirroring prefix behavior in `messageCreate.js`:
  blacklists, permission precheck, guild-premium flag, cooldowns (slash namespace),
  `userPermissions`/`botPermissions`, `inVc`/`sameVc`, restriction + ignore channels,
  `ownerOnly` flag, CMD_LOG logging tagged `[SLASH]`
- deliberate parity notes: `dj` and `voteOnly` are NOT enforced (prefix doesn't either)

**INDIVIDUAL — each command file (field-specific, no one-size-fits-all):**
- `data`: a `SlashCommandBuilder` (name must be lowercase, no spaces/specials)
- `slashRun(client, interaction, player)`: the slash execution.
  `player` is the guild's music player (or undefined) — music commands use it
  instead of the prefix `player` arg.

## 2. Minimal conversion (no-options command — see `Info/support.js`)

```js
const { SlashCommandBuilder } = require("discord.js");

function buildPayload(client) { /* shared embed/components builder */ return {...}; }

module.exports = {
  name: "support", /* ...existing flags... */
  run: async (client, message, args, prefix) => message.reply(buildPayload(client)),

  data: new SlashCommandBuilder().setName("support").setDescription("..."),
  slashRun: async (client, interaction) => interaction.reply(buildPayload(client)),
};
```

## 3. Complex conversion (options/attachments/subcommands — see `Server/botappearance.js`)

- Extract shared core (parse/validate/save) used by BOTH `run` and `slashRun`.
- Subcommands for verbs (`set`/`show`/`reset`); choices via `addChoices`;
  attachments via `addAttachmentOption`; links via string options.
- Defer when DB/API work may exceed 3s: `await interaction.deferReply()` then `editReply`.
- Denials (auth/validation) → `ephemeral: true`.

## 4. Rules for new commands

1. Always ship BOTH `run` and (`data` + `slashRun`) so prefix/noprefix/slash stay in sync.
2. Put shared logic in file-local helpers; never copy bodies between paths.
3. Slash names: lowercase only (`24/7`-style names need a sanitized slash name).
4. The manager auto-discovers on next boot + deploy — no registry file to edit.
5. Test via `npm run deploy-slash`, then `/<name>` in any server (global can take ~1h to appear).

## 5. Standing rules

- **No aliases on slash, ever.** `data.setName()` must equal the file's original
  `name` field exactly (prefix keeps all aliases). Verified across all commands.
- **Discord caps global slash commands at 100.** We run at 88. Do NOT add new
  top-level slash commands casually — consolidate variants under subcommands of
  an existing command instead. Precedent: only `purgeall`, `purgebots`,
  `purgeuser` carry slash in Purge; the other 15 purge commands are
  prefix-only by decision.
