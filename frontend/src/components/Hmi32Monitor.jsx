import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useHmi32Latest, useHmi32History } from '../hooks/useHmi32Queries';

const fmtDuration = (sec) => {
  if (!sec || sec <= 0) return '0s';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
};

const fmtTime = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const fmtDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return d.toLocaleDateString('en-GB');
};

const CONTROL_GROUPS = [
  {
    title: 'Operations',
    keys: [
      'frontUp', 'frontDown', 'rearUp', 'rearDown',
      'leftExtend', 'leftRetract', 'rightExtend', 'rightRetract',
    ],
  },
  {
    title: 'Functions',
    keys: ['litter', 'sweeping', 'suction', 'jet', 'spray', 'fcaOpen', 'fcaClose', 'filterMotor'],
  },
  {
    title: 'Dumping',
    keys: ['dumpUp', 'dumpDown', 'gateOpen', 'gateClose'],
  },
];

const CONTROL_ORDER = CONTROL_GROUPS.flatMap((g) => g.keys);

const CONTROL_LABELS = {
  frontUp: 'Front UP',
  frontDown: 'Front DOWN',
  rearUp: 'Rear UP',
  rearDown: 'Rear DOWN',
  leftExtend: 'Left EXTRACT',
  leftRetract: 'Left RETRACT',
  rightExtend: 'Right EXTRACT',
  rightRetract: 'Right RETRACT',
  litter: 'Litter picker',
  sweeping: 'Sweeping',
  suction: 'Suction relay',
  jet: 'Jet spray',
  spray: 'Brush spray',
  fcaOpen: 'FCA open',
  fcaClose: 'FCA close',
  filterMotor: 'Filter motor',
  dumpUp: 'Dump UP',
  dumpDown: 'Dump DOWN',
  gateOpen: 'Gate OPEN',
  gateClose: 'Gate CLOSE',
};

const CONTROL_TONES = {
  frontDown: 'blue',
  frontUp: 'green',
  leftExtend: 'violet',
  leftRetract: 'pink',
  litter: 'amber',
  rearDown: 'cyan',
  rearUp: 'fuchsia',
  rightExtend: 'orange',
  rightRetract: 'yellow',
  sweeping: 'teal',
  suction: 'blue',
  jet: 'cyan',
  spray: 'green',
  fcaOpen: 'violet',
  fcaClose: 'pink',
  filterMotor: 'amber',
  dumpUp: 'orange',
  dumpDown: 'yellow',
  gateOpen: 'teal',
  gateClose: 'fuchsia',
};

const pinTone = (name) => CONTROL_TONES[name] || 'slate';

const ControlIcon = ({ name }) => {
  const cls = 'hmi32-ctrl-icon';
  const icons = {
    frontDown: <path d="M12 5v10M8 11l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />,
    frontUp: <path d="M12 19V9M8 13l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />,
    rearDown: <path d="M12 5v10M8 11l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />,
    rearUp: <path d="M12 19V9M8 13l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />,
    leftExtend: <path d="M19 12H9M13 8l-4 4 4 4" strokeLinecap="round" strokeLinejoin="round" />,
    leftRetract: <path d="M5 12h10M11 8l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />,
    rightExtend: <path d="M5 12h10M11 8l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />,
    rightRetract: <path d="M19 12H9M13 8l-4 4 4 4" strokeLinecap="round" strokeLinejoin="round" />,
    litter: <path d="M4 7h16M6 7l1 12h10l1-12M9 7V5h6v2" strokeLinecap="round" strokeLinejoin="round" />,
    sweeping: <path d="M4 14c2-2 4-2 6 0s4 2 6 0M6 10l2-2M12 10l2-2M18 10l2-2" strokeLinecap="round" strokeLinejoin="round" />,
  };
  return (
    <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      {icons[name] || <circle cx="12" cy="12" r="4" />}
    </svg>
  );
};

const isOnline = (updatedAt) => {
  if (!updatedAt) return false;
  return Date.now() - new Date(updatedAt).getTime() < 5 * 60 * 1000;
};

const countActiveSensors = (adc) => {
  if (!adc || typeof adc !== 'object') return 0;
  return Object.values(adc).filter((v) => v != null).length;
};

const isPinValue = (v) => typeof v === 'boolean' || v === 0 || v === 1;

const isOn = (v) => v === 1 || v === true;

const getBooleanStates = (state) => {
  const entries = Object.entries(state || {}).filter(
    ([k, v]) => isPinValue(v) && k !== 'buttonColors'
  );
  const orderMap = Object.fromEntries(CONTROL_ORDER.map((k, i) => [k, i]));
  return entries.sort(([a], [b]) => {
    const ia = orderMap[a] ?? 999;
    const ib = orderMap[b] ?? 999;
    return ia !== ib ? ia - ib : a.localeCompare(b);
  });
};

const ControlTile = ({ label, value }) => {
  const on = isOn(value);
  const title = CONTROL_LABELS[label] || label;
  return (
    <div className={`hmi32-ctrl hmi32-ctrl--${pinTone(label)} ${on ? 'hmi32-ctrl--on' : ''}`}>
      <div className="hmi32-ctrl__icon-wrap">
        <ControlIcon name={label} />
      </div>
      <span className="hmi32-ctrl__name">{title}</span>
      <span className={`hmi32-ctrl__pill ${on ? 'hmi32-ctrl__pill--on' : ''}`}>{on ? 'ON' : 'OFF'}</span>
    </div>
  );
};

const ControlGroupSection = ({ title, state }) => {
  const group = CONTROL_GROUPS.find((g) => g.title === title);
  if (!group) return null;
  return (
  <>
  <h3 className="hmi32-info-section__body" style={{ margin: '12px 0 8px', fontSize: '0.85rem', opacity: 0.85 }}>
    {title}
  </h3>
  <div className="hmi32-ctrl-grid">
      {group.keys.map((key) => (
        <ControlTile key={key} label={key} value={state[key] ?? false} />
      ))}
  </div>
  </>
  );
};

const StatCard = ({ tone, icon, title, value, sub }) => (
  <div className={`hmi32-stat hmi32-stat--${tone}`}>
    <div className={`hmi32-stat__icon hmi32-stat__icon--${tone}`}>{icon}</div>
    <div>
      <p className="hmi32-stat__label">{title}</p>
      <p className="hmi32-stat__value">{value}</p>
      {sub && <p className="hmi32-stat__sub">{sub}</p>}
    </div>
  </div>
);

const SidePanel = ({ title, tone, children }) => (
  <div className="hmi32-side">
    <div className={`hmi32-side__head hmi32-side__head--${tone}`}>{title}</div>
    <div className="hmi32-side__body">{children}</div>
  </div>
);

const SideRow = ({ label, value, badge }) => (
  <div className="hmi32-side__row">
    <span>{label}</span>
    {badge ? <span className="hmi32-side__badge">{value}</span> : <strong>{value ?? '-'}</strong>}
  </div>
);

const fmtPlcNum = (v, digits = 2) => {
  if (v == null || Number.isNaN(Number(v))) return '-';
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(digits);
};

const MachineView = ({ row, history }) => {
  const [histFilter, setHistFilter] = useState('all');
  const state = row.state || {};
  const adc = row.adc || {};
  const distance = row.distance || {};
  const runtime = row.runtime || {};
  const plc = row.plc || {};
  const plcTelem = plc.telemetry || {};
  const plcOutputs = plc.outputs && typeof plc.outputs === 'object' ? plc.outputs : {};
  const plcOutEntries = Object.entries(plcOutputs).sort(([a], [b]) => a.localeCompare(b));
  const booleanStates = getBooleanStates(state);
  const online = isOnline(row.updated_at);
  const sensorCount = countActiveSensors(adc);
  const onControls = booleanStates.filter(([, v]) => isOn(v)).length;
  const machineHistory = history.filter((h) => h.machineId === row.machineId);

  const sortedHistory = [...machineHistory]
    .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0))
    .slice(0, 24);
  const visibleHistory = histFilter === 'active'
    ? sortedHistory.filter((item) => getBooleanStates(item.state || {}).some(([, v]) => isOn(v)))
    : sortedHistory;

  return (
    <>
      <div className="hmi32-stats">
        <StatCard
          tone="blue"
          icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h2l1.5-4.5L12 18l2.5-6.5L16 12h3" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          title="Sensors"
          value={`${sensorCount} Active Sensor${sensorCount !== 1 ? 's' : ''}`}
        />
        <StatCard
          tone="green"
          icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          title="System Status"
          value={online ? 'Online' : 'Offline'}
          sub={online ? 'Machine is running' : 'No recent data'}
        />
        <StatCard
          tone="amber"
          icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" strokeLinecap="round" /></svg>}
          title="Uptime"
          value={fmtDuration(runtime.suctionSec)}
          sub="Total Suction"
        />
        <StatCard
          tone="purple"
          icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="7" y="7" width="10" height="10" rx="2" strokeLinejoin="round" /><path d="M10 3v3M14 3v3M10 18v3M14 18v3M3 10h3M3 14h3M18 10h3M18 14h3" strokeLinecap="round" /></svg>}
          title="Machine ID"
          value={row.machineId || '-'}
          sub={`Last Updated ${row.updated_at ? new Date(row.updated_at).toLocaleString('en-GB') : '-'}`}
        />
      </div>

      <div className="hmi32-grid">
        <div className="hmi32-card">
          <div className="hmi32-card__head hmi32-card__head--split">
            <div className="hmi32-card__head-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="hmi32-card__head-icon">
                <path d="M12 15a3 3 0 100-6 3 3 0 000 6z" strokeLinecap="round" />
                <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" strokeLinecap="round" />
              </svg>
              <h2>Machine Controls</h2>
            </div>
            <span className="hmi32-card__count">{onControls} of {booleanStates.length} on</span>
          </div>
          <>
            <ControlGroupSection title="Operations" state={state} />
            <ControlGroupSection title="Functions" state={state} />
            <ControlGroupSection title="Dumping" state={state} />
          </>
        </div>

        <div className="hmi32-side-stack">
          <SidePanel title="Sensors" tone="violet">
            {adc.suction != null && <SideRow label="Suction" value={adc.suction} />}
            {adc.pa0 != null && <SideRow label="PAD" value={adc.pa0} />}
            {adc.suction == null && adc.pa0 == null && <p className="hmi32-empty-msg">No sensor data</p>}
          </SidePanel>
          <SidePanel title="Distance" tone="green">
            {distance.cm != null && <SideRow label="Distance" value={`${distance.cm} cm`} />}
            {distance.a25Cm != null && <SideRow label="A25" value={`${distance.a25Cm} cm`} />}
            {distance.a25Status && <SideRow label="Status" value={distance.a25Status} badge />}
            {distance.cm == null && distance.a25Cm == null && !distance.a25Status && (
              <p className="hmi32-empty-msg">No distance data</p>
            )}
          </SidePanel>
          <SidePanel title="Runtime" tone="amber">
            <SideRow label="Total Suction" value={runtime.suctionSec != null ? fmtDuration(runtime.suctionSec) : '-'} />
          </SidePanel>
          <SidePanel title="PLC (CAN RX)" tone="blue">
            {plcTelem.ad0_valid && plcTelem.ad0_c != null && (
              <SideRow label="AD0 temp" value={`${fmtPlcNum(plcTelem.ad0_c)} °C`} />
            )}
            {plcTelem.ad1_valid && plcTelem.ad1_c != null && (
              <SideRow label="AD1 temp" value={`${fmtPlcNum(plcTelem.ad1_c)} °C`} />
            )}
            {plcTelem.d200_valid && plcTelem.d200_count != null && (
              <SideRow label="D200" value={plcTelem.d200_count} />
            )}
            {plcTelem.da0_valid && plcTelem.da0_raw != null && (
              <SideRow label="DA0" value={plcTelem.da0_raw} />
            )}
            {plcTelem.d14_valid && (
              <SideRow
                label="D14–D17"
                value={`${plcTelem.d14 ?? '-'} ${plcTelem.d15 ?? '-'} ${plcTelem.d16 ?? '-'} ${plcTelem.d17 ?? '-'}`}
              />
            )}
            {!plcTelem.ad0_valid && !plcTelem.d14_valid && !plc.canConnected && (
              <p className="hmi32-empty-msg">No PLC telemetry yet</p>
            )}
            {plc.canConnected && (
              <SideRow label="PLC CAN" value="Connected" badge />
            )}
          </SidePanel>
          {plcOutEntries.length > 0 && (
            <SidePanel title="PLC outputs (TX)" tone="purple">
              {plcOutEntries.map(([y, on]) => (
                <SideRow key={y} label={y} value={on ? 'ON' : 'OFF'} badge />
              ))}
            </SidePanel>
          )}
        </div>
      </div>

      <div className="hmi32-card hmi32-history">
        <div className="hmi32-card__head hmi32-card__head--split">
          <div className="hmi32-card__head-left">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="hmi32-card__head-icon">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" strokeLinecap="round" />
            </svg>
            <h2>State Change History (Last {sortedHistory.length})</h2>
          </div>
          <span className="hmi32-history__tag">Last 24 hours</span>
        </div>

        <div className="hmi32-history__toolbar">
          <div className="hmi32-history__tabs">
            <button
              type="button"
              className={`hmi32-history__tab ${histFilter === 'all' ? 'hmi32-history__tab--on' : ''}`}
              onClick={() => setHistFilter('all')}
            >
              All
            </button>
            <button
              type="button"
              className={`hmi32-history__tab ${histFilter === 'active' ? 'hmi32-history__tab--on' : ''}`}
              onClick={() => setHistFilter('active')}
            >
              Active only
            </button>
          </div>
          <span className="hmi32-history__count">
            {visibleHistory.length} of {sortedHistory.length} shown
          </span>
        </div>

        {visibleHistory.length > 0 ? (
          <div className="hmi32-table-scroll">
            <table className="hmi32-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Machine ID</th>
                  <th>Active</th>
                  <th>All Pin States</th>
                </tr>
              </thead>
              <tbody>
                {visibleHistory.map((item, idx) => {
                  const allStates = getBooleanStates(item.state || {});
                  const onCount = allStates.filter(([, v]) => isOn(v)).length;
                  return (
                    <tr key={idx}>
                      <td>
                        <div className="hmi32-ts">
                          <span className="hmi32-ts__time">
                            {fmtTime(item.updated_at)}
                            {idx === 0 && <span className="hmi32-latest">LATEST</span>}
                          </span>
                          <span className="hmi32-ts__date">{fmtDate(item.updated_at)}</span>
                        </div>
                      </td>
                      <td className="hmi32-table__mid">{item.machineId || '-'}</td>
                      <td>
                        <span className={`hmi32-active-pill ${onCount > 0 ? 'hmi32-active-pill--on' : 'hmi32-active-pill--off'}`}>
                          {onCount > 0 ? `${onCount} ON` : 'All off'}
                        </span>
                      </td>
                      <td>
                        <div className="hmi32-pins">
                          {allStates.map(([k, v]) => {
                            const on = isOn(v);
                            return (
                              <span key={k} className={`hmi32-pin ${on ? `hmi32-pin--on hmi32-pin--${pinTone(k)}` : ''}`}>
                                {k} <b>{on ? '✓' : '✗'}</b>
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="hmi32-empty-msg hmi32-empty-msg--pad">No state changes recorded yet.</p>
        )}
      </div>
    </>
  );
};

const Hmi32Monitor = () => {
  const queryClient = useQueryClient();
  const { data: machines = [], isLoading, error } = useHmi32Latest();
  const { data: history = [] } = useHmi32History();
  const [activeIdx, setActiveIdx] = useState(0);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['hmi32', 'latest'] });
    queryClient.invalidateQueries({ queryKey: ['hmi32', 'history'] });
  };

  const activeMachine = machines[activeIdx] || machines[0];

  if (isLoading) {
    return (
      <div className="hmi32-page hmi32-page--loading">
        <div className="hmi32-spinner" />
        <p>Loading Monitor PLC...</p>
      </div>
    );
  }

  return (
    <div className="hmi32-page">
      <header className="hmi32-topbar">
        <div className="hmi32-topbar__left">
          <span className="hmi32-topbar__dot" />
          <div>
            <h1>Monitor PLC</h1>
            <p>Real-time machine state tracking</p>
          </div>
        </div>
        <div className="hmi32-topbar__right">
          <button type="button" className="hmi32-topbar__refresh" onClick={refresh}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 4v5h.6M20 20v-5h-.6M5 9a7 7 0 0112.8-2M19 15a7 7 0 01-12.8 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Refresh
          </button>
        </div>
      </header>

      <div className="hmi32-body">
        {error && <div className="hmi32-alert">{error.message}</div>}

        {machines.length > 1 && (
          <div className="hmi32-tabs">
            {machines.map((m, idx) => (
              <button
                key={m._id || m.machineId}
                type="button"
                className={`hmi32-tab ${idx === activeIdx ? 'hmi32-tab--on' : ''}`}
                onClick={() => setActiveIdx(idx)}
              >
                {m.machineId}
              </button>
            ))}
          </div>
        )}

        {activeMachine ? (
          <MachineView key={activeMachine.machineId} row={activeMachine} history={history} />
        ) : (
          <div className="hmi32-card hmi32-empty-box">
            <p>No Monitor PLC data yet.</p>
            <span>Connect a machine to see live data here.</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default Hmi32Monitor;
