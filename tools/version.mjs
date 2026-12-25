import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

// --== VERSION ==--
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const patch = git('rev-list', '--count', `${git('log', '-1', '--format=%H', '--', 'VERSION')}..HEAD`);
const version = `${readFileSync('VERSION', 'utf8').trim()}.${patch}`;

// --== STAMP ==--
const file = 'src-tauri/tauri.conf.json';
writeFileSync(file, readFileSync(file, 'utf8').replace(/"version": "[^"]*"/, `"version": "${version}"`));
console.log(`VERSION=${version}`);
