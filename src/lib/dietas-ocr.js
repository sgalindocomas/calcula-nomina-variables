/**
 * OCR helper for extracting ONLY affected number, date and start time
 * from photos of the ambulance service tablet screen.
 *
 * Privacy: images and raw OCR text are processed strictly in memory
 * and immediately discarded. Patient names and addresses are never stored.
 */

export const MEAL_WINDOWS = {
    diurna: { start: 13 * 60, end: 16 * 60, label: 'Comida (13:00–16:00)' },
    nocturna: { start: 20 * 60, end: 23 * 60, label: 'Cena (20:00–23:00)' }
};

/**
 * Classify a HH:MM time string into 'diurna' (13:00–15:59),
 * 'nocturna' (20:00–22:59), or null if outside both windows.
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
 * Preprocess image file onto a canvas with optional rotation,
 * grayscale conversion, and mild contrast boost for backlit tablet screens.
 */
function preprocessImage(file, rotationDeg = 0, maxDim = 2200) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            try {
                const swap = rotationDeg === 90 || rotationDeg === 270;
                const srcW = img.naturalWidth || img.width;
                const srcH = img.naturalHeight || img.height;
                const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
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
                ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
                ctx.restore();

                // Grayscale + gentle contrast boost to improve digit readability
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const d = imgData.data;
                const contrast = 1.45;
                for (let i = 0; i < d.length; i += 4) {
                    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                    let v = (lum - 128) * contrast + 128;
                    v = Math.max(0, Math.min(255, v));
                    d[i] = v;
                    d[i + 1] = v;
                    d[i + 2] = v;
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

function normalizeDate(day, month, year) {
    const d = Number(day);
    const m = Number(month);
    const y = Number(year.length === 2 ? `20${year}` : year);
    if (d < 1 || d > 31 || m < 1 || m > 12 || y < 2000 || y > 2100) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function normalizeTime(hour, minute) {
    const h = Number(hour);
    const m = Number(minute);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Parse only affected ID (6-10 digits), date (DD/MM/YYYY) and start time (HH:MM)
 * from raw OCR text. All other text (names, addresses) is ignored and discarded.
 */
export function parseServicesFromOcrText(rawText) {
    if (!rawText) return [];
    const lines = rawText.split(/\r?\n/);
    const found = [];
    const seen = new Set();

    const dateRegex = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](20\d{2})\b/;
    const timeRegex = /\b([01]?\d|2[0-3])[:.;]([0-5]\d)\b/;
    const partialTimeRegex = /\b([01]?\d|2[0-3]):(\d)(?!\d)/;
    const idRegex = /\b(\d{6,10})\b/g;

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        const dateMatch = line.match(dateRegex);
        if (!dateMatch) continue;

        const date = normalizeDate(dateMatch[1], dateMatch[2], dateMatch[3]);
        if (!date) continue;

        const afterDate = line.slice(dateMatch.index + dateMatch[0].length);
        let timeMatch = afterDate.match(timeRegex) || line.match(timeRegex);
        let horaInicio = null;
        let uncertainTime = false;

        if (timeMatch) {
            horaInicio = normalizeTime(timeMatch[1], timeMatch[2]);
        } else {
            // Handle glare partially obscuring the last minute digit (e.g. "20:3")
            const partial = afterDate.match(partialTimeRegex);
            if (partial) {
                horaInicio = `${String(Number(partial[1])).padStart(2, '0')}:${partial[2]}0`;
                uncertainTime = true;
            }
        }

        if (!horaInicio) continue;

        // Extract affected number (prefer the 6-10 digit token immediately before the date)
        const beforeDate = line.slice(0, dateMatch.index);
        let bestId = '';
        let match;
        idRegex.lastIndex = 0;
        while ((match = idRegex.exec(beforeDate)) !== null) {
            bestId = match[1];
        }
        if (!bestId) {
            idRegex.lastIndex = 0;
            while ((match = idRegex.exec(line)) !== null) {
                if (match[1] !== dateMatch[3]) {
                    bestId = match[1];
                    break;
                }
            }
        }

        if (!bestId) continue;

        const key = `${bestId}|${date}|${horaInicio}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const dietType = classifyDietType(horaInicio);
        found.push({
            afectado: bestId,
            date,
            horaInicio,
            dietType,
            inWindow: dietType !== null,
            uncertainTime
        });
    }

    // Sort chronologically
    found.sort((a, b) => `${a.date} ${a.horaInicio}`.localeCompare(`${b.date} ${b.horaInicio}`));
    return found;
}

/**
 * Run local OCR on the selected photo using lazy-loaded Tesseract.js.
 * If rotationDeg is 'auto' and no valid rows are found at 0°, retries 270° and 90°.
 */
export async function extractServicesFromPhoto(file, { rotationDeg = 'auto', onProgress } = {}) {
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

    try {
        await worker.setParameters({
            tessedit_pageseg_mode: '6',
            preserve_interword_spaces: '1'
        });

        const angles = rotationDeg === 'auto' ? [0, 270, 90] : [rotationDeg];
        let bestResults = [];
        let bestRotation = angles[0];

        for (let i = 0; i < angles.length; i++) {
            const angle = angles[i];
            if (i > 0) {
                onProgress?.({
                    stage: 'rotating',
                    progress: 0.1,
                    label: `Probando rotación ${angle}°...`
                });
            }
            const canvas = await preprocessImage(file, angle);
            const result = await worker.recognize(canvas);
            const parsed = parseServicesFromOcrText(result?.data?.text || '');
            // Immediately release canvas bitmap
            canvas.width = 0;
            canvas.height = 0;

            if (parsed.length > bestResults.length) {
                bestResults = parsed;
                bestRotation = angle;
            }
            // Stop early if we found a clear table of rows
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
