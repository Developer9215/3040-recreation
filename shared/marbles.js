// 경품 추첨용 구슬 낙하 물리 엔진. 서버(결과 확정)와 화면(재생)이 같은 코드를 쓴다.
// 기기마다 같은 결과가 나오도록 사칙연산과 Math.sqrt만 사용한다(삼각함수·Math.random 사용 금지).
// 좌표: 가로 0~W, 세로는 아래로 갈수록 커진다. 시간은 1/SPS초 단위의 step.

export const SPS = 120; // 초당 계산 횟수
const DT = 1 / SPS;
export const W = 100;
export const R = 1.5; // 구슬 반지름
const G = 130; // 중력
const MAX_SPEED = 90;
const E_WALL = 0.45; // 벽·핀 반발
const E_BALL = 0.6; // 구슬끼리 반발
const FRICTION = 0.015; // 접촉할 때 미끄러지는 방향 속도 감소
const MAX_STEPS = SPS * 120; // 2분이 지나도 다 도착하지 않으면 높이 순으로 정한다
const STUCK_SPEED = 4;
const STUCK_STEPS = SPS * 1.5;
const BAND = 8; // 핀 검색용 가로 띠 높이

/** 시드 기반 난수 (mulberry32). 정수 연산만 써서 기기마다 같다. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 회전 막대 회전량 (step당 각도의 cos, sin). Math.cos 결과가 기기마다 다를 수 있어 상수로 둔다.
const ROT = {
  slow: [0.99988750210935917, 0.01499943750632809],
  mid: [0.99980000666657776, 0.01999866669333308],
  fast: [0.99968751627570263, 0.024997395914712332],
};

/** 코스(고정). 핀·벽·회전 막대·결승선 */
export function buildCourse() {
  const pins = [];
  const walls = [];
  const spinners = [];
  const wall = (ax, ay, bx, by, r = 0.6) => walls.push({ ax, ay, bx, by, r });
  const pinField = (y0, y1, rowGap, colGap, r) => {
    let row = 0;
    for (let y = y0; y <= y1; y += rowGap, row++) {
      const offset = row % 2 ? colGap / 2 : 0;
      for (let x = 4 + offset; x <= W - 4; x += colGap) pins.push({ x, y, r });
    }
  };
  const spinner = (cx, cy, half, speed, dir) => {
    const [c, s] = ROT[speed];
    spinners.push({ cx, cy, half, c, s: s * dir, dx: 1, dy: 0, omega: (s * dir) / DT, r: 0.8 });
  };

  // 출발 상자 → 첫 깔때기
  wall(0, 30, 36, 46);
  wall(W, 30, W - 36, 46);
  // 핀 밭 1
  pinField(56, 140, 6.5, 8, 0.9);
  // 회전 막대 1
  spinner(25, 158, 13, 'mid', 1);
  spinner(75, 158, 13, 'mid', -1);
  pins.push({ x: 50, y: 152, r: 2.2 }, { x: 50, y: 166, r: 1.6 });
  // 지그재그 경사로
  wall(0, 178, 68, 192);
  wall(W, 202, 32, 216);
  wall(0, 226, 68, 240);
  wall(W, 250, 32, 264);
  // 핀 밭 2 (촘촘)
  pinField(280, 338, 5.5, 7, 0.8);
  // 회전 막대 2
  spinner(20, 352, 9, 'fast', 1);
  spinner(50, 352, 9, 'slow', -1);
  spinner(80, 352, 9, 'fast', 1);
  // 마지막 깔때기 → 결승
  wall(0, 366, 44, 394);
  wall(W, 366, W - 44, 394);
  // 양쪽 벽
  wall(0, -40, 0, 430, 0.5);
  wall(W, -40, W, 430, 0.5);

  const bands = new Map();
  for (const p of pins) {
    const b = Math.floor(p.y / BAND);
    if (!bands.has(b)) bands.set(b, []);
    bands.get(b).push(p);
  }
  return { pins, walls, spinners, bands, finishY: 400, height: 420 };
}

/** 원(cx,cy)과 구슬 충돌 처리. vx,vy: 표면 속도(회전 막대). */
function collide(m, px, py, dist2Limit, sx = 0, sy = 0) {
  const dx = m.x - px;
  const dy = m.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= dist2Limit * dist2Limit || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  m.x = px + nx * dist2Limit;
  m.y = py + ny * dist2Limit;
  // 표면 기준 상대 속도
  const rvx = m.vx - sx;
  const rvy = m.vy - sy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const tx = rvx - vn * nx;
    const ty = rvy - vn * ny;
    m.vx = sx + tx * (1 - FRICTION) - vn * E_WALL * nx;
    m.vy = sy + ty * (1 - FRICTION) - vn * E_WALL * ny;
  }
  return true;
}

/** 선분(캡슐)과 충돌: 가장 가까운 점을 원처럼 처리 */
function collideSegment(m, ax, ay, bx, by, r, sx, sy) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = ((m.x - ax) * abx + (m.y - ay) * aby) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return collide(m, ax + abx * t, ay + aby * t, R + r, sx, sy);
}

/**
 * 경주 생성. count개의 구슬을 시드로 섞은 위치에 놓는다.
 * 반환: { marbles, spinners, step(), stepCount, finished: 도착 순서(구슬 번호) }
 */
export function createRace(seed, count, course = buildCourse()) {
  const random = rng(seed);
  const perRow = Math.floor((W - 6) / (R * 2.4));
  // 출발 칸을 섞어서 배정 (구슬 번호 → 칸)
  const slots = Array.from({ length: count }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const rows = Math.ceil(count / perRow);
  const marbles = slots.map((slot, i) => {
    const row = Math.floor(slot / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const gap = (W - 6) / inRow;
    return {
      i,
      x: 3 + gap * ((slot % perRow) + 0.5) + (random() - 0.5) * 0.6,
      y: 24 - (rows - 1 - row) * R * 2.4 + (random() - 0.5) * 0.4,
      vx: (random() - 0.5) * 4,
      vy: 0,
      done: false,
      finishStep: null,
      still: 0,
    };
  });
  const spinners = course.spinners.map((s) => ({ ...s }));
  const finished = [];
  let stepCount = 0;

  function step() {
    stepCount += 1;
    // 회전 막대 회전 (상수 회전 행렬 + 길이 보정)
    for (const s of spinners) {
      const dx = s.dx * s.c - s.dy * s.s;
      const dy = s.dx * s.s + s.dy * s.c;
      const len = Math.sqrt(dx * dx + dy * dy);
      s.dx = dx / len;
      s.dy = dy / len;
    }
    for (const m of marbles) {
      if (m.done) continue;
      m.vy += G * DT;
      m.vx *= 0.9995;
      m.vy *= 0.9995;
      const sp2 = m.vx * m.vx + m.vy * m.vy;
      if (sp2 > MAX_SPEED * MAX_SPEED) {
        const k = MAX_SPEED / Math.sqrt(sp2);
        m.vx *= k;
        m.vy *= k;
      }
      m.x += m.vx * DT;
      m.y += m.vy * DT;

      const b0 = Math.floor((m.y - 4) / BAND);
      const b1 = Math.floor((m.y + 4) / BAND);
      for (let b = b0; b <= b1; b++) {
        const list = course.bands.get(b);
        if (list) for (const p of list) collide(m, p.x, p.y, R + p.r);
      }
      for (const w of course.walls) collideSegment(m, w.ax, w.ay, w.bx, w.by, w.r, 0, 0);
      for (const s of spinners) {
        if (m.y < s.cy - s.half - 3 || m.y > s.cy + s.half + 3) continue;
        const ax = s.cx - s.dx * s.half;
        const ay = s.cy - s.dy * s.half;
        const bx = s.cx + s.dx * s.half;
        const by = s.cy + s.dy * s.half;
        // 접촉점의 표면 속도 = ω × (접촉점 - 중심). 접촉점은 구슬 중심에서 가장 가까운 막대 위의 점으로 근사
        const abx = bx - ax;
        const aby = by - ay;
        let t = ((m.x - ax) * abx + (m.y - ay) * aby) / (abx * abx + aby * aby);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + abx * t - s.cx;
        const qy = ay + aby * t - s.cy;
        collideSegment(m, ax, ay, bx, by, s.r, -s.omega * qy, s.omega * qx);
      }
    }
    // 구슬끼리
    for (let i = 0; i < marbles.length; i++) {
      const a = marbles[i];
      if (a.done) continue;
      for (let j = i + 1; j < marbles.length; j++) {
        const b = marbles[j];
        if (b.done) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const push = (2 * R - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn < 0) {
          const j2 = (-(1 + E_BALL) * vn) / 2;
          a.vx -= j2 * nx;
          a.vy -= j2 * ny;
          b.vx += j2 * nx;
          b.vy += j2 * ny;
        }
      }
    }
    // 도착 판정과 끼임 방지
    for (const m of marbles) {
      if (m.done) continue;
      if (m.y > course.finishY) {
        m.done = true;
        m.finishStep = stepCount;
        finished.push(m.i);
        continue;
      }
      const sp2 = m.vx * m.vx + m.vy * m.vy;
      m.still = sp2 < STUCK_SPEED * STUCK_SPEED ? m.still + 1 : 0;
      if (m.still > STUCK_STEPS) {
        m.vx += (random() - 0.5) * 40;
        m.vy -= 10 + random() * 10;
        m.still = 0;
      }
    }
  }

  return {
    marbles,
    spinners,
    course,
    finished,
    step,
    get stepCount() {
      return stepCount;
    },
  };
}

/**
 * 서버에서 결과 확정: need명이 도착할 때까지 계산.
 * 반환: { order: 도착 순서 구슬 번호(need명), firstStep, endStep }
 */
export function runRace(seed, count, need) {
  const race = createRace(seed, count);
  while (race.finished.length < need && race.stepCount < MAX_STEPS) race.step();
  let order = race.finished.slice(0, need);
  if (order.length < need) {
    // 시간 초과: 남은 구슬은 더 아래에 있는 순서로
    const rest = race.marbles.filter((m) => !m.done).sort((a, b) => b.y - a.y || a.i - b.i);
    order = [...order, ...rest.map((m) => m.i)].slice(0, need);
  }
  const firstStep = race.marbles[order[0]].finishStep ?? race.stepCount;
  return { order, firstStep, endStep: race.stepCount };
}

// ---------------------------------------------------------------- 재생 시간표
// 첫 도착 직전 SLOW_SECONDS초는 느리게 재생해 긴장감을 준다. 모든 기기가 같은 표로 재생한다.
const SLOW_STEPS = SPS * 2.5;
const SLOW_RATE = 0.35;

export function timeline(firstStep, endStep) {
  const a = Math.max(0, firstStep - SLOW_STEPS);
  const slowMs = ((firstStep - a) / SPS / SLOW_RATE) * 1000;
  const aMs = (a / SPS) * 1000;
  const msAt = (stepN) => {
    if (stepN <= a) return (stepN / SPS) * 1000;
    if (stepN <= firstStep) return aMs + ((stepN - a) / SPS / SLOW_RATE) * 1000;
    return aMs + slowMs + ((stepN - firstStep) / SPS) * 1000;
  };
  const stepAt = (ms) => {
    if (ms <= 0) return 0;
    if (ms <= aMs) return Math.floor((ms / 1000) * SPS);
    if (ms <= aMs + slowMs) return Math.floor(a + ((ms - aMs) / 1000) * SPS * SLOW_RATE);
    return Math.floor(firstStep + ((ms - aMs - slowMs) / 1000) * SPS);
  };
  return { msAt, stepAt, totalMs: msAt(endStep), slowFrom: a };
}
