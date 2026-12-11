import { Link } from "react-router-dom";

export interface AppFooterProps {
  isAdmin?: boolean;
}

const FOOTER_LINK_CLASS =
  "rounded-sm font-label text-label-md text-dark-secondary transition-colors duration-state-change hover:text-on-brand-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brand-ink";

export function AppFooter({ isAdmin = false }: AppFooterProps) {
  return (
    <footer className="border-t border-light-secondary bg-brand-ink pb-16 text-on-brand-ink md:pb-0">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-6 py-10 md:flex-row md:items-center">
        <div className="flex items-center gap-4">
          <img
            src="/images/ashvaleela-crest.jpg"
            alt="AshvaLeela"
            className="h-10 w-auto object-contain mix-blend-screen"
          />
          <p className="font-body text-body-sm text-dark-secondary">
            Commercial event ticketing, live seat maps, and instant digital passes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <Link to="/" className={FOOTER_LINK_CLASS}>
            Discover
          </Link>
          <Link to="/bookings" className={FOOTER_LINK_CLASS}>
            My Bookings
          </Link>
          {isAdmin && (
            <Link to="/admin" className={FOOTER_LINK_CLASS}>
              Organizer Admin
            </Link>
          )}
          <span className="font-mono text-mono-md tabular-nums text-dark-secondary">
            © 2026 AshvaLeela
          </span>
        </div>
      </div>
    </footer>
  );
}
