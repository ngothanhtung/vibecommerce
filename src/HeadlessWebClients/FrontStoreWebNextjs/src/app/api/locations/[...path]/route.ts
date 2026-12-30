import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api-error";
import { sharedGet } from "@/lib/shared-data";

/** Only the public location lists of the Store API (used by the address forms in the browser). */
const ALLOWED = [/^countries$/, /^countries\/[A-Za-z]{2,3}\/states-provinces$/, /^states-provinces\/\d+\/districts$/];

export async function GET(_request: Request, { params }: RouteContext<"/api/locations/[...path]">) {
  const path = (await params).path.join("/");
  if (!ALLOWED.some((re) => re.test(path))) {
    return NextResponse.json({ title: "Not found" }, { status: 404 });
  }
  try {
    return NextResponse.json(await sharedGet(`/${path}`), { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (e) {
    if (e instanceof ApiError) return NextResponse.json(e.problem, { status: e.status });
    throw e;
  }
}
