import { describe, expect, it } from "vitest";
import { encodeQrMatrix } from "../utils/qrCode";

function hasFinderPattern(matrix: boolean[][], startRow: number, startCol: number): boolean {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const expected = isBorder || isCenter;
      if (matrix[startRow + r][startCol + c] !== expected) {
        return false;
      }
    }
  }
  return true;
}

describe("ISO 18004 QR generator", () => {
  it("encodes backend-style 24-character qr_token into a valid Version 2 (25x25) QR matrix", () => {
    const token = "AL-1234ABCD-001122334455";
    const result = encodeQrMatrix(token);

    expect(result.version).toBe(2);
    expect(result.size).toBe(25);
    expect(result.modules).toHaveLength(25);

    // Three 7x7 finder patterns at top-left, top-right, bottom-left
    expect(hasFinderPattern(result.modules, 0, 0)).toBe(true);
    expect(hasFinderPattern(result.modules, 0, 18)).toBe(true);
    expect(hasFinderPattern(result.modules, 18, 0)).toBe(true);

    // Dark module fixed at (4 * version + 9, 8)
    expect(result.modules[4 * result.version + 9][8]).toBe(true);
  });

  it("scales QR version cleanly for short and longer tokens and produces distinct data patterns", () => {
    const shortQr = encodeQrMatrix("AL-1");
    const longQr = encodeQrMatrix("AL-LONG-EVENT-TOKEN-0001-99887766554433221100AABBCCDD");
    const otherShortQr = encodeQrMatrix("AL-2");

    expect(shortQr.version).toBe(1);
    expect(shortQr.size).toBe(21);
    expect(longQr.version).toBeGreaterThanOrEqual(4);
    expect(longQr.size).toBe(17 + 4 * longQr.version);

    expect(JSON.stringify(shortQr.modules)).not.toBe(JSON.stringify(otherShortQr.modules));
  });
});
