import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const isWin = process.platform === 'win32';

function launch(name, relativeDir) {
  const cwd = fileURLToPath(new URL(relativeDir, import.meta.url));
  const child = isWin
    ? spawn('cmd.exe', ['/c', 'npm', 'run', 'dev'], { cwd, stdio: 'inherit' })
    : spawn('npm', ['run', 'dev'], { cwd, stdio: 'inherit' });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });

  return child;
}

const serverProc = launch('server', '../server');
const clientProc = launch('client', '../client');

function shutdown() {
  serverProc.kill();
  clientProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
