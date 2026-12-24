import { useEffect, useState } from 'react';

export default function AdminModulesModal({
  open,
  account,
  catalog,
  onClose,
  onSave,
  saving,
  error,
}) {
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    if (!open || !account) return;
    setSelected(Array.isArray(account.allowedModules) ? [...account.allowedModules] : []);
  }, [open, account]);

  if (!open || !account) return null;

  const toggle = (key) => {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({ id: account.id, role: account.role, modules: selected });
  };

  return (
    <div className="sweep-modal" role="dialog" aria-modal="true" aria-labelledby="admin-modules-title">
      <button type="button" className="sweep-modal__backdrop" onClick={onClose} aria-label="Close" />
      <div className="sweep-modal__panel sweep-modal__panel--wide sweep-modal__panel--tall">
        <div className="sweep-modal__head">
          <h2 id="admin-modules-title">
            App modules — {account.username} ({account.role})
          </h2>
          <button type="button" className="sweep-modal__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form className="sweep-modal__form-col" onSubmit={handleSubmit}>
          <div className="sweep-modal__body sweep-modal__body--scroll">
          {error ? <p className="sweep-modal__error">{error}</p> : null}
          <p className="sweep-access-users__hint" style={{ marginTop: 0 }}>
            Jo modules select karoge, sirf wahi is account ko sidebar mein dikhenge. Admin apne paas jo
            modules hain, sirf wahi user ko de sakta hai. Badle ke baad logout/login se menu update ho sakta
            hai.
          </p>

          <div className="sweep-modules-grid">
            {(catalog || []).map((m) => (
              <label key={m.key} className="sweep-modules-check">
                <input
                  type="checkbox"
                  checked={selected.includes(m.key)}
                  onChange={() => toggle(m.key)}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>

          </div>
          <div className="sweep-modal__foot sweep-modal__foot--bar">
            <button type="button" className="hmi32-btn hmi32-btn--ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="hmi32-btn sweep-btn--violet" disabled={saving || !selected.length}>
              {saving ? 'Saving…' : 'Save modules'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}