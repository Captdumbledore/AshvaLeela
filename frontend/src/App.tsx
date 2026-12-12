import { useCallback, useMemo, useState } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AdminRoute } from "./auth/AdminRoute";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { ProtectedRoute } from "./auth/ProtectedRoute";
import { AppFooter } from "./components/layout/AppFooter";
import { AppHeader } from "./components/layout/AppHeader";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { Card } from "./components/ui/Card";
import { Typography } from "./components/ui/Typography";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AdminEventFormPage } from "./pages/AdminEventFormPage";
import { AuthPage } from "./pages/AuthPage";
import { BookingDetailPage } from "./pages/BookingDetailPage";
import { BookingsPage } from "./pages/BookingsPage";
import { CategoriesPage } from "./pages/CategoriesPage";
import { DiscoveryPage } from "./pages/DiscoveryPage";
import { EventDetailsPage } from "./pages/EventDetailsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { buildCityOptions, mergeUniqueCityNames } from "./utils/events";

export function AppRoutes() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [selectedCity, setSelectedCity] = useState("all");
  const [discoveredCities, setDiscoveredCities] = useState<string[]>([]);
  const isAdmin = user?.role === "ADMIN";
  const isFullBleedDiscover = pathname === "/" && user !== null;

  const availableCities = useMemo(
    () => buildCityOptions(discoveredCities),
    [discoveredCities]
  );

  const handleCitiesDiscovered = useCallback((cities: string[]) => {
    setDiscoveredCities((prev) => mergeUniqueCityNames(prev, cities));
  }, []);

  function handleSignOut() {
    setDiscoveredCities([]);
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
        cities={availableCities}
      />

      <main
        className={
          isFullBleedDiscover
            ? "w-full flex-1"
            : "mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8"
        }
      >
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route element={<ProtectedRoute />}>
            <Route
              path="/"
              element={
                <DiscoveryPage
                  key={`${user?.id ?? "anon"}-discover`}
                  selectedCity={selectedCity}
                  onCitiesDiscovered={handleCitiesDiscovered}
                />
              }
            />
            <Route
              path="/categories"
              element={
                <CategoriesPage
                  key={`${user?.id ?? "anon"}-categories`}
                  selectedCity={selectedCity}
                  onCitiesDiscovered={handleCitiesDiscovered}
                />
              }
            />
            <Route
              path="/events/:id"
              element={<EventDetailsPage key={`${user?.id ?? "anon"}-event`} />}
            />
            <Route
              path="/bookings"
              element={<BookingsPage key={`${user?.id ?? "anon"}-bookings`} />}
            />
            <Route
              path="/bookings/:id"
              element={<BookingDetailPage key={`${user?.id ?? "anon"}-booking-detail`} />}
            />
            <Route
              path="/profile"
              element={<ProfilePage key={`${user?.id ?? "anon"}-profile`} />}
            />
          </Route>
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/events/new" element={<AdminEventFormPage />} />
            <Route path="/admin/events/:id/edit" element={<AdminEventFormPage />} />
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
