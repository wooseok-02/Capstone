import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import petImage from '../assets/koko-pet.png';

type Notice = { id: string; title?: string; description?: string };
type Drag = { x: number; y: number; moved: boolean };

/** Real React state replaces v0.7.2's imperative pet.js. */
export default function Pet() {
  const [tip, setTip] = useState('저를 눌러주세요!');
  const [tipVisible, setTipVisible] = useState(false);
  const [focus,setFocus]=useState(false)
  useEffect(()=>{
    const apply=(prefs:{focusEnabled:boolean;petScale:number})=>{setFocus(!!prefs.focusEnabled);document.documentElement.style.setProperty('--pet-scale',String(prefs.petScale/100));if(prefs.focusEnabled){setNotice(null);setTipVisible(false)}}
    const off=window.koko.onAppSettingsChanged(apply)
    void window.koko.getAppSettings().then(apply).catch(()=>{})
    return ()=>off?.()
  },[])
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dragging, setDragging] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const drag = useRef<Drag | null>(null);
  const petButtonRef = useRef<HTMLButtonElement | null>(null);
  const petImageRef = useRef<HTMLImageElement | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tipCallback = useRef<(message: string, duration?: number) => void>(() => {});
  const showMessage = useCallback((message: string, duration = 2600) => {
    setTip(message);
    setTipVisible(true);
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setTipVisible(false), duration);
  }, []);
  tipCallback.current = showMessage;

  useEffect(() => {
    const unsubscribeMessage = window.koko?.onPetMessage((message) => tipCallback.current(message));
    const unsubscribeNotice = window.koko?.onPetNotification((item) => {
      if (!item?.id) return;
      setNotice(item);
      // A short local tone, only when the user explicitly enables sound.
      void window.koko?.getAppSettings().then(prefs=>{
        if(prefs.focusEnabled||!prefs.soundEnabled||prefs.soundVolume<=0)return;
        const context=new AudioContext();const osc=context.createOscillator();const gain=context.createGain();
        osc.type='sine';osc.frequency.setValueAtTime(680,context.currentTime);
        osc.frequency.exponentialRampToValueAtTime(920,context.currentTime+0.12);
        gain.gain.setValueAtTime(0.0001,context.currentTime);
        gain.gain.exponentialRampToValueAtTime(Math.max(.0001,prefs.soundVolume/100*.12),context.currentTime+.02);
        gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.22);
        osc.connect(gain);gain.connect(context.destination);osc.start();osc.stop(context.currentTime+.24);
        osc.onended=()=>{void context.close();};
      }).catch(()=>{/* OS autoplay rules may prevent the optional sound. */});
    });
    const unsubscribeClear = window.koko?.onPetNotificationClear(()=>setNotice(null));
    const first = setTimeout(() => tipCallback.current('저를 눌러주세요!', 3500), 600);
    return () => {
      clearTimeout(first);
      if (timeout.current) clearTimeout(timeout.current);
      if (openTimer.current) clearTimeout(openTimer.current);
      unsubscribeMessage?.();
      unsubscribeNotice?.();
      unsubscribeClear?.();
    };
  }, []);

  // Notify Electron only when the pet element is actually visible and clickable.
  // The main process can fall back to the v0.7.2 pet page if React fails to render.
  useEffect(() => {
    const image = petImageRef.current;
    const signalReady = () => {
      requestAnimationFrame(() => {
        const rect = petButtonRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight &&
            (imageFailed || (image?.complete && image.naturalWidth > 0))) {
          window.koko?.petRenderReady?.();
        }
      });
    };
    if (imageFailed || (image?.complete && image.naturalWidth > 0)) signalReady();
    else image?.addEventListener('load', signalReady);
    return () => image?.removeEventListener('load', signalReady);
  }, [imageAttempt, imageFailed]);

  const pointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.screenX, y: event.screenY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current) return;
    const dx = event.screenX - current.x;
    const dy = event.screenY - current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) current.moved = true;
    if (current.moved && (dx || dy)) {
      setDragging(true);
      window.koko?.movePet(dx, dy);
    }
    current.x = event.screenX;
    current.y = event.screenY;
  };
  const pointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current) return;
    const moved = current.moved;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!moved) {
      if (openTimer.current) clearTimeout(openTimer.current);
      openTimer.current = setTimeout(() => {
        openTimer.current = null;
        void window.koko?.openEntry().catch(() => showMessage('창을 열지 못했어요. 다시 시도해 주세요.'));
      }, 230);
    }
  };
  const openNotice = async () => {
    const id = notice?.id;
    if (!id) return;
    try {
      await window.koko?.petNotificationOpen(id);
      setNotice(null);
    } catch {
      showMessage('알림 상세를 열지 못했어요.', 3200);
    }
  };
  return (
    <main id="pet-surface" aria-label="코코 데스크톱 펫">
      <div id="pet-tip" className={`tip${tipVisible&&!focus ? ' visible' : ''}`} role="status" aria-live="polite">{tip}</div>
      {notice && !focus && <div id="pet-notification" className="pet-notification" role="status" aria-live="polite">
        <button id="pet-notice-close" className="pet-notice-close" aria-label="말풍선 닫기" title="닫기" onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {event.stopPropagation();if(notice)window.koko?.petNotificationDismiss(notice.id);setNotice(null);}}>×</button>
        <button id="pet-notice-open" className="pet-notice-open" type="button" onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {event.stopPropagation();void openNotice();}}>
          <strong id="pet-notice-title">{notice.title || '관련 기록을 발견했어요'}</strong>
          <small id="pet-notice-desc">{notice.description || ''}</small>
        </button>
      </div>}
      <button id="pet" ref={petButtonRef} className={dragging ? 'dragging' : ''} type="button"
        aria-label="코코 고양이 클릭하여 로그인 또는 회원가입 열기"
        title="클릭: 코코 열기 · 드래그: 이동 · 오른쪽 클릭: 메뉴"
        onDoubleClick={() => {
          if (openTimer.current) clearTimeout(openTimer.current);
          openTimer.current = null;
          void window.koko?.openEntry().catch(() => showMessage('창을 열지 못했어요.'));
        }}
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
        onPointerCancel={() => {drag.current = null;setDragging(false);}}
        onContextMenu={(event: ReactMouseEvent<HTMLButtonElement>) => {event.preventDefault();window.koko?.showPetMenu();}}>
        {imageFailed ? <span className="pet-image-fallback" role="img" aria-label="코코 고양이">🐈</span> :
          <img ref={petImageRef} src={imageAttempt === 0 ? petImage : '../../assets/koko-pet.png'}
            alt="접힌 귀와 세이지색 눈을 가진 코코 고양이" draggable={false}
            onError={() => { if (imageAttempt === 0) setImageAttempt(1); else setImageFailed(true); }}/>}
      </button>
    </main>
  );
}
