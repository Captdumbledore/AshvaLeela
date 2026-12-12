import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { Card } from "../components/ui/Card";
import { Typography } from "../components/ui/Typography";
import {
  formatAccountRole,
  formatMemberSince,
  getUserInitials,
} from "../utils/format";

export function ProfilePage() {
  const { user, logout, updateProfile } = useAuth();
  const navigate = useNavigate();

  const [isEditing, setIsEditing] = useState(false);
  const [fullNameInput, setFullNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccessBanner, setShowSuccessBanner] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isEditing) {
      nameInputRef.current?.focus();
    }
  }, [isEditing]);

  if (!user) {
    return null;
  }

  const initials = getUserInitials(user.full_name);
  const roleLabel = formatAccountRole(user.role);
  const memberSince = formatMemberSince(user.created_at);

  function handleEnterEdit() {
    if (!user) {
      return;
    }
    setShowSuccessBanner(false);
    setValidationError(null);
    setPhoneError(null);
    setServerError(null);
    setFullNameInput(user.full_name);
    setPhoneInput(user.phone ?? "");
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setIsEditing(false);
    setValidationError(null);
    setPhoneError(null);
    setServerError(null);
    if (user) {
      setFullNameInput(user.full_name);
      setPhoneInput(user.phone ?? "");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = fullNameInput.trim();
    const cleanedPhone = phoneInput.trim();
    if (cleaned.length < 2 || cleaned.length > 120) {
      setValidationError(
        cleaned.length > 120
          ? "Full name cannot exceed 120 characters."
          : "Full name is required and must be at least 2 characters.",
      );
      setServerError(null);
      nameInputRef.current?.focus();
      return;
    }

    if (cleanedPhone.length > 32) {
      setPhoneError("Mobile number cannot exceed 32 characters.");
      setServerError(null);
      phoneInputRef.current?.focus();
      return;
    }

    setValidationError(null);
    setPhoneError(null);
    setServerError(null);
    setIsSaving(true);
    try {
      await updateProfile({
        full_name: cleaned,
        phone: cleanedPhone || null,
      });
      setIsEditing(false);
      setShowSuccessBanner(true);
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
      } else {
        setServerError("Unable to update profile right now. Please try again.");
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleLogOut() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 sm:gap-8">
      {/* Profile Heading Card */}
      <section
        aria-label="Profile overview"
        className="flex flex-col justify-between gap-4 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-5 shadow-sm sm:flex-row sm:items-center sm:gap-6 sm:p-8"
      >
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <div
            aria-hidden="true"
            className={`flex shrink-0 items-center justify-center rounded-full border-2 border-gold bg-brand-ink font-display text-gold ${
              isEditing
                ? "h-14 w-14 text-display-md-mobile sm:h-20 sm:w-20 sm:text-display-md"
                : "h-16 w-16 text-display-md-mobile sm:h-20 sm:w-20 sm:text-display-md"
            }`}
          >
            {initials}
          </div>

          <div className="flex min-w-0 flex-col gap-1 sm:gap-2">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <Typography
                variant="display"
                as="h1"
                className="text-display-md-mobile text-light-on-surface sm:text-display-md"
              >
                {user.full_name}
              </Typography>
              <span className="rounded-full bg-gold px-2.5 py-0.5 font-label text-label-sm text-on-gold sm:px-3 sm:py-1 sm:text-label-md">
                {roleLabel}
              </span>
            </div>
            <p className="break-all font-body text-body-sm text-light-on-surface-variant sm:text-body-md">
              {user.email}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {isEditing ? (
            <span className="inline-flex items-center rounded-full border border-gold bg-light-surface-container-low px-3.5 py-1.5 font-label text-label-sm text-light-on-surface sm:text-label-md">
              Editing Profile
            </span>
          ) : (
            <button
              type="button"
              onClick={handleEnterEdit}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-5 py-3 font-label text-label-lg text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary sm:w-auto"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                edit
              </span>
              <span>Edit Profile</span>
            </button>
          )}
        </div>
      </section>

      {/* Save Feedback Banner */}
      {showSuccessBanner && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-md border border-success bg-light-surface-container-low px-4 py-3 sm:px-5 sm:py-3.5"
        >
          <span
            className="material-symbols-outlined shrink-0 text-title-md text-success sm:text-title-lg"
            aria-hidden="true"
          >
            check_circle
          </span>
          <p className="font-body text-body-sm text-light-on-surface sm:text-body-md">
            Your profile details have been updated.
          </p>
        </div>
      )}

      {/* Two-Column Information Grid */}
      <section className="grid grid-cols-1 items-start gap-5 sm:gap-8 lg:grid-cols-12">
        {/* Personal Information Card (7 cols) */}
        <Card
          className={`flex flex-col gap-5 p-5 shadow-sm sm:gap-6 sm:p-7 lg:col-span-7 ${
            isEditing
              ? "border-2 border-gold"
              : "border border-light-outline-variant"
          }`}
        >
          <div className="flex flex-col gap-1 border-b border-light-outline-variant pb-3 sm:pb-4">
            <h2 className="font-headline text-title-lg text-light-on-surface sm:text-headline-md">
              Personal Information
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant sm:text-body-md">
              {isEditing
                ? "Update your display name and mobile number for upcoming bookings and event passes."
                : "Identity details used on your AshvaLeela event passes."}
            </p>
          </div>

          {!isEditing ? (
            <dl className="flex flex-col gap-4 sm:gap-5">
              <div className="flex flex-col gap-0.5 sm:gap-1">
                <dt className="font-label text-label-sm text-light-on-surface-variant sm:text-label-md">
                  Full Name
                </dt>
                <dd className="font-body text-body-md text-light-on-surface sm:text-body-lg">
                  {user.full_name}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 border-t border-light-outline-variant pt-3 sm:gap-1 sm:pt-4">
                <dt className="font-label text-label-sm text-light-on-surface-variant sm:text-label-md">
                  Mobile Number
                </dt>
                <dd className="font-body text-body-md tabular-nums text-light-on-surface sm:text-body-lg">
                  {user.phone ?? (
                    <span className="text-light-on-surface-variant">Not provided</span>
                  )}
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 border-t border-light-outline-variant pt-3 sm:gap-1 sm:pt-4">
                <dt className="font-label text-label-sm text-light-on-surface-variant sm:text-label-md">
                  Email Address
                </dt>
                <dd className="flex flex-wrap items-center justify-between gap-2 font-body text-body-md text-light-on-surface sm:gap-4 sm:text-body-lg">
                  <span className="break-all">{user.email}</span>
                  <span className="shrink-0 rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 py-0.5 font-label text-label-sm text-light-on-surface-variant">
                    Read-only
                  </span>
                </dd>
              </div>

              <div className="flex flex-col gap-0.5 border-t border-light-outline-variant pt-3 sm:gap-1 sm:pt-4">
                <dt className="font-label text-label-sm text-light-on-surface-variant sm:text-label-md">
                  Account Role
                </dt>
                <dd className="font-body text-body-md text-light-on-surface sm:text-body-lg">
                  {roleLabel}
                </dd>
              </div>
            </dl>
          ) : (
            <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4 sm:gap-5">
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-md border border-light-error bg-light-error-container px-4 py-3 text-body-sm text-light-on-error-container"
                >
                  <span className="material-symbols-outlined shrink-0 text-title-md" aria-hidden="true">
                    error
                  </span>
                  <span>{serverError}</span>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="profile-full-name"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Full Name
                </label>
                <input
                  ref={nameInputRef}
                  id="profile-full-name"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  value={fullNameInput}
                  maxLength={120}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFullNameInput(next);
                    if (validationError && next.trim().length >= 2 && next.trim().length <= 120) {
                      setValidationError(null);
                    }
                  }}
                  aria-invalid={Boolean(validationError)}
                  aria-describedby={
                    validationError
                      ? "profile-full-name-hint profile-full-name-error"
                      : "profile-full-name-hint"
                  }
                  className={`w-full rounded-md border bg-light-surface-container-lowest px-3.5 py-2.5 text-body-md text-light-on-surface focus:outline-none focus:ring-1 ${
                    validationError
                      ? "border-light-error focus:border-light-error focus:ring-light-error"
                      : "border-light-outline focus:border-light-primary focus:ring-light-primary"
                  }`}
                />
                <p
                  id="profile-full-name-hint"
                  className="font-body text-body-sm text-light-on-surface-variant"
                >
                  Minimum 2 characters. Shown on your QR tickets.
                </p>
                {validationError && (
                  <p
                    id="profile-full-name-error"
                    className="flex items-center gap-1.5 font-body text-body-sm text-light-error"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      error
                    </span>
                    <span>{validationError}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="profile-phone"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Mobile Number
                </label>
                <input
                  ref={phoneInputRef}
                  id="profile-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phoneInput}
                  maxLength={32}
                  placeholder="+91 98201 44120"
                  onChange={(e) => {
                    const next = e.target.value;
                    setPhoneInput(next);
                    if (phoneError && next.trim().length <= 32) {
                      setPhoneError(null);
                    }
                  }}
                  aria-invalid={Boolean(phoneError)}
                  aria-describedby={
                    phoneError
                      ? "profile-phone-hint profile-phone-error"
                      : "profile-phone-hint"
                  }
                  className={`w-full rounded-md border bg-light-surface-container-lowest px-3.5 py-2.5 text-body-md tabular-nums text-light-on-surface focus:outline-none focus:ring-1 ${
                    phoneError
                      ? "border-light-error focus:border-light-error focus:ring-light-error"
                      : "border-light-outline focus:border-light-primary focus:ring-light-primary"
                  }`}
                />
                <p
                  id="profile-phone-hint"
                  className="font-body text-body-sm text-light-on-surface-variant"
                >
                  Optional contact number used for event updates. Leave blank to clear.
                </p>
                {phoneError && (
                  <p
                    id="profile-phone-error"
                    className="flex items-center gap-1.5 font-body text-body-sm text-light-error"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      error
                    </span>
                    <span>{phoneError}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="profile-readonly-email"
                  className="font-label text-label-md text-light-on-surface-variant"
                >
                  Email Address (Read-only)
                </label>
                <input
                  id="profile-readonly-email"
                  type="email"
                  value={user.email}
                  readOnly
                  aria-readonly="true"
                  className="w-full cursor-not-allowed rounded-md border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 text-body-md text-light-on-surface-variant"
                />
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Email address is locked to your AshvaLeela account.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="profile-readonly-role"
                  className="font-label text-label-md text-light-on-surface-variant"
                >
                  Account Role
                </label>
                <input
                  id="profile-readonly-role"
                  type="text"
                  value={roleLabel}
                  readOnly
                  aria-readonly="true"
                  className="w-full cursor-not-allowed rounded-md border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 text-body-md text-light-on-surface-variant"
                />
              </div>

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:pt-3">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleCancelEdit}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-5 py-3 font-label text-label-lg text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  <span>Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change ease-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  <span>{isSaving ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          )}
        </Card>

        {/* Account Information & Session Cards (5 cols) */}
        <div className="flex flex-col gap-5 sm:gap-6 lg:col-span-5">
          <Card className="flex flex-col gap-4 border border-light-outline-variant p-5 shadow-sm sm:gap-6 sm:p-7">
            <div className="flex flex-col gap-1 border-b border-light-outline-variant pb-3 sm:pb-4">
              <h2 className="font-headline text-title-lg text-light-on-surface sm:text-headline-md">
                Account Information
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant sm:text-body-md">
                Membership record verified by your AshvaLeela account.
              </p>
            </div>

            <dl className="flex flex-col gap-4 sm:gap-5">
              <div className="flex items-center justify-between gap-4">
                <dt className="font-label text-label-sm text-light-on-surface-variant sm:text-label-md">
                  Member Since
                </dt>
                <dd className="font-mono text-mono-md tabular-nums text-light-on-surface">
                  {memberSince}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="flex flex-col justify-between gap-3 border border-light-outline-variant p-5 shadow-sm sm:flex-row sm:items-center sm:gap-4 sm:p-6">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-title-md text-light-on-surface">
                Account Session
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Sign out of AshvaLeela on this browser.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogOut}
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-5 py-3 font-label text-label-lg text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary sm:w-auto"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                logout
              </span>
              <span>Log Out</span>
            </button>
          </Card>
        </div>
      </section>
    </div>
  );
}
