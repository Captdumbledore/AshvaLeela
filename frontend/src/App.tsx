import { useState } from "react";
import { BrowserRouter, Link, Route, Routes, useNavigate } from "react-router-dom";
import { AdminRoute } from "./auth/AdminRoute";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { ProtectedRoute } from "./auth/ProtectedRoute";
import { AppFooter } from "./components/layout/AppFooter";
import { AppHeader } from "./components/layout/AppHeader";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { Card } from "./components/ui/Card";
import { Typography } from "./components/ui/Typography";
import { AuthPage } from "./pages/AuthPage";
import { BookingDetailPage } from "./pages/BookingDetailPage";
import { BookingsPage } from "./pages/BookingsPage";
import { DiscoveryPage } from "./pages/DiscoveryPage";
import { EventDetailsPage } from "./pages/EventDetailsPage";

function AdminPortalPlaceholder() {
  return (
    <Card variant="elevated" className="mx-auto max-w-3xl space-y-3 border-light-outline-variant p-8">
      <Typography variant="label">Administrator Portal</Typography>
      <Typography variant="display" as="h1" className="text-3xl">
        Organizer Admin
      </Typography>
      <Typography variant="body" className="text-light-on-surface-variant">
        Admin-only route verified via backend user role. Event management and KPIs arrive in Phase
        5D.
      </Typography>
    </Card>
  );
}

export function AppRoutes() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [selectedCity, setSelectedCity] = useState("all");
  const isAdmin = user?.role === "ADMIN";

  function handleSignOut() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-light-background text-brand-ink">
      <AppHeader
        user={user}
        selectedCity={selectedCity}
        onCityChange={setSelectedCity}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<DiscoveryPage selectedCity={selectedCity} />} />
            <Route path="/events/:id" element={<EventDetailsPage />} />
            <Route path="/bookings" element={<BookingsPage />} />
            <Route path="/bookings/:id" element={<BookingDetailPage />} />
          </Route>
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminPortalPlaceholder />} />
          </Route>
          <Route
            path="*"
            element={
              <Card variant="elevated" className="mx-auto max-w-md space-y-4 p-8 text-center">
                <Typography variant="display" as="h1" className="text-3xl">
                  Page not found
                </Typography>
                <Link
                  to="/"
                  className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
                >
                  Go Home
                </Link>
              </Card>
            }
          />
        </Routes>
      </main>

      <AppFooter isAdmin={isAdmin} />
      <MobileBottomNav isAdmin={isAdmin} />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
