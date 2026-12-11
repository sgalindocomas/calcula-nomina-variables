import { createDefaultVacations, getEffectiveDayShift } from './calendar-engine.js';

const STORAGE_KEY = 'mi_calendario_v1';

function createInitialState() {
    return {
        isConfigured: false,
        privacyBannerDismissed: false,
        profile: {
            categoryKey: '',
            trienio: '0',
            shiftDuration: 24,
            startTime: '07:00',
            defaultUnidad: '',
            irpf: 12,
            isProrrateada: false
        },
        shifts: {},
        vacations: createDefaultVacations(),
        localHolidays: {}
    };
}

function loadInitialState() {
    const defaults = createInitialState();
    if (typeof window === 'undefined') return defaults;
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        return {
            isConfigured: Boolean(parsed.isConfigured),
            privacyBannerDismissed: Boolean(parsed.privacyBannerDismissed),
            profile: {
                ...defaults.profile,
                ...(parsed.profile || {})
            },
            shifts: parsed.shifts && typeof parsed.shifts === 'object' ? parsed.shifts : {},
            vacations: Array.isArray(parsed.vacations) && parsed.vacations.length > 0
                ? parsed.vacations
                : createDefaultVacations(),
            localHolidays: parsed.localHolidays && typeof parsed.localHolidays === 'object' ? parsed.localHolidays : {}
        };
    } catch {
        return defaults;
    }
}

export const calendarStore = $state(loadInitialState());

export function saveCalendarStore() {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            isConfigured: calendarStore.isConfigured,
            privacyBannerDismissed: calendarStore.privacyBannerDismissed,
            profile: calendarStore.profile,
            shifts: calendarStore.shifts,
            vacations: calendarStore.vacations,
            localHolidays: calendarStore.localHolidays
        }));
    } catch (err) {
        console.warn('No se pudo guardar el calendario en localStorage:', err);
    }
}

export function completeSetup() {
    calendarStore.isConfigured = true;
    saveCalendarStore();
}

export function dismissPrivacyBanner() {
    calendarStore.privacyBannerDismissed = true;
    saveCalendarStore();
}

export function applyGeneratedShifts(generatedList, { mode = 'replace_pattern', rangeStart, rangeEnd } = {}) {
    if (mode === 'replace_pattern' && rangeStart && rangeEnd) {
        for (const dateStr of Object.keys(calendarStore.shifts)) {
            const shift = calendarStore.shifts[dateStr];
            if (dateStr >= rangeStart && dateStr <= rangeEnd && shift?.source === 'pattern') {
                delete calendarStore.shifts[dateStr];
            }
        }
    }

    let addedCount = 0;
    for (const item of generatedList) {
        const existing = calendarStore.shifts[item.dateStr];
        if (existing && existing.source === 'manual') {
            continue;
        }
        if (mode === 'append' && existing && existing.type !== 'none') {
            continue;
        }
        calendarStore.shifts[item.dateStr] = {
            type: 'ordinaria',
            time: item.time,
            duration: Number(item.duration) || 24,
            unidad: item.unidad || '',
            prolongation: 0,
            diets: 0,
            source: 'pattern',
            note: '',
            extraShift: null
        };
        addedCount++;
    }

    saveCalendarStore();
    return addedCount;
}

export function clearShiftsInRange(rangeStart, rangeEnd, includeManual = false) {
    let removed = 0;
    for (const dateStr of Object.keys(calendarStore.shifts)) {
        if (rangeStart && dateStr < rangeStart) continue;
        if (rangeEnd && dateStr > rangeEnd) continue;
        const shift = calendarStore.shifts[dateStr];
        if (includeManual || shift?.source === 'pattern') {
            delete calendarStore.shifts[dateStr];
            removed++;
        }
    }
    saveCalendarStore();
    return removed;
}

function normalizeShift(shiftData) {
    return {
        type: shiftData.type,
        time: shiftData.time || calendarStore.profile.startTime || '07:00',
        duration: Number(shiftData.duration) || calendarStore.profile.shiftDuration || 24,
        unidad: String(shiftData.unidad || '').trim(),
        prolongation: Math.max(0, parseInt(shiftData.prolongation, 10) || 0),
        diets: Math.max(0, Math.min(2, parseInt(shiftData.diets, 10) || 0)),
        source: 'manual',
        note: String(shiftData.note || '').trim(),
        extraShift: shiftData.extraShift && Number(shiftData.extraShift.duration) > 0
            ? {
                time: shiftData.extraShift.time || '19:00',
                duration: Number(shiftData.extraShift.duration),
                unidad: String(shiftData.extraShift.unidad || '').trim()
            }
            : null
    };
}

export function setDayShift(dateStr, shiftData) {
    if (!dateStr) return;
    if (!shiftData || shiftData.type === 'none') {
        delete calendarStore.shifts[dateStr];
    } else {
        calendarStore.shifts[dateStr] = normalizeShift(shiftData);
    }
    saveCalendarStore();
}

export function moveOrSwapShift(sourceDateStr, targetDateStr, shiftData, conflictMode = 'swap') {
    if (!sourceDateStr || !targetDateStr || sourceDateStr === targetDateStr) {
        setDayShift(sourceDateStr, shiftData);
        return 'saved';
    }

    const effectiveTarget = getEffectiveDayShift(
        targetDateStr,
        calendarStore.shifts,
        calendarStore.vacations
    );

    if (conflictMode === 'swap' && effectiveTarget) {
        calendarStore.shifts[sourceDateStr] = {
            ...effectiveTarget,
            source: 'manual'
        };
        calendarStore.shifts[targetDateStr] = normalizeShift(shiftData);
        saveCalendarStore();
        return 'swapped';
    }

    delete calendarStore.shifts[sourceDateStr];
    calendarStore.shifts[targetDateStr] = normalizeShift(shiftData);
    saveCalendarStore();
    return 'moved';
}

export function removeDayShift(dateStr) {
    if (!dateStr) return;
    delete calendarStore.shifts[dateStr];
    saveCalendarStore();
}

export function quickToggleExtra(dateStr) {
    if (!dateStr) return false;
    const existing = calendarStore.shifts[dateStr];
    if (existing && existing.type !== 'none') {
        if (existing.type === 'complementaria' && existing.source === 'manual' && !existing.diets && !existing.prolongation) {
            delete calendarStore.shifts[dateStr];
            saveCalendarStore();
            return 'removed';
        }
        return 'occupied';
    }

    calendarStore.shifts[dateStr] = {
        type: 'complementaria',
        time: calendarStore.profile.startTime || '07:00',
        duration: Number(calendarStore.profile.shiftDuration) || 24,
        unidad: String(calendarStore.profile.defaultUnidad || '').trim(),
        prolongation: 0,
        diets: 0,
        source: 'manual',
        note: '',
        extraShift: null
    };
    saveCalendarStore();
    return 'added';
}

export function quickCycleDiet(dateStr) {
    if (!dateStr) return null;
    const existing = calendarStore.shifts[dateStr];
    if (!existing || existing.type === 'none') return 'no_shift';

    const nextDiet = ((Number(existing.diets) || 0) + 1) % 3;
    calendarStore.shifts[dateStr] = {
        ...existing,
        diets: nextDiet,
        source: 'manual'
    };
    saveCalendarStore();
    return nextDiet;
}

export function toggleLocalHoliday(dateStr, isHoliday) {
    if (!dateStr) return;
    if (isHoliday) {
        calendarStore.localHolidays[dateStr] = true;
    } else {
        delete calendarStore.localHolidays[dateStr];
    }
    saveCalendarStore();
}
