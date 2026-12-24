import { Navigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { APP_ROUTES } from '../../routes/paths';
import { canManageAdmins } from '../../config/accountModules';
import PageLayout from '../PageLayout';
import AccessAccountsPage from './AccessAccountsPage';

const TAB_SUPER = 'superadmin';
const TAB_ADMIN = 'admin';

export default function SuperadminAccountsPage() {
  const { role, allowedModules } = useAuth();
  const isSuperadmin = role === 'superadmin';
  const canAdmins = canManageAdmins(role, allowedModules);
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  if (!isSuperadmin && !canAdmins) {
    return <Navigate to={APP_ROUTES.MONITOR} replace />;
  }

  const tabParam = searchParams.get('tab');
  const showSuperTab = isSuperadmin;
  const showAdminTab = isSuperadmin || canAdmins;
  const showTabs = showSuperTab && showAdminTab;

  let activeTab = tabParam === TAB_SUPER && showSuperTab ? TAB_SUPER : TAB_ADMIN;
  if (activeTab === TAB_SUPER && !showSuperTab) activeTab = TAB_ADMIN;
  if (activeTab === TAB_ADMIN && !showAdminTab) activeTab = TAB_SUPER;

  const refresh = () => {
    if (activeTab === TAB_SUPER) {
      queryClient.invalidateQueries({ queryKey: ['accounts', 'superadmin'] });
    } else {
      queryClient.invalidateQueries({ queryKey: ['accounts', 'admins'] });
    }
  };

  const setTab = (tab) => {
    if (tab === TAB_ADMIN) {
      searchParams.delete('tab');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ tab: TAB_SUPER }, { replace: true });
    }
  };

  const subtitle =
    showTabs
      ? 'Owner account and admin logins'
      : activeTab === TAB_SUPER
        ? 'Primary owner account (one per system)'
        : 'Create and manage admin logins';

  return (
    <PageLayout title="Admin" subtitle={subtitle} onRefresh={refresh}>
      {showTabs ? (
        <div className="hmi32-tabs" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className={`hmi32-tab ${activeTab === TAB_ADMIN ? 'hmi32-tab--on' : ''}`}
            onClick={() => setTab(TAB_ADMIN)}
          >
            Admin
          </button>
          <button
            type="button"
            className={`hmi32-tab ${activeTab === TAB_SUPER ? 'hmi32-tab--on' : ''}`}
            onClick={() => setTab(TAB_SUPER)}
          >
            Superadmin
          </button>
        </div>
      ) : null}

      {activeTab === TAB_SUPER ? (
        <AccessAccountsPage kind="superadmin" embedded />
      ) : (
        <AccessAccountsPage kind="admin" embedded />
      )}
    </PageLayout>
  );
}