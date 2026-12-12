import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError } from "../../api/client";
import { resolveEventImageSrc } from "../../utils/events";

const MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

interface EventImageUploadProps {
  value: string;
  onChange: (nextImageUrl: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}

function validateSelectedFile(file: File): string | null {
  const dotIndex = file.name.lastIndexOf(".");
  const ext = dotIndex >= 0 ? file.name.slice(dotIndex).toLowerCase() : "";
  const mime = file.type.toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext) || (mime !== "" && !ALLOWED_MIME_TYPES.has(mime))) {
    return "Unsupported image format. Please select a JPG, JPEG, PNG, or WebP file.";
  }

  if (file.size === 0) {
    return "Selected image file is empty.";
  }

  if (file.size > MAX_EVENT_IMAGE_BYTES) {
    return "Image exceeds the maximum size limit of 5 MB.";
  }

  return null;
}

export function EventImageUpload({
  value,
  onChange,
  onUploadingChange,
  disabled = false,
}: EventImageUploadProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSeqRef = useRef(0);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  useEffect(() => {
    if (!value && !uploading && localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
  }, [value, uploading, localPreviewUrl]);

  const savedPreviewUrl = resolveEventImageSrc(value);
  const activePreviewSrc = localPreviewUrl ?? savedPreviewUrl;
  const hasExistingImage = Boolean(activePreviewSrc);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset input value so picking the same filename again still fires onChange.
    event.target.value = "";
    if (!file) {
      return;
    }

    const validationError = validateSelectedFile(file);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    const seq = ++uploadSeqRef.current;
    const objectUrl = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return objectUrl;
    });

    setUploadError(null);
    setProgress(0);
    setUploading(true);
    onUploadingChange?.(true);

    try {
      const uploaded = await api.admin.uploadEventImage(file, (pct) => {
        if (uploadSeqRef.current === seq) {
          setProgress(pct);
        }
      });
      if (uploadSeqRef.current !== seq) {
        return;
      }
      onChange(uploaded.image_url);
      setLocalPreviewUrl(null);
    } catch (error) {
      if (uploadSeqRef.current !== seq) {
        return;
      }
      setLocalPreviewUrl(null);
      setUploadError(
        error instanceof ApiError
          ? error.message
          : "Unable to upload image. Please try again."
      );
    } finally {
      if (uploadSeqRef.current === seq) {
        setUploading(false);
        onUploadingChange?.(false);
      }
    }
  }

  function handleRemoveImage() {
    uploadSeqRef.current += 1;
    setUploadError(null);
    setProgress(0);
    setUploading(false);
    onUploadingChange?.(false);
    setLocalPreviewUrl(null);
    onChange("");
  }

  return (
    <div className="flex flex-col gap-3 sm:col-span-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-label text-label-md text-light-on-surface">
          Event Poster Image (JPG, JPEG, PNG, WebP · Max 5 MB)
        </label>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Uploaded posters are stored locally on the server and displayed on discovery and event
          detail pages.
        </p>
      </div>

      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        disabled={disabled || uploading}
        onChange={(e) => void handleFileChange(e)}
        className="sr-only"
      />

      <div className="flex flex-col gap-4 rounded-lg border border-light-outline-variant bg-light-surface-container-low p-4 sm:flex-row sm:items-center">
        {activePreviewSrc ? (
          <div className="relative h-36 w-full shrink-0 overflow-hidden rounded-md border border-light-outline-variant bg-light-surface-container-lowest sm:w-56">
            <img
              src={activePreviewSrc}
              alt="Event poster preview"
              className="h-full w-full object-cover"
            />
          </div>
        ) : (
          <div className="flex h-36 w-full shrink-0 flex-col items-center justify-center rounded-md border border-dashed border-light-outline bg-light-surface-container-lowest px-4 text-center sm:w-56">
            <span
              className="material-symbols-outlined text-headline-md text-light-on-surface-variant"
              aria-hidden="true"
            >
              image
            </span>
            <span className="mt-1 font-label text-label-sm text-light-on-surface-variant">
              No custom poster selected
            </span>
          </div>
        )}

        <div className="flex flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                upload
              </span>
              <span>{hasExistingImage ? "Replace Image" : "Upload Image"}</span>
            </button>

            {value && !uploading && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleRemoveImage}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
              >
                Remove Image
              </button>
            )}
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs tabular-nums text-light-on-surface-variant">
                <span>Uploading poster...</span>
                <span>{progress}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Image upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="h-2 w-full overflow-hidden rounded-full bg-light-surface-variant"
              >
                <div
                  className="h-full bg-light-primary transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="rounded-md border border-light-error bg-light-error-container px-3 py-2 font-body text-body-sm text-light-on-error-container"
            >
              {uploadError}
            </div>
          )}

          {!uploadError && value && !uploading && (
            <p className="font-mono text-xs text-light-on-surface-variant break-all">
              Stored poster: {value}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
