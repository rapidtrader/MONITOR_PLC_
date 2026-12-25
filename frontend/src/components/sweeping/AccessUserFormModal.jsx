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

function roleLabel(options, value) {
  return (options || []).find((o) => o.value === value)?.label || value;
}

function defaultModulesForRole(role, moduleDefaults) {
  const d = moduleDefaults || {};
  if (role === 'admin' && Array.isArray(d.admin) && d.admin.length) return [...d.admin];
  if (role === 'user' && Array.isArray(d.user) && d.user.length) return [...d.user];
  return [];
}

export default function AccessUserFormModal({
  open,
  onClose,
  onSave,
  saving,
  error,
  roleOptions,
  defaultRole = 'user',
  lockRole = false,
  showModulePicker = false,
  catalog = [],
  moduleDefaults,
  machineCatalog = [],
  showContactFields = false,
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState(defaultRole);
  const [selectedModules, setSelectedModules] = useState([]);
  const [selectedMachines, setSelectedMachines] = useState([]);
  const [cameraMap, setCameraMap] = useState({});
  const [cameraConfigs, setCameraConfigs] = useState({});

  useEffect(() => {
    if (!open) return;
    setUsername('');
    setPassword('');
    setRole(defaultRole);
    setSelectedModules(defaultModulesForRole(defaultRole, moduleDefaults));
    setSelectedMachines([]);
    setCameraMap({});
    setEmail('');
    setPhone('');
    if (defaultRole === 'user' || defaultRole === 'admin') {
      fetchApi('/api/camera-videos/config')
        .then((res) => {
          if (res?.data && typeof res.data === 'object') setCameraConfigs(res.data);
        })
        .catch(() => {});
    }
  }, [open, defaultRole, moduleDefaults]);

  useEffect(() => {
    if (!open || !showModulePicker) return;
    setSelectedModules(defaultModulesForRole(role, moduleDefaults));
  }, [role, open, showModulePicker, moduleDefaults]);

  if (!open) return null;

  const toggleModule = (key) => {
    setSelectedModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const toggleMachine = (machineId) => {
    setSelectedMachines((prev) => {
      if (prev.includes(machineId)) return prev.filter((k) => k !== machineId);
      setCameraMap((cm) => (cm[machineId] ? cm : { ...cm, [machineId]: [...DEFAULT_CAMERA_CODES] }));
      return [...prev, machineId];
    });
  };

  const getSelectedCams = (machineId) =>
    Array.isArray(cameraMap[machineId]) ? cameraMap[machineId] : DEFAULT_CAMERA_CODES;

  const toggleCamera = (machineId, code) => {
    setCameraMap((prev) => {
      const cur = Array.isArray(prev[machineId]) ? prev[machineId] : [...DEFAULT_CAMERA_CODES];
      const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
      return { ...prev, [machineId]: next };
    });
  };

  const showMachinePicker = Array.isArray(machineCatalog) && machineCatalog.length > 0;
  const showCameraPicker = role === 'user' || role === 'admin';

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = {
      username: username.trim(),
      password,
      role,
    };
    if (showModulePicker) {
      payload.modules = selectedModules;
    }
    if (showMachinePicker) {
      payload.machineIds = selectedMachines;
      if (showCameraPicker) {
        const scoped = {};
        for (const mid of selectedMachines) {
          const list = getSelectedCams(mid);
          if (list.length !== DEFAULT_CAMERA_CODES.length) scoped[mid] = list;
        }
        payload.allowedCameras = scoped;
      }
    }
    if (showContactFields) {
      payload.email = email.trim();
      payload.phone = phone.trim();
    }
    onSave(payload);
  };

  const modulesOk = !showModulePicker || selectedModules.length > 0;
  const phoneDigits = phone.replace(/\D/g, '');
  const contactOk = !showContactFields || phoneDigits.length >= 10;
  const panelWide = showModulePicker || showContactFields || showMachinePicker;

  return (
    <div className="sweep-modal" role="dialog" aria-modal="true" aria-labelledby="access-user-modal-title">
      <button type="button" className="sweep-modal__backdrop" onClick={onClose} aria-label="Close" />
      <div
        className={`sweep-modal__panel ${panelWide ? 'sweep-modal__panel--wide sweep-modal__panel--tall' : ''}`}
      >
        <div className="sweep-modal__head">
          <h2 id="access-user-modal-title">Add account</h2>
          <button type="button" className="sweep-modal__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form className="sweep-modal__form-col" onSubmit={handleSubmit}>
          <div className="sweep-modal__body sweep-modal__body--scroll">
            {error ? <p className="sweep-modal__error">{error}</p> : null}

            <div className="sweep-access-form__grid-2">
              <label className="sweep-field">
                <span>
                  Username <em className="sweep-req">*</em>
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="off"
                  required
                  minLength={3}
                  placeholder="min 3 characters"
                />
              </label>

              <label className="sweep-field">
                <span>
                  Password <em className="sweep-req">*</em>
                </span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  placeholder="min 6 characters"
                />
              </label>
            </div>

            {showContactFields ? (
              <div className="sweep-access-form__grid-2">
                <label className="sweep-field">
                  <span>
                    Phone <em className="sweep-req">*</em>
                  </span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                    required
                    minLength={10}
                    placeholder="10+ digits"
                    inputMode="tel"
                  />
                </label>
                <label className="sweep-field">
                  <span>Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="optional"
                    inputMode="email"
                  />
                </label>
              </div>
            ) : null}

          {lockRole ? (
            <label className="sweep-field">
              <span>Role</span>
              <input type="text" value={roleLabel(roleOptions, role)} readOnly disabled />
            </label>
          ) : (
            <label className="sweep-field">
              <span>Role</span>
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                {(roleOptions || []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {showModulePicker ? (
            <>
              <p className="sweep-access-users__hint" style={{ margin: '0.5rem 0 0' }}>
                Sidebar modules — jo select karoge wahi is account ko dikhenge. Role change par default list
                load hoti hai; aap edit kar sakte ho.
              </p>
              <div className="sweep-modules-grid">
                {(catalog || []).map((m) => (
                  <label key={m.key} className="sweep-modules-check">
                    <input
                      type="checkbox"
                      checked={selectedModules.includes(m.key)}
                      onChange={() => toggleModule(m.key)}
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </>
          ) : null}

          {showMachinePicker ? (
            <>
              <p className="sweep-access-users__hint" style={{ margin: '0.5rem 0 0' }}>
                {showCameraPicker
                  ? 'Machines & Cameras — machine select karne ke baad uske cameras choose karo jo is account ko dikhenge.'
                  : 'Machines — jo select karoge unka hi data is account ko dikhega.'}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {machineCatalog.map((m) => {
                  const checked = selectedMachines.includes(m.machineId);
                  const selectedCams = getSelectedCams(m.machineId);
                  const camCfg = cameraConfigs[m.machineId];
                  return (
                    <div
                      key={m.machineId}
                      style={{
                        border: '1px solid rgba(148,163,184,0.28)',
                        borderRadius: 8,
                        padding: '0.5rem 0.65rem',
                      }}
                    >
                      <label className="sweep-modules-check" style={{ margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMachine(m.machineId)}
                        />
                        <strong>{m.label || m.machineId}</strong>
                      </label>
                      {showCameraPicker && checked ? (
                        <div style={{ marginTop: '0.45rem', paddingLeft: '1.2rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                            <span style={{ fontSize: 11, opacity: 0.8 }}>
                              Cameras ({selectedCams.length}/{DEFAULT_CAMERA_CODES.length}):
                            </span>
                            <button
                              type="button"
                              className="hmi32-btn hmi32-btn--ghost"
                              style={{ padding: '1px 7px', fontSize: 11 }}
                              onClick={() => setCameraMap((p) => ({ ...p, [m.machineId]: [...DEFAULT_CAMERA_CODES] }))}
                            >
                              All
                            </button>
                            <button
                              type="button"
                              className="hmi32-btn hmi32-btn--ghost"
                              style={{ padding: '1px 7px', fontSize: 11 }}
                              onClick={() => setCameraMap((p) => ({ ...p, [m.machineId]: [] }))}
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
            </>
          ) : null}

            <p className="sweep-access-users__hint sweep-access-users__hint--last">
              Superadmin is created only once at signup. This form cannot create another superadmin.
            </p>
          </div>

          <div className="sweep-modal__foot sweep-modal__foot--bar">
            <button type="button" className="hmi32-btn hmi32-btn--ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="submit"
              className="hmi32-btn sweep-btn--violet"
              disabled={saving || !modulesOk || !contactOk}
            >
              {saving ? 'Adding…' : 'Add user'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}