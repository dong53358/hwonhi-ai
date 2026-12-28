import { getTrace } from "@/server/tracing/queries";
import { getViewer } from "@/server/viewer";

export async function GET(_request: Request, { params }: RouteContext<"/api/traces/[id]">) {
  const trace = await getTrace(await getViewer(), (await params).id);
  return trace ? Response.json(trace) : Response.json({ error: "실행 기록을 찾을 수 없어요." }, { status: 404 });
}
