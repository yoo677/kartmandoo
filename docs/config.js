// 배포 전에 이 파일만 고치면 된다. (여기 적는 값은 모두 공개되어도 되는 값이다.)
window.KARTMANDOO_CONFIG = {
  // Supabase 프로젝트의 Edge Functions 주소
  functionsUrl: "https://YOUR-PROJECT-REF.supabase.co/functions/v1",

  title: "동아리 모금",
  description: "원하는 만큼 마음을 보태 주세요. 모인 돈은 동아리 활동에 사용합니다.",

  bank: "토스뱅크",
  accountNumber: "1000-0000-0000",
  accountHolder: "홍길동",

  minAmount: 1000,
  maxAmount: 1000000,
  presets: [5000, 10000, 30000],

  // 송금 완료를 누른 뒤 자동으로 다시 확인하는 시간(초)
  pollSeconds: 120,
};
