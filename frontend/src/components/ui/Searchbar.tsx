import type { FormEvent } from "react";

export interface SearchbarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (trimmedQuery: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  submitLabel?: string;
  inputId?: string;
  className?: string;
}

export function Searchbar({
  value,
  onChange,
  onSubmit,
  placeholder = "Search events, venues, or artists",
  ariaLabel = "Search events",
  submitLabel = "Submit search",
  inputId = "ashvaleela-search-input",
  className = "",
}: SearchbarProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(value.trim());
  }

  return (
    <form
      role="search"
      onSubmit={handleSubmit}
      data-component-id="searchbar"
      className={`flex items-center gap-2 rounded-full border border-light-secondary bg-white/80 px-4 py-2 shadow-sm transition-colors focus-within:border-brand-ink focus-within:ring-2 focus-within:ring-brand-ink/25 ${className}`.trim()}
    >
      <span
        className="material-symbols-outlined text-[20px] text-light-on-secondary-container"
        aria-hidden="true"
      >
        search
      </span>
      <input
        id={inputId}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full bg-transparent text-sm text-brand-ink placeholder:text-light-on-secondary-container/70 focus:outline-none"
      />
      <button
        type="submit"
        aria-label={submitLabel}
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand-ink px-3.5 py-1.5 text-xs font-medium text-on-brand-ink transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
      >
        Search
      </button>
    </form>
  );
}
