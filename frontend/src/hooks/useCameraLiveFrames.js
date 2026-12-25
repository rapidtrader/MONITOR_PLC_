import { useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { fetchApi, getSocketIoConnectConfig } from '../api/client';
import { useAuth } from '../contexts/AuthContext';

function slotKey(machineId, source, channel) {
  return `${machineId || ''}:${source || 'ahd'}:${channel}`;
}

function defaultSlotLabel(source, channel) {
  const ch = Number(channel) || 0;
  if (source === 'mdvr') return `MDVR ${ch}`;
  return `CH${ch}`;
}

export function isTileVisibleByConfig(tile, cameraConfigs) {
  const cfg = cameraConfigs?.[tile.machineId];
  if (!cfg) return true;
  const key = String(Number(tile.channel) || 0);
  if (tile.source === 'mdvr') {
    if (cfg.mdvr_enabled && cfg.mdvr_enabled[key] === false) return false;
    return true;
  }
  if (cfg.bnc_enabled && cfg.bnc_enabled[key] === false) return false;
  return true;
}

export function resolveTileLabel(tile, cameraConfigs) {
  const cfg = cameraConfigs?.[tile.machineId];
  const key = String(Number(tile.channel) || 0);
  if (cfg) {
    if (tile.source === 'mdvr' && cfg.mdvr?.[key]) return cfg.mdvr[key];
    if (tile.source !== 'mdvr' && cfg.bnc?.[key]) return cfg.bnc[key];
  }
  return defaultSlotLabel(tile.source, tile.channel);
}

/**
 * Live JPEG tiles from Pi (AHD + MDVR) — camera:live:frame.
 * Respects machine assignment scope (superadmin = all; admin/user = assigned only)
 * plus camera visibility ticks + custom names synced from HMI (camera:config).
 */
function normalizeCameraCode(source, channel) {
  const ch = Number(channel) || 0;
  return source === 'mdvr' ? `MDVR${ch}` : `CH${ch}`;
}

function isCameraAllowedByAuth(tile, isSuperadmin, allowedCameras) {
  if (isSuperadmin) return true;
  if (!allowedCameras || typeof allowedCameras !== 'object') return true;
  if (!Object.prototype.hasOwnProperty.call(allowedCameras, tile.machineId)) return true;
  const list = allowedCameras[tile.machineId];
  if (!Array.isArray(list)) return true;
  return list.includes(normalizeCameraCode(tile.source, tile.channel));
}

export function useCameraLiveFrames(queryMachine) {
  const { role, allowedMachineIds = [], allowedCameras = {} } = useAuth();
  const isSuperadmin = String(role || '').trim().toLowerCase() === 'superadmin';
  const allowedKey = isSuperadmin ? '__all__' : [...allowedMachineIds].sort().join(',');
  const allowedCamsKey = isSuperadmin ? '__all__' : JSON.stringify(allowedCameras || {});

  const allowedSet = useMemo(() => {
    if (isSuperadmin) return null;
    return new Set(allowedMachineIds.map((m) => String(m || '').trim()).filter(Boolean));
  }, [isSuperadmin, allowedKey]);

  const noMachinesAssigned = !isSuperadmin && allowedSet.size === 0;

  const [live, setLive] = useState(false);
  const [frames, setFrames] = useState(() => new Map());
  const [cameraConfigs, setCameraConfigs] = useState({});

  useEffect(() => {
    if (noMachinesAssigned) {
      setCameraConfigs({});
      return undefined;
    }
    let cancelled = false;
    const q = queryMachine ? `?machineId=${encodeURIComponent(queryMachine)}` : '';
    fetchApi(`/api/camera-videos/config${q}`)
      .then((res) => {
        if (!cancelled && res?.data && typeof res.data === 'object') {
          setCameraConfigs(res.data);
        }
      })
      .catch(() => {
        /* ignore if offline */
      });
    return () => {
      cancelled = true;
    };
  }, [queryMachine, noMachinesAssigned, allowedKey]);

  useEffect(() => {
    if (noMachinesAssigned) {
      setFrames(new Map());
      setLive(false);
      return undefined;
    }

    const { url, options } = getSocketIoConnectConfig();
    const socket = url ? io(url, options) : io(options);

    socket.on('connect', () => setLive(true));
    socket.on('disconnect', () => setLive(false));

    socket.on('camera:config', (cfg) => {
      const mid = String(cfg?.machineId || '').trim();
      if (!mid) return;
      if (allowedSet && !allowedSet.has(mid)) return;
      if (queryMachine && mid !== queryMachine) return;
      setCameraConfigs((prev) => ({ ...prev, [mid]: cfg }));
    });

    socket.on('camera:live:frame', (payload) => {
      if (!payload?.jpeg) return;
      const mid = String(payload.machineId || '').trim();
      if (!mid) return;
      if (allowedSet && !allowedSet.has(mid)) return;
      if (queryMachine && mid !== queryMachine) return;

      const source = String(payload.source || 'ahd').toLowerCase();
      const channel = Number(payload.channel) || 0;
      const key = slotKey(mid, source, channel);
      const dataUrl = `data:image/jpeg;base64,${payload.jpeg}`;

      setFrames((prev) => {
        const next = new Map(prev);
        next.set(key, {
          machineId: mid,
          source,
          channel,
          label: defaultSlotLabel(source, channel),
          dataUrl,
          tsEpoch: payload.tsEpoch || Date.now(),
        });
        return next;
      });
    });

    return () => {
      socket.disconnect();
      setLive(false);
    };
  }, [queryMachine, noMachinesAssigned, allowedKey]);

  const tiles = useMemo(() => {
    if (noMachinesAssigned) return [];
    return [...frames.values()]
      .filter((t) => !allowedSet || allowedSet.has(t.machineId))
      .filter((t) => isCameraAllowedByAuth(t, isSuperadmin, allowedCameras))
      .map((t) => ({ ...t, label: resolveTileLabel(t, cameraConfigs) }))
      .sort((a, b) => {
        if (a.machineId !== b.machineId) return a.machineId.localeCompare(b.machineId);
        if (a.source !== b.source) return a.source.localeCompare(b.source);
        return a.channel - b.channel;
      });
  }, [frames, cameraConfigs, noMachinesAssigned, allowedSet, isSuperadmin, allowedCamsKey]);

  return { liveSocket: live, liveTiles: tiles, cameraConfigs, noMachinesAssigned };
}