import { useEffect, useState } from 'react';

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

  useEffect(() => {
    if (!open) return;
    setUsername('');
    setPassword('');
    setRole(defaultRole);
    setSelectedModules(defaultModulesForRole(defaultRole, moduleDefaults));
    setSelectedMachines([]);
    setEmail('');
    setPhone('');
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
    setSelectedMachines((prev) =>
      prev.includes(machineId) ? prev.filter((k) => k !== machineId) : [...prev, machineId],
    );
  };

  const showMachinePicker = Array.isArray(machineCatalog) && machineCatalog.length > 0;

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
                Machines — jo select karoge unka hi data is account ko dikhega.
              </p>
              <div className="sweep-modules-grid">
                {machineCatalog.map((m) => (
                  <label key={m.machineId} className="sweep-modules-check">
                    <input
                      type="checkbox"
                      checked={selectedMachines.includes(m.machineId)}
                      onChange={() => toggleMachine(m.machineId)}
                    />
                    <span>{m.label || m.machineId}</span>
                  </label>
                ))}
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