/**
 * OCR helper for extracting ONLY affected number, date and start time
 * from full OR partial photos of the ambulance service tablet screen.
 *
 * Privacy: images and raw OCR text are processed strictly in memory
 * and immediately discarded. Patient names and addresses are never stored.
 */

export const MEAL_WINDOWS = {
    diurna: { start: 12 * 60, end: 16 * 60, label: 'Comida (12:00–16:00)' },
    nocturna: { start: 19 * 60, end: 23 * 60, label: 'Cena (19:00–23:00)' }
};

/**
 * Classify a HH:MM time string into:
 * - 'diurna'   (12:00–15:59, because a 12:xx service can finish after 13:00)
 * - 'nocturna' (19:00–22:59, because a 19:xx service can finish after 20:00)
 * - null if outside both windows.
 */
export function classifyDietType(timeStr) {
    if (!timeStr || typeof timeStr !== 'string') return null;
    const match = timeStr.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    const total = h * 60 + m;
    if (total >= MEAL_WINDOWS.diurna.start && total < MEAL_WINDOWS.diurna.end) {
        return 'diurna';
    }
    if (total >= MEAL_WINDOWS.nocturna.start && total < MEAL_WINDOWS.nocturna.end) {
        return 'nocturna';
    }
    return null;
}

/**
 * Fast Bradley–Roth adaptive thresholding using an integral image.
 * Greatly improves OCR on backlit tablet screens with glare or shadows.
 */
function applyAdaptiveThreshold(gray, width, height) {
    const out = new Uint8ClampedArray(gray.length);
    const integral = new Uint32Array((width + 1) * (height + 1));
    const stride = width + 1;

    for (let y = 0; y < height; y++) {
        let rowSum = 0;
        const gRow = y * width;
        const iRow = (y + 1) * stride;
        const iPrev = y * stride;
        for (let x = 0; x < width; x++) {
            rowSum += gray[gRow + x];
            integral[iRow + x + 1] = integral[iPrev + x + 1] + rowSum;
        }
    }

    const radius = Math.max(12, Math.round(Math.min(width, height) / 28));
    const t = 0.13; // slight threshold margin to suppress screen noise

    for (let y = 0; y < height; y++) {
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(height - 1, y + radius);
        const rowOffset = y * width;
        for (let x = 0; x < width; x++) {
            const x0 = Math.max(0, x - radius);
            const x1 = Math.min(width - 1, x + radius);
            const count = (x1 - x0 + 1) * (y1 - y0 + 1);
            const sum =
                integral[(y1 + 1) * stride + (x1 + 1)] -
                integral[y0 * stride + (x1 + 1)] -
                integral[(y1 + 1) * stride + x0] +
                integral[y0 * stride + x0];
            out[rowOffset + x] = gray[rowOffset + x] * count < sum * (1 - t) ? 0 : 255;
        }
    }

    return out;
}

/**
 * Preprocess image file onto a canvas with optional rotation, smart scaling
 * (upscaling small cropped strips so Tesseract reads digits cleanly), and
 * either percentile-stretched grayscale or adaptive binarization.
 */
function preprocessImage(file, { rotationDeg = 0, mode = 'gray' } = {}) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            try {
                const swap = rotationDeg === 90 || rotationDeg === 270;
                const srcW = img.naturalWidth || img.width;
                const srcH = img.naturalHeight || img.height;
                const maxSrc = Math.max(srcW, srcH);

                // Upscale small partial crops; cap huge camera photos for speed
                let targetMax = maxSrc;
                if (maxSrc < 1200) targetMax = Math.min(2000, maxSrc * 2);
                else if (maxSrc > 2400) targetMax = 2400;
                const scale = targetMax / maxSrc;

                const drawW = Math.round(srcW * scale);
                const drawH = Math.round(srcH * scale);

                const canvas = document.createElement('canvas');
                canvas.width = swap ? drawH : drawW;
                canvas.height = swap ? drawW : drawH;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });

                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                ctx.save();
                ctx.translate(canvas.width / 2, canvas.height / 2);
                ctx.rotate((rotationDeg * Math.PI) / 180);
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
                ctx.restore();

                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const d = imgData.data;
                const pixelCount = canvas.width * canvas.height;
                const gray = new Uint8ClampedArray(pixelCount);

                // Sample histogram for percentile contrast stretching
                const hist = new Uint32Array(256);
                for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
                    gray[p] = lum;
                    hist[lum]++;
                }

                // Auto-detect dark mode (invert so text is dark on light background)
                let sumLum = 0;
                for (let i = 0; i < 256; i++) sumLum += i * hist[i];
                if (sumLum / pixelCount < 110) {
                    hist.fill(0);
                    for (let p = 0; p < pixelCount; p++) {
                        gray[p] = 255 - gray[p];
                        hist[gray[p]]++;
                    }
                }

                if (mode === 'adaptive') {
                    const bin = applyAdaptiveThreshold(gray, canvas.width, canvas.height);
                    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                        const v = bin[p];
                        d[i] = v;
                        d[i + 1] = v;
                        d[i + 2] = v;
                    }
                } else {
                    const lowCut = pixelCount * 0.02;
                    const highCut = pixelCount * 0.98;
                    let acc = 0;
                    let lo = 0;
                    let hi = 255;
                    for (let i = 0; i < 256; i++) {
                        acc += hist[i];
                        if (acc >= lowCut) { lo = i; break; }
                    }
                    acc = 0;
                    for (let i = 255; i >= 0; i--) {
                        acc += hist[i];
                        if (pixelCount - acc <= highCut) { hi = i; break; }
                    }
                    const range = Math.max(25, hi - lo);
                    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                        let v = ((gray[p] - lo) * 255) / range;
                        v = (v - 128) * 1.25 + 128;
                        v = Math.max(0, Math.min(255, v));
                        d[i] = v;
                        d[i + 1] = v;
                        d[i + 2] = v;
                    }
                }

                ctx.putImageData(imgData, 0, 0);
                URL.revokeObjectURL(url);
                resolve(canvas);
            } catch (err) {
                URL.revokeObjectURL(url);
                reject(err);
            }
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('No se pudo cargar la imagen.'));
        };
        img.src = url;
    });
}

/**
 * Fix common OCR character confusions inside numeric/date/time tokens only.
 */
function fixNumericChars(str) {
    return str
        .replace(/[OoQq]/g, '0')
        .replace(/[Il|!]/g, '1')
        .replace(/Z/g, '2')
        .replace(/[Ss]/g, '5')
        .replace(/B/g, '8');
}

function normalizeDate(day, month, year) {
    const d = Number(day);
    const m = Number(month);
    const yStr = year.length === 2 ? `20${year}` : year;
    const y = Number(yStr);
    if (d < 1 || d > 31 || m < 1 || m > 12 || y < 2000 || y > 2100) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function normalizeTime(hour, minute) {
    const h = Number(hour);
    const m = Number(minute);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function extractDateFromLine(text) {
    const cleaned = fixNumericChars(text);
    // Standard DD/MM/YYYY with flexible separators
    const m1 = cleaned.match(/\b(\d{1,2})\s*[/\-.,\\]\s*(\d{1,2})\s*[/\-.,\\]\s*(20\d{2})\b/);
    if (m1) {
        const iso = normalizeDate(m1[1], m1[2], m1[3]);
        if (iso) return { date: iso, raw: m1[0], index: m1.index, end: m1.index + m1[0].length, year: m1[3] };
    }
    // Missing slash OCR glitch like "1111212026" or "01112/2026" or "11 12 2026"
    const m2 = cleaned.match(/\b(\d{2})[\s1/]?(\d{2})[\s1/](20\d{2})\b/);
    if (m2) {
        const iso = normalizeDate(m2[1], m2[2], m2[3]);
        if (iso) return { date: iso, raw: m2[0], index: m2.index, end: m2.index + m2[0].length, year: m2[3] };
    }
    return null;
}

function extractTimeFromSegment(text) {
    const cleaned = fixNumericChars(text);
    // HH:MM with flexible separator (: ; . ,)
    const m1 = cleaned.match(/\b([01]?\d|2[0-3])\s*[:;.,]\s*([0-5]\d)\b/);
    if (m1) {
        const t = normalizeTime(m1[1], m1[2]);
        if (t) return { time: t, uncertain: false, index: m1.index };
    }
    // Missing colon directly after date, e.g. "1431"
    const m2 = cleaned.match(/^\s*([01]\d|2[0-3])([0-5]\d)\b/);
    if (m2) {
        const t = normalizeTime(m2[1], m2[2]);
        if (t) return { time: t, uncertain: true, index: m2.index };
    }
    // Glare cutting off the last minute digit, e.g. "20:3"
    const m3 = cleaned.match(/\b([01]?\d|2[0-3]):(\d)(?!\d)/);
    if (m3) {
        const t = normalizeTime(m3[1], `${m3[2]}0`);
        if (t) return { time: t, uncertain: true, index: m3.index };
    }
    return null;
}

function extractIdsFromSegment(text, excludeYear = '') {
    // Only consider tokens that look strongly numeric (allow minor OCR confusion)
    const tokens = text.split(/\s+/);
    const ids = [];
    for (const rawTok of tokens) {
        const stripped = rawTok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
        if (!stripped || stripped.length < 6 || stripped.length > 10) continue;
        // Require mostly digits already so words aren't converted into fake numbers
        const digitCount = (stripped.match(/\d/g) || []).length;
        if (digitCount < stripped.length - 1 || digitCount < 5) continue;
        const numeric = fixNumericChars(stripped);
        if (!/^\d{6,10}$/.test(numeric)) continue;
        if (excludeYear && numeric === excludeYear) continue;
        ids.push(numeric);
    }
    return ids;
}

/**
 * Parse only affected ID (6-10 digits), date (DD/MM/YYYY, optional for cropped strips)
 * and start time (HH:MM) from raw OCR text. All other text is ignored and discarded.
 */
export function parseServicesFromOcrText(rawText, { fallbackDate = '' } = {}) {
    if (!rawText) return [];
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const found = [];
    const seen = new Set();

    const pushCandidate = (afectado, date, timeObj, noDateInPhoto = false) => {
        if (!afectado || !timeObj?.time) return;
        const finalDate = date || fallbackDate;
        if (!finalDate) return;
        const key = `${afectado}|${finalDate}|${timeObj.time}`;
        if (seen.has(key)) return;
        seen.add(key);

        const dietType = classifyDietType(timeObj.time);
        found.push({
            afectado,
            date: finalDate,
            horaInicio: timeObj.time,
            dietType,
            inWindow: dietType !== null,
            uncertainTime: Boolean(timeObj.uncertain),
            noDateInPhoto
        });
    };

    const usedLines = new Set();

    // Pass A: lines containing a date
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const dateInfo = extractDateFromLine(line);
        if (!dateInfo) continue;

        const beforeDate = line.slice(0, dateInfo.index);
        const afterDate = line.slice(dateInfo.end);

        let timeObj = extractTimeFromSegment(afterDate) || extractTimeFromSegment(line);
        if (!timeObj && i + 1 < lines.length && !extractDateFromLine(lines[i + 1])) {
            timeObj = extractTimeFromSegment(lines[i + 1]);
        }
        if (!timeObj) continue;

        let ids = extractIdsFromSegment(beforeDate, dateInfo.year);
        if (ids.length === 0) ids = extractIdsFromSegment(line, dateInfo.year);
        // Handle OCR splitting ID onto the previous line
        if (ids.length === 0 && i > 0 && !usedLines.has(i - 1) && !extractDateFromLine(lines[i - 1])) {
            ids = extractIdsFromSegment(lines[i - 1], dateInfo.year);
        }

        const bestId = ids.length > 0 ? ids[ids.length - 1] : '';
        if (!bestId) continue;

        usedLines.add(i);
        pushCandidate(bestId, dateInfo.date, timeObj, false);
    }

    // Pass B: partial-strip rows containing ID + time even if the date was cropped out
    if (fallbackDate) {
        for (let i = 0; i < lines.length; i++) {
            if (usedLines.has(i)) continue;
            const line = lines[i];
            if (extractDateFromLine(line)) continue;

            const timeObj = extractTimeFromSegment(line);
            if (!timeObj) continue;

            const ids = extractIdsFromSegment(line);
            if (ids.length === 0) continue;

            pushCandidate(ids[ids.length - 1], fallbackDate, timeObj, true);
        }
    }

    found.sort((a, b) => `${a.date} ${a.horaInicio}`.localeCompare(`${b.date} ${b.horaInicio}`));
    return found;
}

/**
 * Run local multi-pass OCR on the selected photo using lazy-loaded Tesseract.js.
 * Supports full tablet photos, noisy/glare photos, rotated photos, and partial strips.
 */
export async function extractServicesFromPhoto(
    file,
    { rotationDeg = 'auto', fallbackDate = '', onProgress } = {}
) {
    onProgress?.({ stage: 'loading', progress: 0.05, label: 'Cargando motor OCR...' });
    const { createWorker } = await import('tesseract.js');

    const worker = await createWorker('eng', 1, {
        logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
                onProgress?.({
                    stage: 'recognizing',
                    progress: m.progress,
                    label: `Leyendo imagen... ${Math.round(m.progress * 100)}%`
                });
            }
        }
    });

    const mergeResults = (base, incoming) => {
        const map = new Map();
        for (const item of [...base, ...incoming]) {
            const key = `${item.afectado}|${item.date}|${item.horaInicio}`;
            const prev = map.get(key);
            if (!prev || (prev.uncertainTime && !item.uncertainTime) || (prev.noDateInPhoto && !item.noDateInPhoto)) {
                map.set(key, item);
            }
        }
        return Array.from(map.values()).sort((a, b) =>
            `${a.date} ${a.horaInicio}`.localeCompare(`${b.date} ${b.horaInicio}`)
        );
    };

    try {
        const angles = rotationDeg === 'auto' ? [0, 270, 90] : [rotationDeg];
        let bestResults = [];
        let bestRotation = angles[0];

        const runPass = async (angle, mode, psm, label) => {
            onProgress?.({ stage: 'recognizing', progress: 0.1, label });
            await worker.setParameters({
                tessedit_pageseg_mode: psm,
                preserve_interword_spaces: '1',
                user_defined_dpi: '300'
            });
            const canvas = await preprocessImage(file, { rotationDeg: angle, mode });
            const result = await worker.recognize(canvas);
            const parsed = parseServicesFromOcrText(result?.data?.text || '', { fallbackDate });
            canvas.width = 0;
            canvas.height = 0;
            return parsed;
        };

        for (let i = 0; i < angles.length; i++) {
            const angle = angles[i];
            const suffix = angle === 0 ? '' : ` (${angle}°)`;

            // Pass 1: stretched grayscale, uniform block (best for clean tables & strips)
            const pass1 = await runPass(angle, 'gray', '6', `Analizando imagen${suffix}...`);
            let combined = pass1;

            // Pass 2: adaptive threshold + sparse text (best for glare, shadows & partial crops)
            if (pass1.length < 2) {
                const pass2 = await runPass(
                    angle,
                    'adaptive',
                    '11',
                    `Mejorando contraste y reintentando${suffix}...`
                );
                combined = mergeResults(pass1, pass2);
            }

            if (combined.length > bestResults.length) {
                bestResults = combined;
                bestRotation = angle;
            }
            if (bestResults.length >= 2) break;
        }

        return {
            services: bestResults,
            rotationUsed: bestRotation
        };
    } finally {
        await worker.terminate();
    }
}
