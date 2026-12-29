# 배포

Vercel Hobby와 Neon 무료를 쓰고, 둘 다 싱가포르에 둔다. Vercel 함수의 지역은 [vercel.json](../vercel.json)에 있다. Neon의 지역은 프로젝트를 만든 뒤 바꿀 수 없다.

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

## 배포용 DB의 표 바꾸기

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
