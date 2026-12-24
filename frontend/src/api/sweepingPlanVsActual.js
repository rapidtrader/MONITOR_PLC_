import { apiUrl, apiAuthHeaders } from './client';
import { parseSweepingJson } from './sweepingClient';

export async function fetchPlanVsActual({ projectId, planDate, machineId, refresh = false }) {
  const q = new URLSearchParams({ projectId, planDate });
  if (machineId && machineId !== 'all') q.set('machineId', machineId);
  if (refresh) q.set('refresh', '1');
  const res = await fetch(apiUrl(`/api/sweeping/plan-vs-actual?${q}`), { headers: apiAuthHeaders() });
  const data = await parseSweepingJson(res, {
    emptyList: true,
    emptyListDefaults: { data: { rows: [], totals: {} } },
  });
  return data.data;
}