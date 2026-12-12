import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { buildCityOptions, type CityOption } from "../../utils/events";
import { getUserInitials } from "../../utils/format";

export interface HeaderUser {
  full_name: string;
  role: string;
}

export interface AppHeaderProps {
  user: HeaderUser | null;
  selectedCity: string;
  onCityChange: (city: string) => void;
  onSignOut: () => void;
  cities?: CityOption[] | string[];
}

const NAV_BASE_CLASS =
  "rounded-sm py-2 font-label text-label-lg transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";
const NAV_ACTIVE_CLASS = `${NAV_BASE_CLASS} border-b-2 border-gold text-on-brand-ink`;
const NAV_INACTIVE_CLASS = `${NAV_BASE_CLASS} text-dark-secondary hover:text-on-brand-ink`;

export function AppHeader({
  user,
  selectedCity,
  onCityChange,
  onSignOut,
  cities,
}: AppHeaderProps) {
  const { pathname } = useLocation();
  const isCategories = pathname.startsWith("/categories");
  const isDiscover = pathname === "/";
  const isBookings = pathname.startsWith("/bookings");
  const isAdmin = pathname.startsWith("/admin");
  const isProfile = pathname.startsWith("/profile");
  const showCitySelector = isDiscover || isCategories;

  const cityOptions = useMemo<CityOption[]>(() => {
    if (!cities || cities.length === 0) {
      return buildCityOptions();
    }
    const cityNames = cities.map((item) => (typeof item === "string" ? item : item.value));
    return buildCityOptions(cityNames);
  }, [cities]);

  return (
    <header className="sticky top-0 z-40 border-b border-dark-surface-container-highest bg-brand-ink text-on-brand-ink">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 md:h-20 md:gap-6 md:px-6">
        <div className="flex items-center gap-8 md:gap-10">
          <Link
            to="/"
            className="flex items-center rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <img
              src="/images/ashvaleela-crest.jpg"
              alt="AshvaLeela"
              className="animate-horse-reveal h-10 w-auto object-contain mix-blend-screen md:h-12"
            />
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
            <Link
              to="/"
              aria-current={isDiscover ? "page" : undefined}
              className={isDiscover ? NAV_ACTIVE_CLASS : NAV_INACTIVE_CLASS}
            >
              Discover
            </Link>
            <Link
              to="/categories"
              aria-current={isCategories ? "page" : undefined}
              className={isCategories ? NAV_ACTIVE_CLASS : NAV_INACTIVE_CLASS}
            >
              Categories
            </Link>
            <Link
              to="/bookings"
              aria-current={isBookings ? "page" : undefined}
              className={isBookings ? NAV_ACTIVE_CLASS : NAV_INACTIVE_CLASS}
            >
              My Bookings
            </Link>
            {user?.role === "ADMIN" && (
              <Link
                to="/admin"
                aria-current={isAdmin ? "page" : undefined}
                className={isAdmin ? NAV_ACTIVE_CLASS : NAV_INACTIVE_CLASS}
              >
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex min-w-0 items-center gap-2 md:gap-4">
          {showCitySelector && (
            <div className="flex min-w-0 items-center gap-1 rounded-full border border-dark-surface-container-highest bg-dark-surface-container px-2.5 py-1.5 text-on-brand-ink md:gap-1.5 md:px-3 md:py-1.5">
              <span
                className="material-symbols-outlined shrink-0 text-body-md text-gold md:text-body-lg"
                aria-hidden="true"
              >
                location_on
              </span>
              <select
                aria-label="Select city"
                value={selectedCity}
                onChange={(event) => onCityChange(event.target.value)}
                className="max-w-[120px] cursor-pointer truncate rounded-sm border-0 bg-transparent py-0 pr-5 font-label text-label-md text-on-brand-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold sm:max-w-[180px] md:max-w-[215px] md:pr-6"
              >
                {cityOptions.map((city) => (
                  <option key={city.value} value={city.value} className="bg-brand-ink text-on-brand-ink">
                    {city.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {user ? (
            <div className="flex shrink-0 items-center gap-2 md:gap-3">
              <Link
                to="/profile"
                aria-current={isProfile ? "page" : undefined}
                aria-label={`Profile for ${user.full_name}`}
                className={`inline-flex items-center gap-2.5 rounded-full transition-colors duration-state-change hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold lg:rounded-md ${
                  showCitySelector
                    ? "lg:border-l lg:border-dark-surface-container-highest lg:pl-3"
                    : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold font-label text-label-md text-on-gold ${
                    isProfile ? "ring-2 ring-gold ring-offset-2 ring-offset-brand-ink" : ""
                  }`}
                >
                  {getUserInitials(user.full_name)}
                </span>
                <span className="hidden font-body text-body-md text-on-brand-ink lg:inline">
                  {user.full_name}
                </span>
              </Link>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-dark-surface-container-highest bg-dark-surface-container px-2.5 py-1.5 font-label text-label-sm text-dark-secondary transition-colors duration-state-change hover:border-gold hover:text-on-brand-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold md:rounded-md md:bg-transparent md:px-3.5 md:py-2 md:text-label-md"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <>
              <div className="hidden items-center gap-3 md:flex">
                <Link
                  to="/login"
                  className="rounded-md px-4 py-2.5 font-label text-label-lg text-on-brand-ink transition-colors duration-state-change hover:bg-dark-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brand-ink"
                >
                  Sign In
                </Link>
                <Link
                  to="/login?mode=register"
                  data-component-id="button-primary"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary transition-colors duration-state-change ease-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brand-ink"
                >
                  Create Account
                </Link>
              </div>
              <Link
                to="/login"
                aria-label="Account and Sign In"
                data-component-id="button-icon-header"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-dark-surface-container text-on-brand-ink transition-colors hover:bg-light-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brand-ink md:hidden"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  person
                </span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
