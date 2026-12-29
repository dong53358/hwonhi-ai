# 훤히

AI 챗봇이 답을 만드는 과정을 누구나 볼 수 있게 보여준다. 챗봇은 질문을 보고 웹을 검색할지, 바로 답할지, 되물을지 고른다.

사이트: https://hwonhi.vercel.app

계획과 이렇게 만든 이유는 [plan.md](plan.md)에 있다.

## 로컬 실행

Node.js 24와 Docker, 그리고 무료로 발급받을 수 있는 API 키 두 개가 필요하다. [Gemini](https://aistudio.google.com)는 답변에, [Tavily](https://tavily.com)는 웹 검색과 문서 읽기에 쓴다.

```bash
npm install
cp .env.example .env   # GEMINI_API_KEY와 TAVILY_API_KEY를 채운다
npm run db:up      # Postgres 실행
npm run db:setup   # 테이블 생성
npm run dev        # http://localhost:3000
```

대화와 실행 기록은 그 대화를 한 브라우저에서만 보인다. 모든 방문자의 기록을 보려면 `.env`의 `ADMIN_KEY`에 12자 이상의 키를 넣고 서버를 다시 켠 뒤, `/admin/unlock`에서 그 키를 입력한다.

틀린 횟수를 제한하지 않으므로 추측하기 어려운 키를 쓴다. 서로 관련 없는 단어 서너 개에 숫자와 특수문자를 섞고, 사이트 이름, 본인 이름, 연도, 다른 곳에서 쓰는 비밀번호는 피한다. 특수문자는 `!`, `@`, `-`, `_`, `*`만 쓴다. `.env`에서 `#`과 `$`는 그 뒤가 잘리거나 다른 값으로 바뀐다.

질문은 한 명이 하루 5번, 사이트 전체에서 하루 30번까지 할 수 있고 한국 시간 자정에 다시 시작한다. 개발 서버(`npm run dev`)에서는 제한하지 않는다.

DB를 끌 때는 `npm run db:down`을 실행한다. 데이터는 남는다.
테이블 정의(`src/server/db/schema.ts`)를 바꾸면 `npm run db:generate`로 마이그레이션을 만든 뒤 `npm run db:setup`을 실행한다.

개발 중 새 폴더에 만든 화면에 Tailwind 스타일이 빠져 보이면 `src/app/globals.css`를 다시 저장하거나 개발 서버를 재시작한다.

테스트는 `npm test`로 실행한다. 추적 저장 테스트가 실제 DB를 쓰므로 위의 `db:up`과 `db:setup`이 먼저 필요하다. 테스트가 만든 기록은 끝나면 지운다. 테스트는 가짜 AI와 가짜 검색을 쓰므로 키가 없어도 되고 무료 한도를 쓰지 않는다.

브라우저로 되묻기, 검색 실패, 질문 수정, 새로고침 뒤 대화 복원, 닉네임, 답변 중단, 방문자별 권한을 확인하는 테스트는 따로 실행한다. 전용 DB(`hwonhi_e2e`)를 매번 새로 만들고 3100, 3101, 3102번 포트를 쓰므로, 개발 서버를 켜 둔 채 실행해도 된다.

```bash
npx playwright install chromium   # 처음 한 번
npm run test:e2e
```

## 배포

Vercel Hobby와 Neon 무료를 쓰고, 둘 다 싱가포르에 둔다. Vercel 함수의 지역은 `vercel.json`에 있다. Neon의 지역은 프로젝트를 만든 뒤 바꿀 수 없다.

1. Neon에서 싱가포르(`aws-ap-southeast-1`)에 프로젝트를 만든다.
2. 아래 "배포용 DB의 표 바꾸기"의 명령으로 표를 만든다.
3. Vercel에서 GitHub 저장소를 연결하고 환경 변수 4개를 넣는다.
4. 그 뒤로는 `main`에 push할 때마다 배포된다. Vercel은 테스트를 돌리지 않으므로 push하기 전에 `npm test`와 `npm run test:e2e`를 실행한다.

| 환경 변수 | 값 |
|---|---|
| `DATABASE_URL` | Neon의 풀링 주소. 호스트 이름에 `-pooler`가 있다 |
| `GEMINI_API_KEY` | 답변에 쓰는 Gemini 키 |
| `TAVILY_API_KEY` | 웹 검색과 문서 읽기에 쓰는 Tavily 키 |
| `ADMIN_KEY` | 모든 방문자의 기록을 볼 때 쓰는 키. 로컬과 다른 값을 쓴다 |

로컬 `.env`의 `DATABASE_URL`은 늘 로컬 DB를 가리켜야 한다. 배포용 주소를 넣으면 테스트가 배포용 DB에 기록을 쓴다. `.env`를 바꿀 수 있는 `neon init`과 `vercel env pull`은 쓰지 않는다.

### 배포용 DB의 표 바꾸기

새 코드가 없는 표를 찾지 않도록 push하기 전에 실행한다. 풀링 주소가 아니라 `-pooler`가 없는 주소를 쓴다. 이렇게 넘긴 주소는 `.env`보다 우선한다.

```bash
DATABASE_URL='풀링이 아닌 주소' npm run db:setup
```

PowerShell에서는 이렇게 실행하고, 끝나면 주소를 지운다.

```powershell
$env:DATABASE_URL = '풀링이 아닌 주소'
npm run db:setup
Remove-Item Env:DATABASE_URL
```

## 개인정보

질문은 Gemini와 Tavily로 전송된다. Gemini 무료 한도로 쓴 내용은 Google이 제품 개선에 쓸 수 있으므로 개인정보를 넣지 않는다.
