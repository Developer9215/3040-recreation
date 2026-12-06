// 홈 화면 "내 캐릭터" 카드: 얼굴 찍기 안내, 내 졸라맨 미리보기, 다시 찍기·스킨 변경·사진 지우기.
import { useState } from 'react';
import { useStore } from '../lib/socket.js';
import { clearAvatar, setAvatarSkin } from '../lib/avatar.js';
import { confirmDialog } from './Dialog.jsx';
import { StickAvatar } from './Avatar.jsx';
import AvatarCamera from './AvatarCamera.jsx';

const SKIP_KEY = 'avatarSkip';
const loadSkip = () => {
  try {
    return localStorage.getItem(SKIP_KEY) === '1';
  } catch {
    return false;
  }
};

export default function AvatarCard() {
  const name = useStore('name');
  const team = useStore('team');
  const avatar = useStore('avatar');
  const [camera, setCamera] = useState(false);
  const [skipped, setSkipped] = useState(loadSkip);
  if (!name) return null;

  const me = avatar?.me ?? { has: false };
  const theme = avatar?.theme ?? 'christmas';
  const person = { ...me, name, team };
  const cam = camera && <AvatarCamera initialSkin={me.skin ?? 'santa'} onClose={() => setCamera(false)} />;

  if (!me.has && skipped) {
    return (
      <>
        <button className="card flex items-center gap-3 text-left active:bg-slate-700" onClick={() => setCamera(true)}>
          <span className="text-2xl">📸</span>
          <span className="flex-1 font-bold">얼굴 찍고 내 캐릭터 만들기</span>
          <span className="text-slate-400">›</span>
        </button>
        {cam}
      </>
    );
  }

  if (!me.has) {
    const skip = () => {
      try {
        localStorage.setItem(SKIP_KEY, '1');
      } catch {
        // 저장 실패: 이번 화면에서만 접힌다
      }
      setSkipped(true);
    };
    return (
      <section className="card flex items-center gap-3 bg-gradient-to-br from-rose-900/80 to-slate-800">
        <StickAvatar person={person} theme={theme} size={78} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 className="font-black">📸 얼굴 찍고 내 캐릭터 만들기</h2>
          <p className="text-sm text-slate-300">내 얼굴로 산타 졸라맨이 만들어져 앞 화면에 등장해요!</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1 py-2" onClick={() => setCamera(true)}>
              찍기
            </button>
            <button className="btn-ghost py-2" onClick={skip}>
              나중에
            </button>
          </div>
        </div>
        {cam}
      </section>
    );
  }

  const toggleSkin = () => setAvatarSkin(me.skin === 'santa' ? 'none' : 'santa');
  const remove = async () => {
    const ok = await confirmDialog('내 얼굴 사진을 지울까요? 앞 화면에는 만화 얼굴 캐릭터가 나와요.', { title: '사진 지우기', ok: '지우기', danger: true });
    if (ok) clearAvatar();
  };

  return (
    <section className="card flex items-center gap-3">
      <StickAvatar person={person} theme={theme} size={78} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 className="font-black">내 캐릭터</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          <button className="btn-ghost px-3 py-2" onClick={() => setCamera(true)}>
            다시 찍기
          </button>
          <button className="btn-ghost px-3 py-2" onClick={toggleSkin}>
            {me.skin === 'santa' ? '🎅 산타 벗기' : '🎅 산타 입기'}
          </button>
          <button className="px-2 py-2 text-slate-400 underline" onClick={remove}>
            사진 지우기
          </button>
        </div>
      </div>
      {cam}
    </section>
  );
}
