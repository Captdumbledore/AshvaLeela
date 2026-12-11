import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { SessionLoadingState } from "../auth/ProtectedRoute";

type AuthMode = "signin" | "register";

interface LocationState {
  from?: { pathname?: string; search?: string; hash?: string };
  sessionExpired?: boolean;
}

const INPUT_CLASS =
  "w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder-light-on-surface-variant focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary";

export function AuthPage() {
  const { user, isLoading, sessionExpired, login, register } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const initialMode: AuthMode = searchParams.get("mode") === "register" ? "register" : "signin";
  const [mode, setMode] = useState<AuthMode>(initialMode);

  const [signinEmail, setSigninEmail] = useState("");
  const [signinPassword, setSigninPassword] = useState("");
  const [showSigninPassword, setShowSigninPassword] = useState(false);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setMode(searchParams.get("mode") === "register" ? "register" : "signin");
  }, [searchParams]);

  const locationState = (location.state as LocationState | null) ?? null;
  const fromPath = locationState?.from?.pathname;
  const redirectTo =
    fromPath && fromPath !== "/login"
      ? `${fromPath}${locationState?.from?.search ?? ""}${locationState?.from?.hash ?? ""}`
      : "/";

  if (isLoading) {
    return <SessionLoadingState />;
  }

  if (user) {
    return <Navigate to={redirectTo} replace />;
  }

  const showExpiredBanner = Boolean(sessionExpired || locationState?.sessionExpired);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrorMessage(null);
    if (nextMode === "register") {
      setSearchParams({ mode: "register" }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  }

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await login({ email: signinEmail.trim(), password: signinPassword });
      navigate(redirectTo, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to sign in right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await register({
        full_name: fullName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        phone: phone.trim() || null,
      });
      navigate(redirectTo, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Unable to create account right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl py-4">
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-md lg:grid-cols-12">
        <aside className="flex flex-col justify-between gap-8 bg-brand-ink p-8 text-on-brand-ink lg:col-span-5">
          <div className="flex flex-col gap-6">
            <img
              src="/images/ashvaleela-crest.jpg"
              alt="AshvaLeela"
              className="h-14 w-auto self-start object-contain mix-blend-screen"
            />
            <h1 className="font-display text-display-md text-balance text-on-brand-ink">
              Your passes, seats, and saved shows in one place.
            </h1>
            <p className="font-body text-body-md text-pretty text-dark-secondary">
              Sign in to access instant QR tickets, manage reservations, or host events on
              AshvaLeela.
            </p>
          </div>

          <div className="flex flex-col gap-2 rounded-md border border-light-secondary bg-dark-surface-container p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono-md tabular-nums text-dark-primary">
                PASS #AL-4092
              </span>
              <span className="rounded-full bg-success px-2.5 py-0.5 font-label text-label-md text-on-success">
                Verified
              </span>
            </div>
            <p className="font-title text-title-md text-on-brand-ink">
              Symphony Under Amber Lights
            </p>
            <p className="font-body text-body-sm tabular-nums text-dark-secondary">
              Row B · Seats 14, 15 · Instant QR
            </p>
          </div>
        </aside>

        <section className="flex flex-col gap-6 p-8 lg:col-span-7">
          <div
            className="grid grid-cols-2 rounded-md border border-light-outline-variant bg-light-surface-container-low p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              id="tab-signin"
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              aria-controls="panel-signin"
              onClick={() => switchMode("signin")}
              className={`rounded-sm px-4 py-2.5 font-label text-label-lg transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                mode === "signin"
                  ? "bg-light-surface-container-lowest text-light-on-surface shadow-sm"
                  : "text-light-on-surface-variant hover:text-light-on-surface"
              }`}
            >
              Sign In
            </button>
            <button
              id="tab-register"
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              aria-controls="panel-register"
              onClick={() => switchMode("register")}
              className={`rounded-sm px-4 py-2.5 font-label text-label-lg transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                mode === "register"
                  ? "bg-light-surface-container-lowest text-light-on-surface shadow-sm"
                  : "text-light-on-surface-variant hover:text-light-on-surface"
              }`}
            >
              Create Account
            </button>
          </div>

          {showExpiredBanner && !errorMessage && (
            <div
              role="status"
              className="rounded-md border border-warning/40 bg-light-surface-container px-4 py-3 font-body text-body-md text-light-on-surface"
            >
              Your session has expired. Please sign in again.
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-light-error bg-light-error-container px-4 py-3 font-body text-body-md text-light-on-error-container"
            >
              {errorMessage}
            </div>
          )}

          {mode === "signin" ? (
            <form
              id="panel-signin"
              role="tabpanel"
              aria-labelledby="tab-signin"
              onSubmit={handleSignIn}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <label htmlFor="signin-email" className="font-label text-label-md text-light-on-surface">
                  Email address
                </label>
                <input
                  id="signin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={signinEmail}
                  onChange={(event) => setSigninEmail(event.target.value)}
                  placeholder="ananya.sharma@domain.com"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="signin-password"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Password
                </label>
                <div className="relative flex items-center">
                  <input
                    id="signin-password"
                    type={showSigninPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={signinPassword}
                    onChange={(event) => setSigninPassword(event.target.value)}
                    placeholder="Enter your password"
                    className={`${INPUT_CLASS} pr-11`}
                  />
                  <button
                    type="button"
                    aria-label={showSigninPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowSigninPassword((prev) => !prev)}
                    className="absolute right-2.5 rounded-sm p-1 text-light-on-surface-variant hover:text-light-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showSigninPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-component-id={submitting ? "button-primary-disabled" : "button-primary"}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change ease-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Signing in..." : "Sign In"}
              </button>
            </form>
          ) : (
            <form
              id="panel-register"
              role="tabpanel"
              aria-labelledby="tab-register"
              onSubmit={handleRegister}
              className="flex flex-col gap-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-name" className="font-label text-label-md text-light-on-surface">
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Rohan Kulkarni"
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-phone" className="font-label text-label-md text-light-on-surface">
                    Mobile number
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="+91 98201 44120"
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="reg-email" className="font-label text-label-md text-light-on-surface">
                  Email address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={regEmail}
                  onChange={(event) => setRegEmail(event.target.value)}
                  placeholder="rohan.kulkarni@domain.com"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="reg-password"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Create password
                </label>
                <div className="relative flex items-center">
                  <input
                    id="reg-password"
                    type={showRegPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(event) => setRegPassword(event.target.value)}
                    placeholder="Minimum 8 characters"
                    className={`${INPUT_CLASS} pr-11`}
                  />
                  <button
                    type="button"
                    aria-label={showRegPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    className="absolute right-2.5 rounded-sm p-1 text-light-on-surface-variant hover:text-light-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showRegPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-component-id={submitting ? "button-primary-disabled" : "button-primary"}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change ease-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Creating account..." : "Create Account"}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
