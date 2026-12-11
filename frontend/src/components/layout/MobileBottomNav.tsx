import { Link } from "react-router-dom";

export interface MobileBottomNavProps {
  isAdmin: boolean;
}

export function MobileBottomNav({ isAdmin }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-light-secondary bg-brand-ink/95 text-on-brand-ink backdrop-blur md:hidden"
    >
      <div className="flex items-center justify-around px-2 py-2.5">
        <Link
          to="/"
          className="flex flex-col items-center gap-0.5 text-xs font-medium text-on-brand-ink/90 hover:text-on-brand-ink"
        >
          <span className="material-symbols-outlined text-[20px] leading-none" aria-hidden="true">
            explore
          </span>
          <span>Discover</span>
        </Link>
        <Link
          to="/bookings"
          className="flex flex-col items-center gap-0.5 text-xs font-medium text-on-brand-ink/90 hover:text-on-brand-ink"
        >
          <span className="material-symbols-outlined text-[20px] leading-none" aria-hidden="true">
            confirmation_number
          </span>
          <span>Tickets</span>
        </Link>
        {isAdmin && (
          <Link
            to="/admin"
            className="flex flex-col items-center gap-0.5 text-xs font-medium text-on-brand-ink/90 hover:text-on-brand-ink"
          >
            <span className="material-symbols-outlined text-[20px] leading-none" aria-hidden="true">
              admin_panel_settings
            </span>
            <span>Admin</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
