import type { NextRequest } from "next/server";
import { listTraces } from "@/server/tracing/queries";
import { parseFilter } from "@/shared/trace-filter";

export async function GET(request: NextRequest) {
  return Response.json(await listTraces(parseFilter(Object.fromEntries(request.nextUrl.searchParams))));
}
