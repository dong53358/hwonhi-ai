import type { NextRequest } from "next/server";
import { listTraces } from "@/server/tracing/queries";
import { getViewer } from "@/server/viewer";
import { parseFilter } from "@/shared/trace-filter";

export async function GET(request: NextRequest) {
  return Response.json(await listTraces(await getViewer(), parseFilter(Object.fromEntries(request.nextUrl.searchParams))));
}
