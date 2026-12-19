# kartmandoo

동아리 자유 모금 사이트. 후원자가 이름과 금액을 입력하고 토스뱅크 계좌로 송금한 뒤 **송금 완료**를 누르면, 실제로 그 돈이 들어왔는지 확인하고 다음 화면으로 넘어간다.

## 동작 방식

```
[후원자] 이름, 금액 입력 → 계좌 안내 → 송금 → "송금 완료" 클릭 → 3초마다 확인 → 확인되면 완료 화면

[토스뱅크] 입금 → 안드로이드 태블릿에 토스 입금 알림
[태블릿]  MacroDroid가 알림을 감지 → /ingest 로 알림 문구 전송
[서버]    문구에서 입금자명, 금액 추출 → 대기 중인 신청과 자동 연결
```

토스뱅크는 개인이 쓸 수 있는 입금 조회 API가 없어서, 태블릿에 오는 입금 알림을 입금 기록으로 쓴다.

### 자동 연결 규칙 (`supabase/functions/_shared/match.ts`)

- 금액이 정확히 같아야 한다.
- 입금이 신청 2분 전부터 신청 24시간 후 사이에 들어와야 한다.
- 알림의 입금자명이 신청한 이름과 맞아야 한다. 띄어쓰기, `홍*동` 같은 가림 표시, `홍길동(토스)` 같은 꼬리표, 잘린 이름(3글자 이상 앞부분 일치)은 허용한다.
- 같은 이름과 금액의 신청이 여럿이면 가장 최근 신청에 연결한다.
- 알림에서 이름을 읽지 못했으면, 같은 금액의 대기 신청이 딱 하나일 때만 연결한다.
- 이 규칙에 안 맞는 입금은 관리자 화면의 **연결 안 된 입금**에 남고, 관리자가 직접 연결한다.

## 폴더 구성

| 경로 | 내용 |
|---|---|
| `docs/` | 정적 웹페이지. `index.html` 후원자 화면, `admin.html` 관리자 화면, `config.js` 설정 |
| `supabase/migrations/` | DB 테이블과 함수 |
| `supabase/functions/donation` | 후원자용 API (신청 생성, 입금 확인) |
| `supabase/functions/ingest` | 태블릿이 알림을 보내는 API |
| `supabase/functions/admin` | 관리자용 API |
| `supabase/functions/_shared` | 알림 파싱(`parse.ts`), 연결 규칙(`match.ts`) |
| `tests/` | 파싱, 연결 규칙 테스트 (`npm test`) |

## 배포

### 1. Supabase

1. [supabase.com](https://supabase.com)에서 무료 프로젝트를 만든다. 프로젝트 설정에서 Project ref(주소의 `xxxx.supabase.co` 앞부분)를 확인한다.
2. 이 저장소 폴더에서:

```bash
npx supabase login
npx supabase link --project-ref <프로젝트 ref>
npx supabase db push                     # 테이블 생성

# 토큰 두 개를 무작위로 만든다. 출력된 값은 따로 적어 둔다.
openssl rand -hex 24   # → INGEST_TOKEN (태블릿용)
openssl rand -hex 24   # → ADMIN_TOKEN  (관리자 화면용)

npx supabase secrets set INGEST_TOKEN=<값1> ADMIN_TOKEN=<값2>
npx supabase functions deploy donation ingest admin --no-verify-jwt
```

선택 설정: `npx supabase secrets set MIN_AMOUNT=1000 MAX_AMOUNT=1000000` (기본값이 이 값이다).

### 2. 웹페이지

1. `docs/config.js`에서 `functionsUrl`을 `https://<프로젝트 ref>.supabase.co/functions/v1`로 바꾸고, 계좌번호, 예금주, 제목, 설명을 채운다. 금액 범위는 서버 설정과 같게 둔다.
2. GitHub 저장소 Settings → Pages → Source를 `Deploy from a branch`, 브랜치 `main`, 폴더 `/docs`로 정한다.
   - 비공개 저장소에서 Pages를 쓰려면 GitHub Pro가 필요하다(학생은 GitHub Student Developer Pack으로 무료로 받을 수 있다). 아니면 `docs` 폴더를 Netlify나 Cloudflare Pages에 올려도 된다.
3. 후원자 주소: `https://<아이디>.github.io/kartmandoo/`, 관리자 주소: 같은 주소 뒤에 `admin.html`.

### 3. 안드로이드 태블릿

1. 태블릿에 토스 앱을 설치하고 모금 계좌가 있는 계정으로 로그인한다.
   - **확인 필요:** 토스가 휴대폰과 태블릿 동시 로그인을 허용하는지 아직 확인하지 않았다. 휴대폰이 로그아웃되면 태블릿을 모금 전용으로 쓴다.
2. 토스 앱에서 입금 알림을 켜고, 안드로이드 설정에서 잠금화면 알림 내용 숨김을 끈다.
3. MacroDroid를 설치하고 매크로를 하나 만든다.
   - **트리거:** 알림 수신 → 앱: 토스
   - **동작:** HTTP 요청
     - 방법: `POST`
     - URL: `https://<프로젝트 ref>.supabase.co/functions/v1/ingest`
     - 헤더: `x-ingest-token: <INGEST_TOKEN>` (헤더를 넣기 어려우면 URL 끝에 `?token=<INGEST_TOKEN>`)
     - 본문 형식: `text/plain`
     - 본문: 매직 텍스트로 알림 제목, 줄바꿈, 알림 텍스트를 넣는다.
4. MacroDroid에 알림 접근 권한을 주고, 배터리 최적화 대상에서 뺀다(빼지 않으면 백그라운드에서 꺼져 알림을 놓친다).
5. 태블릿은 충전기에 꽂고 Wi-Fi에 연결해 둔다. 화면 잠금은 반드시 건다.

본문은 JSON(`{"title": ..., "text": ...}`)이나 폼 형식(`title=...&text=...`)으로 보내도 된다. 알림 문구에 따옴표나 줄바꿈이 섞이면 JSON이 깨지기 쉬워서 `text/plain`을 권한다.

### 4. 첫 입금으로 확인하기

**토스뱅크 입금 알림의 실제 문구는 아직 확인하지 못했다.** 파서(`parse.ts`)는 흔한 형식을 넓게 잡아 두었을 뿐이다. 배포 후 반드시:

1. 사이트에서 1,000원 신청을 만들고 직접 송금해 본다.
2. 관리자 화면에서 그 입금이 연결됐는지 본다.
3. **해석하지 못한 알림**에 입금 알림이 떠 있거나 입금자명이 `(못 읽음)`으로 나오면, 그 문구를 `tests/parse.test.ts`에 예시로 추가하고 `parse.ts`의 패턴을 고친다. 관리자 화면의 **알림 문구 테스트**로 미리 확인할 수 있다.

## 운영할 때

- 태블릿이 꺼져 있던 동안의 입금은 자동으로 확인되지 않는다. 후원자 화면은 2분간 확인하다가 "아직 확인되지 않았어요"를 보여 준다. 관리자가 토스뱅크 거래내역을 보고 **입금 직접 추가**나 **연결 안 된 입금**에서 처리하면, 후원자가 **다시 확인**을 눌렀을 때 완료로 넘어간다.
- 잘못 연결했으면 신청 목록의 **연결 해제**로 되돌린다.
- 후원자는 자기 신청 번호(브라우저에 저장된 값)로만 상태를 조회한다. 다른 사람의 이름이나 금액은 공개 API로 볼 수 없다. DB 테이블은 RLS로 막혀 있어서 Edge Function을 거쳐야만 읽고 쓸 수 있다.
- `ADMIN_TOKEN`, `INGEST_TOKEN`은 저장소에 커밋하지 않는다. 유출되면 `npx supabase secrets set`으로 바꾸고 MacroDroid 설정도 고친다.

## 개발

```bash
npm test   # Node 22 이상. 파싱, 연결 규칙 단위 테스트
```

로컬 전체 실행(Docker 필요):

```bash
npx supabase start
printf 'INGEST_TOKEN=local-ingest-token-0000\nADMIN_TOKEN=local-admin-token-00000\n' > .env
npx supabase functions serve --env-file .env
cd docs && python3 -m http.server 8080   # config.js의 functionsUrl을 http://127.0.0.1:54321/functions/v1 로
```

알림 전송 흉내:

```bash
curl -X POST http://127.0.0.1:54321/functions/v1/ingest \
  -H 'x-ingest-token: local-ingest-token-0000' -H 'content-type: text/plain' \
  --data-binary $'입금 10,000원\n홍길동님이 보냈어요'
```
