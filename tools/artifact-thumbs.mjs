// Which cached thumbnails still show the map as it is? Every rendered thumbnail gets a stamp: a hash of the
// map script and of the sources that decide how maps look. Used by tools/artifact.mjs.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const STAMPS = 'stamps.json';
const LOOK_DIRS = ['src/modeler', 'src/assets', 'src/world', 'src/render'];

/** Hash of everything the picture of a map depends on. File times are no use: a checkout resets them. */
export function thumbStamp(repo, id) {
  const hash = createHash('sha256');
  const add = (path) => hash.update(`${path}\0`).update(readFileSync(join(repo, path))).update('\0');
  add(`maps/${id}.js`);
  for (const dir of LOOK_DIRS) {
    for (const name of readdirSync(join(repo, dir), { recursive: true }).map((n) => n.replace(/\\/g, '/')).sort()) {
      if (/\.m?js$/.test(name)) add(`${dir}/${name}`);
    }
  }
  return hash.digest('hex').slice(0, 16);
}

function readStamps(dir) {
  try { return JSON.parse(readFileSync(join(dir, STAMPS), 'utf8')) || {}; } catch { return {}; }
}

/** Remember that the thumbnail of a map was just rendered from the sources as they are (stamp taken before). */
export function markThumb(dir, id, stamp) {
  writeFileSync(join(dir, STAMPS), `${JSON.stringify({ ...readStamps(dir), [id]: stamp }, null, 2)}\n`);
}

/** The ids whose cached thumbnail was made from other sources (or nobody knows from which). */
export function staleThumbs(repo, dir, ids) {
  const stamps = readStamps(dir);
  return ids.filter((id) => existsSync(join(dir, `${id}.jpg`)) && stamps[id] !== thumbStamp(repo, id));
}
