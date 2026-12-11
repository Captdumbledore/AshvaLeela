import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Typography } from "../components/ui/Typography";
import { useAuth } from "./AuthContext";

export function SessionLoadingState() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-md flex-col items-center justify-center gap-3 py-20 text-center"
    >
      <span
        className="h-7 w-7 animate-spin rounded-full border-2 border-light-outline-variant border-t-light-primary"
        aria-hidden="true"
      />
      <Typography variant="body" className="text-light-on-surface-variant">
        Verifying session...
      </Typography>
    </div>
  );
}

export function ProtectedRoute({ children }: { children?: ReactNode }) {
  const { user, isLoading, sessionExpired } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <SessionLoadingState />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location, sessionExpired }} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
