import { useState } from 'react';
import { setProfile, useStore } from '../lib/socket.js';

/** 이름 + 팀(선택) 입력. 팀을 입력하면 팀전과 팀 점수판에 그 팀으로 참여한다. */
export function NameForm(props) {
  const name = useStore('name');
  const team = useStore('team');
  // 서버가 정보를 바꿔 주면(진행자의 팀 수정 등) 입력값도 새로 맞춘다.
  return <Form key={`${name}|${team}`} name={name} team={team} {...props} />;
}

function Form({ name, team, submitLabel = '저장' }) {
  const teams = useStore('score')?.teams ?? [];
  const [nameValue, setNameValue] = useState(name);
  const [teamValue, setTeamValue] = useState(team);
  const nextName = nameValue.trim();
  const nextTeam = teamValue.trim().replace(/\s+/g, ' ');
  const changed = nextName !== name || nextTeam !== team;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (nextName) setProfile(nextName, nextTeam);
      }}
    >
      <input
        className="input"
        value={nameValue}
        onChange={(e) => setNameValue(e.target.value)}
        placeholder="이름"
        maxLength={20}
        enterKeyHint="next"
      />
      <input
        className="input"
        value={teamValue}
        onChange={(e) => setTeamValue(e.target.value)}
        placeholder="팀 (선택, 예: 1팀)"
        maxLength={20}
        list="team-names"
        enterKeyHint="done"
      />
      {/* 이미 있는 팀 이름을 제안해 오타로 팀이 갈라지는 것을 줄인다 */}
      <datalist id="team-names">
        {teams.map((t) => (
          <option key={t.name} value={t.name} />
        ))}
      </datalist>
      <p className="text-xs text-slate-400">같은 팀은 팀 이름을 똑같이 입력해 주세요.</p>
      <button className="btn-primary" disabled={!nextName || !changed}>
        {submitLabel}
      </button>
    </form>
  );
}

/** 이름을 입력해야 children을 보여 준다. */
export function NameGate({ children }) {
  const name = useStore('name');
  if (name) return children;
  return (
    <div className="card flex flex-col gap-3">
      <h2 className="text-lg font-bold">이름을 입력해 주세요</h2>
      <NameForm submitLabel="입장하기" />
    </div>
  );
}
