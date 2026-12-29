import type { NextConfig } from "next";

const securityHeaders = [
  // 다른 사이트가 화면을 끼워 넣고 누르게 하거나, 폼과 기준 주소를 밖으로 돌리지 못하게 한다.
  // 스크립트는 제한하지 않는다. 그러려면 요청마다 다른 값이 필요해 미리 만들어 둔 화면을 쓸 수 없다.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // 음성 입력에 마이크를 쓴다
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  headers: () => [{ source: "/:path*", headers: securityHeaders }],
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
