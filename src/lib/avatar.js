// 얼굴 아바타: 폰 보관본 관리, 서버 재시작 후 자동 재등록, 사진 가공(자르기·밝기 보정·압축).
// 내 사진은 이 폰의 localStorage와 서버 메모리에만 있다. 서버 저장 파일·진행자 백업에는 없다.
import { isBoard, socket } from './socket.js';

const KEY = 'avatar';
export const AVATAR_SIZE = 192;
const MAX_BYTES = 24 * 1024;

const loadLocal = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return v && typeof v.data === 'string' ? v : null;
  } catch {
    return null;
  }
};
const saveLocal = (v) => {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    // 저장 공간이 없거나 개인정보 보호 모드: 자동 복구만 안 될 뿐 계속 진행
  }
};

/** 이미지 주소. person: { src } (아직 등록 전 미리보기) 또는 { aid, v } */
export const avatarSrc = (p) => p?.src ?? (p?.aid ? `/avatar/${p.aid}.jpg?v=${p.v}` : null);

// 팀 이름 → 고정 색 (목도리·사진 없는 머리 배경)
const TEAM_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#f97316', '#84cc16', '#06b6d4', '#ef4444'];
export function teamColor(team) {
  if (!team) return '#64748b';
  let h = 0;
  for (const ch of team) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return TEAM_COLORS[h % TEAM_COLORS.length];
}

/** 등록 (직접 찍은 사진). 성공하면 폰에도 보관한다. */
export async function uploadAvatar(data, skin) {
  const res = await socket.timeout(10000).emitWithAck('avatar:set', { data, skin }).catch(() => null);
  if (res?.ok) saveLocal({ data, skin, epoch: res.epoch });
  return res ?? { ok: false, error: '서버와 연결이 불안정해요. 잠시 후 다시 시도해 주세요.' };
}

export async function setAvatarSkin(skin) {
  const res = await socket.timeout(5000).emitWithAck('avatar:skin', skin).catch(() => null);
  const local = loadLocal();
  if (res?.ok && local) saveLocal({ ...local, skin });
  return res;
}

export async function clearAvatar() {
  saveLocal(null);
  return socket.timeout(5000).emitWithAck('avatar:clear').catch(() => null);
}

// 서버가 지우라고 하면(진행자 삭제·전체 삭제) 보관본도 지운다.
socket.on('avatar:wipe', () => saveLocal(null));

// 서버 재시작 등으로 서버에 내 사진이 없으면 보관본을 접속마다 한 번 다시 보낸다.
// 삭제 회차가 다르면(진행자가 전체 삭제) 보관본을 지운다.
let syncedThisConnection = false;
socket.on('connect', () => {
  syncedThisConnection = false;
});
if (!isBoard) {
  socket.on('avatar:state', (state) => {
    const local = loadLocal();
    if (!local || syncedThisConnection || !state || state.me?.has) return;
    if (local.epoch !== state.epoch) return saveLocal(null);
    // 이름이 아직 서버에 없으면(목록에서 삭제된 경우 등) 이름을 다시 적은 뒤 상태가 올 때 시도
    if (!state.me?.named) return;
    syncedThisConnection = true;
    socket
      .timeout(10000)
      .emitWithAck('avatar:set', { data: local.data, skin: local.skin, auto: true })
      .then((res) => {
        if (res?.wipe) saveLocal(null);
        else if (!res?.ok) syncedThisConnection = false;
      })
      .catch(() => {
        syncedThisConnection = false;
      });
  });
}

// ---------------------------------------------------------------- 사진 가공

/**
 * 원본(영상·이미지)의 가운데 정사각형을 AVATAR_SIZE로 잘라 밝기를 맞추고 JPEG dataURL로 만든다.
 * mirror: 전면 카메라처럼 좌우 반전 (미리보기와 똑같이 보이도록)
 */
export function captureSquare(source, srcW, srcH, { mirror = false } = {}) {
  const side = Math.min(srcW, srcH);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = AVATAR_SIZE;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (mirror) {
    g.translate(AVATAR_SIZE, 0);
    g.scale(-1, 1);
  }
  g.drawImage(source, (srcW - side) / 2, (srcH - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  g.setTransform(1, 0, 0, 1, 0, 0);
  normalizeBrightness(g);
  for (let q = 0.85; q >= 0.4; q -= 0.1) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (((url.length - 23) * 3) / 4 <= MAX_BYTES) return url;
  }
  return canvas.toDataURL('image/jpeg', 0.35);
}

/** 얼굴 타원 영역의 평균 밝기가 적당해지도록 감마를 조정한다 (어두운 곳에서 찍어도 칙칙하지 않게). */
function normalizeBrightness(g) {
  const n = AVATAR_SIZE;
  const img = g.getImageData(0, 0, n, n);
  const d = img.data;
  let sum = 0;
  let count = 0;
  const [cx, cy, rx, ry] = [n * 0.5, n * 0.54, n * 0.27, n * 0.33];
  for (let y = 0; y < n; y += 2) {
    for (let x = 0; x < n; x += 2) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
      const i = (y * n + x) * 4;
      sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      count++;
    }
  }
  const mean = count ? sum / count / 255 : 0.5;
  if (mean <= 0.02 || mean >= 0.98) return;
  const gamma = Math.min(1.3, Math.max(0.55, Math.log(0.55) / Math.log(mean)));
  if (Math.abs(gamma - 1) < 0.05) return;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = 255 * (v / 255) ** gamma;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]];
    d[i + 1] = lut[d[i + 1]];
    d[i + 2] = lut[d[i + 2]];
  }
  g.putImageData(img, 0, 0);
}

/** 앨범에서 고른 파일 → dataURL. 열 수 없으면 null */
export async function fileToAvatar(file) {
  if (!file || !file.type.startsWith('image/')) return null;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) return null;
    return captureSquare(img, img.naturalWidth, img.naturalHeight);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
