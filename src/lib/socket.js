import { io } from 'socket.io-client';
import { useSyncExternalStore } from 'react';

const load = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 사파리 개인정보 보호 모드 등: 저장 없이 계속 진행
  }
};

// 브라우저별 고정 ID. 새로고침/재접속 후에도 서버가 같은 참가자로 인식한다.
// (crypto.randomUUID는 HTTPS에서만 동작하므로 사용하지 않는다)
// 공용 보드(/board)는 참가자와 다른 ID로 접속해 참가자 목록에 섞이지 않게 한다.
export const isBoard = typeof location !== 'undefined' && location.pathname === '/board';
const idKey = isBoard ? 'boardClientId' : 'clientId';
let clientId = load(idKey);
if (!clientId) {
  clientId = Date.now().toString(36) + Math.random().toString(36).slice(2);
  save(idKey, clientId);
}

// 전역 상태: 접속 여부, 이름, 게임별 서버 상태(가장 최근 값)
const GAMES = ['detective', 'guess', 'sketch', 'chain', 'bingo', 'buzzer', 'relay', 'tap', 'reaction', 'timing', 'balloon', 'poll', 'draw', 'gift', 'points', 'score', 'nav', 'avatar'];
const store = {
  connected: false,
  name: load('name') ?? '',
  team: load('team') ?? '',
  ...Object.fromEntries(GAMES.map((g) => [g, null])),
};
const listeners = new Set();
const set = (patch) => {
  Object.assign(store, patch);
  listeners.forEach((l) => l());
};
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useStore = (key) => useSyncExternalStore(subscribe, () => store[key]);

export const socket = io({
  auth: (cb) => cb(isBoard ? { clientId, board: true } : { clientId, name: store.name, team: store.team }),
});

for (const game of GAMES) {
  socket.on(`${game}:state`, (state) => set({ [game]: state }));
}

const applyProfile = ({ name, team }) => {
  save('name', name);
  save('team', team);
  set({ name, team });
};

/** 이름과 팀(선택) 저장 */
export function setProfile(name, team) {
  applyProfile({ name, team });
  socket.emit('player:profile', { name, team });
}

// 서버에 저장된 정보가 우선 (진행자가 팀을 고쳐 준 경우 등)
socket.on('profile:set', applyProfile);

// 서버 시계와의 차이. 왕복 시간이 가장 짧았던 측정값을 사용한다.
let clockOffset = 0;
export const serverNow = () => Date.now() + clockOffset;

async function syncClock() {
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const sent = Date.now();
    const serverTime = await socket.timeout(2000).emitWithAck('time:ping').catch(() => null);
    const received = Date.now();
    const rtt = received - sent;
    if (serverTime !== null && rtt < best) {
      best = rtt;
      clockOffset = serverTime + rtt / 2 - received;
    }
  }
}

socket.on('connect', () => {
  set({ connected: true });
  syncClock();
});
socket.on('disconnect', () => set({ connected: false }));

// 잠금 화면에서 돌아왔을 때 즉시 재접속
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
});
