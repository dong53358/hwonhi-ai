import { connection } from "next/server";
import { listTraces } from "@/server/tracing/queries";

export async function GET() {
  await connection();
  return Response.json(await listTraces());
}
