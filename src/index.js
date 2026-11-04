const dns = require("dns");
// Cluster-process boot timestamp (source of truth for startup duration).
globalThis.__BAAZ_BOOT_MS = globalThis.__BAAZ_BOOT_MS || Date.now();
// Use Google DNS instead of 127.0.0.1 (fixes local dev DNS resolution)
try { dns.setServers(["8.8.8.8", "8.8.4.4"]); } catch {}
const con = require("./console/designerConsole");
con.ok("DNS", dns.getServers().join("  •  "), "cluster process");

const MainClient = require("./structure/client");
require("dotenv").config();

con.divider("CLUSTER BOOT SEQUENCE");

const client = new MainClient();
const wait = require("wait");
(async () => {
  await client.ConnectMongo();
  //await wait(3000);
  await client.loadEvents();
  await client.connect();
})();

module.exports = client;
