import AccountModuleRoute from './AccountModuleRoute';
import AccessAccountsPage from './AccessAccountsPage';
import { canManageAdmins } from '../../config/accountModules';

export default function AdminAccountsPage() {
  return (
    <AccountModuleRoute allow={canManageAdmins} title="Admin Accounts">
      <AccessAccountsPage kind="admin" />
    </AccountModuleRoute>
  );
}