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

const base = () => apiUrl('/api/sweeping/superadmin');

export async function fetchSuperadminAccounts() {
  const res = await authFetch(base(), { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  return data.data || [];
}

export async function fetchModulesCatalog() {
  const res = await authFetch(`${base()}/modules-catalog`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(authHttpError(res, data));
  }
  const d = data.data || {};
  return {
    modules: d.modules || [],
    defaults: d.defaults || { admin: [], user: [] },
  };
}

export async function setSuperadminAccountActive(id, isActive) {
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