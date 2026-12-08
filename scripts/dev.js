import { spawn } from 'node:child_process';
import { watch } from 'node:fs';

// Node's own --watch-path also reacts to Vite's cache writes in node_modules on Windows,
// which restarts the server in an endless loop, so only src/server is watched here.
const watchedDir = 'src/server';
const serverArgs = ['--env-file-if-exists=.env', 'src/server/index.js'];

let server;
let restartTimer;

function start() {
  server = spawn(process.execPath, serverArgs, { stdio: 'inherit' });
}

function restart(file) {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    console.log(`Change detected in ${file}. Restarting the server.`);
    if (server.exitCode !== null || server.signalCode !== null) return start();
    server.once('exit', start);
    server.kill();
  }, 150);
}

watch(watchedDir, { recursive: true }, (_event, file) => restart(file ?? watchedDir));
start();

function stop() {
  clearTimeout(restartTimer);
  server.removeAllListeners('exit');
  if (server.exitCode !== null || server.signalCode !== null) process.exit();
  server.once('exit', () => process.exit());
  server.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
