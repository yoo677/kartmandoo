# kartmandoo 프로젝트 컨텍스트 문서

> 이 문서는 다른 AI나 새 협업자가 이 프로젝트를 이어받을 때 처음 읽는 문서다. 무엇을 만드는지, 왜 이런 구조를 골랐는지, 어디까지 진행됐고 무엇이 남았는지를 모두 담았다.
> 사람이 배포 방법을 따라 하려면 `README.md`를 보면 된다. 이 문서는 그보다 넓게 배경, 결정 과정, 진행 상황까지 다룬다.
>
> 마지막 갱신: 2026-12-20 / 기준 커밋: `3cd518c` (브랜치 `claude/awesome-planck-9m30jh`)

---

## 1. 한 줄 요약

학교 동아리 **자유 금액 모금 사이트**를 만든다. 후원자가 이름과 금액을 입력하고 동아리 토스뱅크 계좌로 송금한 뒤 **송금 완료** 버튼을 누르면, 사이트가 실제로 그 돈이 계좌에 들어왔는지 확인한다. 확인되면 완료 화면으로 넘어간다.

## 2. 사용자와 상황

- **사용자:** 고등학생 개발자. 학교 동아리 모금을 직접 운영한다.
- **사용 언어:** 한국어. 답변과 문서도 한국어로 쓴다.
- **사용자 문체 선호(문서나 글 작성 시):**
  - 문장을 잇는 데 대시(—)를 쓰지 않는다.
  - 강조용 큰따옴표를 쓰지 않는다.
  - 문단 글은 하다체로 쓴다.
  - 담백하고 직접적으로 쓰며 과장하지 않는다.
  - 확실하지 않은 내용은 확실하지 않다고 밝힌다.

### 확정된 조건

| 항목 | 값 | 설계에 미친 영향 |
|---|---|---|
| 사용자 휴대폰 | iOS | 다른 앱의 푸시 알림을 읽을 수 없다. 그래서 휴대폰으로는 자동화가 불가능하다 |
| 보조 기기 | 안드로이드 태블릿 있음 | 태블릿을 **입금 알림 수신 전용 기기**로 쓴다 |
| 은행 | 토스뱅크 | 개인용 입금 조회 API가 없다 |
| 사업자등록 | 없음 | PG 가상계좌, 카카오페이 결제 API, 오픈뱅킹, 대부분의 입금확인 대행 서비스를 쓸 수 없다 |
| 용도 | 학교 동아리 모금 | 소규모다. 무료 인프라로 충분하다 |
| 금액 | **자유 금액** | 고유 금액(끝자리 1~99원 추가) 매칭 기법을 쓸 수 없다. 이름과 금액, 시간으로 매칭한다 |
| 원하는 UX | 송금 완료 버튼을 누르면 실제 입금을 확인하고 다음 화면으로 넘어간다 | 버튼을 누른 뒤 폴링하는 구조가 됐다 |

## 3. 검토했다가 버린 방법 (다시 제안하지 말 것)

| 방법 | 버린 이유 |
|---|---|
| 오픈뱅킹 API, 은행 펌뱅킹 | 이용기관 등록과 사업자가 필요하다 |
| PG 가상계좌 (토스페이먼츠 등) | 사업자가 필요하다 |
| 카카오페이 결제 API | 가맹점 계약과 사업자가 필요하다. 테스트 CID로는 실제 돈이 들어오지 않는다 |
| 입금확인 대행 서비스 (뱅크다, 페이액션, CODEF 등) | 대부분 사업자 기준이고 유료다. 은행 자격증명을 업체에 맡겨야 한다. 개인 가입 가능 여부는 확인하지 않았다 |
| iOS 단축어 자동화 | 다른 앱(토스)의 푸시 알림을 트리거로 쓸 수 없다. SMS와 이메일만 가능하다 |
| 거래내역 파일 업로드만 쓰기 | 실시간이 아니다. 송금 완료 즉시 확인한다는 요구를 못 맞춘다. 대신 관리자 수동 입력 기능으로 일부 남겼다 |

### 참고로 언급한 대안 (사용자가 선택하지 않음)

- **카카오페이 송금 받기 + 태블릿 알림:** 기술적으로 토스와 같은 구조로 가능하다. 다만 보내는 사람도 카카오페이를 써야 하고, 알림에서 이름이 가려지는지 확인되지 않았다.
- **카카오톡 정산하기:** 동아리원 대상 고정 회비라면 사이트 없이 해결된다. 자유 모금이라 맞지 않는다.
- **토스뱅크 모임통장:** 모임원끼리 거래내역을 공유할 수 있다. 투명성 목적이면 고려할 만하다.
- **법적 참고:** 불특정 다수 대상 모금은 기부금품법 적용 가능성이 있다. 1천만 원 이상이면 등록 의무로 알고 있으나 기준은 확인하지 않았다. 사용자에게 담당 선생님께 확인하라고 안내했다.

## 4. 최종 아키텍처

```
┌──────────────┐   1. 이름, 금액 입력        ┌──────────────────────────────┐
│ 후원자 브라우저 │ ─────────────────────────▶ │ Supabase Edge Function        │
│ (docs/index)  │   POST donation/create      │  donation                     │
│               │ ◀───────────────────────── │                               │
│               │   신청 id (uuid)             │                               │
│               │                             │                               │
│  계좌 안내 화면  │   3. 송금 완료 클릭 후       │                               │
│               │   3초마다 POST donation/check│                               │
│               │ ─────────────────────────▶ │  → 매칭 시도 → status 반환     │
└──────────────┘                             └──────────────┬───────────────┘
                                                            │
        2. 후원자가 토스뱅크 계좌로 송금                         │  Postgres
                     │                                      │  donations / deposits /
                     ▼                                      │  raw_notifications
┌───────────────────────────┐   POST ingest (토큰 필요)    ┌─┴────────────────────┐
│ 안드로이드 태블릿             │ ─────────────────────────▶ │ Edge Function ingest  │
│ 토스 앱 입금 푸시 알림         │   알림 제목 + 내용          │ 파싱 → deposits 저장   │
│ → MacroDroid가 감지해서 전송  │                            │ → 즉시 매칭 시도        │
└───────────────────────────┘                             └──────────────────────┘

┌──────────────┐   POST admin (x-admin-token)
│ 관리자 브라우저 │ ─────────────────────────▶ Edge Function admin
│ (docs/admin)  │   목록, 수동 연결, 연결 해제, 수동 입금 추가, 파싱 테스트
└──────────────┘
```

- **프런트엔드:** 빌드 도구 없는 순수 HTML, CSS, JS. `docs/` 폴더에 두어 GitHub Pages에서 `/docs`로 바로 배포한다.
- **백엔드:** Supabase 무료 플랜. Postgres와 Deno 기반 Edge Functions를 쓴다.
- **입금 데이터 출처:** 안드로이드 태블릿의 토스 입금 알림을 MacroDroid로 전달한다.
- **인증:** Supabase 로그인을 쓰지 않는다. 함수 세 개 모두 `verify_jwt = false`이고, 각 함수가 자체 토큰으로 검사한다.
  - `donation`: 공개. 신청 id(uuid)를 아는 사람만 자기 상태를 본다.
  - `ingest`: `INGEST_TOKEN`이 필요하다. 헤더 `x-ingest-token` 또는 쿼리 `?token=`으로 받는다.
  - `admin`: `ADMIN_TOKEN`이 필요하다. 헤더 `x-admin-token`으로 받는다.
  - 토큰 비교는 상수 시간으로 한다(`safeEqual`). 토큰은 16자 이상이어야 한다.
- **DB 보안:** 세 테이블 모두 RLS를 켜고 정책을 두지 않았다. 그래서 anon 키로는 아무것도 못 한다. 모든 접근은 service role을 쓰는 Edge Function을 거친다. RPC 함수 실행 권한도 anon과 authenticated에서 회수했다.

## 5. 파일 구조와 역할

```
kartmandoo/
├── PROJECT_CONTEXT.md        ← 이 문서
├── README.md                 ← 배포, 태블릿 설정, 운영, 로컬 개발 가이드 (사람용)
├── package.json              ← "npm test" = node --experimental-strip-types --test tests/*.test.ts
├── .gitignore                ← node_modules, supabase/.temp, supabase/.branches, .env
├── docs/                     ← 정적 웹 (GitHub Pages 배포 대상)
│   ├── index.html            ← 후원자 화면 4단계: form → transfer → checking → done
│   ├── app.js                ← 후원자 로직. localStorage("kartmandoo.donation")로 새로고침 시 이어하기
│   ├── admin.html / admin.js ← 관리자 화면. sessionStorage("kartmandoo.admin")에 토큰 보관, 30초 자동 새로고침
│   ├── config.js             ← 배포 시 수정할 공개 설정 (functionsUrl, 계좌, 문구, 금액 범위, pollSeconds)
│   └── style.css             ← 토스풍 단순 스타일. 후원자 화면과 관리자 화면 공용
├── supabase/
│   ├── config.toml           ← project_id, 함수 3개의 verify_jwt=false
│   ├── migrations/20261219000000_init.sql
│   └── functions/
│       ├── _shared/
│       │   ├── match.ts      ← 순수 매칭 규칙 (외부 의존성 없음, Node 테스트 가능)
│       │   ├── parse.ts      ← 알림 문구 파서 (외부 의존성 없음, Node 테스트 가능)
│       │   ├── matching.ts   ← DB를 읽어 match.ts 규칙으로 연결하고 claim_deposit RPC 호출
│       │   └── http.ts       ← CORS, json 응답, service client, safeEqual, requireSecret
│       ├── donation/index.ts ← create, check
│       ├── ingest/index.ts   ← 알림 수신, 파싱, 저장, 중복 제거, 매칭
│       └── admin/index.ts    ← overview, match, release, add_deposit, parse
└── tests/
    ├── match.test.ts         ← 매칭 규칙 8개 테스트
    └── parse.test.ts         ← 파서 11개 케이스 (모두 추정 형식, 실제 토스 문구 아님)
```

`supabase/.temp/`, `supabase/.branches/`는 로컬 CLI가 만든 파일이고 gitignore 대상이다.

## 6. 데이터 모델 (`supabase/migrations/20261219000000_init.sql`)

### `donations` (후원 신청)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | 후원자 브라우저가 이 값으로 자기 상태를 조회한다 |
| donor_name | text (1~20자) | 입금자명으로 쓰겠다고 입력한 이름 |
| amount | integer (1 ~ 10,000,000) | 서버 함수는 기본 1,000 ~ 1,000,000으로 더 좁게 검사한다 |
| status | 'pending' / 'confirmed' | |
| created_at, confirmed_at | timestamptz | |

### `deposits` (실제 입금)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | |
| depositor_name | text, null 가능 | 알림에서 이름을 못 읽으면 null |
| amount | integer | |
| received_at | timestamptz | **서버 수신 시각**. 태블릿 시계는 믿지 않는다 |
| raw_text | text | 원본 알림 문구 |
| source | 'notification' / 'manual' | |
| donation_id | uuid **unique** FK | 입금 하나는 신청 하나에만 연결된다 |
| matched_at | timestamptz | |

### `raw_notifications` (받은 알림 전부)
파싱 성공 여부(`parsed`)와 관계없이 모든 알림을 저장한다. 중복 제거와 파서 디버깅에 쓴다. 관리자 화면의 해석하지 못한 알림 목록이 이 테이블을 보여 준다.

### RPC
- `claim_deposit(p_deposit, p_donation) → boolean`: 신청 행을 `FOR UPDATE`로 잠근다. 그다음 `donation_id is null`인 입금만 연결하고 신청을 confirmed로 바꾼다. 같은 입금을 두 요청이 동시에 가져가려 해도 하나만 성공한다.
- `release_deposit(p_deposit) → boolean`: 연결을 해제하고 신청을 pending으로 되돌린다.

## 7. 핵심 로직

### 7.1 매칭 규칙 (`_shared/match.ts`의 `pickDonation`)

입금 한 건이 들어오면 대기 중인 신청 목록에서 다음 순서로 고른다.

1. 금액이 **정확히** 같아야 한다.
2. 시간 범위: `신청 시각 - 2분 ≤ 입금 시각 ≤ 신청 시각 + 24시간`. 상수는 `MATCH_SLACK_MS`, `MATCH_WINDOW_MS`다.
3. 알림에서 이름을 읽었으면 `namesMatch`를 통과해야 한다.
   - `normalizeName`: NFC 정규화, 괄호 내용 제거, 한글, 영문, 숫자, `*` 이외 문자 제거, 소문자화.
   - 완전 일치하면 통과.
   - `*` 마스킹은 길이가 같고 `*`가 아닌 글자가 모두 같으면 통과. 예: `홍*동`은 `홍길동`과 맞는다.
   - 잘린 이름은 입금 쪽 이름이 3글자 이상이고 신청 이름의 앞부분이면 통과.
4. 이름이 맞는 후보가 여럿이면 **가장 최근 신청**에 연결한다.
   - 처음에는 가장 오래된 신청에 연결했다. 그런데 종단 테스트에서 문제가 드러났다. 같은 사람이 새로고침으로 다시 신청하면 버려진 옛 신청에 입금이 붙고, 지금 보고 있는 화면은 계속 대기 상태로 남았다. 그래서 최근 신청 우선으로 바꿨다.
5. 알림에서 이름을 못 읽었으면, 금액과 시간 조건을 만족하는 후보가 **정확히 1개**일 때만 연결한다.
6. 이 중 어디에도 해당하지 않으면 연결하지 않는다. 그 입금은 관리자 화면의 연결 안 된 입금에 남는다.

매칭은 두 경로에서 시도한다(`_shared/matching.ts`).
- `matchDeposit`: 알림이 들어온 순간(ingest), 또는 관리자가 입금을 직접 추가한 순간.
- `matchDonation`: 후원자가 check를 호출할 때. 같은 금액의 미연결 입금을 오래된 순으로 훑는다. 다른 신청에 맞는 입금을 만나면 그것도 연결해 준다.

### 7.2 알림 파서 (`_shared/parse.ts`의 `parseNotification(title, body)`)

> **중요: 토스뱅크 입금 알림의 실제 문구를 아직 확인하지 못했다.** 아래 패턴은 흔한 형식을 넓게 잡은 추정이다.

1. 제목과 본문을 줄바꿈으로 합친다. `잔액 N원` 부분은 먼저 지운다. 잔액을 금액으로 착각하지 않게 하기 위해서다.
2. 출금 키워드(`님에게`, `출금`, `결제`, `승인`, `자동이체`, `이체했`, `송금했` 등)가 있거나 입금 키워드(`입금`, `님이`, `받았`, `들어왔`, `보냈어요`, `보냈습니다`)가 없으면 null을 반환한다.
3. 첫 번째 `N원`을 금액으로 쓴다. 쉼표를 허용한다.
4. 이름 패턴을 줄마다 순서대로 시도한다.
   - `홍길동님이 …`
   - `입금 10,000원 | 홍길동`
   - `홍길동 10,000원 입금`
   - `홍길동 → …`
5. 이름을 못 찾으면 `{ amount, name: null }`을 반환한다.

### 7.3 ingest 세부
- 본문 형식을 넓게 받는다. JSON `{title, text}`, form-urlencoded `title=&text=`, 쿼리스트링, 또는 `text/plain` 원문 모두 된다. MacroDroid 변수에 따옴표나 줄바꿈이 섞이면 JSON이 깨지기 쉬워서 `text/plain`을 권장한다.
- 중복 제거: 최근 2분 안에 title과 body가 같은 알림이 있으면 `{ok:true, duplicate:true}`를 반환하고 무시한다.

### 7.4 후원자 화면 흐름 (`docs/app.js`)
1. **form:** 이름과 금액을 입력한다. 프리셋 버튼(5,000/10,000/30,000)이 있고 금액에는 천 단위 쉼표가 자동으로 붙는다. 그다음 `create`를 호출하고 localStorage에 저장한다.
2. **transfer:** 은행, 계좌, 예금주, 금액, 입금자명을 보여 주고 복사 버튼을 둔다. 이름과 금액을 정확히 맞춰 달라는 안내가 있다.
3. **checking:** **송금 완료**를 누르면 3초 간격으로 `check`를 호출한다. 기본 120초(`pollSeconds`) 동안 시도하고, 그래도 안 되면 다시 확인 버튼과 계좌 정보 다시 보기를 보여 준다.
4. **done:** 완료 화면을 띄우고 localStorage를 비운다.

### 7.5 관리자 화면 (`docs/admin.js`)
- 요약 카드: 확인된 금액과 건수, 대기 신청 수, 미연결 입금 수.
- 연결 안 된 입금: 드롭다운에서 대기 신청을 골라 연결한다. 같은 금액 신청이 위에 정렬된다.
- 신청 목록: 상태 태그와 연결 해제 버튼.
- 입금 직접 추가: 태블릿이 놓친 입금을 넣는다. 넣으면 자동 매칭을 시도한다.
- 해석하지 못한 알림 목록과 알림 문구 파싱 테스트(저장하지 않음).
- 사용자 입력값은 모두 `textContent`로 넣는다. XSS를 막기 위해서다.

## 8. 진행 상황

### 완료
- [x] 요구사항 정리와 방식 결정 (2~3장)
- [x] DB 마이그레이션 (테이블 3개, RLS, RPC 2개)
- [x] Edge Function 3개 (donation, ingest, admin)
- [x] 후원자 화면, 관리자 화면
- [x] 단위 테스트 19개 통과 (`npm test`)
- [x] 로컬 Supabase 종단 테스트. 아래 항목을 실제 호출로 확인했다.
  - 신청 → 알림 전송 → check가 confirmed로 바뀜
  - 잘못된 토큰 401, 중복 알림 무시, 결제 알림은 파싱 실패로 저장
  - 마스킹 이름(`김*수`) 매칭, 이름 불일치는 미연결로 남음
  - 관리자 수동 연결, 이미 연결된 입금 재연결 시도 실패(`ok:false`), 연결 해제
  - Playwright로 후원자 화면 4단계를 끝까지 통과, 관리자 화면 렌더링
- [x] README 작성 (배포, MacroDroid 설정, 운영, 로컬 개발)
- [x] 커밋 `3cd518c`를 `claude/awesome-planck-9m30jh`에 푸시. PR은 만들지 않았다.

### 아직 안 됨 / 사용자가 직접 해야 함
- [ ] Supabase 프로젝트 생성, `db push`, secrets 설정, 함수 배포
- [ ] `docs/config.js`에 실제 계좌 정보와 `functionsUrl` 입력 (지금은 자리표시자)
- [ ] GitHub Pages 설정 (비공개 저장소면 GitHub Pro 필요, 학생은 Student Developer Pack으로 무료) 또는 Netlify/Cloudflare Pages
- [ ] 태블릿에 토스 로그인, MacroDroid 매크로 설정
- [ ] main 브랜치 병합 (사용자 요청 시에만)

## 9. 미확인 사항과 리스크 (우선순위 순)

1. **토스 입금 알림의 실제 문구 (최우선).** 파서 전체가 추정에 기대고 있다. 첫 실제 입금(1,000원 자기 송금)으로 확인해야 한다. 문구가 다르면 실제 문구를 `tests/parse.test.ts`에 추가하고 `parse.ts`를 고친다. 이름이 알림에 아예 안 나오면 이름을 못 읽은 경우의 규칙(후보 1개일 때만 연결)에 기대게 된다. 그러면 같은 금액이 동시에 몰릴 때 수동 처리가 늘어난다.
2. **토스 동시 로그인.** 휴대폰과 태블릿 동시 로그인이 되는지 확인하지 않았다. 안 되면 태블릿을 모금 전용으로 쓴다.
3. **MacroDroid 메뉴와 매직 텍스트 이름.** README의 표기는 기억에 의존했다. 실제 앱과 다를 수 있다.
4. **입금자명 불일치.** 부모님 계좌 등에서 이름을 안 바꾸고 보내면 자동 확인이 안 된다. 관리자 수동 처리로 넘어간다. 자유 금액이라 고유 금액 기법을 쓸 수 없는 구조적 한계다.
5. **태블릿 오프라인.** 그동안 들어온 입금은 관리자가 거래내역을 보고 수동으로 추가해야 한다.
6. **스팸 신청.** 공개 API라 누구나 신청을 만들 수 있다. 피해는 대기 목록이 지저분해지는 정도다. 레이트 리밋은 없다.
7. **오연결 가능성.** 같은 이름과 같은 금액의 서로 다른 사람이 거의 동시에 신청하면 잘못 연결될 수 있다. 관리자 연결 해제로 복구한다.

## 10. 다음에 할 만한 작업 (제안, 미착수)

- 실제 토스 알림 문구에 맞춰 파서 확정 (1번 리스크 해소 후)
- 토스 앱 딥링크(`supertoss://send?...`)로 송금 화면 바로 열기. 비공식이고 동작은 확인하지 않았다.
- 오래된 pending 신청 자동 정리 (예: 7일 지난 신청 숨김)
- 관리자 화면에 CSV 내보내기, 모금 목표액 진행 막대
- 토스뱅크 거래내역 파일 업로드로 일괄 대조 (형식 미확인, 샘플 필요)
- create 레이트 리밋

## 11. 개발과 테스트 메모

- `npm test`: Node 22 이상이 필요하다. `--experimental-strip-types`로 `.ts`를 바로 실행한다. `match.ts`와 `parse.ts`는 Deno 전용 API를 쓰지 않아서 Node에서 그대로 import된다. import 경로에 `.ts` 확장자를 붙이는 방식이 Deno와 Node 양쪽에서 동작한다.
- Edge Function은 `npm:@supabase/supabase-js@2`를 import한다. Deno 형식이다.
- 로컬 전체 실행 방법은 README의 개발 절을 본다. `supabase start`, `functions serve --env-file .env`, `docs`에서 정적 서버를 띄운다.
- **이 저장소를 만든 클라우드 샌드박스 특이사항:** HTTPS 프록시 때문에 edge-runtime 컨테이너가 npm 레지스트리 인증서를 신뢰하지 못했다. 함수용 env 파일에 `DENO_TLS_CA_STORE=system`과 `SSL_CERT_FILE=<마운트된 CA 번들 경로>`를 넣어 해결했다. 일반 PC나 Supabase 클라우드에서는 필요 없다. 이를 위해 임시로 만든 CA 파일은 삭제했고 커밋하지 않았다.
- 개발 브랜치는 `claude/awesome-planck-9m30jh`이다. PR은 사용자가 요청할 때만 만든다.

## 12. API 빠른 참조

모든 함수의 기본 주소는 `https://<ref>.supabase.co/functions/v1/<name>`이고 POST만 받는다.

| 함수 | 요청 | 응답 |
|---|---|---|
| donation | `{action:"create", name, amount}` | `{id, donor_name, amount}` 또는 `{error}` 400 |
| donation | `{action:"check", id}` | `{status:"pending"\|"confirmed"}` |
| ingest | 헤더 `x-ingest-token` 또는 `?token=`, 본문 알림 | `{ok, parsed, deposit_id, matched_donation}` 또는 `{ok, duplicate:true}` |
| admin | 헤더 `x-admin-token`, `{action:"overview"}` | `{donations, deposits, failed_notifications}` (각 최대 500/500/100건) |
| admin | `{action:"match", deposit_id, donation_id}` | `{ok}` |
| admin | `{action:"release", deposit_id}` | `{ok}` |
| admin | `{action:"add_deposit", name, amount}` | `{ok, deposit_id, matched_donation}` |
| admin | `{action:"parse", title, text}` | `{parsed}` (저장 안 함) |

환경변수(Supabase secrets):

| 이름 | 필수 | 설명 |
|---|---|---|
| `INGEST_TOKEN` | 필수 | 16자 이상. 태블릿용 |
| `ADMIN_TOKEN` | 필수 | 16자 이상. 관리자 화면용 |
| `MIN_AMOUNT` | 선택 | 기본 1000 |
| `MAX_AMOUNT` | 선택 | 기본 1000000 |

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`는 Supabase가 자동으로 주입한다.
