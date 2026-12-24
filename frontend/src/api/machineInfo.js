import { apiAuthHeaders, apiUrl } from './client';

/**
 * Same contract as Pi HMI (PUT /api/machines/machine/:id) — updates machineinfos in DB.
 */
export async function upsertMachineInfo(machineId, fields) {
  const mid = String(machineId || '').trim();
  if (!mid) throw new Error('machineId is required');

  const res = await fetch(apiUrl(`/api/machines/machine/${encodeURIComponent(mid)}`), {
    method: 'PUT',
    headers: apiAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      clientName: String(fields.clientName ?? '').trim(),
      location: String(fields.location ?? '').trim(),
      vehiclePlateNo: String(fields.vehiclePlateNo ?? '').trim(),
      password: String(fields.password ?? ''),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.message || data.error || 'Failed to save machine info');
  }
  return data.data;
}