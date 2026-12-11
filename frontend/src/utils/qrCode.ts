/**
 * Minimal ISO/IEC 18004 Byte-mode QR Code generator (ECC Level M, Versions 1–6).
 * Zero external dependencies; encodes up to 106 UTF-8 bytes into a scannable QR matrix.
 */

export interface QrMatrixResult {
  version: number;
  size: number;
  modules: boolean[][];
}

interface QrVersionSpec {
  version: number;
  totalData: number;
  ecPerBlock: number;
  blocks: number;
  dataPerBlock: number;
  alignmentCenters: number[];
  remainderBits: number;
}

const VERSION_SPECS_M: QrVersionSpec[] = [
  { version: 1, totalData: 16, ecPerBlock: 10, blocks: 1, dataPerBlock: 16, alignmentCenters: [], remainderBits: 0 },
  { version: 2, totalData: 28, ecPerBlock: 16, blocks: 1, dataPerBlock: 28, alignmentCenters: [6, 18], remainderBits: 7 },
  { version: 3, totalData: 44, ecPerBlock: 26, blocks: 1, dataPerBlock: 44, alignmentCenters: [6, 22], remainderBits: 7 },
  { version: 4, totalData: 64, ecPerBlock: 18, blocks: 2, dataPerBlock: 32, alignmentCenters: [6, 26], remainderBits: 7 },
  { version: 5, totalData: 86, ecPerBlock: 24, blocks: 2, dataPerBlock: 43, alignmentCenters: [6, 30], remainderBits: 7 },
  { version: 6, totalData: 108, ecPerBlock: 16, blocks: 4, dataPerBlock: 27, alignmentCenters: [6, 34], remainderBits: 7 },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) {
    return 0;
  }
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeReedSolomon(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = buildGeneratorPoly(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);

  for (let i = 0; i < data.length; i += 1) {
    const coef = work[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        work[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return work.slice(data.length);
}

function pushBits(bits: number[], value: number, bitCount: number): void {
  for (let i = bitCount - 1; i >= 0; i -= 1) {
    bits.push((value >> i) & 1);
  }
}

function selectSpec(byteLength: number): QrVersionSpec {
  for (const spec of VERSION_SPECS_M) {
    // 4-bit mode + 8-bit length + byteLength*8 <= totalData*8
    if (12 + byteLength * 8 <= spec.totalData * 8) {
      return spec;
    }
  }
  throw new Error("Input exceeds supported QR payload capacity (max 106 UTF-8 bytes).");
}

function buildFinalBitStream(bytes: Uint8Array, spec: QrVersionSpec): number[] {
  const rawBits: number[] = [];
  pushBits(rawBits, 0b0100, 4); // Byte mode indicator
  pushBits(rawBits, bytes.length, 8);
  for (const byte of bytes) {
    pushBits(rawBits, byte, 8);
  }

  const maxDataBits = spec.totalData * 8;
  const terminatorLen = Math.min(4, maxDataBits - rawBits.length);
  for (let i = 0; i < terminatorLen; i += 1) {
    rawBits.push(0);
  }
  while (rawBits.length % 8 !== 0) {
    rawBits.push(0);
  }

  const dataCodewords: number[] = [];
  for (let i = 0; i < rawBits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | rawBits[i + b];
    }
    dataCodewords.push(val);
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < spec.totalData) {
    dataCodewords.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const start = b * spec.dataPerBlock;
    const block = Uint8Array.from(dataCodewords.slice(start, start + spec.dataPerBlock));
    dataBlocks.push(block);
    ecBlocks.push(computeReedSolomon(block, spec.ecPerBlock));
  }

  const finalBits: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      pushBits(finalBits, dataBlocks[b][i], 8);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      pushBits(finalBits, ecBlocks[b][i], 8);
    }
  }
  for (let i = 0; i < spec.remainderBits; i += 1) {
    finalBits.push(0);
  }
  return finalBits;
}

function setModule(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number,
  dark: boolean
): void {
  modules[row][col] = dark;
  isFunction[row][col] = true;
}

function placeFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  startRow: number,
  startCol: number
): void {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = startRow + r;
      const cc = startCol + c;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) {
        continue;
      }
      const in7 = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const dark =
        in7 &&
        (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      setModule(modules, isFunction, rr, cc, dark);
    }
  }
}

function placeAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number
): void {
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      setModule(modules, isFunction, centerRow + r, centerCol + c, dark);
    }
  }
}

function drawFormatBits(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  maskIndex: number
): void {
  // ECC Level M = 0b00
  const data = maskIndex & 0x07;
  let bch = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((bch >> i) & 1) {
      bch ^= 0x537 << (i - 10);
    }
  }
  const formatWord = ((data << 10) | bch) ^ 0x5412;

  for (let i = 0; i <= 5; i += 1) {
    setModule(modules, isFunction, i, 8, Boolean((formatWord >> i) & 1));
  }
  setModule(modules, isFunction, 7, 8, Boolean((formatWord >> 6) & 1));
  setModule(modules, isFunction, 8, 8, Boolean((formatWord >> 7) & 1));
  setModule(modules, isFunction, 8, 7, Boolean((formatWord >> 8) & 1));
  for (let i = 9; i <= 14; i += 1) {
    setModule(modules, isFunction, 8, 14 - i, Boolean((formatWord >> i) & 1));
  }

  for (let i = 0; i <= 7; i += 1) {
    setModule(modules, isFunction, 8, size - 1 - i, Boolean((formatWord >> i) & 1));
  }
  for (let i = 8; i <= 14; i += 1) {
    setModule(modules, isFunction, size - 15 + i, 8, Boolean((formatWord >> i) & 1));
  }
}

function maskMatches(maskIndex: number, row: number, col: number): boolean {
  switch (maskIndex) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function computePenalty(modules: boolean[][], size: number): number {
  let penalty = 0;

  // Rule 1: 5+ consecutive same-color modules in row or column
  for (let r = 0; r < size; r += 1) {
    let runRow = 1;
    let runCol = 1;
    for (let i = 1; i < size; i += 1) {
      if (modules[r][i] === modules[r][i - 1]) {
        runRow += 1;
      } else {
        if (runRow >= 5) penalty += runRow - 2;
        runRow = 1;
      }
      if (modules[i][r] === modules[i - 1][r]) {
        runCol += 1;
      } else {
        if (runCol >= 5) penalty += runCol - 2;
        runCol = 1;
      }
    }
    if (runRow >= 5) penalty += runRow - 2;
    if (runCol >= 5) penalty += runCol - 2;
  }

  // Rule 2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const color = modules[r][c];
      if (
        modules[r][c + 1] === color &&
        modules[r + 1][c] === color &&
        modules[r + 1][c + 1] === color
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: finder-like 1:1:3:1:1 patterns
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c <= size - 11; c += 1) {
      const rowMatch =
        (modules[r][c] &&
          !modules[r][c + 1] &&
          modules[r][c + 2] &&
          modules[r][c + 3] &&
          modules[r][c + 4] &&
          !modules[r][c + 5] &&
          modules[r][c + 6] &&
          !modules[r][c + 7] &&
          !modules[r][c + 8] &&
          !modules[r][c + 9] &&
          !modules[r][c + 10]) ||
        (!modules[r][c] &&
          !modules[r][c + 1] &&
          !modules[r][c + 2] &&
          !modules[r][c + 3] &&
          modules[r][c + 4] &&
          !modules[r][c + 5] &&
          modules[r][c + 6] &&
          modules[r][c + 7] &&
          modules[r][c + 8] &&
          !modules[r][c + 9] &&
          modules[r][c + 10]);
      if (rowMatch) penalty += 40;
    }
  }

  // Rule 4: dark ratio deviation from 50%
  let darkCount = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) darkCount += 1;
    }
  }
  const percent = (darkCount * 100) / (size * size);
  const steps = Math.floor(Math.abs(percent - 50) / 5);
  penalty += steps * 10;

  return penalty;
}

export function encodeQrMatrix(text: string): QrMatrixResult {
  const bytes = new TextEncoder().encode(text);
  const spec = selectSpec(bytes.length);
  const size = 17 + 4 * spec.version;

  const baseModules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  placeFinderPattern(baseModules, isFunction, size, 0, 0);
  placeFinderPattern(baseModules, isFunction, size, 0, size - 7);
  placeFinderPattern(baseModules, isFunction, size, size - 7, 0);

  for (const r of spec.alignmentCenters) {
    for (const c of spec.alignmentCenters) {
      const overlapsTopLeft = r < 9 && c < 9;
      const overlapsTopRight = r < 9 && c >= size - 9;
      const overlapsBottomLeft = r >= size - 9 && c < 9;
      if (!overlapsTopLeft && !overlapsTopRight && !overlapsBottomLeft) {
        placeAlignmentPattern(baseModules, isFunction, r, c);
      }
    }
  }

  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    if (!isFunction[6][i]) {
      setModule(baseModules, isFunction, 6, i, dark);
    }
    if (!isFunction[i][6]) {
      setModule(baseModules, isFunction, i, 6, dark);
    }
  }

  // Dark module and format reservation
  setModule(baseModules, isFunction, 4 * spec.version + 9, 8, true);
  drawFormatBits(baseModules, isFunction, size, 0);

  // Place data bits in zigzag
  const bitStream = buildFinalBitStream(bytes, spec);
  let bitIdx = 0;
  let upward = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) {
      rightCol = 5;
    }
    for (let i = 0; i < size; i += 1) {
      const row = upward ? size - 1 - i : i;
      for (let dx = 0; dx < 2; dx += 1) {
        const col = rightCol - dx;
        if (!isFunction[row][col]) {
          baseModules[row][col] = bitIdx < bitStream.length ? bitStream[bitIdx] === 1 : false;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
  }

  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestMatrix = baseModules;

  for (let maskIdx = 0; maskIdx < 8; maskIdx += 1) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) => (!isFunction[r][c] && maskMatches(maskIdx, r, c) ? !val : val))
    );
    drawFormatBits(candidate, isFunction, size, maskIdx);
    const penalty = computePenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = maskIdx;
      bestMatrix = candidate;
    }
  }

  void bestMask;
  return {
    version: spec.version,
    size,
    modules: bestMatrix,
  };
}

export function buildQrSvgPath(modules: boolean[][], quietZone = 4): {
  viewBoxSize: number;
  pathData: string;
} {
  const size = modules.length;
  const parts: string[] = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) {
        parts.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return {
    viewBoxSize: size + quietZone * 2,
    pathData: parts.join(""),
  };
}
