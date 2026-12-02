import { Platform } from 'react-native';

// design/DESIGN.md 2절(색)·3절(글꼴) 값. 화면에서 색·글꼴은 여기서만 가져다 쓴다.

export const colors = {
  background: '#F6F5FA',
  text: '#1F1C26',
  textSecondary: '#605C6B',
  // 11/22 '결 맞춘 보라': 바탕(아주 살짝 푸른 연회색)과 같은 쪽 보라로 맞춤(전: #6A3FC4·#8E6AD8·#D6CCF1·#2E1A5C·#4A2D99·#EBE5F7).
  textPurple: '#6450C0',
  purpleStrong: '#8C7DD8',
  purpleFill: '#D9D3F3',
  // 아주 옅은 보라: 누르지 않는 딱지·안내 상자 바탕(버튼과 헷갈리지 않게 테두리 없이).
  purpleTint: '#EEEBFA',
  // 고른 칩 테두리(11/22 '배경만 바꾼 안'): 고른 칩은 흰 바탕 + 이 테두리 + 보라 글자. 진한 연보라 바탕은 큰 버튼에만.
  purpleLine: '#B9AFEB',
  onPurpleFill: '#2B2263',
  tagText: '#4C3CA0',
  danger: '#B33A4A',
  line: '#E6E4ED',
  // 고르는 칩 테두리(11/30 '버튼처럼'): 안 고른 칩도 버튼으로 보이게 흰 카드 위에서 보이는 회색.
  chipLine: '#DCDBE2',
  // 옷 추가 그림 칸의 그림 바탕(11/30): 보라 대신 옅은 회색이라 옷 색이 잘 보이게.
  tileFill: '#F2F2F5',
  photoPlaceholder: '#ECE9F8',
  progressTrack: '#E4E1EC',
  white: '#FFFFFF',
} as const;

// design/DESIGN.md 5절 글라스 효과. 그림자는 CSS 원본 문자열을 boxShadow로 그대로 쓴다.
export const glass = {
  // 11/26 유리 느낌 강화: 더 비치게(0.8 → 0.55), 테두리는 빛 받는 흰 가장자리, 안쪽 위·아래에 얇은 빛.
  background: 'rgba(255,255,255,0.62)',
  border: 'rgba(255,255,255,0.95)',
  shadow: '0 2px 6px rgba(60,40,120,0.06), 0 12px 30px rgba(60,40,120,0.11), inset 1.5px 1.5px 0 rgba(255,255,255,1), inset -1px -1px 0 rgba(120,110,170,0.16), inset 0 -14px 22px rgba(255,255,255,0.55)',
  selectedInnerShadow: '0 1px 4px rgba(30,20,50,0.13)',
  selectedCardShadow: '0 6px 20px rgba(30,20,50,0.12)',
  blurIntensity: 40,
  // 11/30 '동글동글 · 깔끔'(코디 · 옷장): 유리 대신 꽉 찬 흰 카드 + 아주 옅은 그림자.
  flatShadow: '0 1px 2px rgba(31,28,38,0.04), 0 6px 20px rgba(31,28,38,0.05)',
} as const;

// React Native는 fontWeight만으로 굵기별 글꼴 파일을 고르지 못하므로 굵기마다 fontFamily를 따로 쓴다.
// 웹은 글꼴을 다 받기 전에 화면을 먼저 그리므로(_layout.tsx), 그동안 보일 기기 기본 글꼴을 뒤에 붙인다.
const WEB_FALLBACK = Platform.OS === 'web' ? ", -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif" : '';

export const fonts = {
  // 11/30 Pretendard(한 단계 가볍게): bold = SemiBold 600, extraBold = Bold 700.
  regular: `Pretendard-Regular${WEB_FALLBACK}`,
  medium: `Pretendard-Medium${WEB_FALLBACK}`,
  bold: `Pretendard-SemiBold${WEB_FALLBACK}`,
  extraBold: `Pretendard-Bold${WEB_FALLBACK}`,
  // 로고 'odit.' 전용(12/01, 예전 글꼴 Noto Sans KR ExtraBold의 다섯 글자). 웹은 받기 전까지 Pretendard로.
  logo: Platform.OS === 'web' ? `OditLogo, Pretendard-Bold${WEB_FALLBACK}` : 'OditLogo',
} as const;

// 버튼 모서리 하나로(11/30 은재 님 "버튼을 통일했으면 좋겠어요" → "살짝 둥근 네모로 확정"): 모든 버튼 · 옷장 분류 알약은 모서리 12.
export const radii = {
  button: 12,
} as const;

export const layout = {
  screenPaddingX: 16,
  tabBarHeight: 76,
} as const;
