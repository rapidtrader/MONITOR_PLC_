import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { upsertMachineInfo } from '../../api/machineInfo';

function mergeFields(mid, live, db) {
  const state = live?.state || {};
  return {
    machineId: mid,
    clientName: db?.clientName || state?.clientName || '',
    location: db?.location || state?.location || '',
    vehiclePlateNo: db?.vehiclePlateNo || state?.vehiclePlateNo || '',
    password: db?.password || '',
  };
}

export default function MachineInfoDetailModal({ open, machineId, live, db, onClose, onSaved }) {
  const [clientName, setClientName] = useState('');
  const [location, setLocation] = useState('');
  const [vehiclePlateNo, setVehiclePlateNo] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');

  const mid = machineId || '';

  useEffect(() => {
    if (!open || !mid) return;
    const m = mergeFields(mid, live, db);
    setClientName(m.clientName);
    setLocation(m.location);
    setVehiclePlateNo(m.vehiclePlateNo);
    setPassword(m.password);
    setShowPassword(false);
    setFormError('');
    // Only seed form when opening / switching machine — not on background poll refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mid]);

  const saveMutation = useMutation({
    mutationFn: () =>
      upsertMachineInfo(mid, { clientName, location, vehiclePlateNo, password }),
    onSuccess: (saved) => {
      setFormError('');
      onSaved?.(saved);
      onClose?.();
    },
    onError: (e) => setFormError(e.message || 'Save failed'),
  });

  if (!open || !mid) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    saveMutation.mutate();
  };

  return (
    <div className="sweep-modal" role="dialog" aria-modal="true" aria-labelledby="machine-info-detail-title">
      <button type="button" className="sweep-modal__backdrop" onClick={onClose} aria-label="Close" />
      <div className="sweep-modal__panel sweep-modal__panel--wide sweep-modal__panel--tall">
        <div className="sweep-modal__head">
          <div>
            <h2 id="machine-info-detail-title">Machine — {mid}</h2>
            <p className="machine-info-modal__head-meta">Saves to DB — Pi HMI syncs automatically</p>
          </div>
          <button type="button" className="sweep-modal__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form className="sweep-modal__form-col" onSubmit={handleSubmit}>
          <div className="sweep-modal__body sweep-modal__body--scroll">
            {formError ? <p className="sweep-modal__error">{formError}</p> : null}

            <div className="hmi32-info-section machine-info-modal__section">
              <div className="hmi32-side__head hmi32-side__head--amber">HMI credentials</div>
              <div className="machine-info-modal__fields">
                <label className="machine-info-modal__label">
                  Machine ID (login)
                  <input className="machine-info-modal__input" value={mid} readOnly />
                </label>
                <label className="machine-info-modal__label">
                  HMI password
                  <div className="machine-info-modal__password-row">
                    <input
                      className="machine-info-modal__input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="hmi32-btn hmi32-btn--ghost"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </label>
              </div>
            </div>

            <div className="hmi32-info-section machine-info-modal__section">
              <div className="hmi32-side__head hmi32-side__head--blue">Identity</div>
              <div className="machine-info-modal__fields machine-info-modal__fields--2">
                <label className="machine-info-modal__label">
                  Client name
                  <input
                    className="machine-info-modal__input"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                  />
                </label>
                <label className="machine-info-modal__label">
                  Vehicle plate
                  <input
                    className="machine-info-modal__input"
                    value={vehiclePlateNo}
                    onChange={(e) => setVehiclePlateNo(e.target.value)}
                  />
                </label>
                <label className="machine-info-modal__label machine-info-modal__label--full">
                  Location
                  <input
                    className="machine-info-modal__input"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </label>
              </div>
            </div>

          </div>

          <div className="sweep-modal__foot sweep-modal__foot--bar">
            <button type="button" className="hmi32-btn hmi32-btn--ghost" onClick={onClose} disabled={saveMutation.isPending}>
              Cancel
            </button>
            <button type="submit" className="hmi32-btn sweep-btn--violet" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving…' : 'Save to database'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}