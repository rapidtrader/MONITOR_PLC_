import { useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import PageLayout from './PageLayout';
import { apiUrl, fetchApi, getSocketIoConnectConfig } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { readStoredAuth } from '../utils/authToken';

function formatDateTimeWithSeconds(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function buildImageSrc(img) {
  const { token } = readStoredAuth();
  const base = apiUrl(img.url || `/api/saved-images/${encodeURIComponent(img.id)}/file`);
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

const SavedImagesPage = () => {
  const { role, allowedMachineIds = [] } = useAuth();
  const isSuperadmin = String(role || '').trim().toLowerCase() === 'superadmin';
  const noMachinesAssigned = !isSuperadmin && allowedMachineIds.length === 0;

  const [images, setImages] = useState([]);
  const [total, setTotal] = useState(0);
  const [machines, setMachines] = useState([]);
  const [cameraNames, setCameraNames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterMachine, setFilterMachine] = useState('');
  const [filterCameraName, setFilterCameraName] = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [activeImage, setActiveImage] = useState(null);
  const [socketLive, setSocketLive] = useState(false);

  const loadImages = useCallback(async () => {
    if (noMachinesAssigned) {
      setImages([]);
      setTotal(0);
      setMachines([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams();
      q.set('limit', '120');
      if (filterMachine) q.set('machineId', filterMachine);
      if (filterCameraName) q.set('cameraName', filterCameraName);
      if (filterSource) q.set('source', filterSource);
      if (filterDate) q.set('date', filterDate);
      const res = await fetchApi(`/api/saved-images?${q.toString()}`);
      setImages(Array.isArray(res.data) ? res.data : []);
      setTotal(Number(res.total) || 0);
      if (Array.isArray(res.machines)) setMachines(res.machines);
      if (Array.isArray(res.cameraNames)) setCameraNames(res.cameraNames);
    } catch (e) {
      setError(e.message || 'Failed to load saved images');
    } finally {
      setLoading(false);
    }
  }, [filterMachine, filterCameraName, filterSource, filterDate, noMachinesAssigned]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  useEffect(() => {
    if (noMachinesAssigned) return undefined;
    const { url, options } = getSocketIoConnectConfig();
    const socket = url ? io(url, options) : io(options);

    socket.on('connect', () => setSocketLive(true));
    socket.on('disconnect', () => setSocketLive(false));

    socket.on('saved-image:new', (img) => {
      if (!img?.id) return;
      if (filterMachine && img.machineId !== filterMachine) return;
      if (filterCameraName && img.cameraName !== filterCameraName) return;
      if (filterSource && img.source !== filterSource) return;
      if (filterDate && String(img.capturedAt || '').slice(0, 10) !== filterDate) return;
      setImages((prev) => {
        if (prev.some((x) => x.id === img.id)) return prev;
        return [img, ...prev].slice(0, 120);
      });
      setTotal((t) => t + 1);
      setMachines((prev) => (prev.includes(img.machineId) ? prev : [...prev, img.machineId].sort()));
      if (img.cameraName) {
        setCameraNames((prev) => (prev.includes(img.cameraName) ? prev : [...prev, img.cameraName].sort()));
      }
    });

    return () => {
      socket.disconnect();
      setSocketLive(false);
    };
  }, [filterMachine, filterCameraName, filterSource, filterDate, noMachinesAssigned]);

  useEffect(() => {
    if (!activeImage) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setActiveImage(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeImage]);

  const handleDownload = async (img) => {
    if (!img?.id) return;
    const url = buildImageSrc(img);
    const fname = img.filename || `${img.cameraName || 'screenshot'}.jpg`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDelete = async (img) => {
    if (!img?.id) return;
    if (!window.confirm(`Delete screenshot ${img.cameraName} (${formatDateTimeWithSeconds(img.capturedAt)})?`)) {
      return;
    }
    try {
      await fetchApi(`/api/saved-images/${encodeURIComponent(img.id)}`, { method: 'DELETE' });
      setImages((prev) => prev.filter((x) => x.id !== img.id));
      setTotal((t) => Math.max(0, t - 1));
      if (activeImage?.id === img.id) setActiveImage(null);
    } catch (e) {
      setError(e.message || 'Delete failed');
    }
  };

  const machineOptions = useMemo(() => {
    return [...new Set([...machines, ...images.map((i) => i.machineId).filter(Boolean)])].sort();
  }, [machines, images]);

  const cameraNameOptions = useMemo(() => {
    return [...new Set([...cameraNames, ...images.map((i) => i.cameraName).filter(Boolean)])].sort();
  }, [cameraNames, images]);

  return (
    <PageLayout
      title="Saved Images"
      subtitle={
        socketLive
          ? 'Auto-captured every 5 min from viewing cameras (live updates ON)'
          : 'Auto-captured every 5 min from viewing cameras — saved with date & time'
      }
    >
      <div className="hmi32-card">
        <div className="hmi32-card__head hmi32-card__head--split" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="hmi32-card__head-left">
            <svg className="hmi32-card__head-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <h2>
              Saved Images ({images.length}
              {total > images.length ? ` / ${total}` : ''})
            </h2>
          </div>

          <select
            className="hmi32-select"
            value={filterMachine}
            onChange={(e) => setFilterMachine(e.target.value)}
          >
            <option value="">All machines</option>
            {machineOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            className="hmi32-select"
            value={filterCameraName}
            onChange={(e) => setFilterCameraName(e.target.value)}
          >
            <option value="">All cameras</option>
            {cameraNameOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            className="hmi32-select"
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
          >
            <option value="">All sources</option>
            <option value="ahd">AHD / BNC</option>
            <option value="mdvr">MDVR</option>
          </select>

          <input
            type="date"
            className="hmi32-select"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
          />

          <button type="button" className="hmi32-topbar__refresh" onClick={loadImages}>
            Refresh
          </button>
        </div>

        {error && <div className="hmi32-alert" style={{ margin: 12 }}>{error}</div>}

        {noMachinesAssigned ? (
          <p className="hmi32-video-empty">No machines assigned to your account.</p>
        ) : loading ? (
          <p className="hmi32-video-empty">Loading saved images...</p>
        ) : !images.length ? (
          <p className="hmi32-video-empty">
            No screenshots yet — open Camera page on PLC/HMI and screenshots will save every 5 minutes.
          </p>
        ) : (
          <div className="hmi32-video-grid">
            {images.map((img) => {
              const src = buildImageSrc(img);
              const ts = formatDateTimeWithSeconds(img.capturedAt);
              return (
                <article key={img.id} className="hmi32-video-item">
                  <div
                    className="hmi32-video-item__player"
                    style={{ cursor: 'pointer', position: 'relative', overflow: 'hidden', background: '#090e14' }}
                    onClick={() => setActiveImage(img)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setActiveImage(img);
                    }}
                  >
                    <img
                      src={src}
                      alt={`${img.cameraName} ${ts}`}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                  <div className="hmi32-video-item__meta">
                    <p className="hmi32-video-item__title">
                      {img.cameraName} · {String(img.source || '').toUpperCase()}
                    </p>
                    <p className="hmi32-video-item__sub">
                      {ts} · {img.machineId}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {activeImage && (
        <div
          className="hmi32-camera-fs-player hmi32-camera-fs-player--open hmi32-camera-fs-player--fallback"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveImage(null)}
        >
          <div
            className="hmi32-camera-fs-player__top"
            style={{
              pointerEvents: 'auto',
              zIndex: 10,
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.88), rgba(0, 0, 0, 0.45), transparent)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <p className="hmi32-camera-fs-player__title">
                {activeImage.cameraName} ({activeImage.cameraChannel}) · {String(activeImage.source || '').toUpperCase()}
              </p>
              <p style={{ fontSize: 12, color: '#e5e7eb', opacity: 0.9, margin: '2px 0 0' }}>
                {formatDateTimeWithSeconds(activeImage.capturedAt)} · {activeImage.machineId} · {formatBytes(activeImage.sizeBytes)}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, pointerEvents: 'auto' }}>
              <button
                type="button"
                className="hmi32-topbar__refresh"
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownload(activeImage);
                }}
              >
                Download
              </button>
              <button
                type="button"
                className="hmi32-topbar__refresh"
                style={{ cursor: 'pointer', background: '#c0392b', borderColor: '#e74c3c', color: '#fff' }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(activeImage);
                }}
              >
                Delete
              </button>
              <button
                type="button"
                className="hmi32-topbar__refresh"
                style={{ cursor: 'pointer', background: '#334155', borderColor: '#64748b', color: '#fff' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImage(null);
                }}
              >
                Close
              </button>
            </div>
          </div>
          <img
            className="hmi32-camera-fs-player__img"
            src={buildImageSrc(activeImage)}
            alt={activeImage.cameraName}
            onClick={(e) => e.stopPropagation()}
          />
          <p className="hmi32-camera-fs-player__hint">Esc or click outside to close</p>
        </div>
      )}
    </PageLayout>
  );
};

export default SavedImagesPage;
