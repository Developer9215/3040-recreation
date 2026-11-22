// 경품 추첨용 구슬 낙하 물리 엔진. 서버(결과 확정)와 화면(재생)이 같은 코드를 쓴다.
// 기기마다 같은 결과가 나오도록 사칙연산과 Math.sqrt만 사용한다(삼각함수·Math.random 사용 금지).
// 좌표: 가로 0~W, 세로는 아래로 갈수록 커진다. 시간은 1/SPS초 단위의 step.

export const SPS = 120; // 초당 계산 횟수
const DT = 1 / SPS;
export const W = 100;
export const R = 1.5; // 구슬 반지름
const G = 90; // 중력
const MAX_SPEED = 90;
const E_WALL = 0.45; // 벽·핀 반발
const E_BALL = 0.6; // 구슬끼리 반발
const FRICTION = 0.015; // 접촉할 때 미끄러지는 방향 속도 감소
const MAX_STEPS = SPS * 120; // 2분이 지나도 다 도착하지 않으면 높이 순으로 정한다
const STUCK_SPEED = 4;
const STUCK_STEPS = SPS * 1.5;
const BAND = 8; // 핀 검색용 가로 띠 높이
const TOP_LIMIT = -38; // 코스 위쪽 경계
const EDGE_KICK = 22; // 양쪽 벽에 닿으면 안쪽으로 튕겨 내는 속도 (가장자리에 끼지 않게)
// 속도가 바뀌는 막대: 일정 시간마다 아래 속도 중 하나로 바뀐다. 회전 방향은 처음 정한 방향으로 고정한다.
const VARIABLE_SPEEDS = ['crawl', 'slow', 'mid', 'fast']; // 아주 느림~빠름 사이에서 바뀐다
const VARIABLE_MIN_STEPS = SPS * 0.8;
const VARIABLE_RANGE_STEPS = SPS * 1.4;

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
  crawl: [0.99996800017066634, 0.0079999146669397329],
  slow: [0.99988750210935917, 0.01499943750632809],
  mid: [0.99980000666657776, 0.01999866669333308],
  fast: [0.99968751627570263, 0.024997395914712332],
  faster: [0.99938756252348859, 0.034992854604336196],
  fastest: [0.99898767084784246, 0.044984814037660234],
};

// dir -1: 화면에서 반시계방향(화면은 y가 아래로 커져서 회전 부호가 반대로 보인다). 시계방향이면 순위 변동이 거의 없다.
// 마지막 구간: 길고 좁은 병목. 입구 폭(13)은 막대 반지름(26)의 절반 정도.
// 막대 축은 병목이 시작되는 지점의 왼쪽, 코스 바깥(왼쪽 대각선 벽 아래)에 있고, 좌우 같은 길이로 뻗어 반시계로 계속 돈다.
// 수평일 때 끝이 병목 오른쪽 벽에 닿아 막고, 기울면 틈이 생겨 빠져나갈 수 있다.
// bounce: 맞으면 표면 방향으로 더해 주는 튕김, maxHitSpeed: 맞은 직후 속도 상한(멀리 날아가지 않게)
const LANE = { left: 43.5, right: 56.5, top: 400, bottom: 470, funnelTop: 366 };
// 축 위치는 계산으로 정한다:
// - x: 막대가 수평일 때 끝(반지름 26 + 두께 0.8)이 병목 오른쪽 벽 안쪽 면에 딱 닿는 위치 (벽을 넘지 않아 오른쪽 벽에는 쐐기가 없다)
// - y: 막대가 그리는 원 전체가 왼쪽 대각선 벽 아래(코스 바깥)에 들어가는 높이 + 여유 → 막대는 병목 안에서만 코스와 만난다
const BAR_HALF = 26;
const BAR = { x: LANE.right - 0.6 - BAR_HALF - 0.8, y: 424, half: BAR_HALF, dir: -1, bounce: 4, maxHitSpeed: 28 };
const ENTRY_WALL_BOUNCE = 4; // 병목 입구 왼쪽 대각선 벽의 탄성 (막대와 벽 사이에 끼지 않고 튕겨 나가게)
const THROAT_WALL_BOUNCE = 10; // 병목 왼쪽 벽 윗부분(막대가 벽을 뚫고 나오는 구간)의 탄성: 몰린 구슬을 오른쪽(틈이 생기는 쪽)으로 튕긴다
const THROAT_BOUNCE_DEPTH = 26; // 병목 입구에서 이 깊이까지가 탄성 구간
const IMPACT_SPEED = 2; // 이보다 세게 부딪힐 때만 탄성 튕김을 준다 (벽에 얹혀 있을 때 계속 튀지 않게)
const EDGE_PIN = 5.6; // 핀 밭 바깥 핀 위치 (벽과 틈 4.2 > 구슬 지름 3)

/** 코스(고정). 핀·벽·회전 막대·결승선 */
export function buildCourse() {
  const pins = [];
  const walls = [];
  const spinners = [];
  // kick: 1이면 오른쪽, -1이면 왼쪽으로 튕겨 내는 벽
  // 범위 상자(min/max)는 충돌 검사를 건너뛰기 위한 것 (구슬이 상자 밖이면 닿을 수 없음)
  // 한쪽 면 벽: 코스 안쪽 법선(n)을 정해 두고, 구슬이 선을 넘어가도 항상 안쪽으로 되돌린다. 법선은 벽의 위쪽(화면 위) 또는 병목 안쪽.
  const sidedWall = (ax, ay, bx, by, bounce) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy);
    let nx = dy / len;
    let ny = -dx / len;
    // 대각선 벽은 위쪽, 세로 벽은 병목 안쪽을 향하게
    if (dx === 0) nx = ax < W / 2 ? 1 : -1, (ny = 0);
    else if (ny > 0) (nx = -nx), (ny = -ny);
    const pad = 0.6 + R + 0.1;
    walls.push({ ax, ay, bx, by, r: 0.6, kick: 0, n: [nx, ny], bounce, minX: Math.min(ax, bx) - pad - 6, maxX: Math.max(ax, bx) + pad + 6, minY: Math.min(ay, by) - pad - 6, maxY: Math.max(ay, by) + pad + 6 });
  };
  const wall = (ax, ay, bx, by, r = 0.6, kick = 0) => {
    const pad = r + R + 0.1;
    walls.push({ ax, ay, bx, by, r, kick, minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad, minY: Math.min(ay, by) - pad, maxY: Math.max(ay, by) + pad });
  };
  const pinField = (y0, y1, rowGap, colGap, r) => {
    let row = 0;
    for (let y = y0; y <= y1; y += rowGap, row++) {
      const offset = row % 2 ? colGap / 2 : 0;
      // 벽과 바깥 핀 사이는 구슬 지름보다 넓게 둔다 (끼임 방지)
      for (let x = EDGE_PIN + offset; x <= W - EDGE_PIN; x += colGap) pins.push({ x, y, r });
    }
  };
  // 회전 막대. vertical이면 세로로 시작 (가로 막대와 겹쳐 十자 풍차를 만든다)
  // group: 같은 group의 막대는 함께 돈다(속도가 바뀌는 풍차)
  const spinner = (cx, cy, half, speed, dir, vertical = false, group = null) => {
    const [c, s] = ROT[speed];
    spinners.push({ cx, cy, half, c, s: s * dir, dx: vertical ? 0 : 1, dy: vertical ? 1 : 0, omega: (s * dir) / DT, r: 0.8, group });
  };
  let groups = 0;
  const windmill = (cx, cy, half, speed, dir, variable = false) => {
    const group = variable ? groups++ : null;
    spinner(cx, cy, half, speed, dir, false, group);
    spinner(cx, cy, half, speed, dir, true, group);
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
  // 병목 + 모이는 문: 깔때기 출구를 문이 막고 있다가, 모두 모이거나 첫 구슬 도착 후 일정 시간이 지나면 열린다.
  // 흩어져 있던 무리가 한데 모였다가 쏟아지므로 여기서부터 순위가 크게 뒤집힌다.
  wall(0, 172, 44, 198);
  wall(W, 172, W - 44, 198);
  const gates = [{ ax: 42, ay: 199, bx: 58, by: 199, r: 0.8, zoneY: 160, maxWaitSteps: Math.round(SPS * 3.5) }];
  // 풍차 두 개: 팔에 걸리면 위로 끌려 올라가 크게 늦어지고, 운 좋으면 바로 빠져나간다
  windmill(30, 222, 12, 'slow', -1);
  windmill(70, 222, 12, 'slow', 1);
  pins.push({ x: 50, y: 212, r: 2.2 }, { x: 50, y: 236, r: 1.6 });
  // 세 갈래 길: 가운데는 선반을 지그재그로 지나야 해서 느리고, 양옆은 빠르다
  wall(33, 250, 33, 300, 0.6);
  wall(67, 250, 67, 300, 0.6);
  wall(34, 258, 60, 265);
  wall(66, 272, 40, 279);
  wall(34, 286, 60, 293);
  for (const [x, y] of [[10, 262], [22, 276], [10, 290], [90, 262], [78, 276], [90, 290]]) pins.push({ x, y, r: 1.4 });
  // 핀 밭 2 (촘촘)
  pinField(306, 340, 5.5, 7, 0.8);
  // 회전 막대 2
  spinner(20, 352, 9, 'fast', 1);
  spinner(50, 352, 9, 'slow', -1);
  spinner(80, 352, 9, 'fast', 1);
  // 마지막 구간: 양쪽 대각선 벽 → 길고 좁은 병목. 병목 주변 벽은 '한쪽 면 벽'이라 구슬은 언제나 코스 안쪽으로만 밀려난다
  // (막대에 밀려 벽 선을 넘어가더라도 벽을 통과하지 못하고 안쪽으로 되돌아온다).
  sidedWall(0, LANE.funnelTop, LANE.left, LANE.top, ENTRY_WALL_BOUNCE); // 왼쪽 대각선 (탄성)
  sidedWall(W, LANE.funnelTop, LANE.right, LANE.top, 0); // 오른쪽 대각선
  sidedWall(LANE.left, LANE.top, LANE.left, LANE.top + THROAT_BOUNCE_DEPTH, THROAT_WALL_BOUNCE); // 병목 왼쪽 벽 윗부분 (탄성)
  sidedWall(LANE.left, LANE.top + THROAT_BOUNCE_DEPTH, LANE.left, LANE.bottom, 0); // 병목 왼쪽 벽 아랫부분
  sidedWall(LANE.right, LANE.top, LANE.right, LANE.bottom, 0); // 병목 오른쪽 벽 (막대가 수평일 때 끝이 닿는 벽)
  spinner(BAR.x, BAR.y, BAR.half, 'mid', BAR.dir, false, groups++);
  Object.assign(spinners[spinners.length - 1], { bounce: BAR.bounce, maxHitSpeed: BAR.maxHitSpeed });
  // 양쪽 벽: 닿으면 안쪽으로 튕겨 낸다
  wall(0, -40, 0, 480, 0.5, 1);
  wall(W, -40, W, 480, 0.5, -1);

  const bands = new Map();
  for (const p of pins) {
    const b = Math.floor(p.y / BAND);
    if (!bands.has(b)) bands.set(b, []);
    bands.get(b).push(p);
  }
  return { pins, walls, spinners, gates, bands, lane: { left: LANE.left, right: LANE.right }, finishY: LANE.bottom + 6, height: LANE.bottom + 26 };
}

/**
 * 한쪽 면 벽 충돌. 벽 선을 넘어간 구슬도(최대 6칸 깊이까지) 안쪽으로 되돌리므로 벽을 통과할 수 없다.
 * 세게 부딪히면 탄성(bounce)만큼 더 튕겨 낸다. 벽 끝부분은 일반 벽처럼 처리한다.
 */
function collideSided(m, w, stats, count = false) {
  const abx = w.bx - w.ax;
  const aby = w.by - w.ay;
  const t = ((m.x - w.ax) * abx + (m.y - w.ay) * aby) / (abx * abx + aby * aby);
  if (t < 0 || t > 1) return collideSegment(m, w.ax, w.ay, w.bx, w.by, w.r, 0, 0);
  const [nx, ny] = w.n;
  const dist = (m.x - w.ax) * nx + (m.y - w.ay) * ny;
  const lim = R + w.r;
  if (dist >= lim || dist < -6) return false;
  if (dist < 0 && count) stats.crossed += 1; // 마무리 단계에서도 벽 선을 넘어가 있던 경우 (되돌림)
  m.x += nx * (lim - dist);
  m.y += ny * (lim - dist);
  const vn = m.vx * nx + m.vy * ny;
  if (vn < 0) {
    const tx = m.vx - vn * nx;
    const ty = m.vy - vn * ny;
    const kick = -vn > IMPACT_SPEED ? w.bounce : 0;
    m.vx = tx * (1 - FRICTION) - vn * E_WALL * nx + kick * nx;
    m.vy = ty * (1 - FRICTION) - vn * E_WALL * ny + kick * ny;
  }
  return true;
}

/** 회전 막대 양 끝점. 축에서 한쪽으로 half, 반대쪽으로 back(없으면 half)만큼 뻗는다. */
export function spinnerEnds(s) {
  const back = s.back ?? s.half;
  return [s.cx - s.dx * back, s.cy - s.dy * back, s.cx + s.dx * s.half, s.cy + s.dy * s.half];
}

/** 원(cx,cy)과 구슬 충돌 처리. vx,vy: 표면 속도(회전 막대). */
function collide(m, px, py, dist2Limit, sx = 0, sy = 0, bounce = 0) {
  // bounce는 세게 부딪힐 때만 (얹혀 있을 때 계속 튀지 않게)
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
    const kick = -vn > IMPACT_SPEED ? bounce : 0;
    m.vx = sx + tx * (1 - FRICTION) - vn * E_WALL * nx + kick * nx;
    m.vy = sy + ty * (1 - FRICTION) - vn * E_WALL * ny + kick * ny;
  }
  return true;
}

/** 선분(캡슐)과 충돌: 가장 가까운 점을 원처럼 처리 */
function collideSegment(m, ax, ay, bx, by, r, sx, sy, bounce = 0) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = ((m.x - ax) * abx + (m.y - ay) * aby) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return collide(m, ax + abx * t, ay + aby * t, R + r, sx, sy, bounce);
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
  // 속도가 바뀌는 풍차 묶음: 다음 변경 step과 현재 회전량
  const groupState = new Map();
  for (const s of spinners) {
    if (s.group === null || groupState.has(s.group)) continue;
    groupState.set(s.group, { next: 0, c: s.c, s: s.s, dir: s.s < 0 ? -1 : 1 });
  }
  // 문 상태: firstArrival(첫 구슬이 문 앞 구역에 들어온 step), openAt(열린 step)
  const gates = course.gates.map((g) => ({ ...g, firstArrival: null, openAt: null }));
  const finished = [];
  let stepCount = 0;
  // 점검용: 구슬 중심이 벽 선을 넘어갔다가 되돌려진 횟수, 마지막 막대와 벽에 동시에 닿은 횟수
  const stats = { crossed: 0, pinch: 0 };

  function step() {
    stepCount += 1;
    // 회전 막대 회전 (상수 회전 행렬 + 길이 보정)
    for (const g of groupState.values()) {
      if (stepCount < g.next) continue;
      const [c, sn] = ROT[VARIABLE_SPEEDS[Math.floor(random() * VARIABLE_SPEEDS.length)]];
      g.c = c;
      g.s = sn * g.dir;
      g.next = stepCount + VARIABLE_MIN_STEPS + Math.floor(random() * VARIABLE_RANGE_STEPS);
    }
    for (const s of spinners) {
      if (s.group !== null) {
        const g = groupState.get(s.group);
        s.c = g.c;
        s.s = g.s;
        s.omega = g.s / DT;
      }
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
      let wallHit = false;
      for (const w of course.walls) {
        if (m.x < w.minX || m.x > w.maxX || m.y < w.minY || m.y > w.maxY) continue;
        const touched = w.n ? collideSided(m, w, stats) : collideSegment(m, w.ax, w.ay, w.bx, w.by, w.r, 0, 0);
        if (touched && !w.kick) wallHit = true;
        if (touched && w.kick) {
          m.vx = w.kick > 0 ? Math.max(m.vx, EDGE_KICK) : Math.min(m.vx, -EDGE_KICK);
        }
      }
      for (const g of gates) if (g.openAt === null) collideSegment(m, g.ax, g.ay, g.bx, g.by, g.r, 0, 0);
      for (const s of spinners) {
        if (m.y < s.cy - s.half - 3 || m.y > s.cy + s.half + 3) continue;
        const [ax, ay, bx, by] = spinnerEnds(s);
        // 접촉점의 표면 속도 = ω × (접촉점 - 중심). 접촉점은 구슬 중심에서 가장 가까운 막대 위의 점으로 근사
        const abx = bx - ax;
        const aby = by - ay;
        let t = ((m.x - ax) * abx + (m.y - ay) * aby) / (abx * abx + aby * aby);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + abx * t - s.cx;
        const qy = ay + aby * t - s.cy;
        const hit = collideSegment(m, ax, ay, bx, by, s.r, -s.omega * qy, s.omega * qx, s.bounce ?? 0);
        if (hit && s.maxHitSpeed && wallHit) stats.pinch += 1;
        // 긴 막대 끝은 매우 빨라서 구슬이 코스 위쪽까지 날아가지 않도록 맞은 직후 속도를 제한한다
        if (hit && s.maxHitSpeed) {
          const v2 = m.vx * m.vx + m.vy * m.vy;
          if (v2 > s.maxHitSpeed * s.maxHitSpeed) {
            const k = s.maxHitSpeed / Math.sqrt(v2);
            m.vx *= k;
            m.vy *= k;
          }
        }
      }
    }
    // 안전장치: 어떤 경우에도 코스 밖(양쪽 벽 너머)으로 나가지 않게 되돌린다 (긴 막대에 벽 쪽으로 밀릴 때 등)
    for (const m of marbles) {
      if (m.done) continue;
      if (m.x < R + 0.5) {
        m.x = R + 0.5;
        if (m.vx < 0) m.vx = -m.vx * E_WALL;
      } else if (m.x > W - R - 0.5) {
        m.x = W - R - 0.5;
        if (m.vx > 0) m.vx = -m.vx * E_WALL;
      }
      // 코스 위쪽 경계 (출발 상자 위로 날아가지 않게)
      if (m.y < TOP_LIMIT) {
        m.y = TOP_LIMIT;
        if (m.vy < 0) m.vy = -m.vy * E_WALL;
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
    // 문 열림: 남은 구슬이 모두 문 앞 구역에 들어왔거나, 첫 구슬이 온 뒤 정해진 시간이 지나면
    for (const g of gates) {
      if (g.openAt !== null) continue;
      let arrived = 0;
      let alive = 0;
      for (const m of marbles) {
        if (m.done) continue;
        alive += 1;
        if (m.y > g.zoneY) arrived += 1;
      }
      if (arrived && g.firstArrival === null) g.firstArrival = stepCount;
      if (g.firstArrival !== null && (arrived === alive || stepCount - g.firstArrival >= g.maxWaitSteps)) g.openAt = stepCount;
    }
    // 마무리: 막대나 다른 구슬에 밀려 한쪽 면 벽 안으로 들어간 구슬을 같은 단계 안에서 되돌린다 (화면에 벽 속 구슬이 보이지 않게)
    for (const m of marbles) {
      if (m.done) continue;
      for (const w of course.walls) {
        if (!w.n || m.x < w.minX || m.x > w.maxX || m.y < w.minY || m.y > w.maxY) continue;
        collideSided(m, w, stats, true);
      }
    }
    // 도착 판정과 끼임 방지
    for (const m of marbles) {
      if (m.done) continue;
      // 결승은 병목 안에서 넘었을 때만 인정한다. 병목 밖이면(계산 오차 등) 병목 안으로 되돌린다.
      if (m.y > course.finishY && (m.x < course.lane.left || m.x > course.lane.right)) {
        m.x = m.x < course.lane.left ? course.lane.left + R + 0.6 : course.lane.right - R - 0.6;
        m.y = course.finishY - 4;
        m.vx = 0;
        continue;
      }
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
    gates,
    course,
    stats,
    finished,
    step,
    get stepCount() {
      return stepCount;
    },
  };
}

/**
 * 서버에서 결과 확정.
 * - mode 'first': 먼저 도착한 need명이 당첨 (도착 순서 = 순위)
 * - mode 'last' : 늦게 도착한 need명이 당첨. count - need명이 도착한 순간 남은 need명이 당첨이며,
 *                 그 순간 가장 뒤에 있는 구슬이 1등(꼴찌)이다.
 * 반환: { order: 당첨 구슬 번호(순위순), keyStep: 승부가 갈리는 순간(느린 재생 기준), endStep }
 */
export function runRace(seed, count, need, mode = 'first') {
  const race = createRace(seed, count);
  const target = mode === 'last' ? count - need : need;
  while (race.finished.length < target && race.stepCount < MAX_STEPS) race.step();
  const rest = race.marbles.filter((m) => !m.done);
  let order;
  if (mode === 'last') {
    // 남은 구슬 중 위에 있을수록(늦을수록) 앞 순위. 시간 초과로 더 많이 남았으면 가장 뒤의 need명
    order = rest.sort((a, b) => a.y - b.y || a.i - b.i).slice(0, need).map((m) => m.i);
    // 같은 순간에 여러 구슬이 결승선을 넘어 남은 구슬이 모자라면, 가장 늦게 들어온 구슬로 채운다
    for (let k = race.finished.length - 1; order.length < need && k >= 0; k--) order.push(race.finished[k]);
  } else {
    order = race.finished.slice(0, need);
    // 시간 초과: 남은 구슬은 더 아래에 있는 순서로
    if (order.length < need) order = [...order, ...rest.sort((a, b) => b.y - a.y || a.i - b.i).map((m) => m.i)].slice(0, need);
  }
  const keyStep = mode === 'first' ? (race.marbles[order[0]].finishStep ?? race.stepCount) : race.stepCount;
  return { order, keyStep, endStep: race.stepCount };
}

// ---------------------------------------------------------------- 재생 시간표
// 승부가 갈리는 순간(keyStep) 직전 2.5초는 느리게 재생해 긴장감을 준다. 모든 기기가 같은 표로 재생한다.
const SLOW_STEPS = SPS * 2.5;
const SLOW_RATE = 0.35;

export function timeline(firstStep, endStep, fast = 1) {
  // firstStep: 느린 재생이 끝나는 순간(승부가 갈리는 step). fast: 그 전 구간 재생 배속
  const a = Math.max(0, firstStep - SLOW_STEPS);
  const aMs = (a / SPS / fast) * 1000;
  const slowMs = ((firstStep - a) / SPS / SLOW_RATE) * 1000;
  const msAt = (stepN) => {
    if (stepN <= a) return (stepN / SPS / fast) * 1000;
    if (stepN <= firstStep) return aMs + ((stepN - a) / SPS / SLOW_RATE) * 1000;
    return aMs + slowMs + ((stepN - firstStep) / SPS) * 1000;
  };
  const stepAt = (ms) => {
    if (ms <= 0) return 0;
    if (ms <= aMs) return Math.floor((ms / 1000) * SPS * fast);
    if (ms <= aMs + slowMs) return Math.floor(a + ((ms - aMs) / 1000) * SPS * SLOW_RATE);
    return Math.floor(firstStep + ((ms - aMs - slowMs) / 1000) * SPS);
  };
  return { msAt, stepAt, totalMs: msAt(endStep), slowFrom: a };
}

/**
 * 승부가 갈리기 전 구간의 재생 배속. 막대에 막혀 오래 걸린 판도 적당한 길이로 보여 주도록 판마다 정한다.
 * - 먼저 도착: 보통 1배속, 승부가 갈리는 시점이 24초를 넘으면 그만큼 빠르게(최대 4배)
 * - 늦게 도착: 마지막 구슬들을 기다려야 해서 최소 1.8배, 약 22초 안에 보여 주도록(최대 4배)
 * 서버와 화면이 같은 값을 계산해야 하므로 keyStep만으로 정한다.
 */
export const fastRate = (mode, keyStep = 0) => {
  const [min, target] = mode === 'last' ? [1.8, 22] : [1, 24];
  return Math.min(4, Math.max(min, keyStep / SPS / target));
};
