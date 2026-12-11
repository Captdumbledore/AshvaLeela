import { Link } from "react-router-dom";

export interface HeaderUser {
  full_name: string;
  role: string;
}

export interface AppHeaderProps {
  user: HeaderUser | null;
  selectedCity: string;
  onCityChange: (city: string) => void;
  onSignOut: () => void;
}

const CITIES = [
  { value: "all", label: "All Cities" },
  { value: "Mumbai", label: "Mumbai" },
  { value: "Bengaluru", label: "Bengaluru" },
  { value: "New Delhi", label: "New Delhi" },
  { value: "New York", label: "New York" },
];

export function AppHeader({
  user,
  selectedCity,
  onCityChange,
  onSignOut,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-light-secondary bg-brand-ink text-on-brand-ink">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-3 focus:outline-none">
            <img
              src="/images/ashvaleela-crest.jpg"
              alt="AshvaLeela"
              className="h-12 w-auto object-contain mix-blend-screen"
            />
            <span className="font-display text-xl tracking-tight text-on-brand-ink">
              AshvaLeela
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
            <Link
              to="/"
              className="text-sm font-medium text-on-brand-ink/90 transition-colors hover:text-on-brand-ink"
            >
              Discover
            </Link>
            <Link
              to="/bookings"
              className="text-sm font-medium text-on-brand-ink/90 transition-colors hover:text-on-brand-ink"
            >
              My Bookings
            </Link>
            {user?.role === "ADMIN" && (
              <Link
                to="/admin"
                className="text-sm font-medium text-on-brand-ink/90 transition-colors hover:text-on-brand-ink"
              >
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Select city"
            value={selectedCity}
            onChange={(event) => onCityChange(event.target.value)}
            className="rounded-full border border-light-secondary/40 bg-brand-ink px-3 py-1.5 text-xs font-medium text-on-brand-ink focus:border-on-brand-ink focus:outline-none"
          >
            {CITIES.map((city) => (
              <option key={city.value} value={city.value}>
                {city.label}
              </option>
            ))}
          </select>

          {user ? (
            <div className="flex items-center gap-3">
              <span className="hidden text-xs font-medium text-on-brand-ink/85 sm:inline">
                {user.full_name}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="rounded-full border border-light-secondary/40 px-4 py-1.5 text-xs font-medium text-on-brand-ink transition-colors hover:bg-white/10"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-full px-3.5 py-1.5 text-xs font-medium text-on-brand-ink/90 transition-colors hover:bg-white/10"
              >
                Sign In
              </Link>
              <Link
                to="/login?mode=register"
                className="rounded-full bg-light-primary px-4 py-1.5 text-xs font-medium text-on-brand-ink transition-opacity hover:opacity-90"
              >
                Create Account
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
