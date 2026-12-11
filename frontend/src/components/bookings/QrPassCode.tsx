import { useMemo } from "react";
import { buildQrSvgPath, encodeQrMatrix } from "../../utils/qrCode";

export interface QrPassCodeProps {
  token: string;
  gateInfo?: string | null;
}

export function QrPassCode({ token, gateInfo }: QrPassCodeProps) {
  const svgData = useMemo(() => {
    const cleaned = token.trim();
    if (!cleaned) {
      return null;
    }
    try {
      const { modules } = encodeQrMatrix(cleaned);
      return buildQrSvgPath(modules, 4);
    } catch {
      return null;
    }
  }, [token]);

  return (
    <div className="space-y-3">
      <div className="mx-auto inline-flex items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-sm">
        {svgData ? (
          <svg
            viewBox={`0 0 ${svgData.viewBoxSize} ${svgData.viewBoxSize}`}
            className="h-44 w-44 text-brand-ink"
            role="img"
            aria-label={`QR pass code for ${token}`}
            shapeRendering="crispEdges"
          >
            <rect width={svgData.viewBoxSize} height={svgData.viewBoxSize} fill="#FFFFFF" />
            <path d={svgData.pathData} fill="currentColor" />
          </svg>
        ) : (
          <div
            role="img"
            aria-label={`Pass code fallback for ${token}`}
            className="flex h-44 w-44 flex-col items-center justify-center gap-2 p-2 text-center"
          >
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Digital Pass Token
            </span>
            <span className="break-all font-mono text-xs text-light-on-surface">{token}</span>
          </div>
        )}
      </div>

      <p
        data-testid="qr-token-text"
        className="break-all font-mono text-mono-md tabular-nums text-light-on-surface"
      >
        {token}
      </p>
      <p className="font-body text-body-sm text-light-on-surface-variant">
        Present this code at {gateInfo ?? "venue entry"} for instant entry scanning.
      </p>
    </div>
  );
}
