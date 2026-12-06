// 선물교환식: 각자 준비해 온 선물의 힌트를 폰에 적어 두면, 힌트를 보고 다른 사람의 선물을 고른다.
// - 힌트를 적으면 선물 번호가 정해진다. 실제 선물에 그 번호를 붙여 두면, 누가 보낸 선물인지 숨겨도 번호로 바로 주고받을 수 있다.
// - 단계: collect(힌트 받기) → pick(고르기) → done(끝). 고르는 순서는 진행자가 현장에서 말로 정한다(앱은 순서를 강제하지 않음).
// - 고르기 단계에서도 진행자가 [폰에서 고르기]를 열었을 때만 참가자가 폰으로 고를 수 있다. 부른 사람이 고를 때만 열고,
//   [한 명이 고르면 자동으로 닫기]가 켜져 있으면 누군가 고르는 순간 닫힌다. 진행자의 [대신 골라 주기]는 언제든 된다.
// - 선물을 등록한 사람만 한 번 고를 수 있고, 자기 선물은 고를 수 없다. 가장 먼저 고른 사람이 가져간다.
// - 마지막 한 사람에게 자기 선물만 남게 되는 선택은 막는다(남은 선물 수 = 아직 안 고른 사람 수가 항상 같으므로 이 경우만 막으면 된다).
// - 보낸 사람 공개 여부는 진행자가 정한다. 비공개면 참가자·보드에는 보낸 사람을 보내지 않는다(진행자에게는 항상 보임).
// - 힌트 받기 단계에서는 다른 사람의 힌트·목록을 참가자·보드에 보내지 않는다(등록 개수만). 방금 폰을 만진 사람이 누구인지로
//   선물 주인을 짐작하지 못하게 하려는 것. 진행자가 [등록 중에도 힌트 보이기]를 켜면 보인다. 고르기 단계부터는 항상 보인다.
// 서버를 다시 켜도 힌트·고른 결과가 남도록 저장한다(진행자 폰 자동 백업에도 포함).

const STATUSES = ['collect', 'pick', 'done'];
const MAX_HINT = 60;
const MAX_GIFTS = 100;
const clean = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_HINT) : '');

export function createGift(ctx) {
  const state = { status: 'collect', showOwner: false, previewHints: false, pickOpen: false, autoClose: true };
  // 보낸 사람 clientId -> { no, hint, pickedBy, pickedAt }. 한 사람당 선물 하나.
  const gifts = new Map();
  let nextNo = 1; // 지운 번호는 다시 쓰지 않는다(이미 선물에 붙여 둔 번호와 헷갈리지 않게)

  const nameOnly = (id) => ctx.profileOf(id).name || '이름 없음';
  const byNo = (no) => [...gifts].find(([, g]) => g.no === no);
  const pickedGiftOf = (id) => [...gifts].find(([, g]) => g.pickedBy === id);

  /** 이 사람이 이 선물을 가져가면 마지막 한 사람에게 자기 선물만 남는지 */
  const strands = (pickerId, ownerId) => {
    const pickers = [...gifts.keys()].filter((id) => id !== pickerId && !pickedGiftOf(id));
    const left = [...gifts].filter(([id, g]) => id !== ownerId && !g.pickedBy);
    return pickers.length === 1 && left.length === 1 && left[0][0] === pickers[0];
  };

  /** 고르기 검사. 문제가 있으면 오류 문구, 없으면 null */
  const pickError = (pickerId, no) => {
    const found = byNo(no);
    if (!found) return '없는 선물입니다.';
    const [ownerId, gift] = found;
    if (!gifts.has(pickerId)) return '선물을 등록한 분만 고를 수 있어요.';
    if (pickedGiftOf(pickerId)) return '이미 선물을 골랐어요.';
    if (gift.pickedBy) return '방금 다른 분이 고른 선물이에요. 다른 선물을 골라 주세요.';
    if (ownerId === pickerId) return '내 선물은 고를 수 없어요.';
    if (strands(pickerId, ownerId)) return '이 선물을 고르면 마지막 분에게 자기 선물만 남아요. 다른 선물을 골라 주세요.';
    return null;
  };

  const sorted = () => [...gifts].sort(([, a], [, b]) => a.no - b.no);

  const game = {
    name: 'gift',

    snapshot: () => ({ ...state, nextNo, gifts: [...gifts] }),
    restore(data) {
      state.status = STATUSES.includes(data.status) ? data.status : 'collect';
      state.showOwner = !!data.showOwner;
      state.previewHints = !!data.previewHints;
      state.pickOpen = !!data.pickOpen;
      state.autoClose = data.autoClose !== false;
      gifts.clear();
      for (const e of Array.isArray(data.gifts) ? data.gifts.slice(0, MAX_GIFTS) : []) {
        const [id, g] = Array.isArray(e) ? e : [];
        if (typeof id !== 'string' || !g || !Number.isInteger(g.no) || !clean(g.hint)) continue;
        gifts.set(id, { no: g.no, hint: clean(g.hint), pickedBy: typeof g.pickedBy === 'string' ? g.pickedBy : null, pickedAt: Number(g.pickedAt) || null });
      }
      const maxNo = Math.max(0, ...[...gifts.values()].map((g) => g.no));
      nextNo = Math.max(Number.isInteger(data.nextNo) ? data.nextNo : 1, maxNo + 1);
    },

    view(socket) {
      const { clientId, isAdmin } = socket.data;
      const mine = gifts.get(clientId);
      const myPick = pickedGiftOf(clientId);
      const owner = state.showOwner || isAdmin;
      // 힌트 받기 중에는 목록을 숨긴다(내 선물만). 진행자에게는 항상 보임
      const listHidden = state.status === 'collect' && !state.previewHints && !isAdmin;
      const view = {
        ...state,
        listHidden,
        total: gifts.size,
        pickedCount: [...gifts.values()].filter((g) => g.pickedBy).length,
        gifts: sorted()
          .filter(([id]) => !listHidden || id === clientId)
          .map(([id, g]) => ({
            no: g.no,
            hint: g.hint,
            owner: owner ? nameOnly(id) : null,
            picker: g.pickedBy ? nameOnly(g.pickedBy) : null,
            pickerFace: g.pickedBy ? ctx.faceOf(g.pickedBy) : null,
            pickedAt: g.pickedAt,
            mine: id === clientId,
            pickedByMe: g.pickedBy === clientId,
          })),
        me: {
          no: mine?.no ?? null,
          hint: mine?.hint ?? '',
          myGiftPicker: mine?.pickedBy ? nameOnly(mine.pickedBy) : null, // 내 선물을 가져간 사람
          picked: myPick ? myPick[1].no : null,
          canPick: state.status === 'pick' && state.pickOpen && !!mine && !myPick,
        },
      };
      if (isAdmin) {
        view.adminGifts = sorted().map(([id, g]) => ({ no: g.no, ownerId: id, connected: ctx.isConnected(id), pickedById: g.pickedBy }));
        // 아직 안 고른 사람(선물 등록한 사람 중) / 이름은 있지만 선물을 등록하지 않은 사람
        view.waiting = [...gifts.keys()].filter((id) => !pickedGiftOf(id)).map((id) => ({ id, name: nameOnly(id) }));
        view.unregistered = [...ctx.profiles]
          .filter(([id, p]) => p.name && !gifts.has(id))
          .map(([id, p]) => ({ id, name: p.name, team: p.team, connected: ctx.isConnected(id) }));
      }
      return view;
    },

    attach(socket) {
      const { clientId } = socket.data;

      // 힌트 등록·수정 (힌트 받기 단계에서만)
      socket.on('gift:hint', (input, ack) => {
        const hint = clean(input);
        if (state.status !== 'collect') return ack?.({ ok: false, error: '지금은 힌트를 등록할 수 없어요.' });
        if (!ctx.profileOf(clientId).name) return ack?.({ ok: false, error: '먼저 이름을 등록해 주세요.' });
        if (!hint) return ack?.({ ok: false, error: '힌트를 적어 주세요.' });
        const gift = gifts.get(clientId);
        if (gift) gift.hint = hint;
        else {
          if (gifts.size >= MAX_GIFTS) return ack?.({ ok: false, error: '더 등록할 수 없어요.' });
          gifts.set(clientId, { no: nextNo++, hint, pickedBy: null, pickedAt: null });
        }
        ack?.({ ok: true, no: gifts.get(clientId).no });
        ctx.broadcast(game);
      });

      socket.on('gift:withdraw', (ack) => {
        if (state.status !== 'collect' || !gifts.has(clientId)) return ack?.({ ok: false, error: '지금은 취소할 수 없어요.' });
        gifts.delete(clientId);
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 선물 고르기 (먼저 도착한 사람이 가져간다)
      socket.on('gift:pick', (no, ack) => {
        if (state.status !== 'pick') return ack?.({ ok: false, error: '지금은 선물을 고를 수 없어요.' });
        if (!state.pickOpen) return ack?.({ ok: false, error: '진행자가 고르기를 열면 고를 수 있어요.' });
        const error = pickError(clientId, no);
        if (error) return ack?.({ ok: false, error });
        Object.assign(byNo(no)[1], { pickedBy: clientId, pickedAt: Date.now() });
        if (state.autoClose) state.pickOpen = false;
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'gift:status', (status) => {
        if (!STATUSES.includes(status)) return;
        if (status !== state.status) state.pickOpen = false; // 단계가 바뀌면 고르기는 닫힌 채로 시작
        state.status = status;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'gift:showOwner', (on) => {
        state.showOwner = !!on;
        ctx.broadcast(game);
      });

      // 폰에서 고르기 열기/닫기, 한 명이 고르면 자동으로 닫기
      ctx.onAdmin(socket, 'gift:pickOpen', (on) => {
        if (state.status !== 'pick') return;
        state.pickOpen = !!on;
        ctx.broadcast(game);
      });
      ctx.onAdmin(socket, 'gift:autoClose', (on) => {
        state.autoClose = !!on;
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'gift:previewHints', (on) => {
        state.previewHints = !!on;
        ctx.broadcast(game);
      });

      // 진행자가 대신 골라 주기 (폰이 없거나 조작이 어려운 분)
      ctx.onAdmin(socket, 'gift:assign', (no, pickerId, ack) => {
        const error = pickError(pickerId, no);
        if (error) return ack?.({ ok: false, error });
        Object.assign(byNo(no)[1], { pickedBy: pickerId, pickedAt: Date.now() });
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 고른 것 취소 (잘못 누른 경우)
      ctx.onAdmin(socket, 'gift:unpick', (no) => {
        const found = byNo(no);
        if (!found) return;
        Object.assign(found[1], { pickedBy: null, pickedAt: null });
        ctx.broadcast(game);
      });

      // 힌트 고치기 (오타, 너무 직접적인 힌트 등)
      ctx.onAdmin(socket, 'gift:editHint', (no, input, ack) => {
        const found = byNo(no);
        const hint = clean(input);
        if (!found || !hint) return ack?.({ ok: false, error: '힌트를 적어 주세요.' });
        found[1].hint = hint;
        ack?.({ ok: true });
        ctx.broadcast(game);
      });

      // 선물 하나 지우기 (아무도 고르지 않은 선물만)
      ctx.onAdmin(socket, 'gift:remove', (no) => {
        const found = byNo(no);
        if (!found || found[1].pickedBy || pickedGiftOf(found[0])) return;
        gifts.delete(found[0]);
        ctx.broadcast(game);
      });

      ctx.onAdmin(socket, 'gift:reset', () => {
        gifts.clear();
        nextNo = 1;
        Object.assign(state, { status: 'collect', showOwner: false, previewHints: false, pickOpen: false, autoClose: true });
        ctx.broadcast(game);
      });
    },
  };
  return game;
}
