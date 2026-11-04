// Deprecated entry — kept for hosting backwards-compat. Baaz ™ main entry is ./Baaz.js
const dns = require("dns");
try { dns.setServers(["8.8.8.8", "8.8.4.4"]); } catch {}
try { require("./console/designerConsole").ok("DNS", dns.getServers().join("  •  ")); } catch {}
module.exports = require("./Baaz.js");
