// Phase 7 — kill (prefix-only). Needs a target. Image via waifu.pics.

const { actionRun } = require("../../utils/fun.js");
const { waifuAction } = require("../../utils/funapi.js");

module.exports = {
  name: "kill",
  aliases: ["kills", "murder"],
  description: " dramatically 'kill' someone (anime style, nobody harmed).",
  category: "Fun And Games",
  cooldown: 3,
  run: (client, message, args, prefix) => actionRun(client, message, args, {
    fetch: () => waifuAction("kill"),
    selfText: "",
    otherText: "kills",
    needTarget: true,
    usage: `You can't kill thin air! \`${prefix}kill @someone\` ☠️`,
  }),
};
