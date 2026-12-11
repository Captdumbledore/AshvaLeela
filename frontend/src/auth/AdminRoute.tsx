import type { ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { Card } from "../components/ui/Card";
import { Typography } from "../components/ui/Typography";
import { useAuth } from "./AuthContext";
import { SessionLoadingState } from "./ProtectedRoute";

export function AdminRoute({ children }: { children?: ReactNode }) {
  const { user, isLoading, sessionExpired } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <SessionLoadingState />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location, sessionExpired }} replace />;
  }

  if (user.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-lg py-12">
        <Card variant="elevated" className="space-y-4 border-light-outline-variant p-8 text-center">
          <Typography variant="mono" className="text-light-error">
            403 · FORBIDDEN
          </Typography>
          <Typography variant="display" as="h1" className="text-3xl text-light-on-surface">
            Administrator access required
          </Typography>
          <Typography variant="body" className="text-light-on-surface-variant">
            This area is restricted to authorized AshvaLeela organizer accounts.
          </Typography>
          <div className="pt-2">
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
            >
              Back to Discover
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
