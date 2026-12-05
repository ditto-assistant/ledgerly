// Preloaded into the simulator server by the gates (NODE_OPTIONS=--require).
// Logs, and refuses, any outbound socket to a host that is not loopback: the
// simulator must serve everything in-process (closed world).
const net = require("node:net");
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost", "::ffff:127.0.0.1"]);
const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = typeof args[0] === "object" && args[0] !== null ? args[0] : { port: args[0], host: args[1] };
  const host = opts.host ?? (opts.path ? "unix" : "localhost");
  if (host !== "unix" && !LOOPBACK.has(host)) {
    process.stderr.write(`[ditto-sim net-guard] outbound connection refused: ${host}:${opts.port}\n`);
    this.destroy(new Error(`ditto-sim net-guard: outbound connection to ${host} refused`));
    return this;
  }
  return realConnect.apply(this, args);
};
