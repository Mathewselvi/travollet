import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import { homePath } from '../utils/authRedirect';
import PageLoader from './ui/PageLoader';

// Sends logged-out visitors to the login page and brings them back here afterwards. `role`
// ('admin' or 'owner') keeps a page to that kind of account; anyone else goes to their own home.
const ProtectedRoute = ({ children, role }) => {
  const { isAuthenticated, user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (role && user?.role !== role) {
    return <Navigate to={homePath(user)} replace />;
  }

  return children;
};

export default ProtectedRoute;
