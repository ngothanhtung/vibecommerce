import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/**
 * FrontStoreApi posts here what changed in the store, `{ tags: ["products", "product:12"] }` (FrontStoreApi:StorefrontUrl),
 * and proves itself with the shared STOREFRONT_KEY. Pages that show it are rendered again on their next visit.
 */
export async function POST(request: Request) {
  const key = process.env.STOREFRONT_KEY;
  // Without a key anybody could empty the cache: only fine on a development machine.
  if (key ? !timingSafeEqual(sha256(key), sha256(request.headers.get("x-storefront-key") ?? "")) : process.env.NODE_ENV === "production") {
    return NextResponse.json({ title: "Wrong or missing X-Storefront-Key" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { tags?: unknown } | null;
  if (!Array.isArray(body?.tags)) {
    return NextResponse.json({ title: "tags is required" }, { status: 400 });
  }

  const tags = body.tags.filter((tag): tag is string => typeof tag === "string" && /^[a-z]+(:\d+)?$/.test(tag));
  // expire 0: whoever comes next sees the new price, not one more time the old one.
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return NextResponse.json({ revalidated: tags.length });
}
