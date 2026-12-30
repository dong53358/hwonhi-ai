import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TopBar } from "@/features/app-menu/top-bar";
import { EMAIL } from "@/shared/contact";

export const metadata: Metadata = { title: "개인정보처리방침 | 훤히" };

/** 저장하는 값, 쿠키의 기간, 외부 서비스를 바꾸면 이 글도 함께 고친다 */
export default function PrivacyPage() {
  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-4 pb-12 break-keep">
        <h1 className="text-2xl font-semibold tracking-tight">개인정보처리방침</h1>
        <p className="mt-1 text-muted-foreground">
          훤히는 개인이 만들어 운영하는 포트폴리오 사이트예요. 가입이 없고 이름이나 연락처를 묻지 않아요. 질문에도 개인정보는 적지 마세요.
        </p>

        <Section title="저장하는 것">
          <List>
            <li>
              <b>대화와 실행 기록:</b> 질문, 답변, 질문한 시각, 답을 만든 과정이에요. 지난 대화와 실행 기록을 보여주는 데 써요.
            </li>
            <li>
              <b>닉네임:</b> 저절로 지어지거나 직접 정한 이름이에요. 누구의 대화인지 표시하는 데 써요.
            </li>
            <li>
              <b>방문자 번호:</b> 브라우저마다 무작위로 정하는 번호예요. 내 대화를 나에게만 보여주는 데 쓰고, 쿠키로 최대 400일 동안 둬요.
            </li>
            <li>
              <b>하루에 질문한 횟수:</b> 무료 사용량을 넘지 않게 세는 데 써요.
            </li>
          </List>
          <p>닉네임과 화면 설정은 브라우저에도 저장해요. 광고나 방문 분석을 위한 쿠키는 쓰지 않아요.</p>
          <p>대화는 본인과 운영자만 볼 수 있어요. 운영자는 문제를 찾아 고치기 위해 봐요.</p>
        </Section>

        <Section title="다른 회사로 보내는 것">
          <List>
            <li>
              <b>Google (Gemini):</b> 질문, 같은 대화의 최근 내용, 찾은 자료를 보내 답을 만들어요. 무료 버전이라 Google이 제품 개선에 쓸 수 있고, 사람이 읽을 수도 있어요.
            </li>
            <li>
              <b>Tavily:</b> 웹을 검색할 때 검색어를, 문서를 읽을 때 질문에 적은 주소를 보내요.
            </li>
            <li>
              <b>Open-Meteo:</b> 날씨를 물으면 그 지역의 좌표를 보내요. 지금 계신 위치는 알아내지 않아요.
            </li>
            <li>
              <b>Vercel, Neon:</b> 사이트와 데이터베이스를 맡겨 둔 곳이에요. 둘 다 싱가포르에 있는 서버를 써요. Vercel은 접속한 IP 주소를 처리하고, 이 사이트는 그 IP로 알아낸 나라를 질문을 받을 수 있는 지역인지 확인하는 데만 쓰고 저장하지 않아요.
            </li>
          </List>
          <p>음성 입력은 브라우저의 음성 인식을 써요. 이 사이트는 음성을 받지 않지만, Chrome처럼 음성을 그 회사의 서버로 보내는 브라우저도 있어요.</p>
        </Section>

        <Section title="보관하는 기간과 지우는 방법">
          <List>
            <li>대화는 직접 지울 때까지 보관해요. 왼쪽 메뉴의 지난 대화에서 지우면 실행 기록도 함께 지워져요.</li>
            <li>
              쿠키를 지웠거나 브라우저를 바꿔서 직접 지울 수 없으면 아래 이메일로 대화의 주소나 닉네임, 질문한 날짜를 알려 주세요. 확인하고 지워 드려요.
            </li>
            <li>질문한 횟수는 날짜, 방문자 번호와 함께 남고, 대화를 지워도 지워지지 않아요. 질문 내용은 들어 있지 않아요.</li>
            <li>다른 회사로 이미 보낸 내용은 이 사이트에서 지울 수 없어요.</li>
          </List>
        </Section>

        <Section title="문의">
          <p>
            내 정보를 보거나 고치거나 지우고 싶을 때, 또는 궁금한 점이 있을 때 운영자에게 보내 주세요.{" "}
            <a
              href={`mailto:${EMAIL}`}
              className="rounded-sm underline underline-offset-4 outline-none wrap-anywhere focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {EMAIL}
            </a>
          </p>
          <p>내용이 바뀌면 이 페이지를 고치고 날짜를 바꿔요.</p>
        </Section>

        <p className="mt-8 text-sm text-muted-foreground">2026년 12월 30일부터 적용</p>
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 space-y-3 leading-7">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 [&_b]:font-semibold">{children}</ul>;
}
