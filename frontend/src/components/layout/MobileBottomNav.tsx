import { Link, useLocation } from "react-router-dom";

export interface MobileBottomNavProps {
  isAdmin: boolean;
}

const TAB_BASE_CLASS =
  "flex flex-col items-center gap-0.5 rounded-sm px-2 py-0.5 transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary";
const TAB_ACTIVE_CLASS = `${TAB_BASE_CLASS} text-light-primary`;
const TAB_INACTIVE_CLASS = `${TAB_BASE_CLASS} text-light-on-surface-variant hover:text-light-on-surface`;

export function MobileBottomNav({ isAdmin }: MobileBottomNavProps) {
  const { pathname } = useLocation();
  const isDiscover = pathname === "/";
  const isCategories = pathname.startsWith("/categories");
  const isTickets = pathname.startsWith("/bookings");
  const isAdminRoute = pathname.startsWith("/admin");

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 md:hidden"
    >
      <div className="flex items-center justify-around">
        <Link
          to="/"
          aria-current={isDiscover ? "page" : undefined}
          className={isDiscover ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS}
        >
          <span
            className="material-symbols-outlined text-title-lg"
            style={isDiscover ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            explore
          </span>
          <span className="font-label text-label-md">Discover</span>
        </Link>
        <Link
          to="/categories"
          aria-current={isCategories ? "page" : undefined}
          className={isCategories ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS}
        >
          <span
            className="material-symbols-outlined text-title-lg"
            style={isCategories ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            category
          </span>
          <span className="font-label text-label-md">Categories</span>
        </Link>
        <Link
          to="/bookings"
          aria-current={isTickets ? "page" : undefined}
          className={isTickets ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS}
        >
          <span
            className="material-symbols-outlined text-title-lg"
            style={isTickets ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            confirmation_number
          </span>
          <span className="font-label text-label-md">Tickets</span>
        </Link>
        {isAdmin && (
          <Link
            to="/admin"
            aria-current={isAdminRoute ? "page" : undefined}
            className={isAdminRoute ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS}
          >
            <span
              className="material-symbols-outlined text-title-lg"
              style={isAdminRoute ? { fontVariationSettings: "'FILL' 1" } : undefined}
              aria-hidden="true"
            >
              dashboard
            </span>
            <span className="font-label text-label-md">Admin</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
