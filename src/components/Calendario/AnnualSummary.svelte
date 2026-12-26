<script>
    import { ANNUAL_BASE_HOURS, calculateAnnualSummary } from '../../lib/calendar-engine.js';
    import { parseLocalDate } from '../../lib/payroll-logic.js';
    import { calendarStore } from '../../lib/calendar-store.svelte.js';
    import { t } from '../../lib/i18n/index.svelte.js';

    let {
        year,
        onChangeYear = null,
        onJumpToMonth = null
    } = $props();

    const numFmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
    const fmt = (n) => numFmt.format(n || 0);

    let summary = $derived(
        calculateAnnualSummary({
            year,
            shifts: calendarStore.shifts,
            vacations: calendarStore.vacations,
            localHolidays: calendarStore.localHolidays,
            annualBaseHours: ANNUAL_BASE_HOURS
        })
    );

    let monthShort = $derived([
        t('common.months_short.1'), t('common.months_short.2'), t('common.months_short.3'),
        t('common.months_short.4'), t('common.months_short.5'), t('common.months_short.6'),
        t('common.months_short.7'), t('common.months_short.8'), t('common.months_short.9'),
        t('common.months_short.10'), t('common.months_short.11'), t('common.months_short.12')
    ]);

    let clampedBarWidth = $derived(Math.min(100, Math.max(0, summary.progressPct)));

    function formatProlong(mins) {
        if (!mins || mins <= 0) return '0 min';
        if (mins < 60) return `${mins} min`;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return m > 0 ? `${h} h ${m} m` : `${h} h`;
    }

    function formatHolidayDate(dateStr) {
        const d = parseLocalDate(dateStr);
        return `${String(d.getDate()).padStart(2, '0')} ${monthShort[d.getMonth()]}`;
    }

    function holidayTypeLabel(type) {
        if (type === 'especial') return t('cal.calendar.legend_fespec');
        if (type === 'local') return t('cal.calendar.legend_flocal');
        return t('cal.calendar.legend_fnolocal');
    }
</script>

<div class="as-wrap">
    <!-- Year Navigator -->
    <div class="as-header-bar">
        <button
            type="button"
            class="as-year-btn"
            aria-label={String(year - 1)}
            onclick={() => onChangeYear && onChangeYear(year - 1)}
        >
            ‹
        </button>

        <div class="as-title-block">
            <h2 class="as-title">{t('cal.summary.title')} {year}</h2>
            <p class="as-subtitle">{t('cal.summary.subtitle', { base: fmt(summary.annualBaseHours) })}</p>
        </div>

        <button
            type="button"
            class="as-year-btn"
            aria-label={String(year + 1)}
            onclick={() => onChangeYear && onChangeYear(year + 1)}
        >
            ›
        </button>
    </div>

    <!-- Hero Card: Jornada Básica Anual (1.596 h) -->
    <section class="as-hero-card">
        <div class="as-hero-top">
            <div>
                <span class="as-hero-label">{t('cal.summary.annual_journey')}</span>
                <div class="as-hero-numbers">
                    <strong class="as-hero-val">{fmt(summary.ordinaryHours)} h</strong>
                    <span class="as-hero-base">/ {fmt(summary.annualBaseHours)} h</span>
                </div>
                <span class="as-hero-sub">{t('cal.summary.ord_shifts', { count: summary.ordinaryShiftsCount })}</span>
            </div>
            <span class="as-pct-pill">{fmt(summary.progressPct)}%</span>
        </div>

        <div
            class="as-progress-track"
            role="progressbar"
            aria-valuenow={Math.round(summary.ordinaryHours)}
            aria-valuemin="0"
            aria-valuemax={summary.annualBaseHours}
            aria-label={t('cal.summary.annual_journey')}
        >
            <div
                class="as-progress-fill"
                class:is-excess={summary.status === 'excess'}
                class:is-deficit={summary.status === 'deficit'}
                class:is-exact={summary.status === 'exact'}
                style={`width: ${clampedBarWidth}%`}
            ></div>
        </div>

        <div
            class="as-status-banner"
            class:is-excess={summary.status === 'excess'}
            class:is-deficit={summary.status === 'deficit'}
            class:is-exact={summary.status === 'exact'}
        >
            {#if summary.status === 'excess'}
                ⚠️ {t('cal.summary.status_excess', { hours: fmt(summary.diffHours) })}
            {:else if summary.status === 'deficit'}
                ℹ️ {t('cal.summary.status_deficit', { hours: fmt(Math.abs(summary.diffHours)) })}
            {:else}
                ✅ {t('cal.summary.status_exact')}
            {/if}
        </div>
    </section>

    <!-- KPI Grid -->
    <div class="as-kpi-grid">
        <div class="as-kpi-card is-comp">
            <span class="as-kpi-label">{t('cal.summary.comp_hours')}</span>
            <strong class="as-kpi-val" style="color: var(--color-secondary);">{fmt(summary.compHours)} h</strong>
            <span class="as-kpi-sub">{t('cal.summary.comp_shifts', { count: summary.compShiftsCount })}</span>
        </div>

        <div class="as-kpi-card">
            <span class="as-kpi-label">{t('cal.summary.total_worked')}</span>
            <strong class="as-kpi-val">{fmt(summary.totalWorkedHours)} h</strong>
            <span class="as-kpi-sub">{t('cal.summary.base_label', { base: fmt(summary.annualBaseHours) })}</span>
        </div>

        <div class="as-kpi-card">
            <span class="as-kpi-label">{t('cal.summary.prolongation')}</span>
            <strong class="as-kpi-val">{formatProlong(summary.prolongationMins)}</strong>
        </div>

        <div class="as-kpi-card">
            <span class="as-kpi-label">{t('cal.summary.night_hours')}</span>
            <strong class="as-kpi-val">{fmt(summary.nightHours)} h</strong>
        </div>

        <div class="as-kpi-card">
            <span class="as-kpi-label">{t('cal.summary.sunday_hours')}</span>
            <strong class="as-kpi-val">{fmt(summary.sundayHours)} h</strong>
        </div>

        <div class="as-kpi-card">
            <span class="as-kpi-label">{t('cal.summary.diets')}</span>
            <strong class="as-kpi-val">{summary.diets}</strong>
        </div>

        <div class="as-kpi-card is-vac">
            <span class="as-kpi-label">{t('cal.summary.vacations', { year })}</span>
            <strong class="as-kpi-val" style="color: #047857;">{t('cal.summary.days_unit', { count: summary.vacationDaysInYear })}</strong>
        </div>
    </div>

    <!-- 2-Column Section on Desktop: Holiday Shifts + Monthly Breakdown -->
    <div class="as-panels-grid">
        <!-- Holiday Shifts -->
        <section class="as-panel">
            <div class="as-panel-head">
                <h3>{t('cal.summary.holidays_title')}</h3>
                <span class="as-count-pill">
                    {t('cal.summary.holidays_count', {
                        count: summary.holidayShifts.length,
                        hours: fmt(summary.totalHolidayHours)
                    })}
                </span>
            </div>

            <div class="as-hol-types">
                <span class="as-hol-pill fesp">{t('cal.calendar.legend_fespec')}: <strong>{fmt(summary.fEspecialHours)} h</strong></span>
                <span class="as-hol-pill fnoloc">{t('cal.calendar.legend_fnolocal')}: <strong>{fmt(summary.fNoLocalHours)} h</strong></span>
                <span class="as-hol-pill floc">{t('cal.calendar.legend_flocal')}: <strong>{fmt(summary.fLocalHours)} h</strong></span>
            </div>

            {#if summary.holidayShifts.length === 0}
                <p class="as-empty">{t('cal.summary.holidays_empty', { year })}</p>
            {:else}
                <div class="as-hol-list">
                    {#each summary.holidayShifts as item (item.dateStr)}
                        <div class="as-hol-row">
                            <div class="as-hol-left">
                                <span class="as-hol-date">{formatHolidayDate(item.dateStr)}</span>
                                <span
                                    class="as-hol-badge"
                                    class:fesp={item.primaryHolidayType === 'especial'}
                                    class:floc={item.primaryHolidayType === 'local'}
                                    class:fnoloc={item.primaryHolidayType === 'no_local'}
                                >
                                    {holidayTypeLabel(item.primaryHolidayType)}
                                </span>
                                <span class="as-hol-meta">
                                    {item.shiftType === 'complementaria' ? t('cal.modal.shift_comp') : t('cal.modal.shift_ord')}
                                    {#if item.unidad}· {item.unidad}{/if}
                                </span>
                            </div>
                            <strong class="as-hol-hours">{fmt(item.totalHolidayHours)} h</strong>
                        </div>
                    {/each}
                </div>
            {/if}
        </section>

        <!-- Monthly Breakdown -->
        <section class="as-panel">
            <div class="as-panel-head">
                <h3>{t('cal.summary.monthly_title')}</h3>
            </div>

            <div class="as-month-table">
                <div class="as-month-hdr">
                    <span>{t('cal.summary.col_month')}</span>
                    <span class="text-right">{t('cal.summary.col_ord')}</span>
                    <span class="text-right">{t('cal.summary.col_comp')}</span>
                    <span class="text-right">{t('cal.summary.col_hol')}</span>
                    <span class="text-right">{t('cal.summary.col_diets')}</span>
                </div>

                {#each summary.monthlyBreakdown as row (row.month)}
                    <button
                        type="button"
                        class="as-month-row"
                        class:is-empty={row.shiftCount === 0}
                        title={t('cal.summary.view_month_tip')}
                        onclick={() => onJumpToMonth && onJumpToMonth(year, row.month)}
                    >
                        <span class="as-m-name">{monthShort[row.month - 1]}</span>
                        <span class="as-m-val">{fmt(row.ordHours)}h</span>
                        <span class="as-m-val" class:is-blue={row.compHours > 0}>{fmt(row.compHours)}h</span>
                        <span class="as-m-val">{fmt(row.holidayHours)}h</span>
                        <span class="as-m-val">{row.diets}</span>
                    </button>
                {/each}
            </div>
        </section>
    </div>
</div>

<style>
    .as-wrap {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .as-header-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.6rem 0.75rem;
    }

    .as-year-btn {
        width: 38px;
        height: 38px;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-surface);
        color: var(--color-text);
        font-size: 1.4rem;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }

    .as-year-btn:hover {
        border-color: var(--color-primary);
        color: var(--color-primary);
    }

    .as-title-block {
        text-align: center;
    }

    .as-title {
        font-size: 1.15rem;
        margin-bottom: 0.1rem;
    }

    .as-subtitle {
        font-size: 0.78rem;
        color: var(--color-text-muted);
    }

    .as-hero-card {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 1rem 1.15rem;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    }

    .as-hero-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.75rem;
    }

    .as-hero-label {
        font-size: 0.82rem;
        font-weight: 700;
        color: var(--color-text-muted);
        display: block;
    }

    .as-hero-numbers {
        display: flex;
        align-items: baseline;
        gap: 0.4rem;
        margin-top: 0.15rem;
    }

    .as-hero-val {
        font-size: 1.85rem;
        font-weight: 900;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
        line-height: 1.1;
    }

    .as-hero-base {
        font-size: 0.95rem;
        font-weight: 700;
        color: var(--color-text-muted);
        font-variant-numeric: tabular-nums;
    }

    .as-hero-sub {
        font-size: 0.78rem;
        color: var(--color-text-muted);
        display: block;
        margin-top: 0.2rem;
    }

    .as-pct-pill {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        padding: 0.25rem 0.7rem;
        font-size: 0.85rem;
        font-weight: 800;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
    }

    .as-progress-track {
        width: 100%;
        height: 10px;
        background: var(--color-border);
        border-radius: var(--radius-full);
        overflow: hidden;
    }

    .as-progress-fill {
        height: 100%;
        border-radius: var(--radius-full);
        transition: width 0.3s ease;
    }

    .as-progress-fill.is-deficit { background: var(--color-secondary); }
    .as-progress-fill.is-excess { background: var(--color-primary); }
    .as-progress-fill.is-exact { background: var(--color-success); }

    .as-status-banner {
        padding: 0.55rem 0.8rem;
        border-radius: var(--radius-sm);
        font-size: 0.85rem;
        font-weight: 700;
    }

    .as-status-banner.is-deficit {
        background: var(--color-secondary-light);
        color: #1e40af;
        border: 1px solid #bfdbfe;
    }

    .as-status-banner.is-excess {
        background: #fff3cd;
        color: #856404;
        border: 1px solid #ffeeba;
    }

    .as-status-banner.is-exact {
        background: var(--color-vacation-light);
        color: #065f46;
        border: 1px solid #a7f3d0;
    }

    .as-kpi-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.55rem;
    }

    @media (min-width: 640px) {
        .as-kpi-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    }

    @media (min-width: 900px) {
        .as-kpi-grid {
            grid-template-columns: repeat(4, minmax(0, 1fr));
        }
    }

    .as-kpi-card {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.7rem 0.8rem;
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
    }

    .as-kpi-card.is-comp {
        background: var(--color-secondary-light);
        border-color: #bfdbfe;
    }

    .as-kpi-card.is-vac {
        background: var(--color-vacation-light);
        border-color: #a7f3d0;
    }

    .as-kpi-label {
        font-size: 0.74rem;
        font-weight: 700;
        color: var(--color-text-muted);
    }

    .as-kpi-val {
        font-size: 1.15rem;
        font-weight: 800;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
    }

    .as-kpi-sub {
        font-size: 0.72rem;
        color: var(--color-text-muted);
    }

    .as-panels-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 1rem;
        align-items: start;
    }

    @media (min-width: 820px) {
        .as-panels-grid {
            grid-template-columns: 1fr 1fr;
        }
    }

    .as-panel {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.95rem;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    }

    .as-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        flex-wrap: wrap;
        border-bottom: 1px solid var(--color-border);
        padding-bottom: 0.5rem;
    }

    .as-panel-head h3 {
        font-size: 1rem;
        margin-bottom: 0;
    }

    .as-count-pill {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        padding: 0.2rem 0.6rem;
        font-size: 0.75rem;
        font-weight: 700;
        color: var(--color-text);
    }

    .as-hol-types {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .as-hol-pill {
        font-size: 0.74rem;
        padding: 0.25rem 0.55rem;
        border-radius: var(--radius-sm);
        background: var(--color-surface);
        border: 1px solid var(--color-border);
    }

    .as-hol-pill.fesp { border-left: 3px solid var(--color-festivo-especial); }
    .as-hol-pill.fnoloc { border-left: 3px solid var(--color-festivo-nolocal); }
    .as-hol-pill.floc { border-left: 3px solid var(--color-festivo-local); }

    .as-empty {
        font-size: 0.85rem;
        color: var(--color-text-muted);
        text-align: center;
        padding: 1rem 0.5rem;
    }

    .as-hol-list {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        max-height: 360px;
        overflow-y: auto;
    }

    .as-hol-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.5rem 0.65rem;
    }

    .as-hol-left {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.35rem;
        min-width: 0;
    }

    .as-hol-date {
        font-weight: 800;
        font-size: 0.82rem;
        color: var(--color-text);
        min-width: 52px;
    }

    .as-hol-badge {
        font-size: 0.7rem;
        font-weight: 700;
        padding: 0.12rem 0.45rem;
        border-radius: var(--radius-full);
        color: white;
    }

    .as-hol-badge.fesp { background: var(--color-festivo-especial); }
    .as-hol-badge.floc { background: var(--color-festivo-local); }
    .as-hol-badge.fnoloc { background: var(--color-festivo-nolocal); }

    .as-hol-meta {
        font-size: 0.75rem;
        color: var(--color-text-muted);
    }

    .as-hol-hours {
        font-size: 0.85rem;
        font-weight: 800;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
    }

    .as-month-table {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
    }

    .as-month-hdr,
    .as-month-row {
        display: grid;
        grid-template-columns: 1.15fr 1fr 1fr 1fr 0.8fr;
        gap: 0.3rem;
        align-items: center;
        padding: 0.45rem 0.6rem;
    }

    .as-month-hdr {
        font-size: 0.72rem;
        font-weight: 800;
        color: var(--color-text-muted);
        text-transform: uppercase;
    }

    .text-right {
        text-align: right;
    }

    .as-month-row {
        width: 100%;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-surface);
        font-family: inherit;
        font-size: 0.82rem;
        color: var(--color-text);
        cursor: pointer;
        transition: var(--transition-fast);
        text-align: left;
    }

    .as-month-row:hover {
        border-color: var(--color-primary);
    }

    .as-month-row.is-empty {
        opacity: 0.55;
    }

    .as-m-name {
        font-weight: 700;
    }

    .as-m-val {
        text-align: right;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
    }

    .as-m-val.is-blue {
        color: var(--color-secondary);
        font-weight: 800;
    }
</style>
