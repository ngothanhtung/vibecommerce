import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { IMAGE_WIDTHS } from "#shared/utils/images";

/**
 * Images of the store (FrontStoreApi serves them at /user-content), made as small as the browser needs: /_img/640/shirt.jpg.
 * AVIF is the smallest, browsers without it get WebP. An uploaded image never changes (a new one gets a new name), so the
 * copies stay on disk; server/plugins/image-cache.ts throws old ones away.
 */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_AGE_SECONDS = 31 * 24 * 60 * 60;

type Copy = { data: Buffer; type: string };
const running = new Map<string, Promise<Copy>>();

async function resize(path: string, width: number, format: "avif" | "webp", file: string): Promise<Copy> {
  const type = `image/${format}`;
  try {
    return { data: await readFile(file), type };
  } catch {
    // Not made yet.
  }
  const res = await fetch(`${STORE_API_URL}/user-content/${path}`, { signal: AbortSignal.timeout(15_000), redirect: "error" });
  if (!res.ok) throw createError({ statusCode: res.status === 404 ? 404 : 502, message: "Image not available" });
  const original = res.headers.get("content-type")?.split(";")[0] ?? "";
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(original) || Number(res.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) {
    throw createError({ statusCode: 415, message: "Not an image" });
  }
  const source = Buffer.from(await res.arrayBuffer());
  // Animations stay as they are.
  if (original === "image/gif") return { data: source, type: original };

  const image = sharp(source).rotate().resize({ width, withoutEnlargement: true });
  const data = await (format === "avif" ? image.avif({ quality: 55, effort: 3 }) : image.webp({ quality: 75 })).toBuffer();
  try {
    await mkdir(IMAGE_CACHE_DIR, { recursive: true });
    const unfinished = `${file}.${randomUUID()}.tmp`;
    await writeFile(unfinished, data);
    await rename(unfinished, file);
  } catch (e) {
    console.warn(`The resized images cannot be kept in ${IMAGE_CACHE_DIR}:`, e instanceof Error ? e.message : e);
  }
  return { data, type };
}

export default defineEventHandler(async (event) => {
  const width = Number(getRouterParam(event, "width"));
  const path = getRouterParam(event, "path") ?? "";
  if (!IMAGE_WIDTHS.includes(width) || !path || /(^|\/)(\.|%2e){1,2}(\/|$)|[?#\\]/i.test(path)) throw createError({ statusCode: 404, message: "Not found" });

  const format = /image\/avif/.test(getRequestHeader(event, "accept") ?? "") ? "avif" : "webp";
  const key = createHash("sha256").update(`${path} ${width}`).digest("hex");
  const file = join(IMAGE_CACHE_DIR, `${key}.${format}`);
  let copy = running.get(file);
  if (!copy) {
    copy = resize(path, width, format, file).finally(() => running.delete(file));
    running.set(file, copy);
  }
  const { data, type } = await copy;
  setResponseHeaders(event, { "Content-Type": type, "Cache-Control": `public, max-age=${MAX_AGE_SECONDS}`, Vary: "Accept" });
  return data;
});
