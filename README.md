# 훤히

AI 챗봇이 답을 만드는 과정을 보여주는 관리자 페이지. 계획은 [plan.md](plan.md)에 있다.

## 로컬 실행

Node.js 24와 Docker가 필요하다.

```bash
npm install
cp .env.example .env
npm run db:up      # Postgres 실행
npm run db:setup   # 테이블 생성
npm run dev        # http://localhost:3000
```

DB를 끌 때는 `npm run db:down`을 실행한다. 데이터는 남는다.
테이블 정의(`src/server/db/schema.ts`)를 바꾸면 `npm run db:generate`로 마이그레이션을 만든 뒤 `npm run db:setup`을 실행한다.

개발 중 새 폴더에 만든 화면에 Tailwind 스타일이 빠져 보이면 `src/app/globals.css`를 다시 저장하거나 개발 서버를 재시작한다.

테스트는 `npm test`로 실행한다. 추적 저장 테스트가 실제 DB를 쓰므로 위의 `db:up`과 `db:setup`이 먼저 필요하다. 테스트가 만든 기록은 끝나면 지운다.

브라우저로 환불 흐름, 질문 수정, 새로고침 뒤 대화 복원, 닉네임을 확인하는 테스트는 따로 실행한다. 전용 DB(`hwonhi_e2e`)를 매번 새로 만들고 3100번 포트를 쓰므로, 개발 서버를 켜 둔 채 실행해도 된다.

```bash
npx playwright install chromium   # 처음 한 번
npm run test:e2e
```

주문과 환불은 모두 가짜 데이터다. 타임라인을 보기 위해 도구에 일부러 지연을 넣었으며, `.env`의 `TOOL_DELAY_MS`를 0으로 바꾸면 꺼진다.
