import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  // langgraph 스키마는 LangGraph 패키지가 관리하므로 건드리지 않는다
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL! },
});
