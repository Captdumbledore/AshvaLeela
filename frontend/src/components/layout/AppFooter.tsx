import { Link } from "react-router-dom";

export interface AppFooterProps {
  isAdmin?: boolean;
}

export function AppFooter({ isAdmin = false }: AppFooterProps) {
  return (
    <footer className="border-t border-light-secondary bg-brand-ink text-on-brand-ink">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex items-center gap-4">
          <img
            src="/images/ashvaleela-crest.jpg"
            alt="AshvaLeela"
            className="h-12 w-auto object-contain mix-blend-screen"
          />
          <div>
            <p className="font-display text-lg text-on-brand-ink">AshvaLeela</p>
            <p className="text-xs text-on-brand-ink/70">
              Curated concerts, theatre, and live cultural performances across India.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-on-brand-ink/80">
          <Link to="/" className="transition-colors hover:text-on-brand-ink">
            Discover
          </Link>
          <Link to="/bookings" className="transition-colors hover:text-on-brand-ink">
            My Bookings
          </Link>
          {isAdmin && (
            <Link to="/admin" className="transition-colors hover:text-on-brand-ink">
              Organizer Admin
            </Link>
          )}
          <span className="text-on-brand-ink/60">© 2026 AshvaLeela</span>
        </div>
      </div>
    </footer>
  );
}
