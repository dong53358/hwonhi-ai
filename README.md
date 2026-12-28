# 훤히

AI 챗봇이 답을 만드는 과정을 누구나 볼 수 있게 보여준다. 챗봇은 질문을 보고 웹을 검색할지, 바로 답할지, 되물을지 고른다. 계획은 [plan.md](plan.md)에 있다.

## 로컬 실행

Node.js 24와 Docker, 그리고 무료로 발급받을 수 있는 API 키 두 개가 필요하다. [Gemini](https://aistudio.google.com)는 답변에, [Tavily](https://tavily.com)는 웹 검색에 쓴다.

```bash
npm install
cp .env.example .env   # GEMINI_API_KEY와 TAVILY_API_KEY를 채운다
npm run db:up      # Postgres 실행
npm run db:setup   # 테이블 생성
npm run dev        # http://localhost:3000
```

대화와 실행 기록은 그 대화를 한 브라우저에서만 보인다. 모든 방문자의 기록을 보려면 `.env`의 `ADMIN_KEY`에 32자 이상의 키를 넣고 서버를 다시 켠 뒤, `/admin/unlock`에서 그 키를 입력한다. 키는 이렇게 만든다.

```bash
node -e "console.log(crypto.randomBytes(32).toString('hex'))"
```

DB를 끌 때는 `npm run db:down`을 실행한다. 데이터는 남는다.
테이블 정의(`src/server/db/schema.ts`)를 바꾸면 `npm run db:generate`로 마이그레이션을 만든 뒤 `npm run db:setup`을 실행한다.

개발 중 새 폴더에 만든 화면에 Tailwind 스타일이 빠져 보이면 `src/app/globals.css`를 다시 저장하거나 개발 서버를 재시작한다.

테스트는 `npm test`로 실행한다. 추적 저장 테스트가 실제 DB를 쓰므로 위의 `db:up`과 `db:setup`이 먼저 필요하다. 테스트가 만든 기록은 끝나면 지운다. 테스트는 가짜 AI와 가짜 검색을 쓰므로 키가 없어도 되고 무료 한도를 쓰지 않는다.

브라우저로 되묻기, 검색 실패, 질문 수정, 새로고침 뒤 대화 복원, 닉네임, 답변 중단, 방문자별 권한을 확인하는 테스트는 따로 실행한다. 전용 DB(`hwonhi_e2e`)를 매번 새로 만들고 3100번 포트를 쓰므로, 개발 서버를 켜 둔 채 실행해도 된다.

```bash
npx playwright install chromium   # 처음 한 번
npm run test:e2e
```

질문은 Gemini와 Tavily로 전송된다. Gemini 무료 한도로 쓴 내용은 Google이 제품 개선에 쓸 수 있으므로 개인정보를 넣지 않는다.
