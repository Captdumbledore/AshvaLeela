import { Link } from "react-router-dom";

export interface AppFooterProps {
  isAdmin?: boolean;
}

const FOOTER_LINK_CLASS =
  "rounded-sm font-label text-label-md text-dark-secondary transition-colors duration-state-change hover:text-on-brand-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";

export function AppFooter({ isAdmin = false }: AppFooterProps) {
  return (
    <footer className="border-t border-dark-surface-container-highest bg-brand-ink pb-16 text-on-brand-ink md:pb-0">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-8">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
          <img
            src="/images/ashvaleela-crest.jpg"
            alt="AshvaLeela"
            className="h-10 w-auto shrink-0 object-contain mix-blend-screen"
          />
          <span
            aria-hidden="true"
            className="hidden h-6 w-px bg-dark-surface-container-highest sm:block"
          />
          <p className="font-display text-lg italic tracking-wide text-on-brand-ink/90 sm:text-xl">
            Every event has a story. Be part of it.
          </p>
        </div>

        <div className="flex w-full flex-col gap-4 border-t border-dark-surface-container-highest pt-5 md:w-auto md:flex-row md:items-center md:gap-6 md:border-t-0 md:pt-0">
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <Link to="/" className={FOOTER_LINK_CLASS}>
              Discover
            </Link>
            <Link to="/categories" className={FOOTER_LINK_CLASS}>
              Categories
            </Link>
            <Link to="/bookings" className={FOOTER_LINK_CLASS}>
              My Bookings
            </Link>
            {isAdmin && (
              <Link to="/admin" className={FOOTER_LINK_CLASS}>
                Organizer Admin
              </Link>
            )}
          </nav>
          <span className="font-mono text-mono-md tabular-nums text-dark-secondary md:border-l md:border-dark-surface-container-highest md:pl-6">
            © 2026 AshvaLeela
          </span>
        </div>
      </div>
    </footer>
  );
}
