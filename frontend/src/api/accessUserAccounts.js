import { apiUrl } from './client';
import { authFetch, authHttpError } from './authFetch';
import { readStoredAuth } from '../utils/authToken';

function authHeaders(extra = {}) {
  const { token } = readStoredAuth();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

const base = () => apiUrl('/api/sweeping/users');

export async function fetchUserMachinesCatalog() {
  const res = await authFetch(`${base()}/machines-catalog`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return (data.data || {}).machines || [];
}

export async function fetchUserModulesCatalog() {
  const res = await authFetch(`${base()}/modules-catalog`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  const d = data.data || {};
  return {
    modules: d.modules || [],
    defaults: d.defaults || { user: [] },
  };
}

export async function fetchUserAccounts() {
  const res = await authFetch(base(), { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return data.data || [];
}

export async function createUserAccount({ username, password, modules, machineIds, allowedCameras, phone, email }) {
  const body = { username, password, phone: String(phone || '').trim() };
  if (email != null && String(email).trim()) body.email = String(email).trim();
  if (Array.isArray(modules)) body.modules = modules;
  if (Array.isArray(machineIds)) body.machineIds = machineIds;
  if (allowedCameras && typeof allowedCameras === 'object') body.allowedCameras = allowedCameras;
  const res = await authFetch(base(), {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return data.data;
}

export async function setUserAccountActive(id, isActive) {
  const res = await authFetch(`${base()}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ isActive }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return data.data;
}

export async function setUserAccountModules(id, modules) {
  const res = await authFetch(`${base()}/${encodeURIComponent(id)}/modules`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ modules }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return data.data;
}

export async function setUserAccountMachines(id, machineIds, allowedCameras) {
  const body = { machineIds };
  if (allowedCameras && typeof allowedCameras === 'object') body.allowedCameras = allowedCameras;
  const res = await authFetch(`${base()}/${encodeURIComponent(id)}/machines`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return data.data;
}