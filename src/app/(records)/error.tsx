"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function RecordsError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert">
      <h1 className="text-2xl font-semibold tracking-tight">실행 기록을 불러오지 못했어요</h1>
      <p className="mt-2 text-muted-foreground">
        데이터베이스가 켜져 있는지 확인해 주세요. 꺼져 있다면 터미널에서{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.875em]">npm run db:up</code>을 실행하세요.
      </p>
      <Button className="mt-5 h-11 px-5 text-base" onClick={() => retry()}>
        다시 시도
      </Button>
    </div>
  );
}
