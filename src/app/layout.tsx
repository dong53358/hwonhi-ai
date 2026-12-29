import type { Metadata } from "next";
import { Geist_Mono, IBM_Plex_Sans_KR } from "next/font/google";
import { Sidebar } from "@/features/app-menu/app-menu";
import { displayScript } from "@/features/app-menu/display-settings";
import "./globals.css";

const plexSansKr = IBM_Plex_Sans_KR({
  variable: "--font-plex-sans-kr",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const title = "훤히 - 답을 만드는 과정이 보이는 AI 챗봇";
const description = "질문을 판단하고, 웹을 검색하고, 답을 쓰는 과정을 단계별로 보여줘요.";

export const metadata: Metadata = {
  metadataBase: new URL("https://hwonhi.vercel.app"),
  title,
  description,
  // 어느 화면의 링크를 보내도 같은 미리보기가 나온다. 대화의 질문은 넣지 않는다.
  openGraph: { type: "website", locale: "ko_KR", siteName: "훤히", title, description },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      // displayScript가 넣은 속성은 서버가 그린 화면에 없다
      suppressHydrationWarning
      className={`${plexSansKr.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: displayScript }} />
      </head>
      <body className="flex min-h-dvh">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </body>
    </html>
  );
}
