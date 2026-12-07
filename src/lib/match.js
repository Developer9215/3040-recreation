// 참가 팀 제한이 적용되는 화면 (투표·경품 추첨·선물교환·점수판·홈은 모두 참여)
export const MATCH_SCREENS = ['/detective', '/guess', '/sketch', '/chain', '/bingo', '/buzzer', '/relay', '/mini/tap', '/mini/reaction', '/mini/timing', '/mini/balloon'];

/** "1팀 vs 2팀" / "1팀 · 2팀 · 3팀" */
export const matchLabel = (teams) => (teams.length === 2 ? `${teams[0]} vs ${teams[1]}` : teams.join(' · '));
