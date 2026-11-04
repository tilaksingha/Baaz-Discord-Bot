// Manual global slash deploy — run: node src/deploySlash.js
// (Baaz.js also deploys automatically on every boot.)
const con = require("./console/designerConsole");
const { deploySlashCommands } = require("./handlers/slashManager");

deploySlashCommands()
    .then((r) => {
        con.ok("SLASH", `manual deploy done (${r.deployed} deployed${r.skipped ? ", skipped" : ""})`);
        process.exit(0);
    })
    .catch((e) => {
        con.error("SLASH", `manual deploy failed — ${e.message}`);
        process.exit(1);
    });
