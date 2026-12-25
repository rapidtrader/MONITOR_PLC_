import { useEffect, useState } from 'react';
import { fetchApi } from '../../api/client';

const DEFAULT_CAMERA_CODES = [
  'CH1', 'CH2', 'CH3', 'CH4',
  'MDVR1', 'MDVR2', 'MDVR3', 'MDVR4', 'MDVR5', 'MDVR6', 'MDVR7', 'MDVR8',
];

function cameraDisplayLabel(code, cfg) {
  if (code.startsWith('MDVR')) {
    const num = code.replace(/\D/g, '');
    return cfg?.mdvr?.[num] ? `${cfg.mdvr[num]} (${code})` : `MDVR ${num}`;
  }
  const num = code.replace(/\D/g, '');
  return cfg?.bnc?.[num] ? `${cfg.bnc[num]} (${code})` : `BNC ${num}`;
}

export default function AdminMachinesModal({
  open,
  account,
  catalog,
  onClose,
  onSave,
  saving,
  error,
}) {
  const [selected, setSelected] = useState([]);
  const [cameraMap, setCameraMap] = useState({});
  const [cameraConfigs, setCameraConfigs] = useState({});

  const showCameraPicker = account?.role === 'user' || account?.role === 'admin';

  useEffect(() => {
    if (!open || !account) return;
    setSelected(Array.isArray(account.allowedMachineIds) ? [...account.allowedMachineIds] : []);
    const existing = account.allowedCameras && typeof account.allowedCameras === 'object'
      ? account.allowedCameras
      : {};
    const copy = {};
    for (const [mid, list] of Object.entries(existing)) {
      if (Array.isArray(list)) copy[mid] = [...list];
    }
    setCameraMap(copy);
  }, [open, account]);

  useEffect(() => {
    if (!open || !showCameraPicker) return undefined;
    let cancelled = false;
    fetchApi('/api/camera-videos/config')
      .then((res) => {
        if (!cancelled && res?.data && typeof res.data === 'object') {
          setCameraConfigs(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, showCameraPicker]);

  if (!open || !account) return null;

  const toggle = (machineId) => {
    setSelected((prev) => {
      const has = prev.includes(machineId);
      if (has) return prev.filter((k) => k !== machineId);
      // Default newly selected machine to all cameras checked
      if (showCameraPicker) {
        setCameraMap((cm) => (cm[machineId] ? cm : { ...cm, [machineId]: [...DEFAULT_CAMERA_CODES] }));
      }
      return [...prev, machineId];
    });
  };

  const getSelectedCams = (machineId) => {
    if (Array.isArray(cameraMap[machineId])) return cameraMap[machineId];
    return DEFAULT_CAMERA_CODES;
  };

  const toggleCamera = (machineId, code) => {
    setCameraMap((prev) => {
      const cur = Array.isArray(prev[machineId]) ? prev[machineId] : [...DEFAULT_CAMERA_CODES];
      const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
      return { ...prev, [machineId]: next };
    });
  };

  const setAllCameras = (machineId, list) => {
    setCameraMap((prev) => ({ ...prev, [machineId]: [...list] }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = { id: account.id, role: account.role, machineIds: selected };
    if (showCameraPicker) {
      const scoped = {};
      for (const mid of selected) {
        const list = getSelectedCams(mid);
        // Only store restriction if not all cameras selected (keeps "all" clean & backward-compatible)
        if (list.length !== DEFAULT_CAMERA_CODES.length) {
          scoped[mid] = list;
        }
      }
      payload.allowedCameras = scoped;
    }
    onSave(payload);
  };

  return (
    <div className="sweep-modal" role="dialog" aria-modal="true" aria-labelledby="admin-machines-title">
      <button type="button" className="sweep-modal__backdrop" onClick={onClose} aria-label="Close" />
      <div className="sweep-modal__panel sweep-modal__panel--wide sweep-modal__panel--tall">
        <div className="sweep-modal__head">
          <h2 id="admin-machines-title">
            Machines — {account.username} ({account.role})
          </h2>
          <button type="button" className="sweep-modal__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form className="sweep-modal__form-col" onSubmit={handleSubmit}>
          <div className="sweep-modal__body sweep-modal__body--scroll">
            {error ? <p className="sweep-modal__error">{error}</p> : null}
            <p className="sweep-access-users__hint" style={{ marginTop: 0 }}>
              {showCameraPicker
                ? 'Machine select karne ke baad uske cameras choose karo — sirf selected cameras hi is account ko dikhenge.'
                : 'Sirf selected machines ka data is account ko dikhega. Superadmin admin ko machines deta hai; admin apni list se user ko de sakta hai.'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {(catalog || []).map((m) => {
                const checked = selected.includes(m.machineId);
                const selectedCams = getSelectedCams(m.machineId);
                const camCfg = cameraConfigs[m.machineId];
                return (
                  <div
                    key={m.machineId}
                    style={{
                      border: '1px solid rgba(148,163,184,0.28)',
                      borderRadius: 8,
                      padding: '0.6rem 0.75rem',
                    }}
                  >
                    <label className="sweep-modules-check" style={{ margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(m.machineId)}
                      />
                      <strong>{m.label || m.machineId}</strong>
                    </label>

                    {showCameraPicker && checked ? (
                      <div style={{ marginTop: '0.55rem', paddingLeft: '1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, opacity: 0.8 }}>
                            Cameras ({selectedCams.length}/{DEFAULT_CAMERA_CODES.length}):
                          </span>
                          <button
                            type="button"
                            className="hmi32-btn hmi32-btn--ghost"
                            style={{ padding: '2px 8px', fontSize: 11 }}
                            onClick={() => setAllCameras(m.machineId, DEFAULT_CAMERA_CODES)}
                          >
                            All
                          </button>
                          <button
                            type="button"
                            className="hmi32-btn hmi32-btn--ghost"
                            style={{ padding: '2px 8px', fontSize: 11 }}
                            onClick={() => setAllCameras(m.machineId, [])}
                          >
                            None
                          </button>
                        </div>
                        <div className="sweep-modules-grid">
                          {DEFAULT_CAMERA_CODES.map((code) => (
                            <label key={code} className="sweep-modules-check" style={{ fontSize: 12 }}>
                              <input
                                type="checkbox"
                                checked={selectedCams.includes(code)}
                                onChange={() => toggleCamera(m.machineId, code)}
                              />
                              <span>{cameraDisplayLabel(code, camCfg)}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {!catalog?.length ? (
              <p className="sweep-access-users__hint">No machines in fleet (add in Sweeping → Machines).</p>
            ) : null}
          </div>
          <div className="sweep-modal__foot sweep-modal__foot--bar">
            <button type="button" className="hmi32-btn hmi32-btn--ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="hmi32-btn sweep-btn--violet" disabled={saving}>
              {saving ? 'Saving…' : 'Save machines'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
