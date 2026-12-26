/**
 * Shared localStorage helpers for detailed meal-allowance diets (/dietas),
 * so both Dietas.svelte and Calendario (MonthCalendar / DayEventModal)
 * read and link the exact same records.
 */

export const DIETAS_STORAGE_KEY = 'dietas_prototype_entries_v1';

export function makeDietaId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyService(overrides = {}) {
    return {
        id: makeDietaId(),
        afectado: '',
        horaInicio: '',
        horaFin: '',
        lugarFin: '',
        ...overrides
    };
}

/**
 * Load saved diets from localStorage.
 * Automatically migrates legacy flat single-service entries into the
 * grouped structure: { id, date, dietType, services: [...] }.
 */
export function loadSavedDiets() {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(DIETAS_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];

        const byKey = new Map();
        for (const item of parsed) {
            if (!item || !item.date) continue;
            const dietType = item.dietType === 'nocturna' ? 'nocturna' : 'diurna';
            const key = `${item.date}|${dietType}`;
            if (!byKey.has(key)) {
                byKey.set(key, {
                    id: item.id || makeDietaId(),
                    date: item.date,
                    dietType,
                    services: []
                });
            }
            const target = byKey.get(key);
            if (Array.isArray(item.services)) {
                for (const s of item.services) {
                    target.services.push(createEmptyService({
                        id: s.id || makeDietaId(),
                        afectado: s.afectado || '',
                        horaInicio: s.horaInicio || '',
                        horaFin: s.horaFin || '',
                        lugarFin: s.lugarFin || ''
                    }));
                }
            } else if (item.afectado || item.horaInicio) {
                target.services.push(createEmptyService({
                    id: item.id || makeDietaId(),
                    afectado: item.afectado || '',
                    horaInicio: item.horaInicio || '',
                    horaFin: item.horaFin || '',
                    lugarFin: item.lugarFin || ''
                }));
            }
        }
        return Array.from(byKey.values());
    } catch {
        return [];
    }
}

export function saveDiets(diets) {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(DIETAS_STORAGE_KEY, JSON.stringify(diets));
    } catch {
        // Ignore storage quota errors
    }
}

/**
 * Return diets registered in /dietas for a specific YYYY-MM-DD date.
 */
export function getDietsForDate(dateStr, diets = []) {
    if (!dateStr || !Array.isArray(diets)) {
        return { diets: [], diurna: null, nocturna: null, count: 0, totalServices: 0 };
    }
    const matched = diets
        .filter((d) => d && d.date === dateStr && Array.isArray(d.services) && d.services.length > 0)
        .sort((a, b) => (a.dietType === 'diurna' ? -1 : b.dietType === 'diurna' ? 1 : 0));

    const diurna = matched.find((d) => d.dietType === 'diurna') || null;
    const nocturna = matched.find((d) => d.dietType === 'nocturna') || null;
    const totalServices = matched.reduce((acc, d) => acc + d.services.length, 0);

    return {
        diets: matched,
        diurna,
        nocturna,
        count: matched.length,
        totalServices
    };
}

/**
 * Build a direct link to the /dietas detail view for a given date (and optional type).
 */
export function buildDietasUrl(dateStr, dietType = '') {
    const params = new URLSearchParams();
    if (dateStr) params.set('fecha', dateStr);
    if (dietType === 'diurna' || dietType === 'nocturna') params.set('tipo', dietType);
    const qs = params.toString();
    return qs ? `./dietas.html?${qs}` : './dietas.html';
}
