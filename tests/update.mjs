// Installs an old build, serves a newer one as the latest release and waits for the app to update itself
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

// --== VARIABLES ==--
const [oldBuild, newPackage] = process.argv.slice(2, 4).map((p) => resolve(p));
const version = process.argv[4];
const WIN = process.platform === 'win32';
const PORT = 8123;
const DIR = WIN ? join(process.env.LOCALAPPDATA, 'Whaddabout-U') : join(homedir(), 'Applications');
const EXE = WIN ? join(DIR, 'whaddabout-u.exe') : join(DIR, 'Whaddabout-U.app/Contents/MacOS/whaddabout-u');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const powershell = (code) => run('powershell', '-NoProfile', '-Command', code);

// -= Installed Version =-
function installed() {
  if (!existsSync(EXE)) return '';
  if (WIN) return powershell(`(Get-Item '${EXE}').VersionInfo.ProductVersion`);
  return run('/usr/libexec/PlistBuddy', '-c', 'Print CFBundleShortVersionString', join(DIR, 'Whaddabout-U.app/Contents/Info.plist'));
}

// -= Running Process Id =-
function pid() {
  try {
    return WIN ? powershell(`(Get-Process whaddabout-u -ErrorAction SilentlyContinue | Where-Object Path -eq '${EXE}').Id`) : run('pgrep', '-x', 'whaddabout-u');
  } catch {
    return '';
  }
}

// -= Wait Until =-
async function until(what, check, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1000)) if (check()) return console.log(`ok: ${what}`);
  throw new Error(`timed out: ${what} (installed ${installed() || 'nothing'}, pid ${pid() || 'none'})`);
}

// --== FEED ==--
const bytes = readFileSync(newPackage);
let digest = '0'.repeat(64);
let downloads = 0;
const server = createServer((req, res) => {
  if (req.url === '/package') {
    downloads++;
    return res.end(bytes);
  }
  const asset = { name: basename(newPackage), digest: `sha256:${digest}`, browser_download_url: `http://127.0.0.1:${PORT}/package` };
  res.end(JSON.stringify({ tag_name: `v${version}`, assets: [asset] }));
}).listen(PORT, '127.0.0.1');

// -= Start App =-
const start = () => spawn(EXE, { env: { ...process.env, WHADDABOUT_FEED: `http://127.0.0.1:${PORT}/latest` }, stdio: 'ignore', detached: true }).unref();

// --== TEST ==--
if (WIN) run(oldBuild, '/S');
else {
  rmSync(join(DIR, 'Whaddabout-U.app'), { recursive: true, force: true });
  run('mkdir', '-p', DIR);
  run('ditto', oldBuild, join(DIR, 'Whaddabout-U.app'));
}
await until('old version installed', () => installed() === '0.0.1', 60);

start();
await until('download with a bad checksum', () => downloads === 1, 90);
await sleep(4000);
if (installed() !== '0.0.1' || !pid()) throw new Error('a bad checksum was not refused');
console.log('ok: bad checksum refused');
const before = pid();
if (WIN) run('taskkill', '/F', '/PID', before);
else run('kill', before);
await until('old version closed', () => !pid(), 20);

digest = createHash('sha256').update(bytes).digest('hex');
start();
await until(`updated to ${version}`, () => installed() === version, 120);
await until('new version running', () => pid(), 60);
await sleep(5000);
if (!/^\d+$/.test(pid())) throw new Error(`expected one running copy, found: ${pid() || 'none'}`);
console.log('ok: one copy running');
server.close();
