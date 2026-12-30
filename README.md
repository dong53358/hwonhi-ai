# 훤히

**답을 만드는 과정이 보이는 AI 챗봇.** 질문을 받으면 웹을 검색할지, 바로 답할지, 되물을지 스스로 고르고, 그 과정을 단계별로 보여준다.

사이트: https://hwonhi.vercel.app

| 채팅 | 실행 기록 |
|---|---|
| ![질문에 답하면서 거친 단계와 출처를 보여주는 채팅 화면](docs/images/chat.png) | ![단계마다 걸린 시간과 주고받은 값을 보여주는 실행 기록 화면](docs/images/trace.png) |

## 할 수 있는 것

- **과정 보기:** 채팅에서는 지금 무엇을 하는지 쉬운 말로, 실행 기록에서는 단계마다 걸린 시간, 받은 값, 내보낸 값, 토큰 수까지 보여준다.
- **되묻기:** 조건이 빠진 질문에는 보기를 주고 되묻는다. 새로고침하거나 나중에 다시 열어도 멈춘 곳부터 이어진다.
- **도구 쓰기:** 웹 검색, 날씨 조회, 질문에 쓴 주소의 문서 읽기를 필요할 때 함께 쓰고, 답변에 근거의 번호를 붙인다.
- **중단하고 고치기:** 답변을 쓰는 중에 멈출 수 있고, 지난 질문을 고치면 그 시점으로 돌아가 다시 답한다.
- **음성 입력:** 말한 내용을 입력칸에 글자로 넣는다.

## 구조

### 질문 하나가 처리되는 길

```mermaid
flowchart TD
    start([질문]) --> agent["agent<br/>AI가 다음 할 일을 고른다"]
    agent -.->|조건이 빠졌으면| askUser["askUser<br/>되묻고 답을 기다린다"]
    agent -.->|확인이 필요하면| useTools["useTools<br/>검색, 날씨, 문서 읽기"]
    agent -.->|답할 수 있으면| finish([답변])
    askUser --> agent
    useTools --> agent
```

LangGraph로 만든 그래프이고 코드는 [graph.ts](src/server/agent/graph.ts)에 있다. 도구는 두 차례까지 쓰고, 되묻기는 한 번만 한다.

### 전체 구성

```mermaid
flowchart LR
    browser["브라우저"] -->|질문| server["Next.js 서버<br/>LangGraph"]
    server -->|단계와 답변을 나오는 대로| browser
    server <--> db[("Postgres<br/>대화, 실행 기록")]
    server --> gemini["Gemini<br/>판단과 답변"]
    server --> tavily["Tavily<br/>웹 검색, 문서 읽기"]
    server --> meteo["Open-Meteo<br/>날씨"]
```

그래프가 실행되는 동안 LangGraph의 콜백을 직접 만든 [수집기](src/server/tracing/collector.ts)가 받아, 화면에 바로 보내면서 DB에 저장한다. 저장에 실패해도 답변은 나간다.

## 기술과 고른 이유

| 역할 | 기술 | 이유 |
|---|---|---|
| 화면과 서버 | Next.js, TypeScript, Tailwind CSS | 화면과 API가 같은 타입을 쓴다 |
| AI 흐름 | LangGraph | 되묻고 멈춘 대화를 저장했다가 이어서 실행할 수 있다 |
| AI 모델 | Gemini 3.5 Flash Lite | 무료 한도 안에서 1~3초에 답했다 |
| DB | Postgres, Drizzle | 대화, 실행 기록, 여러 서버 사이의 잠금을 한곳에서 처리한다 |
| 테스트 | Vitest, Playwright | 가짜 AI로 되묻기부터 중단, 권한까지 확인한다 |
| 배포 | Vercel, Neon | 무료이고, 둘을 같은 지역에 두어 DB까지의 시간을 줄였다 |

버린 방법과 자세한 이유는 [plan.md](plan.md)에 있다.

## 로컬 실행

Node.js 24와 Docker, 그리고 무료로 발급받을 수 있는 API 키 두 개가 필요하다. [Gemini](https://aistudio.google.com)는 답변에, [Tavily](https://tavily.com)는 웹 검색과 문서 읽기에 쓴다.

```bash
npm install
cp .env.example .env   # GEMINI_API_KEY와 TAVILY_API_KEY를 채운다
npm run db:up          # Postgres 실행
npm run db:setup       # 테이블 생성
npm run dev            # http://localhost:3000
```

- DB를 끌 때는 `npm run db:down`을 실행한다. 데이터는 남는다.
- 테이블 정의(`src/server/db/schema.ts`)를 바꾸면 `npm run db:generate`로 마이그레이션을 만든 뒤 `npm run db:setup`을 실행한다.
- 새 폴더에 만든 화면에 Tailwind 스타일이 빠져 보이면 `src/app/globals.css`를 다시 저장하거나 개발 서버를 재시작한다.

질문은 한 명이 하루 5번, 사이트 전체에서 하루 30번까지 할 수 있고 한국 시간 자정에 다시 시작한다. 개발 서버에서는 제한하지 않는다. 배포한 사이트는 Gemini 약관 때문에 유럽경제지역·영국·스위스에서 질문을 받지 않는다.

대화와 실행 기록은 그 대화를 한 브라우저에서만 보인다. 모든 방문자의 기록을 보려면 `.env`의 `ADMIN_KEY`에 키를 넣고 서버를 다시 켠 뒤 `/admin/unlock`에서 입력한다. 키를 정하는 방법은 [.env.example](.env.example)에 있다.

## 테스트

```bash
npm test                         # 단위 테스트. db:up과 db:setup이 먼저 필요하다
npx playwright install chromium  # 처음 한 번
npm run test:e2e                 # 브라우저 테스트
```

둘 다 가짜 AI와 가짜 검색을 써서 키가 필요 없고 무료 한도를 쓰지 않는다. 브라우저 테스트는 전용 DB(`hwonhi_e2e`)를 매번 새로 만들고 3100, 3101, 3102번 포트를 쓰므로, 개발 서버를 켜 둔 채 실행해도 된다.

## 배포

Vercel과 Neon에 배포하는 방법은 [docs/deploy.md](docs/deploy.md)에 있다.

## 개인정보

- 질문은 Gemini와 Tavily로 전송된다. Gemini 무료 한도로 쓴 내용은 Google이 제품 개선에 쓸 수 있으므로 개인정보를 넣지 않는다.
- 음성 입력은 브라우저에 있는 음성 인식을 쓴다. 이 서버는 음성을 받지 않지만, 브라우저에 따라 음성이 그 회사의 서버로 전송된다. Chrome은 Google로 보낸다.
