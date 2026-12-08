import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import PageLoader from './ui/PageLoader';

// Sends logged-out visitors to the login page and brings them back here afterwards.
const ProtectedRoute = ({ children, adminOnly = false }) => {
  const { isAuthenticated, user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (adminOnly && user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

export default ProtectedRoute;
