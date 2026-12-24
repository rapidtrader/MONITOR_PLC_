import { useEffect, useState } from 'react';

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

  useEffect(() => {
    if (!open || !account) return;
    setSelected(Array.isArray(account.allowedMachineIds) ? [...account.allowedMachineIds] : []);
  }, [open, account]);

  if (!open || !account) return null;

  const toggle = (machineId) => {
    setSelected((prev) =>
      prev.includes(machineId) ? prev.filter((k) => k !== machineId) : [...prev, machineId],
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({ id: account.id, role: account.role, machineIds: selected });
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
            Sirf selected machines ka data is account ko dikhega. Superadmin admin ko machines deta hai; admin
            apni list se user ko de sakta hai.
          </p>

          <div className="sweep-modules-grid">
            {(catalog || []).map((m) => (
              <label key={m.machineId} className="sweep-modules-check">
                <input
                  type="checkbox"
                  checked={selected.includes(m.machineId)}
                  onChange={() => toggle(m.machineId)}
                />
                <span>{m.label || m.machineId}</span>
              </label>
            ))}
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