// 얼굴 촬영 화면 (전체 화면). 가이드 원 안의 얼굴 타원에 얼굴을 맞추면, 고정 위치에 그려 둔
// 산타 모자·수염이 그대로 씌워진다(얼굴 구멍 판넬 방식). 카메라를 못 쓰면 앨범에서 고른다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/socket.js';
import { captureSquare, fileToAvatar, uploadAvatar } from '../lib/avatar.js';
import { FACE_CUT, FACE_GUIDE, SkinLayer, StickAvatar } from './Avatar.jsx';

const SKINS = [
  { id: 'santa', label: '🎅 산타' },
  { id: 'none', label: '없음' },
];

export default function AvatarCamera({ onClose, initialSkin = 'santa' }) {
  const name = useStore('name');
  const team = useStore('team');
  const theme = useStore('avatar')?.theme ?? 'christmas';
  const [phase, setPhase] = useState('starting'); // starting | camera | nocam | preview | saving
  const [data, setData] = useState(null);
  const [skin, setSkin] = useState(initialSkin);
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    setError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setPhase('nocam');
    setPhase('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setPhase('camera');
    } catch {
      setPhase('nocam');
    }
  }, []);

  useEffect(() => {
    startCamera();
    return stopCamera; // 화면을 닫으면 카메라를 반드시 끈다
  }, [startCamera, stopCamera]);

  // 영상 요소가 그려진 뒤 스트림 연결
  useEffect(() => {
    const video = videoRef.current;
    if (phase === 'camera' && video && streamRef.current && video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
      video.play?.().catch(() => {});
    }
  }, [phase]);

  const shoot = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    setData(captureSquare(video, video.videoWidth, video.videoHeight, { mirror: true }));
    stopCamera();
    setPhase('preview');
  };

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = await fileToAvatar(file);
    if (!url) return setError('이 사진은 쓸 수 없어요. 다른 사진을 골라 주세요.');
    stopCamera();
    setData(url);
    setError('');
    setPhase('preview');
  };

  const save = async () => {
    setPhase('saving');
    const res = await uploadAvatar(data, skin);
    if (res.ok) return onClose(true);
    setError(res.error ?? '등록에 실패했어요. 다시 찍어 주세요.');
    setPhase('preview');
  };

  const retake = () => {
    setData(null);
    startCamera();
  };

  const me = { src: data, skin, name, team };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center gap-4 overflow-y-auto bg-slate-950 p-4 pb-8">
      <div className="flex w-full max-w-sm items-center">
        <h2 className="flex-1 text-lg font-black">📸 내 캐릭터 만들기</h2>
        <button className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm" onClick={() => onClose(false)}>
          닫기
        </button>
      </div>

      {(phase === 'camera' || phase === 'starting') && (
        <>
          <p className="text-center text-sm text-slate-300">
            노란 <b className="text-amber-300">타원 안에 얼굴</b>을 맞추고 찰칵!
            <br />
            <span className="text-slate-400">밝게 보이는 얼굴 부분만 캐릭터 머리가 돼요</span>
          </p>
          {/* 위쪽 여백: 모자가 원 밖으로 튀어나온 부분 */}
          <div className="relative mt-20 aspect-square w-full max-w-[17rem]">
            <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full rounded-2xl bg-slate-800 object-cover" style={{ transform: 'scaleX(-1)' }} />
            <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
              {/* 머리로 남는 얼굴 타원 밖은 어둡게 (찍기 전에 결과를 짐작할 수 있게) */}
              <path
                d={`M0,0H100V100H0Z M${FACE_CUT.cx - FACE_CUT.rx},${FACE_CUT.cy} a${FACE_CUT.rx},${FACE_CUT.ry} 0 1,0 ${FACE_CUT.rx * 2},0 a${FACE_CUT.rx},${FACE_CUT.ry} 0 1,0 ${-FACE_CUT.rx * 2},0Z`}
                fill="#020617"
                fillOpacity="0.72"
                fillRule="evenodd"
              />
              <ellipse {...FACE_GUIDE} fill="none" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="3 2" />
              <g opacity="0.85">
                <SkinLayer skin={skin} />
              </g>
            </svg>
            {phase === 'starting' && <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">카메라 켜는 중…</p>}
          </div>
          <SkinPicker skin={skin} onChange={setSkin} />
          <button
            className="mt-1 h-20 w-20 rounded-full border-4 border-white bg-rose-500 text-3xl shadow-lg active:scale-95 disabled:opacity-40"
            onClick={shoot}
            disabled={phase !== 'camera'}
            aria-label="찍기"
          >
            📸
          </button>
          <button className="text-sm text-slate-400 underline" onClick={() => fileRef.current?.click()}>
            앨범에서 고르기
          </button>
        </>
      )}

      {phase === 'nocam' && (
        <div className="card flex w-full max-w-sm flex-col gap-3 text-center">
          <p className="text-4xl">📷</p>
          <p className="font-bold">카메라를 쓸 수 없어요</p>
          <p className="text-sm text-slate-400">
            카메라 권한을 허용하지 않았거나, 이 브라우저에서 카메라를 열 수 없어요.
            <br />
            대신 앨범에서 얼굴이 가운데 나온 사진을 골라 주세요.
          </p>
          <SkinPicker skin={skin} onChange={setSkin} />
          <button className="btn-primary" onClick={() => fileRef.current?.click()}>
            🖼️ 앨범에서 고르기
          </button>
          <button className="text-sm text-slate-400 underline" onClick={startCamera}>
            카메라 다시 시도
          </button>
        </div>
      )}

      {(phase === 'preview' || phase === 'saving') && data && (
        <>
          <p className="text-center text-sm text-slate-300">이렇게 앞 화면에 나와요!</p>
          <div className="flex items-end justify-center gap-2 pt-6">
            <StickAvatar person={me} theme={theme} pose="cheer" size={150} />
          </div>
          <SkinPicker skin={skin} onChange={setSkin} />
          <div className="flex w-full max-w-sm gap-2">
            <button className="btn-ghost flex-1" onClick={retake} disabled={phase === 'saving'}>
              다시 찍기
            </button>
            <button className="btn-primary flex-1" onClick={save} disabled={phase === 'saving'}>
              {phase === 'saving' ? '등록 중…' : '이걸로 할게요'}
            </button>
          </div>
        </>
      )}

      {error && <p className="text-center text-sm text-rose-400">{error}</p>}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickFile} />
    </div>
  );
}

function SkinPicker({ skin, onChange }) {
  return (
    <div className="flex justify-center gap-2">
      {SKINS.map((s) => (
        <button
          key={s.id}
          className={`rounded-full px-4 py-1.5 text-sm font-bold ${skin === s.id ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}`}
          onClick={() => onChange(s.id)}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
