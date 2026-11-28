// 미니게임 '실시간 투표 / OX 퀴즈': 진행자가 질문을 내면 참가자가 폰으로 답한다.
// - 객관식(choice): 보기 중 하나를 고른다. 퀴즈라면 진행자가 정답을 표시할 수 있다.
// - 주관식(text): 답을 직접 적는다. 같은 답끼리 묶어 많이 나온 순서로 집계한다.
// - 지목하기(pick): 참가자 중 한 명을 고른다(자기 자신은 못 고름). 많이 지목된 순서로 집계한다.
// 마감 전까지는 답을 바꿀 수 있고, 집계 결과는 마감 후에 참가자에게 공개된다.

const KINDS = ['choice', 'text', 'pick'];
const MAX_OPTIONS = 6;
const MAX_ANSWER = 30;
const MAX_PRESETS = 50;
const text = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
// 띄어쓰기·대소문자만 다른 답은 같은 답으로 본다.
const answerKey = (v) => v.replace(/\s/g, '').toLowerCase();

export function createPoll(ctx) {
  // status: idle | open | closed,  kind: choice | text | pick
  // answer: 정답 보기 번호(객관식 퀴즈일 때만, 없으면 null)
  const state = { round: 0, status: 'idle', kind: 'choice', question: '', options: [], answer: null };
  const votes = new Map(); // clientId -> 보기 번호(객관식), 적은 답(주관식), 후보 번호(지목하기)
  // 지목하기 후보(clientId). 진행 중에 들어온 사람도 뒤에 붙인다. 번호가 바뀌지 않도록 빼지는 않는다.
  // 참가자에게는 clientId 대신 번호만 보낸다(clientId를 알면 그 사람인 척 접속할 수 있다).
  let candidates = [];
  // 진행자가 미리 준비해 둔 질문 목록 (서버 재시작 후에도 유지)
  let presets = []; // { id, kind, question, options, used }

  // 지금 접속해 있고 이름을 등록한 참가자를 후보에 더한다. (공용 보드 제외)
  const addConnectedCandidates = () => {
    for (const s of ctx.io.sockets.sockets.values()) {
      const id = s.data.clientId;
      if (s.data.isBoard || !ctx.profileOf(id).name || candidates.includes(id)) continue;
      candidates.push(id);
    }
  };

  // 질문 입력 검증. 올바르지 않으면 null.
  const parseQuestion = (input) => {
    const kind = KINDS.includes(input?.kind) ? input.kind : 'choice';
    let options = [];
    if (kind === 'choice') {
      options = Array.isArray(input?.options) ? input.options.map((o) => text(o, 20)).filter(Boolean) : [];
      if (options.length < 2 || options.length > MAX_OPTIONS) return null;
    }
    return { kind, question: text(input?.question, 100), options };
  };

  // 주관식 집계: 같은 답끼리 묶어 많이 나온 순서로. 표기는 먼저 제출된 것을 따른다.
  const groupAnswers = (clientId, withVoters) => {
    const groups = new Map();
    for (const [id, value] of votes) {
      const key = answerKey(value);
      if (!groups.has(key)) groups.set(key, { text: value, ids: [] });
      groups.get(key).ids.push(id);
    }
    return [...groups.values()]
      .sort((a, b) => b.ids.length - a.ids.length)
      .map((g) => ({
        text: g.text,
        count: g.ids.length,
        mine: g.ids.includes(clientId),
        ...(withVoters && { voters: g.ids.map((id) => ctx.nameOf(id)) }),
      }));
  };

  // 지목하기 집계: 한 표 이상 받은 사람만, 많이 지목된 순서로.
  const pickResults = (clientId, withVoters) =>
    candidates
      .map((id, index) => {
        const ids = [...votes].filter(([, v]) => v === index).map(([voter]) => voter);
        return {
          index,
          name: ctx.nameOf(id),
          count: ids.length,
          mine: votes.get(clientId) === index,
          me: id === clientId,
          ...(withVoters && { voters: ids.map((voter) => ctx.nameOf(voter)) }),
        };
      })
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));

  const game = {
    name: 'poll',

    snapshot: () => ({ presets }),
    restore(data) {
      presets = Array.isArray(data.presets) ? data.presets : [];
    },

    view(socket) {
      const closed = state.status === 'closed';
      const { isAdmin, clientId } = socket.data;
      const visible = closed || isAdmin;
      const view = {
        ...state,
        answer: visible ? state.answer : null,
        myChoice: votes.get(clientId) ?? null,
        total: votes.size,
        counts: null,
        answers: null,
      };
      if (state.kind === 'pick') {
        if (state.status === 'open') addConnectedCandidates();
        view.candidates = candidates.map((id) => ctx.nameOf(id));
        view.myIndex = candidates.indexOf(clientId);
        if (visible) view.picks = pickResults(clientId, isAdmin);
        if (isAdmin) view.presets = presets;
        return view;
      }
      if (state.kind === 'text') {
        if (visible) view.answers = groupAnswers(clientId, isAdmin);
        if (isAdmin) view.presets = presets;
        return view;
      }
      if (visible) {
        view.counts = state.options.map((_, i) => [...votes.values()].filter((v) => v === i).length);
      }
      if (isAdmin) {
        view.voters = state.options.map((_, i) =>
          [...votes].filter(([, v]) => v === i).map(([id]) => ctx.nameOf(id)),
        );
      }
      if (isAdmin) view.presets = presets;
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      socket.on('poll:vote', (value) => {
        if (state.status !== 'open') return;
        if (state.kind === 'text') {
          const answer = text(value, MAX_ANSWER);
          if (!answer) return;
          votes.set(clientId, answer);
        } else if (state.kind === 'pick') {
          if (!Number.isInteger(value) || value < 0 || value >= candidates.length) return;
          if (candidates[value] === clientId) return; // 자기 자신은 지목할 수 없다
          votes.set(clientId, value);
        } else {
          if (!Number.isInteger(value) || value < 0 || value >= state.options.length) return;
          votes.set(clientId, value);
        }
        ctx.broadcast(game);
      });

      // 질문 시작. presetId를 함께 보내면 준비한 질문을 그대로 시작하고 '진행함'으로 표시한다.
      ctx.onAdmin(socket, 'poll:open', (input) => {
        const preset = presets.find((p) => p.id === input?.presetId);
        const q = preset ?? parseQuestion(input);
        if (!q) return;
        if (preset) preset.used = true;
        votes.clear();
        state.round += 1;
        state.status = 'open';
        state.kind = q.kind;
        state.question = q.question;
        state.options = [...q.options];
        state.answer = null;
        candidates = [];
        if (q.kind === 'pick') addConnectedCandidates();
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'poll:presetAdd', (input) => {
        const q = parseQuestion(input);
        if (!q || !q.question || presets.length >= MAX_PRESETS) return;
        presets.push({ id: `${Date.now()}-${presets.length}`, ...q, used: false });
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'poll:presetRemove', (id) => {
        presets = presets.filter((p) => p.id !== id);
        ctx.broadcast(game);
      });

      // 순서 바꾸기 (dir: -1 위로, 1 아래로)
      ctx.onAdmin(socket, 'poll:presetMove', (id, dir) => {
        const i = presets.findIndex((p) => p.id === id);
        const j = i + (dir === -1 ? -1 : 1);
        if (i < 0 || j < 0 || j >= presets.length) return;
        [presets[i], presets[j]] = [presets[j], presets[i]];
        ctx.broadcast(game);
      });

      // '진행함' 표시를 모두 지운다 (리허설 후 실전 전에)
      ctx.onAdmin(socket, 'poll:presetResetUsed', () => {
        presets.forEach((p) => (p.used = false));
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'poll:close', () => {
        if (state.status !== 'open') return;
        state.status = 'closed';
        ctx.broadcast(game);
      });

      // 정답 표시 (같은 보기를 다시 고르면 해제). 객관식에서만 쓴다.
      ctx.onAdmin(socket, 'poll:answer', (index) => {
        if (state.status === 'idle' || state.kind !== 'choice') return;
        if (!Number.isInteger(index) || index < 0 || index >= state.options.length) return;
        state.answer = state.answer === index ? null : index;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'poll:reset', () => {
        votes.clear();
        candidates = [];
        Object.assign(state, { status: 'idle', kind: 'choice', question: '', options: [], answer: null });
        ctx.broadcast(game);
      });
    },
  };

  return game;
}
