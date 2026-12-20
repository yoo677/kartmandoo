# kartmandoo

기계공학 동아리 LTE-SM의 전기카트 **카트만두** 후원 사이트. 후원자가 이름과 금액을 적고 토스 계좌로 송금한 뒤 **송금 완료**를 누르면, 실제로 그 돈이 들어왔는지 확인하고 순위표와 모금액에 반영한다.

## 동작 방식

```
[후원자] 이름, 금액 입력 → 계좌 안내 → 송금 → 송금 완료 클릭 → 3초마다 확인 → 확인되면 완료 화면
[모두]   목표 게이지, 순위표, 응원 게시판을 8초마다 새로 불러온다

[토스]   입금 → 안드로이드 태블릿에 토스머니 입금 알림
[태블릿] MacroDroid가 알림을 감지 → /ingest 로 알림 문구 전송
[서버]   문구에서 금액 추출 → 송금 완료를 누른 신청과 자동 연결
```

모금 계좌는 토스 앱의 토스머니 충전용 계좌다. 개인이 쓸 수 있는 입금 조회 API가 없어서, 태블릿에 오는 입금 알림을 입금 기록으로 쓴다.

알림 문구는 `토스머니 입금` / `100원이 입금됐어요` 형식이고 **보낸 사람 이름이 없다**(2026-12-20 확인). 그래서 금액과 시간만으로 맞춘다. 보낸 사람 이름은 토스 앱 거래내역에서만 볼 수 있다.

### 자동 연결 규칙 (`supabase/functions/_shared/match.ts`)

알림으로 들어온 입금(이름 없음):

- 금액이 정확히 같아야 한다.
- **송금 완료를 누른 신청만** 후보가 된다. 신청만 하고 떠난 사람의 신청에는 연결하지 않는다.
- 입금 시각이 신청 2분 전부터, 후원자 화면이 마지막으로 확인을 요청한 뒤 10분 사이여야 한다.
- 후보가 하나면 연결한다.
- 후보가 둘 이상이면, 같은 금액의 입금 건수가 후보 수 이상일 때만 순서대로 짝짓는다. 두 사람이 5,000원을 보냈고 입금도 두 건이면 둘 다 확인된다. 입금이 한 건뿐이면 누구 것인지 알 수 없으므로 연결하지 않는다.

관리자가 이름을 적어 직접 넣은 입금:

- 금액이 같고, 신청 2분 전부터 24시간 후 사이이고, 이름이 맞아야 한다. 띄어쓰기, `홍*동` 같은 가림 표시, `홍길동(토스)` 같은 꼬리표, 잘린 이름(3글자 이상 앞부분 일치)은 허용한다.
- 같은 이름과 금액의 신청이 여럿이면 가장 최근 신청에 연결한다.

어느 쪽에도 안 맞는 입금은 관리자 화면의 **연결 안 된 입금**에 남는다.

**전제:** 모금 기간에는 이 계좌를 모금 말고 다른 용도로 쓰지 않는다. 이름이 없어서 서버는 용돈 충전과 후원을 구분하지 못한다.

## 폴더 구성

| 경로 | 내용 |
|---|---|
| `docs/` | 정적 웹페이지. `index.html`과 `app.js` 후원 사이트, `admin.html` 관리자 화면, `config.js` 설정 |
| `supabase/migrations/` | DB 테이블과 함수 |
| `supabase/functions/donation` | 공개 API (신청 생성, 입금 확인, 순위표와 응원 글 조회, 응원 글 쓰기) |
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

1. `docs/config.js`에서 `functionsUrl`을 `https://<프로젝트 ref>.supabase.co/functions/v1`로 바꾸고 `accountNumber`를 채운다. 순위별 보상(`rankRewards`)도 여기서 채운다. 금액 범위는 서버 설정과 같게 둔다.
   - `functionsUrl`을 자리표시자 그대로 두면 **미리보기 모드**로 열린다. 서버 없이 화면 흐름만 볼 수 있고 데이터는 저장되지 않는다.
   - `accountNumber`가 비어 있으면 계좌번호 곧 공개로 표시되고 신청을 받지 않는다.
   - `accountHolder`는 송금 화면에 실제로 뜨는 이름(토스유현준)과 같게 둔다.
   - 제목, 소개 문구, 후원 방법 문구는 `docs/index.html`에서 직접 고친다.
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

알림 문구는 확인했지만 태블릿에서 서버까지 전달되는지는 실제로 해 봐야 안다. 배포 후 반드시:

1. 사이트에서 1,000원 신청을 만들고 직접 송금한 뒤 송금 완료를 누른다.
2. 완료 화면으로 넘어가고 순위표에 올라오는지 본다.
3. 안 넘어가면 관리자 화면을 본다.
   - **연결 안 된 입금**에 그 입금이 있으면 전달은 된 것이고 연결 규칙 문제다.
   - **해석하지 못한 알림**에 있으면 문구가 달라진 것이다. 그 문구를 `tests/parse.test.ts`에 추가하고 `parse.ts`를 고친다.
   - 어디에도 없으면 MacroDroid가 알림을 보내지 못한 것이다.

## 운영할 때

- **같은 금액이 겹칠 때.** 두 사람이 같은 금액을 신청하고 한 사람만 보낸 상태에서는 누구 돈인지 알 수 없다. 둘 다 대기로 남는다. 관리자가 토스 앱 거래내역에서 이름을 보고 **연결 안 된 입금**에서 맞는 신청에 연결한다.
- **사이트에서 신청하지 않고 계좌로 바로 보낸 돈.** 연결 안 된 입금에 남는다. **새 후원으로 등록**을 눌러 거래내역의 이름을 적으면 순위표에 올라간다. 이름 뒤에 `*`를 붙이면 익명으로 올라간다.
- **태블릿이 꺼져 있던 동안의 입금.** 후원자 화면은 2분간 확인하다가 아직 확인되지 않았다고 보여 준다. 관리자가 **입금 직접 추가**로 넣으면, 후원자가 **다시 확인**을 눌렀을 때 완료로 넘어간다.
- **잘못 연결된 경우.** 신청 목록의 **연결 해제**로 되돌린다. 송금 완료를 누른 사람이 실제로는 안 보냈는데 다른 사람 돈이 그 사람에게 붙는 경우가 생길 수 있다. 모금액 합계는 맞지만 이름이 틀리므로, 거래내역과 순위표를 가끔 대조한다.
- **응원 게시판.** 관리자 화면에서 글을 지울 수 있다. 같은 IP에서 1분에 5개, 전체 1분에 30개까지만 받는다.
- **익명 후원.** 이름은 DB에 저장되지만 공개 API는 익명 후원의 이름을 돌려주지 않는다. 관리자 화면에서만 보인다.
- 공개 API는 입금이 확인된 후원의 이름과 금액, 응원 글만 돌려준다. 대기 중인 신청은 신청 번호(브라우저에 저장된 값)를 아는 사람만 상태를 조회한다. DB 테이블은 RLS로 막혀 있어서 Edge Function을 거쳐야만 읽고 쓸 수 있다.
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
cd docs && python3 -m http.server 8080   # config.js의 functionsUrl을 http://127.0.0.1:54321/functions/v1 로, accountNumber는 아무 값으로
```

알림 전송 흉내:

```bash
curl -X POST http://127.0.0.1:54321/functions/v1/ingest \
  -H 'x-ingest-token: local-ingest-token-0000' -H 'content-type: text/plain' \
  --data-binary $'토스머니 입금\n10,000원이 입금됐어요'
```
