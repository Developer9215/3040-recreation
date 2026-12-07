// 참가자 화면 목록. 진행자의 '화면 보내기'에 쓰이며 server/games/nav.js의 목록과 일치해야 한다.
export const SCREENS = [
  { path: '/', label: '홈' },
  { path: '/detective', label: '진짜?가짜!' },
  { path: '/guess', label: '양세찬 게임' },
  { path: '/sketch', label: '그림 맞히기' },
  { path: '/chain', label: '그림 릴레이' },
  { path: '/bingo', label: '빙고' },
  { path: '/buzzer', label: '버저' },
  { path: '/relay', label: '줄줄이 말해요' },
  { path: '/mini/tap', label: '터치 대결' },
  { path: '/mini/reaction', label: '반응속도' },
  { path: '/mini/timing', label: '초 맞히기' },
  { path: '/mini/balloon', label: '풍선 버티기' },
  { path: '/mini/poll', label: '투표/OX' },
  { path: '/draw', label: '경품 추첨' },
  { path: '/gift', label: '선물교환' },
  { path: '/scores', label: '점수판' },
];

export const seconds = (ms) => (ms / 1000).toFixed(2);
