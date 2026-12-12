import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type {
  CreateTierRequest,
  EventCategory,
  EventDetailOut,
  EventSeatMapOut,
  SeatOut,
  SeatRowInput,
  UpdateEventRequest,
} from "../api/types";
import { DeleteEventModal } from "../components/admin/DeleteEventModal";
import { EventImageUpload } from "../components/admin/EventImageUpload";
import { PublishEventModal } from "../components/admin/PublishEventModal";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Typography } from "../components/ui/Typography";
import {
  CATEGORY_LIST,
  DEFAULT_CITIES,
  normalizeDoorsOpenTime,
  toDateTimeLocalInput,
  toIsoDateTime,
} from "../utils/events";
import { formatINR, rupeesToPaise } from "../utils/format";

type ManualEditStatus = "DRAFT" | "ON_SALE" | "CANCELLED";

interface TierDraft {
  key: string;
  name: string;
  description: string;
  priceInr: string;
  isAssignedSeating: boolean;
  totalCapacity: string;
  rowsInput: string;
}

const INPUT_CLASS =
  "w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder-light-on-surface-variant focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary";

function createDefaultTier(index: number): TierDraft {
  return {
    key: `tier-${index}-${Date.now()}`,
    name: index === 1 ? "General Admission" : "",
    description: "",
    priceInr: "1000",
    isAssignedSeating: false,
    totalCapacity: "50",
    rowsInput: "",
  };
}

function parseRowsInput(
  raw: string,
  expectedCapacity: number
): { rows: SeatRowInput[] | null; error?: string } {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { rows: null };
  }

  const segments = cleaned
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    return { rows: null };
  }

  const rows: SeatRowInput[] = [];
  const seenLabels = new Set<string>();
  let total = 0;

  for (const segment of segments) {
    const match = /^([A-Za-z0-9]+)\s*:\s*(\d+)$/.exec(segment);
    if (!match) {
      return {
        rows: null,
        error: `Invalid row definition "${segment}". Use format like "A:4, B:6".`,
      };
    }
    const rowLabel = match[1].toUpperCase();
    if (rowLabel.length > 16) {
      return {
        rows: null,
        error: `Row label "${rowLabel}" exceeds 16 characters.`,
      };
    }
    const seatCount = Number(match[2]);
    if (seatCount < 1 || seatCount > 200) {
      return {
        rows: null,
        error: `Row "${rowLabel}" seat count must be between 1 and 200.`,
      };
    }
    if (seenLabels.has(rowLabel)) {
      return {
        rows: null,
        error: `Duplicate row label "${rowLabel}" in the same tier.`,
      };
    }
    seenLabels.add(rowLabel);
    total += seatCount;
    rows.push({ row_label: rowLabel, seat_count: seatCount });
  }

  if (total !== expectedCapacity) {
    return {
      rows: null,
      error: `Sum of row seat counts (${total}) must equal tier capacity (${expectedCapacity}).`,
    };
  }

  return { rows };
}

export function AdminEventFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(isEditMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedEvent, setLoadedEvent] = useState<EventDetailOut | null>(null);
  const [seatMap, setSeatMap] = useState<EventSeatMapOut | null>(null);

  const [title, setTitle] = useState("");
  const [eventCode, setEventCode] = useState("");
  const [category, setCategory] = useState<EventCategory>("LIVE_MUSIC");
  const [manualStatus, setManualStatus] = useState<ManualEditStatus>("ON_SALE");
  const [venueName, setVenueName] = useState("");
  const [city, setCity] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [initialEventDateLocal, setInitialEventDateLocal] = useState("");
  const [doorsOpenTime, setDoorsOpenTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [gateInfo, setGateInfo] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);
  const [description, setDescription] = useState("");

  const [tiers, setTiers] = useState<TierDraft[]>([createDefaultTier(1)]);

  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tierActionNotice, setTierActionNotice] = useState<string | null>(null);
  const [addingTierId, setAddingTierId] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [pendingPublishPayload, setPendingPublishPayload] = useState<
    UpdateEventRequest | undefined
  >(undefined);

  const requestSeqRef = useRef(0);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const resetFormState = useCallback(() => {
    setLoading(false);
    setLoadError(null);
    setLoadedEvent(null);
    setSeatMap(null);
    setTitle("");
    setEventCode("");
    setCategory("LIVE_MUSIC");
    setManualStatus("ON_SALE");
    setVenueName("");
    setCity("");
    setEventDate("");
    setInitialEventDateLocal("");
    setDoorsOpenTime("");
    setDurationMinutes("");
    setGateInfo("");
    setImageUrl("");
    setIsFeatured(false);
    setDescription("");
    setTiers([createDefaultTier(1)]);
    setUploadingImage(false);
    setFormError(null);
    setTierActionNotice(null);
    setAddingTierId(null);
    setDeleteModalOpen(false);
    setPublishModalOpen(false);
    setPendingPublishPayload(undefined);
  }, []);

  const loadExistingEvent = useCallback(
    async (options: { background?: boolean } = {}) => {
      if (!id) {
        return;
      }
      const reqId = ++requestSeqRef.current;
      const isBackground = Boolean(options.background);
      if (!isBackground) {
        setLoading(true);
        setLoadError(null);
      }

      try {
        const [eventData, seatData] = await Promise.all([
          api.events.getById(id),
          api.events.getSeats(id),
        ]);
        if (requestSeqRef.current !== reqId) {
          return;
        }
        setLoadedEvent(eventData);
        setSeatMap(seatData);

        if (!isBackground) {
          setTitle(eventData.title);
          setEventCode(eventData.event_code);
          setCategory(eventData.category);
          setManualStatus(
            eventData.status === "DRAFT" || eventData.status === "CANCELLED"
              ? eventData.status
              : "ON_SALE"
          );
          setVenueName(eventData.venue_name);
          setCity(eventData.city);
          const localDate = toDateTimeLocalInput(eventData.event_date);
          setEventDate(localDate);
          setInitialEventDateLocal(localDate);
          setDoorsOpenTime(
            eventData.doors_open_time
              ? eventData.doors_open_time.endsWith(":00")
                ? eventData.doors_open_time.slice(0, 5)
                : eventData.doors_open_time
              : ""
          );
          setDurationMinutes(
            eventData.duration_minutes !== null ? String(eventData.duration_minutes) : ""
          );
          setGateInfo(eventData.gate_info ?? "");
          setImageUrl(eventData.image_url ?? "");
          setIsFeatured(eventData.is_featured);
          setDescription(eventData.description);
        }
      } catch (error) {
        if (requestSeqRef.current !== reqId) {
          return;
        }
        if (!isBackground) {
          setLoadError(error instanceof ApiError ? error.message : "Unable to load event.");
        } else {
          setFormError(error instanceof ApiError ? error.message : "Unable to refresh inventory.");
        }
      } finally {
        if (requestSeqRef.current === reqId && !isBackground) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    requestSeqRef.current += 1;
    if (isEditMode) {
      void loadExistingEvent();
    } else {
      resetFormState();
    }
  }, [isEditMode, loadExistingEvent, resetFormState]);

  useEffect(() => {
    if (formError) {
      errorBannerRef.current?.focus();
      errorBannerRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }
  }, [formError]);

  const totalDraftCapacity = useMemo(
    () =>
      tiers.reduce((sum, tier) => {
        const parsed = Number(tier.totalCapacity);
        return sum + (Number.isInteger(parsed) && parsed > 0 ? parsed : 0);
      }, 0),
    [tiers]
  );

  const seatsByTier = useMemo(() => {
    const grouped = new Map<string, SeatOut[]>();
    if (!seatMap) {
      return grouped;
    }
    for (const seat of seatMap.seats) {
      const list = grouped.get(seat.tier_id) ?? [];
      list.push(seat);
      grouped.set(seat.tier_id, list);
    }
    return grouped;
  }, [seatMap]);

  function updateTier(index: number, patch: Partial<TierDraft>) {
    setTiers((prev) => prev.map((tier, idx) => (idx === index ? { ...tier, ...patch } : tier)));
  }

  function validateCommonFields(requireFutureDate: boolean): {
    isoDate: string;
    doorsOpen: string | null;
    parsedDuration: number | null;
  } | null {
    if (title.trim().length < 5) {
      setFormError("Event title must be at least 5 characters long.");
      return null;
    }
    if (!venueName.trim() || !city.trim() || !description.trim()) {
      setFormError("Venue name, city, and description are required.");
      return null;
    }
    const isoDate = toIsoDateTime(eventDate);
    if (!isoDate || (requireFutureDate && new Date(isoDate).getTime() <= Date.now())) {
      setFormError("Event date must be a valid future date and time.");
      return null;
    }
    const doorsResult = normalizeDoorsOpenTime(doorsOpenTime);
    if (doorsResult.error) {
      setFormError(doorsResult.error);
      return null;
    }
    let parsedDuration: number | null = null;
    if (durationMinutes.trim() !== "") {
      const numeric = Number(durationMinutes);
      if (!Number.isInteger(numeric) || numeric <= 0) {
        setFormError("Duration must be a positive whole number of minutes.");
        return null;
      }
      parsedDuration = numeric;
    }
    return { isoDate, doorsOpen: doorsResult.value, parsedDuration };
  }

  async function handleCreateSubmit(targetStatus: "DRAFT" | "ON_SALE") {
    if (submitting) {
      return;
    }
    setFormError(null);

    const common = validateCommonFields(true);
    if (!common) {
      return;
    }

    if (tiers.length === 0) {
      setFormError("At least one ticket tier is required.");
      return;
    }

    const builtTiers: CreateTierRequest[] = [];
    for (let i = 0; i < tiers.length; i += 1) {
      const t = tiers[i];
      const tierLabel = `Tier ${i + 1}`;
      if (!t.name.trim()) {
        setFormError(`${tierLabel} name is required.`);
        return;
      }
      const pricePaise = rupeesToPaise(t.priceInr);
      if (pricePaise === null) {
        setFormError(`${tierLabel} price must be a valid INR amount (up to 2 decimal places).`);
        return;
      }
      const cap = Number(t.totalCapacity);
      if (!Number.isInteger(cap) || cap < 1 || cap > 100000) {
        setFormError(`${tierLabel} capacity must be an integer between 1 and 100,000.`);
        return;
      }
      let rows: SeatRowInput[] | null = null;
      if (t.isAssignedSeating && t.rowsInput.trim()) {
        const parsedRows = parseRowsInput(t.rowsInput, cap);
        if (parsedRows.error) {
          setFormError(`${tierLabel}: ${parsedRows.error}`);
          return;
        }
        rows = parsedRows.rows;
      }
      builtTiers.push({
        name: t.name.trim(),
        description: t.description.trim() || null,
        price_paise: pricePaise,
        is_assigned_seating: t.isAssignedSeating,
        total_capacity: cap,
        rows,
      });
    }

    setSubmitting(true);
    try {
      await api.admin.createEvent({
        event_code: eventCode.trim() ? eventCode.trim().toUpperCase() : null,
        title: title.trim(),
        description: description.trim(),
        category,
        status: targetStatus,
        venue_name: venueName.trim(),
        city: city.trim(),
        event_date: common.isoDate,
        doors_open_time: common.doorsOpen,
        duration_minutes: common.parsedDuration,
        gate_info: gateInfo.trim() || null,
        image_url: imageUrl.trim() || null,
        is_featured: isFeatured,
        tiers: builtTiers,
      });
      navigate("/admin");
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Unable to create event.");
    } finally {
      setSubmitting(false);
    }
  }

  function buildUpdatePayload(
    common: { isoDate: string; doorsOpen: string | null; parsedDuration: number | null },
    cleanedCode: string,
    dateChanged: boolean,
    targetStatus: ManualEditStatus
  ): UpdateEventRequest {
    return {
      event_code: cleanedCode,
      title: title.trim(),
      description: description.trim(),
      category,
      status: targetStatus,
      venue_name: venueName.trim(),
      city: city.trim(),
      ...(dateChanged ? { event_date: common.isoDate } : {}),
      doors_open_time: common.doorsOpen,
      duration_minutes: common.parsedDuration,
      gate_info: gateInfo.trim() || null,
      image_url: imageUrl.trim() || null,
      is_featured: isFeatured,
    };
  }

  async function handleUpdateSubmit() {
    if (!id || !loadedEvent || submitting) {
      return;
    }
    setFormError(null);

    const dateChanged = eventDate !== initialEventDateLocal;
    const isPublishingDraft = loadedEvent.status === "DRAFT" && manualStatus === "ON_SALE";
    const common = validateCommonFields(dateChanged || isPublishingDraft);
    if (!common) {
      return;
    }
    const cleanedCode = eventCode.trim().toUpperCase();
    if (!cleanedCode) {
      setFormError("Event code cannot be blank when updating an existing event.");
      return;
    }

    setSubmitting(true);
    try {
      await api.admin.updateEvent(
        id,
        buildUpdatePayload(common, cleanedCode, dateChanged, manualStatus)
      );
      navigate("/admin");
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Unable to update event.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleOpenPublishModalFromEdit() {
    if (!loadedEvent || submitting) {
      return;
    }
    setFormError(null);
    setTierActionNotice(null);

    const dateChanged = eventDate !== initialEventDateLocal;
    const common = validateCommonFields(true);
    if (!common) {
      return;
    }
    const cleanedCode = eventCode.trim().toUpperCase();
    if (!cleanedCode) {
      setFormError("Event code cannot be blank before publishing.");
      return;
    }
    if (loadedEvent.tiers.length === 0 || loadedEvent.total_capacity <= 0) {
      setFormError("Event must have at least one valid ticket tier before publishing.");
      return;
    }

    setPendingPublishPayload(buildUpdatePayload(common, cleanedCode, dateChanged, "ON_SALE"));
    setPublishModalOpen(true);
  }

  async function handleTierAddTenSeats(tierId: string, tierName: string) {
    if (!id || !loadedEvent || loadedEvent.status === "CANCELLED" || addingTierId) {
      return;
    }
    setAddingTierId(tierId);
    setFormError(null);
    setTierActionNotice(null);
    try {
      const updatedTier = await api.admin.addSeats(id, { tier_id: tierId, amount: 10 });
      setTierActionNotice(
        `Added +10 seats to ${tierName} (${updatedTier.available_seats}/${updatedTier.total_capacity} remaining).`
      );
      await loadExistingEvent({ background: true });
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Unable to add seats.");
    } finally {
      setAddingTierId(null);
    }
  }

  if (loading) {
    return (
      <div role="status" className="py-16 text-center">
        <Typography variant="body" className="text-light-on-surface-variant">
          Loading event configuration...
        </Typography>
      </div>
    );
  }

  if (isEditMode && loadError) {
    return (
      <Card variant="elevated" className="mx-auto max-w-lg space-y-4 border-light-outline-variant p-8 text-center">
        <Typography variant="display" as="h1" className="text-3xl">
          Unable to load event
        </Typography>
        <div role="alert" className="font-body text-body-md text-light-error">
          {loadError}
        </div>
        <Link
          to="/admin"
          className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
        >
          Back to Admin Dashboard
        </Link>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 rounded-sm font-label text-label-lg text-light-on-surface hover:text-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Admin Dashboard</span>
          </Link>
          <Typography variant="display" as="h1" className="text-display-md-mobile md:text-display-md">
            {isEditMode ? "Edit Event & Inventory" : "Create Event"}
          </Typography>
        </div>

        {isEditMode && loadedEvent && (
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={loadedEvent.status} />
            <span className="font-mono text-mono-md text-light-on-surface-variant">
              {loadedEvent.event_code}
            </span>
          </div>
        )}
      </div>

      {formError && (
        <div
          ref={errorBannerRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-light-error bg-light-error-container px-4 py-3 font-body text-body-md text-light-on-error-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error"
        >
          {formError}
        </div>
      )}

      {tierActionNotice && (
        <div
          role="status"
          className="rounded-md border border-success/40 bg-success/10 px-4 py-3 font-body text-body-md text-light-on-surface"
        >
          {tierActionNotice}
        </div>
      )}

      {isEditMode && loadedEvent && loadedEvent.status === "DRAFT" && (
        <div className="flex flex-col justify-between gap-3 rounded-md border border-light-outline-variant bg-light-surface-container-low px-4 py-3 sm:flex-row sm:items-center">
          <p className="font-body text-body-sm text-light-on-surface-variant">
            This event is currently saved as a <strong className="text-light-on-surface">Draft</strong>{" "}
            and is hidden from customers until published.
          </p>
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (isEditMode) {
            void handleUpdateSubmit();
          } else {
            void handleCreateSubmit("ON_SALE");
          }
        }}
        className="space-y-8 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-sm sm:p-8"
      >
        <section className="space-y-5">
          <h2 className="border-b border-light-outline-variant pb-3 font-headline text-headline-md text-light-on-surface">
            1. Event Details
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="admin-ev-title" className="font-label text-label-md text-light-on-surface">
                Event Title *
              </label>
              <input
                id="admin-ev-title"
                type="text"
                required
                minLength={5}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Symphony Under Amber Lights"
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-code" className="font-label text-label-md text-light-on-surface">
                Event Code {isEditMode ? "*" : "(optional, auto-generated if empty)"}
              </label>
              <input
                id="admin-ev-code"
                type="text"
                maxLength={64}
                required={isEditMode}
                value={eventCode}
                onChange={(e) => setEventCode(e.target.value)}
                placeholder="AL-2027-0001"
                className={`${INPUT_CLASS} font-mono uppercase`}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-category" className="font-label text-label-md text-light-on-surface">
                Category *
              </label>
              <select
                id="admin-ev-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
                className={INPUT_CLASS}
              >
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-venue" className="font-label text-label-md text-light-on-surface">
                Venue Name *
              </label>
              <input
                id="admin-ev-venue"
                type="text"
                required
                maxLength={200}
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                placeholder="NCPA Grand Theatre"
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-city" className="font-label text-label-md text-light-on-surface">
                City *
              </label>
              <input
                id="admin-ev-city"
                type="text"
                list="ashvaleela-city-options"
                required
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mumbai"
                className={INPUT_CLASS}
              />
              <datalist id="ashvaleela-city-options">
                {DEFAULT_CITIES.map((cityName) => (
                  <option key={cityName} value={cityName} />
                ))}
              </datalist>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-date" className="font-label text-label-md text-light-on-surface">
                Event Date & Time *
              </label>
              <input
                id="admin-ev-date"
                type="datetime-local"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-doors" className="font-label text-label-md text-light-on-surface">
                Doors Open Time
              </label>
              <input
                id="admin-ev-doors"
                type="time"
                step={1}
                value={doorsOpenTime}
                onChange={(e) => setDoorsOpenTime(e.target.value)}
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-duration" className="font-label text-label-md text-light-on-surface">
                Duration (minutes)
              </label>
              <input
                id="admin-ev-duration"
                type="number"
                min={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="120"
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-ev-gate" className="font-label text-label-md text-light-on-surface">
                Gate Info
              </label>
              <input
                id="admin-ev-gate"
                type="text"
                maxLength={120}
                value={gateInfo}
                onChange={(e) => setGateInfo(e.target.value)}
                placeholder="Gate B"
                className={INPUT_CLASS}
              />
            </div>

            {isEditMode && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="admin-ev-status"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Manual Status (SELLING_FAST / SOLD_OUT are inventory-derived)
                </label>
                <select
                  id="admin-ev-status"
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as ManualEditStatus)}
                  className={INPUT_CLASS}
                >
                  <option value="DRAFT">Draft</option>
                  <option value="ON_SALE">On Sale (inventory sync active)</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
            )}

            <EventImageUpload
              value={imageUrl}
              onChange={setImageUrl}
              onUploadingChange={setUploadingImage}
              disabled={submitting}
            />

            <div className="flex items-center gap-2 sm:col-span-2">
              <input
                id="admin-ev-featured"
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="h-4 w-4 rounded border-light-outline-variant text-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
              />
              <label htmlFor="admin-ev-featured" className="font-label text-label-md text-light-on-surface">
                Feature this event in discovery
              </label>
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="admin-ev-desc" className="font-label text-label-md text-light-on-surface">
                Description *
              </label>
              <textarea
                id="admin-ev-desc"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the performance, speakers, or event highlights..."
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </section>

        {!isEditMode && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-3">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                2. Ticket Tiers & Seat Allocation
              </h2>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface-variant">
                Total: {totalDraftCapacity} seats
              </span>
            </div>

            <div className="space-y-4">
              {tiers.map((tier, index) => {
                const n = index + 1;
                return (
                  <div
                    key={tier.key}
                    className="space-y-4 rounded-md border border-light-outline-variant bg-light-surface-container-low p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md text-light-on-surface">
                        Ticket Tier {n}
                      </span>
                      {tiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setTiers((prev) => prev.filter((_, i) => i !== index))}
                          className="rounded-sm font-label text-xs text-light-error hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error"
                        >
                          Remove Tier {n}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="flex flex-col gap-1 sm:col-span-5">
                        <label
                          htmlFor={`tier-name-${index}`}
                          className="font-label text-label-md text-light-on-surface-variant"
                        >
                          Tier {n} Name *
                        </label>
                        <input
                          id={`tier-name-${index}`}
                          type="text"
                          required
                          maxLength={120}
                          value={tier.name}
                          onChange={(e) => updateTier(index, { name: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="flex flex-col gap-1 sm:col-span-3">
                        <label
                          htmlFor={`tier-price-${index}`}
                          className="font-label text-label-md text-light-on-surface-variant"
                        >
                          Tier {n} Price (INR) *
                        </label>
                        <input
                          id={`tier-price-${index}`}
                          type="text"
                          inputMode="decimal"
                          required
                          value={tier.priceInr}
                          onChange={(e) => updateTier(index, { priceInr: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                      </div>

                      <div className="flex flex-col gap-1 sm:col-span-4">
                        <label
                          htmlFor={`tier-cap-${index}`}
                          className="font-label text-label-md text-light-on-surface-variant"
                        >
                          Tier {n} Capacity *
                        </label>
                        <input
                          id={`tier-cap-${index}`}
                          type="number"
                          min={1}
                          max={100000}
                          required
                          value={tier.totalCapacity}
                          onChange={(e) => updateTier(index, { totalCapacity: e.target.value })}
                          className={`${INPUT_CLASS} font-mono tabular-nums`}
                        />
                      </div>

                      <div className="flex flex-col gap-1 sm:col-span-6">
                        <label
                          htmlFor={`tier-desc-${index}`}
                          className="font-label text-label-md text-light-on-surface-variant"
                        >
                          Tier {n} Description
                        </label>
                        <input
                          id={`tier-desc-${index}`}
                          type="text"
                          maxLength={500}
                          value={tier.description}
                          onChange={(e) => updateTier(index, { description: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="flex items-center gap-2 pt-5 sm:col-span-6">
                        <input
                          id={`tier-assigned-${index}`}
                          type="checkbox"
                          checked={tier.isAssignedSeating}
                          onChange={(e) =>
                            updateTier(index, { isAssignedSeating: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-light-outline-variant text-light-primary"
                        />
                        <label
                          htmlFor={`tier-assigned-${index}`}
                          className="font-label text-label-md text-light-on-surface"
                        >
                          Tier {n} Assigned Seating (generates individual seat records)
                        </label>
                      </div>

                      {tier.isAssignedSeating && (
                        <div className="flex flex-col gap-1 sm:col-span-12">
                          <label
                            htmlFor={`tier-rows-${index}`}
                            className="font-label text-label-md text-light-on-surface-variant"
                          >
                            Tier {n} Custom Rows (optional, e.g. A:4, B:6 — leave blank to
                            auto-generate)
                          </label>
                          <input
                            id={`tier-rows-${index}`}
                            type="text"
                            value={tier.rowsInput}
                            onChange={(e) => updateTier(index, { rowsInput: e.target.value })}
                            placeholder="A:4, B:6"
                            className={`${INPUT_CLASS} font-mono`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setTiers((prev) => [...prev, createDefaultTier(prev.length + 1)])}
                className="inline-flex items-center gap-1.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add
                </span>
                <span>Add Ticket Tier</span>
              </button>
            </div>
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-light-outline-variant pt-5">
          {isEditMode ? (
            <>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                className="rounded-md border border-light-error px-4 py-2.5 font-label text-label-md text-light-error transition-colors hover:bg-light-error-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error"
              >
                Delete Event
              </button>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting || uploadingImage}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-5 py-3 font-label text-label-lg text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                >
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
                {loadedEvent?.status === "DRAFT" && (
                  <button
                    type="button"
                    disabled={submitting || uploadingImage}
                    onClick={handleOpenPublishModalFromEdit}
                    className="rounded-md bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                  >
                    Publish Event
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={submitting || uploadingImage}
                onClick={() => void handleCreateSubmit("DRAFT")}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-5 py-3 font-label text-label-lg text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
              >
                Save as Draft
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingImage}
                className="rounded-md bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
              >
                {submitting ? "Publishing..." : "Publish Event"}
              </button>
            </>
          )}
        </footer>
      </form>

      {isEditMode && loadedEvent && (
        <section className="space-y-4">
          <Typography variant="display" as="h2" className="text-3xl">
            Ticket Tiers & Seat Records
          </Typography>

          {loadedEvent.tiers.map((tier) => {
            const tierSeats = seatsByTier.get(tier.id) ?? [];
            return (
              <Card
                key={tier.id}
                variant="elevated"
                className="space-y-4 border-light-outline-variant p-6"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-title text-title-lg text-light-on-surface">{tier.name}</h3>
                      <span className="rounded-full bg-light-surface-container px-2.5 py-0.5 font-label text-label-sm text-light-on-surface-variant">
                        {tier.is_assigned_seating ? "Assigned Seating" : "General Admission"}
                      </span>
                    </div>
                    <p className="font-mono text-mono-md tabular-nums text-light-on-surface-variant">
                      {formatINR(tier.price_paise)} · {tier.available_seats} / {tier.total_capacity}{" "}
                      available
                    </p>
                  </div>

                  {!tier.is_assigned_seating ? (
                    <button
                      type="button"
                      aria-label={`+10 Seats for ${tier.name}`}
                      disabled={loadedEvent.status === "CANCELLED" || addingTierId === tier.id}
                      onClick={() => void handleTierAddTenSeats(tier.id, tier.name)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                    >
                      {addingTierId === tier.id ? "Adding..." : "+10 Seats"}
                    </button>
                  ) : (
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Assigned seat records (GA-only +10 Seats disabled)
                    </span>
                  )}
                </div>

                {tier.is_assigned_seating && (
                  <div className="space-y-3 border-t border-light-outline-variant pt-4">
                    {tierSeats.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        No seat records found for this tier.
                      </p>
                    ) : (
                      Array.from(
                        tierSeats.reduce((map, seat) => {
                          const existing = map.get(seat.row_label) ?? [];
                          existing.push(seat);
                          map.set(seat.row_label, existing);
                          return map;
                        }, new Map<string, SeatOut[]>())
                      ).map(([rowLabel, rowSeats]) => (
                        <div key={rowLabel} className="flex flex-wrap items-center gap-2">
                          <span className="w-16 font-mono text-mono-md text-light-on-surface-variant">
                            Row {rowLabel}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {rowSeats.map((seat) => (
                              <span
                                key={seat.id}
                                className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums ${
                                  seat.status === "AVAILABLE"
                                    ? "border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface"
                                    : "border-light-outline-variant/50 bg-light-surface-container text-light-on-surface-variant"
                                }`}
                              >
                                Seat {seat.seat_code} · {seat.status}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </section>
      )}

      {isEditMode && loadedEvent && (
        <>
          <PublishEventModal
            event={publishModalOpen ? loadedEvent : null}
            pendingPayload={pendingPublishPayload}
            onClose={() => setPublishModalOpen(false)}
            onPublished={(publishedEvent) => {
              setLoadedEvent(publishedEvent);
              setManualStatus(
                publishedEvent.status === "CANCELLED" ? "CANCELLED" : "ON_SALE"
              );
              setInitialEventDateLocal(toDateTimeLocalInput(publishedEvent.event_date));
              setTierActionNotice(
                `Published "${publishedEvent.title}" (${publishedEvent.event_code}) — status is now ${publishedEvent.status} and visible to customers.`
              );
            }}
          />
          <DeleteEventModal
            event={deleteModalOpen ? loadedEvent : null}
            onClose={() => setDeleteModalOpen(false)}
            onDeleted={() => navigate("/admin")}
          />
        </>
      )}
    </div>
  );
}
