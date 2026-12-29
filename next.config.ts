import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 첫 화면은 채팅이다. 나중에 첫 화면을 따로 만들 수 있게 브라우저가 기억하지 않는 이동으로 둔다
  redirects: () => [{ source: "/", destination: "/chat", permanent: false }],
  // 왼쪽 메뉴 아래의 닉네임을 가리지 않게 한다
  devIndicators: { position: "bottom-right" },
  // 번들에 넣으면 LangChain이 선택적으로 쓰는 ws 패키지를 찾다가 빌드가 실패한다
  serverExternalPackages: [
    "@langchain/core",
    "@langchain/langgraph",
    "@langchain/langgraph-checkpoint-postgres",
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
