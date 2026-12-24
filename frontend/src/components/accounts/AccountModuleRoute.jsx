import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { APP_ROUTES } from '../../routes/paths';
import PageLayout from '../PageLayout';

export default function AccountModuleRoute({ allow, title, children }) {
  const { role, allowedModules } = useAuth();

  if (!allow(role, allowedModules)) {
    return (
      <PageLayout title={title} subtitle="Access restricted">
        <p className="hmi32-video-empty">You do not have permission to open this page.</p>
      </PageLayout>
    );
  }

  return children;
}

export function AccountModuleRedirect({ allow, to = APP_ROUTES.MONITOR }) {
  const { role, allowedModules } = useAuth();
  if (!allow(role, allowedModules)) {
    return <Navigate to={to} replace />;
  }
  return null;
}