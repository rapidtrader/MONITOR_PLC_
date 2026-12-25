import { useQuery } from '@tanstack/react-query';
import { fetchApi } from '../api/client';
import { dedupeCameraVideosForDisplay } from '../utils/cameraVideoSlots';

export function useHmi32Latest() {
  return useQuery({
    queryKey: ['hmi32', 'latest'],
    queryFn: async () => {
      const data = await fetchApi('/api/hmi32/latest');
      const rows = Array.isArray(data.data) ? data.data : data.data ? [data.data] : [];
      return rows;
    },
    staleTime: 1500,
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });
}

export function useHmi32History(limit = 24) {
  const n = Math.max(1, Math.min(200, Number(limit) || 24));
  return useQuery({
    queryKey: ['hmi32', 'history', n],
    queryFn: async () => {
      const data = await fetchApi(`/api/hmi32/history?limit=${n}`);
      return Array.isArray(data.data) ? data.data : [];
    },
    staleTime: 3000,
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });
}

export function useMachineInfo() {
  return useQuery({
    queryKey: ['hmi32', 'machine-info'],
    queryFn: async () => {
      const [liveData, dbData] = await Promise.all([
        fetchApi('/api/hmi32/latest'),
        fetchApi('/api/hmi32/machine-info'),
      ]);
      const machines = Array.isArray(liveData.data)
        ? liveData.data
        : liveData.data
          ? [liveData.data]
          : [];
      const dbInfos = Array.isArray(dbData.data)
        ? dbData.data
        : dbData.data
          ? [dbData.data]
          : [];
      return { machines, dbInfos };
    },
    staleTime: 5000,
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });
}

export function useReportsSessions() {
  return useQuery({
    queryKey: ['hmi32', 'reports', 'sessions'],
    queryFn: async () => {
      const data = await fetchApi('/api/hmi32/reports/sessions');
      return Array.isArray(data.data) ? data.data : [];
    },
    staleTime: 15000,
  });
}

export function useReportsRuntime() {
  return useQuery({
    queryKey: ['hmi32', 'reports', 'runtime'],
    queryFn: async () => {
      const data = await fetchApi('/api/hmi32/reports/runtime');
      return data.data || { suction_total_seconds: 0, daily_seconds: {} };
    },
    staleTime: 15000,
  });
}

export function useCameraVideos(machineId, { pausePolling = false } = {}) {
  return useQuery({
    queryKey: ['hmi32', 'camera-videos', machineId || 'all'],
    queryFn: async () => {
      const q = machineId
        ? `?machineId=${encodeURIComponent(machineId)}&limit=200`
        : '?limit=200';
      const data = await fetchApi(`/api/camera-videos${q}`);
      const raw = Array.isArray(data.data) ? data.data : [];
      return dedupeCameraVideosForDisplay(raw);
    },
    refetchInterval: pausePolling ? false : 30000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
