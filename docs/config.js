// 배포 전에 이 파일만 고치면 된다. (여기 적는 값은 모두 공개되어도 되는 값이다.)
window.KARTMANDOO_CONFIG = {
  // Supabase 프로젝트의 Edge Functions 주소. 비워 두면 미리보기 모드로 열린다.
  functionsUrl: "https://bmpnhlnrxnblgmuevplv.supabase.co/functions/v1",

  goal: 300000,

  bank: "토스뱅크",
  accountNumber: "1908-4180-0631", // 예: "1000-0000-0000". 비워 두면 '계좌번호 곧 공개'로 표시되고 신청을 받지 않는다.
  accountHolder: "토스유현준", // 송금 화면에 실제로 뜨는 받는 사람 이름과 같게 적는다.
  contact: "26058@sshs.hs.kr (성시준)",

  minAmount: 100,
  maxAmount: 1000000,
  presets: [100, 500, 1000, 5000, 9000, 20000],

  // 금액별 보상
  tiers: [
    { amount: 5000, minutes: 5, label: "카트 시승" },
    { amount: 9000, minutes: 10, label: "카트 시승", big: true },
  ],
  maxMinutes: 10,
  rankRewards: [
    { rank: "1등", reward: "현주니 1달 이용권 + 본인 이름 카트에 각인 + LTE-SM 천년제 부스 체험 우선권 제공" },
    { rank: "2등", reward: "현주니 15일 이용권 + 본인 이름 카트에 각인" },
    { rank: "3등", reward: "현주니 7일 이용권 + 카트에 본인 이름 각인" },
    { rank: "4~10등", reward: "" },
  ],

  members: ["유현준", "서예준", "성시준", "김지호", "서용환", "성준모"],
  leader: "유현준",
  info: [
    ["동아리", "LTE-SM (기계공학)"],
    ["팀장", "유현준"],
    ["목표 금액", "300,000원"],
    ["시승 장소", "학교 운동장"],
    ["완성 예정", "12월 28일"],
    ["시승 일정", "내년 학기 초로 미뤄질 수 있어요"],
    ["문의", "Teams 26075@sshs.hs.kr"],
  ],

  // 후원 축하 이펙트 등급(원). t2 이상 꽃가루, t3 이상 화면이 어두워지며 불꽃놀이,
  // t4 이상 더 큰 불꽃놀이, mega 이상이면 모든 사람 화면에서 약 7초 동안 조작을 막고 대형 연출.
  fxTiers: { t2: 5000, t3: 9000, t4: 20000, mega: 50000 },

  // 송금 완료를 누른 뒤 자동으로 다시 확인하는 시간(초)
  pollSeconds: 120,
  // 순위표와 응원 게시판을 새로 불러오는 간격(초)
  feedSeconds: 8,
};
