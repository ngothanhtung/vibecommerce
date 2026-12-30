import { readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = 31 * DAY_MS;

/** Throws away resized images made more than a month ago; the ones still shown are made again. */
async function clean() {
  const names = await readdir(IMAGE_CACHE_DIR).catch(() => []);
  for (const name of names) {
    if (!/^[0-9a-f]{64}\.(avif|webp)(\.[\w-]+\.tmp)?$/.test(name)) continue;
    const file = join(IMAGE_CACHE_DIR, name);
    const made = await stat(file).catch(() => null);
    if (made && Date.now() - made.mtimeMs > KEEP_MS) await unlink(file).catch(() => {});
  }
}

export default defineNitroPlugin(() => {
  void clean();
  setInterval(() => void clean(), DAY_MS).unref();
});
