/** Widths the resized copies come in (server/routes/_img). */
export const IMAGE_WIDTHS = [64, 128, 256, 384, 640, 828, 1080, 1440, 1920];

/** Address of a resized copy of an image of the store, or the image itself when it is stored elsewhere (S3, another site). */
export function imageUrl(src: string, width: number, media: string): string {
  return src.startsWith(media) ? `/_img/${width}/${src.slice(media.length)}` : src;
}

/** The copies a browser may choose from for a box of `sizes` ("64px", "(min-width: 1024px) 25vw, 50vw"). */
export function imageSrcset(src: string, sizes: string, media: string): string | undefined {
  if (!src.startsWith(media)) return undefined;
  const pixels = /^(\d+)px$/.exec(sizes)?.[1];
  const views = [...sizes.matchAll(/(\d+)vw/g)].map((m) => Number(m[1]));
  // A box of fixed size: up to three times it, for sharp screens. Else nothing smaller than the box on the smallest phone.
  const widths = pixels
    ? IMAGE_WIDTHS.filter((w, i) => w >= Number(pixels) && (i === 0 || IMAGE_WIDTHS[i - 1]! < Number(pixels) * 3))
    : IMAGE_WIDTHS.filter((w) => w >= (320 * Math.min(100, ...views)) / 100);
  return widths.map((w) => `${imageUrl(src, w, media)} ${w}w`).join(", ");
}
