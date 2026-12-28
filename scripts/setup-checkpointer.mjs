import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

const checkpointer = PostgresSaver.fromConnString(process.env.DATABASE_URL, { schema: "langgraph" });
await checkpointer.setup();
await checkpointer.end();
console.log("체크포인트 테이블 준비 완료");
