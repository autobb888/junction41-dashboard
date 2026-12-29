// Test-only: the backend's repo, for the tests that hold a copy here against the original there. J41_SERVER_DIR names it, or it stands beside this repo.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const REPO = path.resolve(import.meta.dirname, '../..');

/** The first of them that has this file, or undefined. */
export const serverWith = (file) => [process.env.J41_SERVER_DIR, REPO.replace(/wt-dash-/, 'wt-j41-'), path.resolve(REPO, '../junction41')].find((dir) => dir && fs.existsSync(path.join(dir, file)));
