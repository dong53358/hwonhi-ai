import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getPool } from "@/server/db/client";

/** 테이블은 npm run db:setup이 만든다. 스키마 이름은 scripts/setup-checkpointer.mjs와 같아야 한다. */
export function createCheckpointer() {
  return new PostgresSaver(getPool(), undefined, { schema: "langgraph" });
}
