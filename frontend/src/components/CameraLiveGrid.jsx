import { useCallback, useEffect, useRef, useState } from 'react';

const tileKey = (t) => `${t.machineId}|${t.source}|${t.channel}`;

const IconFullscreen = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </svg>
);

function getFullscreenElement() {
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.msFullscreenElement ||
    null
  );
}

async function requestElFullscreen(el) {
  if (!el) return false;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen();
      return true;
    }
    if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      return true;
    }
    if (el.msRequestFullscreen) {
      await el.msRequestFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function exitDocumentFullscreen() {
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    else if (document.msExitFullscreen) await document.msExitFullscreen();
  } catch {
    /* ignore */
  }
}

export default function CameraLiveGrid({ tiles, socketLive }) {
  const [activeKey, setActiveKey] = useState(null);
  const [fsFallback, setFsFallback] = useState(false);
  const playerRef = useRef(null);

  const displayTile = activeKey ? tiles.find((t) => tileKey(t) === activeKey) : null;

  const closePlayer = useCallback(() => {
    setFsFallback(false);
    setActiveKey(null);
    if (getFullscreenElement()) exitDocumentFullscreen();
  }, []);

  const openFullscreen = useCallback((key) => {
    setFsFallback(false);
    setActiveKey(key);
  }, []);

  useEffect(() => {
    if (!activeKey || !displayTile?.dataUrl) return undefined;

    let cancelled = false;
    const enter = async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (cancelled || !playerRef.current) return;
      const ok = await requestElFullscreen(playerRef.current);
      if (!cancelled && !ok) setFsFallback(true);
    };
    enter();

    return () => {
      cancelled = true;
    };
  }, [activeKey, displayTile?.dataUrl]);

  useEffect(() => {
    const onFsChange = () => {
      if (!getFullscreenElement()) {
        setFsFallback(false);
        setActiveKey(null);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!activeKey && !fsFallback) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closePlayer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeKey, fsFallback, closePlayer]);

  if (!tiles?.length) {
    return (
      <p className="hmi32-video-empty">
        {socketLive
          ? 'Waiting for live frames — on Pi start Cameras / MDVR preview (SOCKET_IO_ENABLED=1).'
          : 'Socket disconnected — live preview unavailable.'}
      </p>
    );
  }

  return (
    <>
      <div className="hmi32-video-grid hmi32-video-grid--live">
        {tiles.map((t) => {
          const key = tileKey(t);
          return (
            <article key={key} className="hmi32-video-item">
              <motionWrap
                className="hmi32-video-item__player hmi32-live-frame-wrap hmi32-live-frame-wrap--clickable"
                onDoubleClick={() => openFullscreen(key)}
                title="Double-click for full screen"
              >
                <img
                  className="hmi32-live-frame"
                  src={t.dataUrl}
                  alt={`${t.label} ${t.machineId}`}
                  decoding="async"
                />
                <span className="hmi32-live-badge">LIVE</span>
                <button
                  type="button"
                  className="hmi32-live-expand-btn"
                  title="Full screen"
                  aria-label={`Full screen: ${t.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    openFullscreen(key);
                  }}
                >
                  <IconFullscreen />
                </button>
              </motionWrap>
              <div className="hmi32-video-item__meta">
                <p className="hmi32-video-item__title">
                  {t.label} · {t.source.toUpperCase()}
                </p>
                <p className="hmi32-video-item__sub">{t.machineId}</p>
              </div>
            </article>
          );
        })}
      </div>

      {displayTile?.dataUrl ? (
        <div
          ref={playerRef}
          className={`hmi32-camera-fs-player hmi32-camera-fs-player--open${
            fsFallback ? ' hmi32-camera-fs-player--fallback' : ''
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Camera full screen"
        >
          <div className="hmi32-camera-fs-player__top">
            <p className="hmi32-camera-fs-player__title">
              {displayTile.label} · {String(displayTile.source || '').toUpperCase()} · {displayTile.machineId}
            </p>
            <span className="hmi32-live-badge">LIVE</span>
          </div>
          <img
            className="hmi32-camera-fs-player__img"
            src={displayTile.dataUrl}
            alt={`${displayTile.label} ${displayTile.machineId}`}
            onDoubleClick={closePlayer}
          />
          <button
            type="button"
            className="hmi32-camera-fs-player__exit"
            onClick={closePlayer}
            aria-label="Exit full screen"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
            </svg>
          </button>
          <p className="hmi32-camera-fs-player__hint">Esc to exit full screen</p>
        </div>
      ) : null}
    </>
  );
}

/** div wrapper — avoids invalid nesting if we used button on article */
function motionWrap({ className, onDoubleClick, title, children }) {
  return (
    <div className={className} onDoubleClick={onDoubleClick} title={title} role="presentation">
      {children}
    </div>
  );
}