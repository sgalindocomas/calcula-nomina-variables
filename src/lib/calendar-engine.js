import { data } from './data.js';
import {
    calculateShiftVariables,
    calculateTotals,
    formatDate,
    generateNaturalMonth,
    parseLocalDate
} from './payroll-logic.js';

export const ANNUAL_BASE_HOURS = 1596;

function toLocalDate(input) {
    if (input instanceof Date) {
        return new Date(input.getFullYear(), input.getMonth(), input.getDate(), 0, 0, 0, 0);
    }
    return parseLocalDate(input);
}

export function addDays(date, days) {
    const d = toLocalDate(date);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 0, 0, 0, 0);
}

export function diffDays(dateA, dateB) {
    const a = toLocalDate(dateA);
    const b = toLocalDate(dateB);
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
}

export function getYearStartDateStr(year) {
    return `${year}-01-01`;
}

export function getYearEndDateStr(year) {
    return `${year}-12-31`;
}

export function getMondayOfWeek(date) {
    const d = toLocalDate(date);
    const day = d.getDay();
    const offset = day === 0 ? -6 : 1 - day;
    return addDays(d, offset);
}

export function getMonthGridCells(year, month) {
    const days = generateNaturalMonth(year, month);
    const firstDay = days[0].getDay();
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;
    return { startOffset, days };
}

export function generatePatternDates({
    startDate,
    endDate,
    patternSlots,
    defaultTime = '07:00',
    defaultDuration = 24,
    defaultUnidad = '',
    alignToMonday = false
}) {
    if (!Array.isArray(patternSlots) || patternSlots.length === 0) return [];
    const start = toLocalDate(startDate);
    const end = toLocalDate(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

    const anchorMonday = alignToMonday ? getMondayOfWeek(start) : null;
    const results = [];
    let cur = start;
    let dayIndex = 0;

    while (cur <= end) {
        const slotIndex = alignToMonday
            ? diffDays(anchorMonday, cur) % patternSlots.length
            : dayIndex % patternSlots.length;
        const slot = patternSlots[slotIndex];
        if (slot && slot.active) {
            results.push({
                dateStr: formatDate(cur),
                time: slot.time || defaultTime || '07:00',
                duration: Number(slot.duration ?? defaultDuration) || 24,
                unidad: String(slot.unidad ?? defaultUnidad ?? '').trim()
            });
        }
        cur = addDays(cur, 1);
        dayIndex++;
    }

    return results;
}

export function generateEveryNDaysDates({
    startDate,
    endDate,
    intervalDays,
    time = '07:00',
    duration = 24,
    unidad = ''
}) {
    const step = Math.max(1, parseInt(intervalDays, 10) || 1);
    const start = toLocalDate(startDate);
    const end = toLocalDate(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

    const results = [];
    let cur = start;

    while (cur <= end) {
        results.push({
            dateStr: formatDate(cur),
            time: time || '07:00',
            duration: Number(duration) || 24,
            unidad: String(unidad || '').trim()
        });
        cur = addDays(cur, step);
    }

    return results;
}

export function generateMultiWeekDates({
    startDate,
    endDate,
    weeks,
    time = '07:00',
    duration = 24,
    unidad = ''
}) {
    if (!Array.isArray(weeks) || weeks.length === 0) return [];
    const start = toLocalDate(startDate);
    const end = toLocalDate(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

    const normalizedWeeks = weeks.map((w) => new Set((Array.isArray(w) ? w : []).map(Number)));
    if (!normalizedWeeks.some((s) => s.size > 0)) return [];

    const anchorMonday = getMondayOfWeek(start);
    const results = [];
    let cur = start;

    while (cur <= end) {
        const weekDiff = Math.floor(diffDays(anchorMonday, getMondayOfWeek(cur)) / 7);
        const weekSet = normalizedWeeks[weekDiff % normalizedWeeks.length];
        if (weekSet && weekSet.has(cur.getDay())) {
            results.push({
                dateStr: formatDate(cur),
                time: time || '07:00',
                duration: Number(duration) || 24,
                unidad: String(unidad || '').trim()
            });
        }
        cur = addDays(cur, 1);
    }

    return results;
}

export function createDefaultVacations() {
    return [
        { id: 'q1', label: '1', start: '', end: '' },
        { id: 'q2', label: '2', start: '', end: '' }
    ];
}

export function isDateInVacations(dateStr, vacations) {
    if (!dateStr || !Array.isArray(vacations)) return null;
    for (const v of vacations) {
        if (v && v.start && v.end && v.start <= v.end && dateStr >= v.start && dateStr <= v.end) {
            return v;
        }
    }
    return null;
}

export function getVacationPeriodDays(period) {
    if (!period || !period.start || !period.end || period.start > period.end) return 0;
    return diffDays(period.start, period.end) + 1;
}

export function countTotalVacationDays(vacations) {
    if (!Array.isArray(vacations)) return 0;
    const uniqueDays = new Set();
    for (const v of vacations) {
        if (!v || !v.start || !v.end || v.start > v.end) continue;
        let cur = toLocalDate(v.start);
        const end = toLocalDate(v.end);
        while (cur <= end) {
            uniqueDays.add(formatDate(cur));
            cur = addDays(cur, 1);
        }
    }
    return uniqueDays.size;
}

export function getEffectiveDayShift(dateStr, shifts, vacations) {
    if (!shifts) return null;
    const shift = shifts[dateStr];
    if (!shift || shift.type === 'none') return null;
    if (isDateInVacations(dateStr, vacations) && shift.source === 'pattern') {
        return null;
    }
    return shift;
}

export function extractPeriodShifts(dates, shifts, vacations) {
    const result = {};
    if (!Array.isArray(dates)) return result;
    for (const d of dates) {
        const dateStr = formatDate(d);
        const effective = getEffectiveDayShift(dateStr, shifts, vacations);
        if (effective) {
            result[dateStr] = effective;
        }
    }
    return result;
}

export function getShiftIntervals(dateStr, shift) {
    if (!dateStr || !shift || shift.type === 'none') return [];
    const intervals = [];

    const durationHours = Number(shift.duration) || 0;
    if (durationHours > 0) {
        const [hours, minutes] = String(shift.time || '07:00').split(':').map(Number);
        const start = parseLocalDate(dateStr);
        start.setHours(hours || 0, minutes || 0, 0, 0);
        const prolongationMins = Math.max(0, Number(shift.prolongation) || 0);
        const end = new Date(start.getTime() + durationHours * 3600000 + prolongationMins * 60000);
        intervals.push({
            dateStr,
            start,
            end,
            type: shift.type
        });
    }

    if (shift.extraShift && Number(shift.extraShift.duration) > 0) {
        const [exH, exM] = String(shift.extraShift.time || '19:00').split(':').map(Number);
        const exStart = parseLocalDate(dateStr);
        exStart.setHours(exH || 0, exM || 0, 0, 0);
        const exEnd = new Date(exStart.getTime() + Number(shift.extraShift.duration) * 3600000);
        intervals.push({
            dateStr,
            start: exStart,
            end: exEnd,
            type: 'complementaria'
        });
    }

    return intervals;
}

export function findRestViolations({ targetDates, nextShifts, vacations, minRestHours = 12 }) {
    if (!Array.isArray(targetDates) || targetDates.length === 0 || !nextShifts) return null;

    const targetSet = new Set(targetDates.filter(Boolean));
    if (targetSet.size === 0) return null;

    const candidateDates = new Set();
    for (const tStr of targetSet) {
        const base = parseLocalDate(tStr);
        if (Number.isNaN(base.getTime())) continue;
        for (let offset = -2; offset <= 2; offset++) {
            candidateDates.add(formatDate(addDays(base, offset)));
        }
    }

    const intervals = [];
    for (const dStr of candidateDates) {
        const eff = getEffectiveDayShift(dStr, nextShifts, vacations);
        if (eff) {
            intervals.push(...getShiftIntervals(dStr, eff));
        }
    }

    intervals.sort((a, b) => {
        const startDiff = a.start.getTime() - b.start.getTime();
        if (startDiff !== 0) return startDiff;
        return a.end.getTime() - b.end.getTime();
    });

    const minRestMins = minRestHours * 60;
    let worst = null;

    for (let i = 0; i < intervals.length - 1; i++) {
        const prev = intervals[i];
        const next = intervals[i + 1];
        if (!targetSet.has(prev.dateStr) && !targetSet.has(next.dateStr)) continue;

        const gapMinutes = Math.round((next.start.getTime() - prev.end.getTime()) / 60000);
        if (gapMinutes < minRestMins) {
            let relation;
            if (gapMinutes < 0) {
                relation = 'overlap';
            } else if (targetSet.has(next.dateStr)) {
                relation = 'after_previous';
            } else {
                relation = 'before_next';
            }

            if (!worst || gapMinutes < worst.gapMinutes) {
                worst = {
                    relation,
                    gapMinutes,
                    prevInterval: prev,
                    nextInterval: next
                };
            }
        }
    }

    return worst;
}

export function generateFullYearDates(year) {
    const dates = [];
    let cur = new Date(year, 0, 1, 0, 0, 0, 0);
    const end = new Date(year, 11, 31, 0, 0, 0, 0);
    while (cur <= end) {
        dates.push(cur);
        cur = addDays(cur, 1);
    }
    return dates;
}

export function countVacationDaysInYear(year, vacations) {
    if (!Array.isArray(vacations) || vacations.length === 0) return 0;
    const yearDates = generateFullYearDates(year);
    let count = 0;
    for (const d of yearDates) {
        if (isDateInVacations(formatDate(d), vacations)) {
            count++;
        }
    }
    return count;
}

export function calculateAnnualSummary({
    year,
    shifts,
    vacations,
    localHolidays,
    annualBaseHours = ANNUAL_BASE_HOURS
}) {
    const round2 = (n) => Math.round(n * 100) / 100;
    const yearDates = generateFullYearDates(year);
    const yearShifts = extractPeriodShifts(yearDates, shifts, vacations);
    const totals = calculateTotals(yearShifts, localHolidays);

    const prices = {
        domingo: data.conceptos_comunes.precio_domingo,
        local: data.conceptos_comunes.precio_festivo_local,
        especial: data.conceptos_comunes.precio_festivo_especial,
        no_local: data.conceptos_comunes.precio_festivo_no_local
    };

    let ordinaryShiftsCount = 0;
    let compShiftsCount = 0;
    const holidayShifts = [];

    const sortedEntries = Object.entries(yearShifts).sort(([a], [b]) => a.localeCompare(b));
    for (const [dateStr, shift] of sortedEntries) {
        if (shift.type === 'ordinaria') ordinaryShiftsCount++;
        if (shift.type === 'complementaria') compShiftsCount++;
        const hasExtra = Boolean(shift.extraShift && Number(shift.extraShift.duration) > 0);
        if (hasExtra) compShiftsCount++;

        const v1 = calculateShiftVariables(dateStr, shift.time, shift.duration, prices, localHolidays);
        const v2 = hasExtra
            ? calculateShiftVariables(dateStr, shift.extraShift.time, shift.extraShift.duration, prices, localHolidays)
            : null;

        const fEspecialHours = round2(v1.fEspecialHours + (v2?.fEspecialHours || 0));
        const fNoLocalHours = round2(v1.fNoLocalHours + (v2?.fNoLocalHours || 0));
        const fLocalHours = round2(v1.fLocalHours + (v2?.fLocalHours || 0));
        const totalHolidayHours = round2(fEspecialHours + fNoLocalHours + fLocalHours);

        if (totalHolidayHours > 0) {
            const primaryHolidayType = fEspecialHours > 0
                ? 'especial'
                : fLocalHours > 0
                    ? 'local'
                    : 'no_local';

            holidayShifts.push({
                dateStr,
                shiftType: shift.type,
                duration: Number(shift.duration) || 0,
                extraDuration: hasExtra ? Number(shift.extraShift.duration) : 0,
                unidad: shift.unidad || '',
                fEspecialHours,
                fNoLocalHours,
                fLocalHours,
                totalHolidayHours,
                primaryHolidayType
            });
        }
    }

    const vacationDaysInYear = countVacationDaysInYear(year, vacations);

    const monthlyBreakdown = [];
    for (let month = 1; month <= 12; month++) {
        const mDates = generateNaturalMonth(year, month);
        const mShifts = extractPeriodShifts(mDates, shifts, vacations);
        const mTotals = calculateTotals(mShifts, localHolidays);
        monthlyBreakdown.push({
            month,
            ordHours: mTotals.ord_hours,
            compHours: mTotals.comp_hours,
            holidayHours: round2(mTotals.f_especial_hours + mTotals.f_no_local_hours + mTotals.f_local_hours),
            nightHours: mTotals.night_hours,
            sundayHours: mTotals.sunday_hours,
            diets: mTotals.diets,
            prolongationMins: mTotals.prolongation_mins,
            shiftCount: Object.keys(mShifts).length
        });
    }

    const ordinaryHours = totals.ord_hours;
    const compHours = totals.comp_hours;
    const prolongationHours = round2(totals.prolongation_mins / 60);
    const totalWorkedHours = round2(ordinaryHours + compHours + prolongationHours);
    const diffHours = round2(ordinaryHours - annualBaseHours);
    const status = diffHours > 0 ? 'excess' : diffHours < 0 ? 'deficit' : 'exact';
    const progressPct = annualBaseHours > 0 ? round2((ordinaryHours / annualBaseHours) * 100) : 0;

    return {
        year,
        annualBaseHours,
        ordinaryHours,
        ordinaryShiftsCount,
        compHours,
        compShiftsCount,
        prolongationMins: totals.prolongation_mins,
        prolongationHours,
        totalWorkedHours,
        diffHours,
        status,
        progressPct,
        nightHours: totals.night_hours,
        sundayHours: totals.sunday_hours,
        fLocalHours: totals.f_local_hours,
        fEspecialHours: totals.f_especial_hours,
        fNoLocalHours: totals.f_no_local_hours,
        totalHolidayHours: round2(totals.f_local_hours + totals.f_especial_hours + totals.f_no_local_hours),
        diets: totals.diets,
        vacationDaysInYear,
        holidayShifts,
        monthlyBreakdown
    };
}
