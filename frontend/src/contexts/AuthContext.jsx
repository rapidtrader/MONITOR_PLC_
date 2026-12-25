import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { apiUrl } from '../api/client';
import {
  readStoredAuth,
  writeStoredAuth,
  clearStoredAuth,
  isAuthTokenExpired,
  hasUsableStoredSession,
  getRoleFromToken,
  getAllowedModulesFromToken,
} from '../utils/authToken';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

function readInitialSession() {
  const { token, username } = readStoredAuth();
  if (!token || isAuthTokenExpired(token)) {
    if (token) clearStoredAuth();
    return { token: '', username: '', isAuthenticated: false };
  }
  return { token, username, isAuthenticated: true };
}

export const AuthProvider = ({ children }) => {
  // Sync restore — first paint already knows login state (no refresh → login flash).
  const [session] = useState(readInitialSession);
  const [isAuthenticated, setIsAuthenticated] = useState(session.isAuthenticated);
  const [token, setToken] = useState(session.token);
  const [username, setUsername] = useState(session.username);
  const [role, setRole] = useState(() => getRoleFromToken(session.token));
  const [allowedModules, setAllowedModules] = useState(() => getAllowedModulesFromToken(session.token));
  const [allowedMachineIds, setAllowedMachineIds] = useState([]);
  const [allowedCameras, setAllowedCameras] = useState({});
  const [loading] = useState(false);

  const applyProfile = useCallback((profile, storedToken) => {
    if (!profile) return;
    const name = profile.username || '';
    const r = profile.role || getRoleFromToken(storedToken);
    const mods = Array.isArray(profile.allowedModules)
      ? profile.allowedModules
      : getAllowedModulesFromToken(storedToken);
    setUsername(name);
    setRole(r);
    setAllowedModules(mods);
    setAllowedMachineIds(Array.isArray(profile.allowedMachineIds) ? profile.allowedMachineIds : []);
    setAllowedCameras(profile.allowedCameras && typeof profile.allowedCameras === 'object' ? profile.allowedCameras : {});
    if (storedToken) writeStoredAuth(storedToken, name);
  }, []);

  const refreshProfile = useCallback(async () => {
    const { token: storedToken } = readStoredAuth();
    if (!storedToken || isAuthTokenExpired(storedToken)) return;
    try {
      const response = await fetch(apiUrl('/api/auth/me'), {
        headers: { Authorization: `Bearer ${storedToken}` },
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success && data.user) {
        applyProfile(data.user, storedToken);
      }
    } catch {
      /* ignore */
    }
  }, [applyProfile]);

  const logout = useCallback(() => {
    clearStoredAuth();
    setToken('');
    setUsername('');
    setRole('');
    setAllowedModules([]);
    setAllowedMachineIds([]);
    setAllowedCameras({});
    setIsAuthenticated(false);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const softVerify = async () => {
      if (!hasUsableStoredSession()) {
        return;
      }

      const { token: storedToken, username: storedUsername } = readStoredAuth();
      if (!cancelled) {
        setToken(storedToken);
        setUsername(storedUsername);
        setIsAuthenticated(true);
      }

      try {
        const response = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${storedToken}` },
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;

        if (response.ok && data.success) {
          applyProfile(
            {
              username: data.user?.username || storedUsername || '',
              role: data.user?.role,
              allowedModules: data.user?.allowedModules,
              allowedMachineIds: data.user?.allowedMachineIds,
              allowedCameras: data.user?.allowedCameras,
            },
            storedToken,
          );
          return;
        }

        // Server rejected token (wrong secret, revoked, etc.) — clear stale session.
        if (response.status === 401 || response.status === 403) {
          clearStoredAuth();
          if (!cancelled) {
            setToken('');
            setUsername('');
            setRole('');
            setAllowedModules([]);
            setAllowedMachineIds([]);
            setIsAuthenticated(false);
          }
          return;
        }

        // Network / 5xx — keep local session until JWT exp or logout.
      } catch {
        /* keep session */
      }
    };

    softVerify();
    return () => {
      cancelled = true;
    };
  }, [applyProfile]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;

    const onFocus = () => {
      refreshProfile();
    };
    const interval = window.setInterval(refreshProfile, 45_000);

    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [isAuthenticated, refreshProfile]);

  const login = useCallback((authToken, user = '', userRole = '', modules = null, machines = null, cameras = null) => {
    writeStoredAuth(authToken, user);
    setToken(authToken);
    setUsername(user);
    setRole(userRole || getRoleFromToken(authToken));
    setAllowedModules(modules || getAllowedModulesFromToken(authToken));
    setAllowedMachineIds(Array.isArray(machines) ? machines : []);
    setAllowedCameras(cameras && typeof cameras === 'object' ? cameras : {});
    setIsAuthenticated(true);
  }, []);

  const value = useMemo(
    () => ({
      isAuthenticated,
      token,
      username,
      role,
      allowedModules,
      allowedMachineIds,
      allowedCameras,
      loading,
      login,
      logout,
      refreshProfile,
    }),
    [
      isAuthenticated,
      token,
      username,
      role,
      allowedModules,
      allowedMachineIds,
      allowedCameras,
      loading,
      login,
      logout,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
