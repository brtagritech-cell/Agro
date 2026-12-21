/**
 * OCR & Image Processing Service for Weighing Scales & APMC Mandi Slips
 * Extracts weights from digital scale screens or printed weighing receipts (slips).
 * Supports single bag digital scales as well as 30+ bag multi-column dot-matrix / thermal print receipts.
 */

export const MIN_BAG_WEIGHT_KG = 15;
export const MAX_BAG_WEIGHT_KG = 70;

const TESSERACT_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

export interface OcrExtractionResult {
  primaryWeight: string; // Formatted weight, e.g. "30.500"
  candidates: string[];  // All candidate weights detected
  allWeights: string[];  // Multiple weights detected in serial order (1, 2, 3... N)
  totalBagsDetected?: number; // Total bags if printed on receipt (e.g. 20 or 30)
  reportedGrossWeight?: number; // Reported gross wt on receipt (e.g. 909.600)
  reportedNetWeight?: number; // Reported net wt on receipt (e.g. 887.600)
  calculatedGrossWeight?: number; // Sum of all extracted bag weights
  rawText: string;       // Raw detected text
  isReceiptSlip: boolean; // True if multi-bag receipt structure was recognized
  error?: string;        // Explicit error message when OCR fails or finds no valid weights
}

interface TesseractWorkerLike {
  setParameters?: (params: Record<string, string>) => Promise<unknown>;
  recognize: (image: string) => Promise<{ data?: { text?: string } }>;
  terminate: () => Promise<unknown>;
}

interface TesseractModuleLike {
  createWorker: (langs?: string, oem?: number, options?: Record<string, unknown>) => Promise<TesseractWorkerLike>;
}

function resolveTesseractFromModule(mod: unknown): TesseractModuleLike | null {
  if (!mod || typeof mod !== 'object') return null;
  const record = mod as Record<string, unknown>;
  if (typeof record.createWorker === 'function') {
    return record as unknown as TesseractModuleLike;
  }
  const def = record.default as Record<string, unknown> | undefined;
  if (def && typeof def.createWorker === 'function') {
    return def as unknown as TesseractModuleLike;
  }
  return null;
}

/**
 * Loads Tesseract.js from the bundled package, with a CDN script fallback if unavailable.
 */
async function loadTesseractModule(): Promise<TesseractModuleLike> {
  try {
    const bundled = await import('tesseract.js');
    const resolved = resolveTesseractFromModule(bundled);
    if (resolved) return resolved;
  } catch (err) {
    console.warn('Bundled tesseract.js load failed, attempting CDN fallback:', err);
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Tesseract OCR is unavailable in this environment.');
  }

  const win = window as unknown as { Tesseract?: unknown };
  const existing = resolveTesseractFromModule(win.Tesseract);
  if (existing) return existing;

  await new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${TESSERACT_CDN_URL}"]`
    );
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(), { once: true });
      existingScript.addEventListener('error', () => reject(new Error('Failed to load Tesseract CDN script.')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = TESSERACT_CDN_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Tesseract OCR from CDN.'));
    document.head.appendChild(script);
  });

  const cdnModule = resolveTesseractFromModule(win.Tesseract);
  if (!cdnModule) {
    throw new Error('Tesseract OCR module did not expose createWorker.');
  }
  return cdnModule;
}

function loadImageElement(source: string | Blob | File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);

    if (typeof source === 'string') {
      img.src = source;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = (e.target?.result as string) || '';
      };
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(source);
    }
  });
}

/**
 * Resizes and compresses an image to an optimized JPEG data URL (~80KB-140KB)
 * for fast database storage and low bandwidth while preserving high-resolution digit readability.
 */
export async function compressImage(
  source: string | Blob | File,
  maxDimension = 1600,
  quality = 0.85
): Promise<string> {
  const img = await loadImageElement(source);
  let { width, height } = img;

  if (width > maxDimension || height > maxDimension) {
    if (width > height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get canvas 2d context');
  }

  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Preprocesses an image on a browser <canvas> for higher OCR accuracy on dot-matrix slips and digital scales:
 * - Upscales narrow images (width < 1100) up to 2.4x, capped at 2400px
 * - Adds a 32px white padding border on all sides
 * - Applies 1.35x grayscale contrast enhancement
 * - Exports lossless PNG for Tesseract
 */
export async function preprocessImageForOcr(imageDataUrl: string): Promise<string> {
  if (typeof document === 'undefined') {
    return imageDataUrl;
  }

  const img = await loadImageElement(imageDataUrl);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    return imageDataUrl;
  }

  const scale = srcWidth < 1100 ? Math.min(2.4, 2400 / srcWidth) : 1;
  const drawWidth = Math.round(srcWidth * scale);
  const drawHeight = Math.round(srcHeight * scale);
  const padding = 32;

  const canvas = document.createElement('canvas');
  canvas.width = drawWidth + padding * 2;
  canvas.height = drawHeight + padding * 2;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get canvas 2d context for OCR preprocessing');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, padding, padding, drawWidth, drawHeight);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = imageData.data;
  const contrast = 1.35;

  for (let i = 0; i < pixels.length; i += 4) {
    const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    const enhanced = Math.min(255, Math.max(0, Math.round((gray - 128) * contrast + 128)));
    pixels[i] = enhanced;
    pixels[i + 1] = enhanced;
    pixels[i + 2] = enhanced;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

function mapOcrDigitChars(token: string): string {
  return token
    .replace(/[oO]/g, '0')
    .replace(/[sS]/g, '5')
    .replace(/[bB]/g, '8')
    .replace(/[lI|]/g, '1');
}

/**
 * Normalizes common OCR misreadings of digits strictly within numeric tokens without bridging across spaces,
 * fixes leading serial errors (0l/Ol -> 01), converts standalone pipes into spaces, and collapses spaced decimals.
 */
export function cleanOcrText(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // 1. Convert standalone pipe separators between numbers/columns into spaces (never digit 1)
  text = text.replace(/(^|[ \t])\|+(?=[ \t]|$)/gm, '$1 ');
  text = text.replace(/(^|[ \t])\|+(?=[0-9oOsSbBlI]{2,}(?:[.,][0-9oOsSbBlI]+)?)/gm, '$1 ');
  text = text.replace(/([0-9oOsSbBlI]{2,}(?:[.,][0-9oOsSbBlI]+)?)\|+(?=[ \t]|$)/gm, '$1 ');

  // 2. Fix leading serial OCR errors such as "Ol 42.100" or "Ol) 42.100" -> "01 ..."
  text = text.replace(/(^|[ \t])[oO][lI](?=[).:\]-]?[ \t]+[0-9oOsSbBlI]|[).:\]-])/gm, '$101');

  // 3. Normalize o/O->0, s/S->5, b/B->8, l/I/|->1 strictly within single numeric tokens
  //    requiring at least one actual digit [0-9] so words like "Sl", "No", "Gross" are untouched.
  text = text.replace(
    /(^|[\s(\[):\]-])([0-9oOsSbBlI|]+(?:[.,][0-9oOsSbBlI|]+)*)(?=[\s).:\]-]|$)/g,
    (full, prefix: string, core: string) => {
      if (!/[0-9]/.test(core)) {
        return full;
      }
      return `${prefix}${mapOcrDigitChars(core)}`;
    }
  );

  // 4. Commas inside numbers are often decimal points on thermal/dot-matrix receipts
  text = text.replace(/(\d),(\d)/g, '$1.$2');
  text = text.replace(/(\b\d{2,5})[ \t]*,[ \t]*(\d{3})(?![.,\d])/g, '$1.$2');

  // 5. Collapse spaced decimals ("42. 100" -> "42.100", "42 .100" -> "42.100")
  //    without merging serial prefixes like "01. 42.100".
  text = text.replace(/(\b\d{2,5})[ \t]+\.(\d{1,3})(?![.\d])/g, '$1.$2');
  text = text.replace(/(\b\d{2,5})[ \t]*\.[ \t]+(\d{3})(?![.\d])/g, '$1.$2');

  return text;
}

function parseSlipTotalWeight(intPart: string, decPart?: string): number {
  const normalizedDec = decPart ? decPart.padEnd(3, '0').slice(0, 3) : '000';
  return parseFloat(`${intPart}.${normalizedDec}`);
}

function formatWeightKg(intPart: string, decPart?: string): string | null {
  const intVal = parseInt(intPart, 10);
  if (isNaN(intVal) || intVal < MIN_BAG_WEIGHT_KG || intVal > MAX_BAG_WEIGHT_KG) {
    return null;
  }

  const normalizedDec = decPart ? decPart.padEnd(3, '0').slice(0, 3) : '000';
  const fullVal = parseFloat(`${intVal}.${normalizedDec}`);
  if (isNaN(fullVal) || fullVal < MIN_BAG_WEIGHT_KG || fullVal > MAX_BAG_WEIGHT_KG) {
    return null;
  }

  return `${intVal}.${normalizedDec}`;
}

/**
 * Isolates bag-table lines from cleaned slip OCR text:
 * - Stops before summary/footer blocks (Gross wt, Bag wt, Pack wt, Tare wt, Net wt, Rate/Qtl, Gross Amt, DEDUCTIONS, Total)
 * - Skips header noise, bag-count banners, dates, and times
 */
export function extractBagTableLines(cleaned: string): string[] {
  const rawLines = cleaned.split('\n');
  const tableLines: string[] = [];

  const footerRegex =
    /\b(?:gross\s*w[ti]|gross\s*weight|bag\s*w[ti]|pack\s*w[ti]|tare\s*w[ti]|net\s*w[ti]|net\s*weight|rate\s*\/\s*qtl|gross\s*amt|net\s*amt|deductions?)\b/i;
  const totalFooterRegex =
    /^\s*total\s*(?:[:=\-]|$)|\btotal\s*(?:wt|weight|amt|amount|qty|quantity|deductions?)\b/i;
  const bagCountHeaderRegex = /(?:actual|total)\s*(?:no\.?\s*of\s*)?bags/i;
  const headerNoiseRegex =
    /\b(?:s\.?\s*no|sl\.?\s*no|serial|quantity|qty\s*\(?kg\)?|particulars|bill\s*no|lot\s*no|slip\s*no|party|agent|farmer|ryot|mark|variety|commodity|vehicle|lorry|truck|apmc|mandi|weighment\s*slip|ph(?:one)?|mob(?:ile)?|gstin?)\b/i;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Skip bag-count metadata line (e.g. "ACTUAL NO OF BAGS : 20" or "TOTAL NO OF BAGS : 20") before footer check
    if (bagCountHeaderRegex.test(trimmed)) {
      continue;
    }

    // Stop when summary/footer block begins
    if (footerRegex.test(trimmed) || totalFooterRegex.test(trimmed)) {
      break;
    }

    // Skip divider lines
    if (/^[-=_*~.|:\s]+$/.test(trimmed)) {
      continue;
    }

    // Strip embedded dates and times so date/time digits aren't misread as weights
    const withoutDateTime = trimmed
      .replace(/\b\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm))?\b(?![.\d])/gi, ' ')
      .replace(/\b(?:date|time)\s*[:=\-]?\s*/gi, ' ')
      .trim();

    if (!withoutDateTime) {
      continue;
    }

    // Skip header noise lines unless they contain a decimal bag weight
    const hasDecimalWeight = /\b\d{2}\.\d{1,3}\b/.test(withoutDateTime);
    if (headerNoiseRegex.test(withoutDateTime) && !hasDecimalWeight) {
      continue;
    }

    tableLines.push(withoutDateTime);
  }

  return tableLines;
}

function pruneOutlierSerials(
  bagMap: Map<number, string>,
  serialLineMap: Map<number, number>,
  totalBagsDetected?: number
): void {
  const sortedKeys = Array.from(bagMap.keys()).sort((a, b) => a - b);
  if (sortedKeys.length < 2) return;

  // 1. If printed total bags is trustworthy, prune high keys beyond it
  if (totalBagsDetected && totalBagsDetected >= 2 && totalBagsDetected <= 300) {
    const inRangeCount = sortedKeys.filter(k => k <= totalBagsDetected).length;
    if (inRangeCount >= 2 && inRangeCount >= Math.floor(totalBagsDetected * 0.4)) {
      for (const k of sortedKeys) {
        if (k > totalBagsDetected) {
          bagMap.delete(k);
          serialLineMap.delete(k);
        }
      }
    }
  }

  // 2. Prune isolated high outlier serials after a large serial gap
  const remainingKeys = Array.from(bagMap.keys()).sort((a, b) => a - b);
  for (let i = 2; i < remainingKeys.length; i++) {
    const gap = remainingKeys[i] - remainingKeys[i - 1];
    const tailCount = remainingKeys.length - i;
    if (gap > 10 && tailCount <= 2 && tailCount < i) {
      for (let j = i; j < remainingKeys.length; j++) {
        bagMap.delete(remainingKeys[j]);
        serialLineMap.delete(remainingKeys[j]);
      }
      break;
    }
  }
}

/**
 * Parses numbers and identifies bag weights from text.
 * Specifically scans for serials 1, 2, 3, 4 ... N and reconciles total gross with slip gross.
 */
export function extractWeightsFromText(text: string): {
  primary: string;
  candidates: string[];
  all: string[];
  totalBagsDetected?: number;
  reportedGrossWeight?: number;
  reportedNetWeight?: number;
  calculatedGrossWeight?: number;
  isReceiptSlip: boolean;
} {
  const cleaned = cleanOcrText(text);

  // 1. Detect slip metadata: ACTUAL/TOTAL NO OF BAGS, Gross wt, Net wt
  let totalBagsDetected: number | undefined;
  const bagsMatch = cleaned.match(/(?:ACTUAL|TOTAL)\s*(?:NO\.?\s*OF\s*)?BAGS\s*[:\-\=]?\s*(\d+)/i);
  if (bagsMatch) {
    const parsedBags = parseInt(bagsMatch[1], 10);
    if (parsedBags > 0 && parsedBags <= 300) {
      totalBagsDetected = parsedBags;
    }
  }

  let reportedGrossWeight: number | undefined;
  const grossMatch = cleaned.match(/Gross\s*(?:w[ti]|weight)\s*[:\-\=]?\s*(\d{2,5})(?:[.\s]\s*(\d{1,3}))?/i);
  if (grossMatch) {
    reportedGrossWeight = parseSlipTotalWeight(grossMatch[1], grossMatch[2]);
  }

  let reportedNetWeight: number | undefined;
  const netMatch = cleaned.match(/Net\s*(?:w[ti]|weight)\s*[:\-\=]?\s*(\d{2,5})(?:[.\s]\s*(\d{1,3}))?/i);
  if (netMatch) {
    reportedNetWeight = parseSlipTotalWeight(netMatch[1], netMatch[2]);
  }

  // 2. Isolate bag table lines (excludes summary/footer & header noise)
  const tableLines = extractBagTableLines(cleaned);

  const bagMap = new Map<number, string>();
  const serialLineMap = new Map<number, number>();
  const unmatchedDecimalWeights: Array<{ weight: string; lineIdx: number }> = [];
  const standaloneSerials: number[] = [];

  // Matches delimited ("01) 42.100", "01. 42.100", "01.42.100") and space-separated two-column ("01   42.100") pairs
  // Dot delimiter requires trailing whitespace or a decimal weight to avoid splitting decimal numbers like "44.500"
  const delimitedPairRegex =
    /(?:^|\s)(?:S\.?\s*No\.?\s*)?0*([1-9]\d{0,2})(?:\s*[\)\:\-\]\}\>\|\/]\s*|\s*\.\s+|\.(?=\d{2}\.\d))(\d{2,3})(?:(?:\.(\d{1,3}))|(?:[ \t]+(\d{3})(?![\d.])))?(?=\s|$|kg)/gi;
  const spacedPairRegex =
    /(?:^|\s)0*([1-9]\d{0,2})[ \t]+(\d{2,3})(?:(?:\.(\d{1,3}))|(?:[ \t]+(\d{3})(?![\d.])))?(?=\s|$|kg)/gi;

  for (let lineIdx = 0; lineIdx < tableLines.length; lineIdx++) {
    const line = tableLines[lineIdx];
    let matchedOnLine = false;

    // Pass A: delimited serial + weight pairs
    delimitedPairRegex.lastIndex = 0;
    let dm: RegExpExecArray | null;
    while ((dm = delimitedPairRegex.exec(line)) !== null) {
      const sNo = parseInt(dm[1], 10);
      const decPart = dm[3] || dm[4];
      const formatted = formatWeightKg(dm[2], decPart);
      if (sNo >= 1 && sNo <= 300 && formatted) {
        bagMap.set(sNo, formatted);
        serialLineMap.set(sNo, lineIdx);
        matchedOnLine = true;
      }
    }

    // Pass B: space-separated two-column pairs (when delimited did not match on this line)
    if (!matchedOnLine) {
      const hasDecimal = /\d{2}\.\d{1,3}/.test(line);
      const pureIntTokens = line.match(/^\s*(?:0*[1-9]\d{0,2}(?:\s+0*[1-9]\d{0,2})+)\s*$/);

      if (hasDecimal || !pureIntTokens) {
        spacedPairRegex.lastIndex = 0;
        let sm: RegExpExecArray | null;
        while ((sm = spacedPairRegex.exec(line)) !== null) {
          const sNo = parseInt(sm[1], 10);
          const decPart = sm[3] || sm[4];
          const intVal = parseInt(sm[2], 10);

          // Avoid pairing consecutive serial integers (e.g. "15  16") when there is no decimal
          if (!decPart && intVal === sNo + 1) {
            continue;
          }

          const formatted = formatWeightKg(sm[2], decPart);
          if (sNo >= 1 && sNo <= 300 && formatted) {
            bagMap.set(sNo, formatted);
            serialLineMap.set(sNo, lineIdx);
            matchedOnLine = true;
          }
        }
      }
    }

    // Track unmatched decimal weights and standalone serials for recovery / column-split fallback
    if (!matchedOnLine) {
      const decRegex = /(?:^|[^\d.])(\d{2,3})\.(\d{1,3})(?=[^\d.]|$)/g;
      let wm: RegExpExecArray | null;
      let foundDecOnLine = false;
      while ((wm = decRegex.exec(line)) !== null) {
        const formatted = formatWeightKg(wm[1], wm[2]);
        if (formatted) {
          unmatchedDecimalWeights.push({ weight: formatted, lineIdx });
          foundDecOnLine = true;
        }
      }

      if (!foundDecOnLine) {
        const serialTokens = line.match(/\b0*([1-9]\d{0,2})[\)\.\:\-\]\}]?\b/g);
        if (serialTokens && serialTokens.length > 0 && /^[\d\s).:\-\]}]+$/.test(line)) {
          for (const tok of serialTokens) {
            const num = parseInt(tok.replace(/\D/g, ''), 10);
            if (num >= 1 && num <= 300) {
              standaloneSerials.push(num);
            }
          }
        }
      }
    }
  }

  // 3. Vertical column-split fallback when S. No and Quantity columns are stacked separately
  if (bagMap.size < 2 && standaloneSerials.length >= 2 && unmatchedDecimalWeights.length >= 2) {
    const ascendingSerials: number[] = [];
    for (const sNo of standaloneSerials) {
      if (totalBagsDetected && sNo > totalBagsDetected) continue;
      const last = ascendingSerials[ascendingSerials.length - 1];
      if (last === undefined || (sNo > last && sNo - last <= 10)) {
        ascendingSerials.push(sNo);
      }
    }

    if (ascendingSerials.length >= 2) {
      const pairCount = Math.min(ascendingSerials.length, unmatchedDecimalWeights.length);
      for (let i = 0; i < pairCount; i++) {
        bagMap.set(ascendingSerials[i], unmatchedDecimalWeights[i].weight);
        serialLineMap.set(ascendingSerials[i], unmatchedDecimalWeights[i].lineIdx);
      }
      unmatchedDecimalWeights.splice(0, pairCount);
    }
  }

  // 4. Prune isolated high outlier serials
  pruneOutlierSerials(bagMap, serialLineMap, totalBagsDetected);

  // 5. Build serial-ordered bag list and recover missing 00.000 slots
  if (bagMap.size >= 2) {
    const maxSNo = Math.max(...bagMap.keys());
    const bagsCount =
      totalBagsDetected && totalBagsDetected >= maxSNo && totalBagsDetected <= 300
        ? totalBagsDetected
        : maxSNo;
    const slipBags: string[] = [];

    for (let i = 1; i <= bagsCount; i++) {
      slipBags.push(bagMap.get(i) ?? '00.000');
    }

    // 5a. Recover missing 00.000 slots using unmatched decimal weights in line-order context
    if (unmatchedDecimalWeights.length > 0) {
      const usedUnmatched = new Set<number>();

      for (let s = 1; s <= bagsCount; s++) {
        if (slipBags[s - 1] !== '00.000') continue;

        let prevLine = -1;
        for (let p = s - 1; p >= 1; p--) {
          const linePos = serialLineMap.get(p);
          if (linePos !== undefined) {
            prevLine = linePos;
            break;
          }
        }

        let nextLine = Infinity;
        for (let n = s + 1; n <= bagsCount; n++) {
          const linePos = serialLineMap.get(n);
          if (linePos !== undefined) {
            nextLine = linePos;
            break;
          }
        }

        const candidateIdx = unmatchedDecimalWeights.findIndex(
          (item, idx) => !usedUnmatched.has(idx) && item.lineIdx > prevLine && item.lineIdx < nextLine
        );
        if (candidateIdx !== -1) {
          slipBags[s - 1] = unmatchedDecimalWeights[candidateIdx].weight;
          serialLineMap.set(s, unmatchedDecimalWeights[candidateIdx].lineIdx);
          usedUnmatched.add(candidateIdx);
        }
      }

      // 5b. Sequential fill for any remaining 00.000 slots if unmatched decimal weights remain
      const remainingZeroIndices: number[] = [];
      for (let i = 0; i < slipBags.length; i++) {
        if (slipBags[i] === '00.000') remainingZeroIndices.push(i);
      }
      const remainingWeights = unmatchedDecimalWeights.filter((_, idx) => !usedUnmatched.has(idx));
      if (remainingZeroIndices.length > 0 && remainingWeights.length > 0 && remainingWeights.length <= remainingZeroIndices.length) {
        for (let i = 0; i < remainingWeights.length; i++) {
          slipBags[remainingZeroIndices[i]] = remainingWeights[i].weight;
        }
      }
    }

    // 5c. Gross reconciliation check: if exactly 1 bag is still 00.000 and reportedGrossWeight is known
    const remainingZeros = slipBags
      .map((w, idx) => (w === '00.000' ? idx : -1))
      .filter(idx => idx !== -1);
    if (remainingZeros.length === 1 && reportedGrossWeight && reportedGrossWeight > 0) {
      const zeroIndex = remainingZeros[0];
      const otherBagsSum = slipBags.reduce(
        (sum, w, idx) => (idx === zeroIndex ? sum : sum + (parseFloat(w) || 0)),
        0
      );
      const diff = reportedGrossWeight - otherBagsSum;
      if (diff >= MIN_BAG_WEIGHT_KG && diff <= MAX_BAG_WEIGHT_KG) {
        slipBags[zeroIndex] = (Math.round(diff * 10) / 10).toFixed(3);
      }
    }

    const calculatedGross = slipBags.reduce((sum, w) => sum + (parseFloat(w) || 0), 0);

    return {
      primary: slipBags[0] || '',
      candidates: Array.from(new Set(slipBags.filter(w => w !== '00.000'))),
      all: slipBags,
      totalBagsDetected: bagsCount,
      reportedGrossWeight,
      reportedNetWeight,
      calculatedGrossWeight: Math.round(calculatedGross * 1000) / 1000,
      isReceiptSlip: true
    };
  }

  // 6. Fallback: Sequential weights / single digital scale display
  const sequentialWeights: string[] = [];
  for (const line of tableLines) {
    const lineRegex = /(?:^|[^\d.])(\d{2,3})(?:\.(\d{1,3}))?\s*(?:kg)?(?=[^\d.]|$)/gi;
    let lm: RegExpExecArray | null;
    while ((lm = lineRegex.exec(line)) !== null) {
      const formatted = formatWeightKg(lm[1], lm[2]);
      if (formatted) {
        sequentialWeights.push(formatted);
      }
    }
  }

  const calcGross = sequentialWeights.reduce((sum, w) => sum + (parseFloat(w) || 0), 0);

  return {
    primary: sequentialWeights[0] || '',
    candidates: Array.from(new Set(sequentialWeights)),
    all: sequentialWeights,
    totalBagsDetected: totalBagsDetected || sequentialWeights.length,
    reportedGrossWeight,
    reportedNetWeight,
    calculatedGrossWeight: Math.round(calcGross * 1000) / 1000,
    isReceiptSlip: sequentialWeights.length >= 2
  };
}

/**
 * Runs OCR on an image (dataUrl) to extract bag weights from scale or receipt.
 * Preprocesses the image, runs bundled/CDN Tesseract.js with interword spaces preserved,
 * and surfaces explicit errors if the engine fails, returns empty text, or finds no valid weights.
 */
export async function extractWeightsFromImage(
  imageDataUrl: string,
  onProgress?: (status: string, percent: number) => void
): Promise<OcrExtractionResult> {
  let detectedText = '';
  let worker: TesseractWorkerLike | null = null;

  try {
    if (onProgress) onProgress('Enhancing image for OCR...', 10);
    const preprocessedUrl = await preprocessImageForOcr(imageDataUrl);

    if (onProgress) onProgress('Initializing OCR engine...', 25);
    const { createWorker } = await loadTesseractModule();

    if (onProgress) onProgress('Loading recognition model...', 40);
    let workerInternalError: string | null = null;
    worker = await createWorker('eng', undefined, {
      errorHandler: (err: unknown) => {
        workerInternalError = err instanceof Error ? err.message : String(err);
      }
    });

    if (worker.setParameters) {
      await worker.setParameters({
        preserve_interword_spaces: '1'
      });
    }

    if (onProgress) onProgress('Scanning receipt for serial weights...', 65);
    const res = await worker.recognize(preprocessedUrl);
    if (workerInternalError) {
      throw new Error(workerInternalError);
    }
    detectedText = res?.data?.text || '';

    if (onProgress) onProgress('Finalizing bag analysis...', 90);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (onProgress) onProgress('OCR failed', 100);
    return {
      primaryWeight: '',
      candidates: [],
      allWeights: [],
      rawText: '',
      isReceiptSlip: false,
      error: `OCR engine failed: ${message}`
    };
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // ignore termination cleanup error
      }
    }
  }

  if (onProgress) onProgress('Completed!', 100);

  const trimmedRaw = detectedText.trim();
  if (!trimmedRaw) {
    return {
      primaryWeight: '',
      candidates: [],
      allWeights: [],
      rawText: '',
      isReceiptSlip: false,
      error: 'OCR returned empty text. Please ensure the weighing slip or scale display is clearly lit and in focus.'
    };
  }

  const parsed = extractWeightsFromText(detectedText);
  const hasValidWeight =
    parsed.all.length > 0 || Boolean(parsed.primary) || parsed.candidates.length > 0;

  if (!hasValidWeight) {
    return {
      primaryWeight: '',
      candidates: [],
      allWeights: [],
      totalBagsDetected: parsed.totalBagsDetected,
      reportedGrossWeight: parsed.reportedGrossWeight,
      reportedNetWeight: parsed.reportedNetWeight,
      calculatedGrossWeight: parsed.calculatedGrossWeight,
      rawText: trimmedRaw,
      isReceiptSlip: false,
      error: `No valid bag weights (${MIN_BAG_WEIGHT_KG}–${MAX_BAG_WEIGHT_KG} kg) were detected. Inspect Raw OCR Text below or retake a clearer photo.`
    };
  }

  return {
    primaryWeight: parsed.primary,
    candidates: parsed.candidates,
    allWeights: parsed.all,
    totalBagsDetected: parsed.totalBagsDetected,
    reportedGrossWeight: parsed.reportedGrossWeight,
    reportedNetWeight: parsed.reportedNetWeight,
    calculatedGrossWeight: parsed.calculatedGrossWeight,
    rawText: trimmedRaw,
    isReceiptSlip: parsed.isReceiptSlip
  };
}
