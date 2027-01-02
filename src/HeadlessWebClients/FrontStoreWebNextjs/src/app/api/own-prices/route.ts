import { NextResponse, type NextRequest } from "next/server";
import { storeApi } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import type { OwnPrice } from "@/lib/types";

/** The signed-in shopper's own prices of the products on a page (lib/own-prices.ts). */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const prices = await storeApi<OwnPrice[]>(`/me/prices?products=${encodeURIComponent(query.get("products") ?? "")}`, {
      // Addresses under /api have no language of their own (src/proxy.ts).
      locale: { culture: query.get("culture") ?? "", currency: query.get("currency") },
    });
    return NextResponse.json(prices, { headers });
  } catch (e) {
    if (e instanceof ApiError) return NextResponse.json(e.problem, { status: e.status, headers });
    throw e;
  }
}
