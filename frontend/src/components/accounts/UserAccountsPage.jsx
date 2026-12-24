import AccountModuleRoute from './AccountModuleRoute';
import AccessAccountsPage from './AccessAccountsPage';
import { canManageUsers } from '../../config/accountModules';

export default function UserAccountsPage() {
  return (
    <AccountModuleRoute allow={canManageUsers} title="User Accounts">
      <AccessAccountsPage kind="user" />
    </AccountModuleRoute>
  );
}