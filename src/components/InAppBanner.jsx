const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i;

export default function InAppBanner() {
  if (!IN_APP.test(navigator.userAgent)) return null;
  return (
    <p className="bg-amber-400 px-3 py-1.5 text-center text-xs font-medium text-slate-900">
      원활한 진행을 위해 우측 하단(또는 상단) 메뉴에서 '다른 브라우저로 열기(Safari/Chrome)'를 권장합니다
    </p>
  );
}
