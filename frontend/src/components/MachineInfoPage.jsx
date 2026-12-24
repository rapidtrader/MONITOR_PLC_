import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useMachineInfo } from '../hooks/useHmi32Queries';
import PageLayout from './PageLayout';
import MachineInfoDetailModal from './machineinfo/MachineInfoDetailModal';

const isOnline = (updatedAt) => {
  if (!updatedAt) return false;
  return Date.now() - new Date(updatedAt).getTime() < 5 * 60 * 1000;
};

const passwordHint = (db) => {
  const p = String(db?.password || '').trim();
  if (!p) return 'Not set';
  return '••••••••';
};

const fmtWhen = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return '—';
  }
};

const LiveRow = ({ label, value }) => (
  <div className="hmi32-info-row hmi32-info-row--compact">
    <span>{label}</span>
    <strong>{value}</strong>
  </div>
);

const MachineSummaryCard = ({ mid, live, db, onOpen }) => {
  const state = live?.state || {};
  const gps = live?.gps || {};
  const online = isOnline(live?.updated_at);
  const clientName = db?.clientName || state?.clientName || '—';
  const plate = db?.vehiclePlateNo || state?.vehiclePlateNo || '—';
  const location = db?.location || state?.location || '—';
  const hasGps = gps.lat != null || gps.latitude != null;

  return (
    <button type="button" className="hmi32-card hmi32-info-card hmi32-info-card--clickable" onClick={onOpen}>
      <div className="hmi32-banner hmi32-banner--compact">
        <div>
          <p className="hmi32-banner__lbl">Machine ID</p>
          <p className="hmi32-banner__id">{mid}</p>
        </div>
        <div className="hmi32-banner__right">
          <span className={`hmi32-status-pill ${online ? 'hmi32-status-pill--on' : ''}`}>
            {online ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>
      <div className="hmi32-info-card__summary hmi32-info-card__summary--4">
        <div>
          <span className="hmi32-info-card__sum-lbl">Client</span>
          <strong>{clientName}</strong>
        </div>
        <div>
          <span className="hmi32-info-card__sum-lbl">Location</span>
          <strong>{location}</strong>
        </div>
        <div>
          <span className="hmi32-info-card__sum-lbl">Plate</span>
          <strong>{plate}</strong>
        </div>
        <div>
          <span className="hmi32-info-card__sum-lbl">HMI password</span>
          <strong>{passwordHint(db)}</strong>
        </div>
      </div>

      <div className="hmi32-info-section hmi32-info-card__live">
        <div className="hmi32-side__head hmi32-side__head--green">Live status</div>
        <div className="hmi32-info-section__body">
          <LiveRow label="Last updated" value={fmtWhen(live?.updated_at)} />
          <LiveRow label="Last event" value={live?.lastEvent || '—'} />
          {hasGps ? (
            <LiveRow
              label="GPS"
              value={`${Number(gps.lat ?? gps.latitude).toFixed(5)}, ${Number(gps.lng ?? gps.longitude).toFixed(5)}`}
            />
          ) : (
            <LiveRow label="GPS" value="—" />
          )}
          {gps.speed != null ? <LiveRow label="Speed" value={`${gps.speed} km/h`} /> : null}
        </div>
      </div>

      {db?.updated_at ? (
        <p className="hmi32-info-card__db-meta">Last saved in DB: {fmtWhen(db.updated_at)}</p>
      ) : null}

      <p className="hmi32-info-card__hint">Click to edit credentials &amp; identity</p>
    </button>
  );
};

const MachineInfoPage = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useMachineInfo();
  const [selectedId, setSelectedId] = useState(null);

  const machines = data?.machines || [];
  const dbInfos = data?.dbInfos || [];

  const allMachineIds = useMemo(
    () => [...new Set([...machines.map((m) => m.machineId), ...dbInfos.map((d) => d.machineId)])],
    [machines, dbInfos],
  );

  const onlineCount = allMachineIds.filter((mid) => {
    const live = machines.find((m) => m.machineId === mid);
    return isOnline(live?.updated_at);
  }).length;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['hmi32', 'machine-info'] });
    queryClient.invalidateQueries({ queryKey: ['hmi32', 'latest'] });
  };

  const selectedLive = selectedId ? machines.find((m) => m.machineId === selectedId) : null;
  const selectedDb = selectedId ? dbInfos.find((d) => d.machineId === selectedId) : null;

  return (
    <PageLayout
      title="Machine Info"
      subtitle="Live status on cards — click a machine to edit credentials & identity"
      loading={isLoading}
      loadingText="Loading Machine Info..."
      error={error}
      onRefresh={refresh}
    >
      {allMachineIds.length === 0 && !error ? (
        <div className="hmi32-card hmi32-empty-box">
          <p>No machine data available.</p>
          <span>Register a machine on the Pi to see info here.</span>
        </div>
      ) : (
        <>
          <div className="hmi32-stats hmi32-stats--3">
            <div className="hmi32-stat">
              <div className="hmi32-stat__icon hmi32-stat__icon--blue">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              </div>
              <div>
                <p className="hmi32-stat__label">Total Machines</p>
                <p className="hmi32-stat__value">{allMachineIds.length}</p>
              </div>
            </div>
            <div className="hmi32-stat">
              <div className="hmi32-stat__icon hmi32-stat__icon--green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <p className="hmi32-stat__label">Online Now</p>
                <p className="hmi32-stat__value">{onlineCount}</p>
                <p className="hmi32-stat__sub">Active in last 5 min</p>
              </div>
            </div>
            <div className="hmi32-stat">
              <div className="hmi32-stat__icon hmi32-stat__icon--purple">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5" />
                  <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3" />
                </svg>
              </div>
              <div>
                <p className="hmi32-stat__label">Registered in DB</p>
                <p className="hmi32-stat__value">{dbInfos.length}</p>
              </div>
            </div>
          </div>

          <div className="hmi32-info-grid">
            {allMachineIds.map((mid) => (
              <MachineSummaryCard
                key={mid}
                mid={mid}
                live={machines.find((m) => m.machineId === mid)}
                db={dbInfos.find((d) => d.machineId === mid)}
                onOpen={() => setSelectedId(mid)}
              />
            ))}
          </div>
        </>
      )}

      <MachineInfoDetailModal
        open={Boolean(selectedId)}
        machineId={selectedId}
        live={selectedLive}
        db={selectedDb}
        onClose={() => setSelectedId(null)}
        onSaved={() => refresh()}
      />
    </PageLayout>
  );
};

export default MachineInfoPage;