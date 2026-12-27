import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import { ContentProvider } from './context/ContentContext';
import { TripProvider } from './context/TripContext';
import { CatalogProvider } from './context/CatalogContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ProtectedRoute from './components/ProtectedRoute';
import ScrollManager from './components/ScrollManager';
import RevealOnScroll from './components/RevealOnScroll';
import ChatWidget from './components/ChatWidget';
import FindStayLauncher from './components/findStay/FindStayLauncher';
import ToastHost from './components/ui/ToastHost';
import ConfirmHost from './components/ui/ConfirmHost';
import PageLoader from './components/ui/PageLoader';
import HomePage from './pages/HomePage';

// Each page downloads only when it is opened, so visitors never load the admin panel.
const Packages = lazy(() => import('./pages/Packages'));
const PackageDetails = lazy(() => import('./pages/PackageDetails'));
const PackageBooking = lazy(() => import('./pages/PackageBooking'));
const CustomizePage = lazy(() => import('./pages/CustomizePage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const CategoryPage = lazy(() => import('./pages/CategoryPage'));
const StayDetails = lazy(() => import('./pages/StayDetails'));
const TransportDetails = lazy(() => import('./pages/TransportDetails'));
const ActivityDetails = lazy(() => import('./pages/ActivityDetails'));
const Destinations = lazy(() => import('./pages/Destinations'));
const DestinationDetails = lazy(() => import('./pages/DestinationDetails'));
const Experiences = lazy(() => import('./pages/Experiences'));
const StaysPage = lazy(() => import('./pages/StaysPage'));
const VehiclesPage = lazy(() => import('./pages/VehiclesPage'));
const FaqPage = lazy(() => import('./pages/FaqPage'));
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const PrivacyPolicy = lazy(() => import('./pages/legal/PrivacyPolicy'));
const TermsPage = lazy(() => import('./pages/legal/TermsPage'));
const CancellationPolicy = lazy(() => import('./pages/legal/CancellationPolicy'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const UserDashboard = lazy(() => import('./pages/UserDashboard'));
const BookingDetailsPage = lazy(() => import('./pages/BookingDetailsPage'));
const BookingSuccessPage = lazy(() => import('./pages/BookingSuccessPage'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const OwnerPortal = lazy(() => import('./pages/OwnerPortal'));
const OwnerReplyPage = lazy(() => import('./pages/OwnerReplyPage'));
const OwnerCalendarCheckPage = lazy(() => import('./pages/OwnerCalendarCheckPage'));
const ReviewPage = lazy(() => import('./pages/ReviewPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const IntroGuide = lazy(() => import('./components/IntroGuide'));

// Links from the old site keep working.
const PaymentRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`/package/${id}`} replace />;
};

// The welcome tour for first-time visitors to the home page. Its code (and the animation
// library it uses) only downloads when it is going to show.
const IntroGate = () => {
  const { pathname } = useLocation();
  const [seen] = useState(() => {
    try {
      return Boolean(localStorage.getItem('travollet_intro_seen'));
    } catch {
      return true;
    }
  });
  if (seen || pathname !== '/') return null;
  return (
    <Suspense fallback={null}>
      <IntroGuide />
    </Suspense>
  );
};

const Layout = ({ children }) => {
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
  return (
    <div className="flex flex-col min-h-screen">
      {!isAdminRoute && <Navbar />}
      <main className="flex-grow">{children}</main>
      {!isAdminRoute && <Footer />}
      <ChatWidget />
      {!isAdminRoute && <FindStayLauncher />}
      {!isAdminRoute && <IntroGate />}
      <RevealOnScroll />
    </div>
  );
};

const protect = (element, role) => <ProtectedRoute role={role}>{element}</ProtectedRoute>;

function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <ContentProvider>
          <CatalogProvider>
          <TripProvider>
            <BrowserRouter>
              <ScrollManager />
              <Layout>
                <Suspense fallback={<PageLoader />}>
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/packages" element={<Packages />} />
                    <Route path="/packages/:id" element={<PackageDetails />} />
                    <Route path="/packages/:id/book" element={<PackageBooking />} />
                    <Route path="/customize" element={<CustomizePage />} />
                    <Route path="/search" element={<SearchPage />} />
                    <Route path="/category/:category" element={<CategoryPage />} />
                    <Route path="/stays" element={<StaysPage />} />
                    <Route path="/stays/:id" element={<StayDetails />} />
                    <Route path="/vehicles" element={<VehiclesPage />} />
                    <Route path="/transport/:id" element={<TransportDetails />} />
                    <Route path="/activity/:id" element={<ActivityDetails />} />
                    <Route path="/destinations" element={<Destinations />} />
                    <Route path="/destinations/:id" element={<DestinationDetails />} />
                    <Route path="/experiences" element={<Experiences />} />
                    <Route path="/gallery" element={<GalleryPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/faq" element={<FaqPage />} />
                    <Route path="/privacy" element={<PrivacyPolicy />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/cancellation-policy" element={<CancellationPolicy />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
                    <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
                    <Route path="/payment/:id" element={<PaymentRedirect />} />
                    <Route path="/booking-success/:id" element={<BookingSuccessPage />} />
                    <Route path="/package/:id" element={protect(<BookingDetailsPage />)} />
                    <Route path="/dashboard" element={protect(<UserDashboard />)} />
                    <Route path="/profile" element={protect(<ProfilePage />)} />
                    <Route path="/admin/*" element={protect(<AdminDashboard />, 'admin')} />
                    <Route path="/owner" element={protect(<OwnerPortal />, 'owner')} />
                    <Route path="/owner/reply/:token" element={<OwnerReplyPage />} />
                    <Route path="/owner/check/:token" element={<OwnerCalendarCheckPage />} />
                    <Route path="/review/:token" element={<ReviewPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </Suspense>
              </Layout>
              <ToastHost />
              <ConfirmHost />
            </BrowserRouter>
          </TripProvider>
          </CatalogProvider>
        </ContentProvider>
      </SettingsProvider>
    </AuthProvider>
  );
}

export default App;
