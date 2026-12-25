import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import PageLayout from '../PageLayout';
import {
  createAdminAccount,
  fetchAdminAccounts,
  fetchAdminModulesCatalog,
  setAdminAccountActive,
  setAdminAccountModules,
  fetchAdminMachinesCatalog,
  setAdminAccountMachines,
} from '../../api/accessAdmins';
import { fetchSuperadminAccounts, setSuperadminAccountActive } from '../../api/accessSuperadmin';
import {
  createUserAccount,
  fetchUserAccounts,
  fetchUserModulesCatalog,
  setUserAccountActive,
  setUserAccountModules,
  fetchUserMachinesCatalog,
  setUserAccountMachines,
} from '../../api/accessUserAccounts';
import AccessUserFormModal from '../sweeping/AccessUserFormModal';
import AdminModulesModal from '../sweeping/AdminModulesModal';
import AdminMachinesModal from '../sweeping/AdminMachinesModal';

const roleLabel = (role) => {
  if (role === 'superadmin') return 'Superadmin';
  if (role === 'admin') return 'Admin';
  return 'User';
};

const fmtWhen = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return '—';
  }
};

const CONFIG = {
  superadmin: {
    title: 'Superadmin',
    subtitle: 'Primary owner account (one per system)',
    listKey: ['accounts', 'superadmin'],
    fetchList: fetchSuperadminAccounts,
    setActive: (id, _role, isActive) => setSuperadminAccountActive(id, isActive),
    allowCreate: false,
    emptyHint: 'No superadmin row found.',
  },
  admin: {
    title: 'Admin',
    subtitle: 'Create and manage admin logins',
    listKey: ['accounts', 'admins'],
    fetchList: fetchAdminAccounts,
    create: createAdminAccount,
    setActive: (id, role, isActive) => setAdminAccountActive(id, role, isActive),
    setModules: (id, _role, modules) => setAdminAccountModules(id, modules),
    setMachines: (id, _role, machineIds, allowedCameras) =>
      setAdminAccountMachines(id, machineIds, allowedCameras),
    createRole: 'admin',
    createLabel: '+ Add admin',
    emptyHint: 'No admin accounts yet.',
  },
  user: {
    title: 'Users',
    subtitle: 'Create and manage operator / user logins',
    listKey: ['accounts', 'users'],
    fetchList: fetchUserAccounts,
    create: createUserAccount,
    setActive: (id, _role, isActive) => setUserAccountActive(id, isActive),
    setModules: (id, _role, modules) => setUserAccountModules(id, modules),
    setMachines: (id, _role, machineIds, allowedCameras) =>
      setUserAccountMachines(id, machineIds, allowedCameras),
    createRole: 'user',
    createLabel: '+ Add user',
    emptyHint: 'No user accounts yet.',
  },
};

export default function AccessAccountsPage({ kind, embedded = false }) {
  const cfg = CONFIG[kind];
  const { role: viewerRole } = useAuth();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [modulesAccount, setModulesAccount] = useState(null);
  const [modulesError, setModulesError] = useState('');
  const [machinesAccount, setMachinesAccount] = useState(null);
  const [machinesError, setMachinesError] = useState('');

  const listQuery = useQuery({
    queryKey: cfg.listKey,
    queryFn: cfg.fetchList,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => {
      if (!cfg.create) return Promise.reject(new Error('Create not allowed on this page'));
      return cfg.create(payload);
    },
    onSuccess: () => {
      setFormError('');
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: cfg.listKey });
    },
    onError: (e) => setFormError(e.message || 'Create failed'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, role, isActive }) => cfg.setActive(id, role, isActive),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cfg.listKey }),
  });

  const canAssignModules =
    kind !== 'superadmin' && (viewerRole === 'superadmin' || viewerRole === 'admin');

  const catalogQuery = useQuery({
    queryKey: ['accounts', 'modules-catalog', kind],
    queryFn: kind === 'user' ? fetchUserModulesCatalog : fetchAdminModulesCatalog,
    enabled: canAssignModules,
  });

  const machinesCatalogQuery = useQuery({
    queryKey: ['accounts', 'machines-catalog', kind],
    queryFn: kind === 'user' ? fetchUserMachinesCatalog : fetchAdminMachinesCatalog,
    enabled: canAssignModules,
  });

  const modulesMutation = useMutation({
    mutationFn: ({ id, role, modules }) => {
      if (!cfg.setModules) return Promise.reject(new Error('Modules cannot be changed here'));
      return cfg.setModules(id, role, modules);
    },
    onSuccess: () => {
      setModulesError('');
      setModulesAccount(null);
      queryClient.invalidateQueries({ queryKey: cfg.listKey });
    },
    onError: (e) => setModulesError(e.message || 'Save failed'),
  });

  const machinesMutation = useMutation({
    mutationFn: ({ id, role, machineIds, allowedCameras }) => {
      if (!cfg.setMachines) return Promise.reject(new Error('Machines cannot be changed here'));
      return cfg.setMachines(id, role, machineIds, allowedCameras);
    },
    onSuccess: () => {
      setMachinesError('');
      setMachinesAccount(null);
      queryClient.invalidateQueries({ queryKey: cfg.listKey });
    },
    onError: (e) => setMachinesError(e.message || 'Save failed'),
  });

  const rows = listQuery.data || [];
  const allowCreate = cfg.create && cfg.allowCreate !== false;
  const showRoleCol = false;
  const showModulesCol = canAssignModules;
  const showMachinesCol = canAssignModules && kind !== 'superadmin';
  const showCreatedByCol = kind !== 'superadmin';
  const showContactCols = kind === 'user' || kind === 'admin';

  const body = (
    <>
      <div className="hmi32-card">
        <div className="hmi32-card__head hmi32-card__head--split">
          <div className="hmi32-card__head-left">
            <h2>Accounts ({rows.length})</h2>
          </div>
          {allowCreate ? (
            <button
              type="button"
              className="hmi32-btn sweep-btn--violet"
              onClick={() => {
                setFormError('');
                setModalOpen(true);
              }}
            >
              {cfg.createLabel}
            </button>
          ) : null}
        </div>
        <div className="hmi32-table-scroll sweep-accounts-table-wrap">
          <table className="hmi32-table sweep-table sweep-accounts-table">
            <thead>
              <tr>
                <th>Username</th>
                {showContactCols ? <th>Phone</th> : null}
                {showContactCols ? <th>Email</th> : null}
                {showRoleCol ? <th>Role</th> : null}
                <th>Status</th>
                <th>Last login</th>
                <th>Created</th>
                {showCreatedByCol ? <th>Created by</th> : null}
                {showModulesCol ? <th>Modules</th> : null}
                {showMachinesCol ? <th>Machines</th> : null}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      4 +
                      (showContactCols ? 2 : 0) +
                      (showRoleCol ? 1 : 0) +
                      (showCreatedByCol ? 1 : 0) +
                      (showModulesCol ? 1 : 0) +
                      (showMachinesCol ? 1 : 0) +
                      1
                    }
                  >
                    {cfg.emptyHint}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const lockedSuper = kind === 'superadmin' && row.role === 'superadmin';
                  const canToggle =
                    kind !== 'superadmin' ||
                    rows.filter((r) => r.role === 'superadmin').length > 1;
                  return (
                    <tr key={`${row.role}-${row.id}`}>
                      <td>{row.username}</td>
                      {showContactCols ? <td>{row.phone || '—'}</td> : null}
                      {showContactCols ? <td>{row.email || '—'}</td> : null}
                      {showRoleCol ? (
                        <td>
                          <span className={`sweep-badge sweep-badge--role-${row.role}`}>
                            {roleLabel(row.role)}
                          </span>
                        </td>
                      ) : null}
                      <td>{row.isActive ? 'Active' : 'Disabled'}</td>
                      <td>{fmtWhen(row.lastLogin)}</td>
                      <td>{fmtWhen(row.created_at)}</td>
                      {showCreatedByCol ? <td>{row.createdBy || '—'}</td> : null}
                      {showModulesCol ? (
                        <td>
                          {lockedSuper ? (
                            <span className="sweep-access-users__locked">All</span>
                          ) : (
                            <span className="sweep-access-users__module-count">
                              {(row.allowedModules || []).length}
                            </span>
                          )}
                        </td>
                      ) : null}
                      {showMachinesCol ? (
                        <td>
                          <span className="sweep-access-users__module-count">
                            {(row.allowedMachineIds || []).length}
                          </span>
                        </td>
                      ) : null}
                      <td>
                        <div className="sweep-access-users__actions">
                          {canAssignModules && !lockedSuper ? (
                            <button
                              type="button"
                              className="hmi32-btn hmi32-btn--ghost sweep-btn--violet-text"
                              onClick={() => {
                                setModulesError('');
                                setModulesAccount(row);
                              }}
                            >
                              Modules
                            </button>
                          ) : null}
                          {showMachinesCol && !lockedSuper ? (
                            <button
                              type="button"
                              className="hmi32-btn hmi32-btn--ghost sweep-btn--violet-text"
                              onClick={() => {
                                setMachinesError('');
                                setMachinesAccount(row);
                              }}
                            >
                              Machines
                            </button>
                          ) : null}
                          {!lockedSuper && canToggle ? (
                            <button
                              type="button"
                              className="hmi32-btn hmi32-btn--ghost"
                              disabled={toggleMutation.isPending}
                              onClick={() =>
                                toggleMutation.mutate({
                                  id: row.id,
                                  role: row.role,
                                  isActive: !row.isActive,
                                })
                              }
                            >
                              {row.isActive ? 'Disable' : 'Enable'}
                            </button>
                          ) : (
                            <span className="sweep-access-users__locked">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AdminMachinesModal
        open={Boolean(machinesAccount)}
        account={machinesAccount}
        catalog={machinesCatalogQuery.data}
        onClose={() => {
          if (!machinesMutation.isPending) {
            setMachinesAccount(null);
            setMachinesError('');
          }
        }}
        onSave={(payload) => {
          setMachinesError('');
          machinesMutation.mutate(payload);
        }}
        saving={machinesMutation.isPending}
        error={machinesError}
      />

      <AdminModulesModal
        open={Boolean(modulesAccount)}
        account={modulesAccount}
        catalog={catalogQuery.data?.modules}
        onClose={() => {
          if (!modulesMutation.isPending) {
            setModulesAccount(null);
            setModulesError('');
          }
        }}
        onSave={(payload) => {
          setModulesError('');
          modulesMutation.mutate(payload);
        }}
        saving={modulesMutation.isPending}
        error={modulesError}
      />

      {allowCreate ? (
      <AccessUserFormModal
        open={modalOpen}
        onClose={() => {
          if (!createMutation.isPending) {
            setModalOpen(false);
            setFormError('');
          }
        }}
        onSave={(payload) => {
          setFormError('');
          createMutation.mutate(payload);
        }}
        saving={createMutation.isPending}
        error={formError}
        roleOptions={[{ value: cfg.createRole, label: roleLabel(cfg.createRole) }]}
        defaultRole={cfg.createRole}
        lockRole
        showModulePicker={canAssignModules}
        catalog={catalogQuery.data?.modules}
        moduleDefaults={catalogQuery.data?.defaults}
        machineCatalog={machinesCatalogQuery.data}
        showContactFields={kind === 'user' || kind === 'admin'}
      />
      ) : null}
    </>
  );

  if (embedded) {
    if (listQuery.isLoading) {
      return (
        <div className="hmi32-card hmi32-empty-box">
          <p>Loading…</p>
        </div>
      );
    }
    if (listQuery.error) {
      return <div className="hmi32-alert">{listQuery.error.message || 'Load failed'}</div>;
    }
    return body;
  }

  return (
    <PageLayout
      title={cfg.title}
      subtitle={cfg.subtitle}
      loading={listQuery.isLoading}
      error={listQuery.error}
      onRefresh={() => queryClient.invalidateQueries({ queryKey: cfg.listKey })}
    >
      {body}
    </PageLayout>
  );
}