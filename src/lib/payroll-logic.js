import { data, getCategoryData, getPriceHour } from './data.js';

export function getEasterSunday(year) {
    const f = Math.floor,
          G = year % 19,
          C = f(year / 100),
          H = (C - f(C / 4) - f((8 * C + 13) / 25) + 19 * G + 15) % 30,
          I = H - f(H / 28) * (1 - f(29 / (H + 1)) * f((21 - G) / 11)),
          J = (year + f(year / 4) + I + 2 - C + f(C / 4)) % 7,
          L = I - J,
          month = 3 + f((L + 40) / 44),
          day = L + 28 - 31 * f(month / 4);
    return new Date(year, month - 1, day);
}

export function getHolidayInfo(dateObj, localHolidaysObj) {
    const y = dateObj.getFullYear();
    const m = dateObj.getMonth();
    const d = dateObj.getDate();
    const dateStr = formatDate(dateObj);
    
    if (localHolidaysObj && localHolidaysObj[dateStr]) return 'local';
    
    if (m === 11 && d === 25) return 'especial';
    if (m === 0 && d === 1) return 'especial';
    if (m === 5 && d === 24) return 'especial';
    
    const easter = getEasterSunday(y);
    const viernesSanto = new Date(easter);
    viernesSanto.setDate(easter.getDate() - 2);
    if (m === viernesSanto.getMonth() && d === viernesSanto.getDate()) return 'especial';
    
    const lunesPascua = new Date(easter);
    lunesPascua.setDate(easter.getDate() + 1);
    if (m === lunesPascua.getMonth() && d === lunesPascua.getDate()) return 'especial';
    
    const nonLocalDates = [[0, 6], [4, 1], [7, 15], [8, 11], [9, 12], [10, 1], [11, 6], [11, 8], [11, 26]];
    for (const [hm, hd] of nonLocalDates) {
        if (m === hm && d === hd) return 'no_local';
    }
    return null;
}

export function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return new Date(NaN);
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function generateNaturalMonth(year, month) {
    const dates = [];
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
        dates.push(new Date(year, month - 1, day, 0, 0, 0, 0));
    }
    return dates;
}

export function calculateShiftVariables(dateStr, timeStr, durationHours, prices, localHolidaysObj) {
    if (!timeStr || !durationHours || durationHours <= 0) {
        return { nightHours: 0, sundayHours: 0, fLocalHours: 0, fEspecialHours: 0, fNoLocalHours: 0 };
    }
    
    const [hours, minutes] = timeStr.split(':').map(Number);
    const start = parseLocalDate(dateStr);
    start.setHours(hours, minutes, 0, 0);
    
    const end = new Date(start.getTime() + durationHours * 3600000);
    
    let nightHours = 0;
    let sundayHours = 0;
    let fLocalHours = 0;
    let fEspecialHours = 0;
    let fNoLocalHours = 0;
    
    const stepMs = 60000;
    let current = new Date(start.getTime());
    
    while (current < end) {
        const h = current.getHours();
        const day = current.getDay();
        
        if (h >= 22 || h < 6) nightHours += 1/60;
        
        let minPrice = -1;
        let minuteCat = null;
        
        if (day === 0) {
            minPrice = prices.domingo;
            minuteCat = 'sunday';
        }
        
        const holType = getHolidayInfo(current, localHolidaysObj);
        const m = current.getMonth();
        const d = current.getDate();
        const isSpecialEve = (m === 11 && (d === 24 || d === 31) && h >= 22);
        
        if (isSpecialEve || holType === 'especial') {
            if (prices.especial > minPrice) { minPrice = prices.especial; minuteCat = 'especial'; }
        } else if (holType === 'local') {
            if (prices.local > minPrice) { minPrice = prices.local; minuteCat = 'local'; }
        } else if (holType === 'no_local') {
            if (prices.no_local > minPrice) { minPrice = prices.no_local; minuteCat = 'no_local'; }
        }
        
        if (minuteCat === 'sunday') sundayHours += 1/60;
        else if (minuteCat === 'especial') fEspecialHours += 1/60;
        else if (minuteCat === 'local') fLocalHours += 1/60;
        else if (minuteCat === 'no_local') fNoLocalHours += 1/60;
        
        current.setTime(current.getTime() + stepMs);
    }
    
    return {
        nightHours: Math.round(nightHours * 100) / 100,
        sundayHours: Math.round(sundayHours * 100) / 100,
        fLocalHours: Math.round(fLocalHours * 100) / 100,
        fEspecialHours: Math.round(fEspecialHours * 100) / 100,
        fNoLocalHours: Math.round(fNoLocalHours * 100) / 100
    };
}

export function generatePayrollCycle(year, month) {
    const dates = [];
    let startMonth = month - 2; 
    let startYear = year;
    if (startMonth < 0) {
        startMonth = 11;
        startYear -= 1;
    }
    
    const startDate = new Date(startYear, startMonth, 16);
    const endDate = new Date(year, month - 1, 15);
    
    let current = new Date(startDate);
    while (current <= endDate) {
        dates.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }
    
    return dates;
}

export function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function calculateTotals(shifts, localHolidays) {
    const totals = {
        ord_hours: 0,
        comp_hours: 0,
        night_hours: 0,
        sunday_hours: 0,
        f_local_hours: 0,
        f_especial_hours: 0,
        f_no_local_hours: 0,
        prolongation_mins: 0,
        diets: 0
    };

    const prices = {
        domingo: data.conceptos_comunes.precio_domingo,
        local: data.conceptos_comunes.precio_festivo_local,
        especial: data.conceptos_comunes.precio_festivo_especial,
        no_local: data.conceptos_comunes.precio_festivo_no_local
    };

    const accumulateShift = (dateStr, time, duration) => {
        const vars = calculateShiftVariables(dateStr, time, duration, prices, localHolidays);
        totals.night_hours += vars.nightHours;
        totals.sunday_hours += vars.sundayHours;
        totals.f_local_hours += vars.fLocalHours;
        totals.f_especial_hours += vars.fEspecialHours;
        totals.f_no_local_hours += vars.fNoLocalHours;
    };
    
    for (const [dateStr, shift] of Object.entries(shifts)) {
        if (!shift || shift.type === 'none') continue;
        
        const duration = Number(shift.duration) || 0;
        if (shift.type === 'ordinaria') totals.ord_hours += duration;
        if (shift.type === 'complementaria') totals.comp_hours += duration;
        
        totals.prolongation_mins += Number(shift.prolongation) || 0;
        totals.diets += Number(shift.diets) || 0;
        
        accumulateShift(dateStr, shift.time, duration);

        if (shift.extraShift && Number(shift.extraShift.duration) > 0) {
            const extraDuration = Number(shift.extraShift.duration);
            totals.comp_hours += extraDuration;
            accumulateShift(dateStr, shift.extraShift.time, extraDuration);
        }
    }

    const round2 = (n) => Math.round(n * 100) / 100;
    totals.ord_hours = round2(totals.ord_hours);
    totals.comp_hours = round2(totals.comp_hours);
    totals.night_hours = round2(totals.night_hours);
    totals.sunday_hours = round2(totals.sunday_hours);
    totals.f_local_hours = round2(totals.f_local_hours);
    totals.f_especial_hours = round2(totals.f_especial_hours);
    totals.f_no_local_hours = round2(totals.f_no_local_hours);

    return totals;
}

export function calculateFullPayroll({ totals, employee, irpfPercent = 0, isProrrateada = false }) {
    if (!employee || !employee.categoryKey) return null;
    const catData = getCategoryData(employee.categoryKey);
    if (!catData) return null;

    const trienioKey = String(employee.trienio ?? '0');
    const salarioBase = catData.salario_base || 0;
    const compFormacion = catData.comp_formacion || 0;
    const antiguedad = catData.trienios[trienioKey] || 0;
    const plusAsistencia = data.conceptos_comunes.plus_asistencia_puntualidad || 0;

    const basePagaExtra = salarioBase + compFormacion + antiguedad;
    const fijosSuma = basePagaExtra + plusAsistencia;

    const safeTotals = totals || {
        ord_hours: 0,
        comp_hours: 0,
        night_hours: 0,
        sunday_hours: 0,
        f_local_hours: 0,
        f_especial_hours: 0,
        f_no_local_hours: 0,
        prolongation_mins: 0,
        diets: 0
    };

    const p_hora = getPriceHour(employee.categoryKey, trienioKey);
    const p_nocturnidad = catData.precio_nocturnidad || 0;
    const p_domingo = data.conceptos_comunes.precio_domingo;
    const p_flocal = data.conceptos_comunes.precio_festivo_local;
    const p_fespecial = data.conceptos_comunes.precio_festivo_especial;
    const p_fnolocal = data.conceptos_comunes.precio_festivo_no_local;
    const p_dieta = data.conceptos_comunes.precio_dieta;

    const v_comp = safeTotals.comp_hours * p_hora;
    const prolongationHours = safeTotals.prolongation_mins / 60;
    const v_prolong = prolongationHours * p_hora;
    const v_night = safeTotals.night_hours * p_nocturnidad;
    const v_sunday = safeTotals.sunday_hours * p_domingo;
    const v_flocal = safeTotals.f_local_hours * p_flocal;
    const v_fespecial = safeTotals.f_especial_hours * p_fespecial;
    const v_fnolocal = safeTotals.f_no_local_hours * p_fnolocal;
    const v_diets = safeTotals.diets * p_dieta;

    const variablesSuma = v_comp + v_prolong + v_night + v_sunday + v_flocal + v_fespecial + v_fnolocal + v_diets;
    const variablesAcuenta = variablesSuma * 0.0404;
    const totalVariables = variablesSuma + variablesAcuenta;

    const aCuentaConvenio = (fijosSuma + variablesSuma) * 0.0404;
    const prorrataUnaPaga = (basePagaExtra * 1.0404) / 12;
    const prorrataMensualPagasExtras = prorrataUnaPaga * 2;

    let totalDevengado = fijosSuma + variablesSuma + aCuentaConvenio;
    if (isProrrateada) {
        totalDevengado += prorrataMensualPagasExtras;
    }

    const irpfRate = Math.max(0, Number(irpfPercent) || 0);
    const baseIRPF = totalDevengado;
    const baseCC = totalDevengado - v_prolong + (isProrrateada ? 0 : prorrataMensualPagasExtras);
    const baseAT = totalDevengado + (isProrrateada ? 0 : prorrataMensualPagasExtras);

    const dedIRPF = baseIRPF * (irpfRate / 100);
    const dedCC = baseCC * 0.047;
    const dedMEI = baseCC * 0.0015;
    const dedFP = baseAT * 0.0010;
    const dedDesempleo = baseAT * 0.0155;

    const totalDeducciones = dedIRPF + dedCC + dedMEI + dedFP + dedDesempleo;
    const liquido = totalDevengado - totalDeducciones;

    return {
        salarioBase,
        compFormacion,
        antiguedad,
        plusAsistencia,
        fijosSuma,
        rates: { p_hora, p_nocturnidad, p_domingo, p_flocal, p_fespecial, p_fnolocal, p_dieta },
        variables: {
            v_comp,
            v_prolong,
            prolongationHours,
            v_night,
            v_sunday,
            v_flocal,
            v_fespecial,
            v_fnolocal,
            v_diets
        },
        variablesSuma,
        variablesAcuenta,
        totalVariables,
        aCuentaConvenio,
        isProrrateada,
        prorrataUnaPaga,
        prorrataMensualPagasExtras,
        totalDevengado,
        irpfRate,
        baseIRPF,
        baseCC,
        baseAT,
        dedIRPF,
        dedCC,
        dedMEI,
        dedFP,
        dedDesempleo,
        totalDeducciones,
        liquido
    };
}
