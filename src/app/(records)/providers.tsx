"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

let browserQueryClient: QueryClient | undefined;

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // 서버가 넘겨준 첫 데이터를 바로 다시 받지 않게 한다. 계속 조회하므로 재시도는 한 번이면 된다.
      queries: { staleTime: 1000, retry: 1 },
    },
  });
}

function getQueryClient() {
  // 서버에서는 요청끼리 데이터가 섞이지 않게 매번 새로 만든다
  if (typeof window === "undefined") return createQueryClient();
  return (browserQueryClient ??= createQueryClient());
}

export function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={getQueryClient()}>{children}</QueryClientProvider>;
}
