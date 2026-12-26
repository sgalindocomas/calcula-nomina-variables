<script>
    import {
        getMonthGridCells,
        getEffectiveDayShift,
        isDateInVacations
    } from '../../lib/calendar-engine.js';
    import { getDietsForDate } from '../../lib/dietas-store.js';
    import { formatDate, getHolidayInfo } from '../../lib/payroll-logic.js';
    import {
        calendarStore,
        quickCycleDiet
    } from '../../lib/calendar-store.svelte.js';
    import { showToastMsg } from '../../lib/alert.svelte.js';
    import { t } from '../../lib/i18n/index.svelte.js';

    let {
        year = $bindable(),
        month = $bindable(),
        savedDiets = [],
        onSelectDay = null
    } = $props();

    let quickMode = $state('edit'); // 'edit' | 'extra' | 'diet'

    const today = new Date();
    const todayStr = formatDate(today);
    const isCurrentMonth = $derived(year === today.getFullYear() && month === today.getMonth() + 1);

    let dayHeaders = $derived(t('common.days'));
    let grid = $derived(getMonthGridCells(year, month));
    let blanks = $derived(Array(grid.startOffset).fill(null));
    let monthTitle = $derived(`${t(`common.months.${month}`)} ${year}`);

    function prevMonth() {
        if (month === 1) {
            month = 12;
            year -= 1;
        } else {
            month -= 1;
        }
    }

    function nextMonth() {
        if (month === 12) {
            month = 1;
            year += 1;
        } else {
            month += 1;
        }
    }

    function goToday() {
        const now = new Date();
        year = now.getFullYear();
        month = now.getMonth() + 1;
    }

    function handleDayTap(date) {
        const dateStr = formatDate(date);
        if (quickMode === 'extra') {
            if (onSelectDay) onSelectDay(date, 'extra');
            return;
        }
        if (quickMode === 'diet') {
            const res = quickCycleDiet(dateStr);
            if (res === 'no_shift') {
                showToastMsg(t('cal.calendar.toast_diet_no_shift'));
                if (onSelectDay) onSelectDay(date, 'edit');
            } else {
                showToastMsg(t('cal.calendar.toast_diet_updated', { count: res }));
            }
            return;
        }
        if (onSelectDay) onSelectDay(date, 'edit');
    }
</script>

<div class="mc-wrap">
    <!-- Month Nav Bar -->
    <div class="mc-nav">
        <button
            type="button"
            class="mc-nav-btn"
            aria-label="Mes anterior"
            onclick={prevMonth}
        >
            ‹
        </button>

        <div class="mc-title-group">
            <h2 class="mc-title">{monthTitle}</h2>
            {#if !isCurrentMonth}
                <button type="button" class="mc-today-pill" onclick={goToday}>
                    {t('cal.calendar.today_btn')}
                </button>
            {/if}
        </div>

        <button
            type="button"
            class="mc-nav-btn"
            aria-label="Mes siguiente"
            onclick={nextMonth}
        >
            ›
        </button>
    </div>

    <!-- Quick Mode Bar -->
    <div class="mc-quick-bar">
        <span class="mc-quick-label">{t('cal.calendar.quick_mode_label')}</span>
        <div class="mc-quick-pills" role="group" aria-label={t('cal.calendar.quick_mode_label')}>
            <button
                type="button"
                class="mc-qpill"
                class:active={quickMode === 'edit'}
                onclick={() => quickMode = 'edit'}
            >
                ✏️ {t('cal.calendar.mode_edit')}
            </button>
            <button
                type="button"
                class="mc-qpill"
                class:active={quickMode === 'extra'}
                onclick={() => quickMode = 'extra'}
            >
                ➕ {t('cal.calendar.mode_extra')}
            </button>
            <button
                type="button"
                class="mc-qpill"
                class:active={quickMode === 'diet'}
                onclick={() => quickMode = 'diet'}
            >
                🍽️ {t('cal.calendar.mode_diet')}
            </button>
        </div>
    </div>

    <!-- 7-col Responsive Grid -->
    <div class="mc-grid">
        {#each dayHeaders as d}
            <div class="mc-day-header">{d}</div>
        {/each}

        {#each blanks as _}
            <div class="mc-blank" aria-hidden="true"></div>
        {/each}

        {#each grid.days as date}
            {@const dateStr = formatDate(date)}
            {@const inVac = isDateInVacations(dateStr, calendarStore.vacations)}
            {@const effectiveShift = getEffectiveDayShift(dateStr, calendarStore.shifts, calendarStore.vacations)}
            {@const holType = getHolidayInfo(date, calendarStore.localHolidays)}
            {@const isSunday = date.getDay() === 0}
            {@const isToday = dateStr === todayStr}
            {@const isCutoff = date.getDate() === 15}
            {@const linkedDiets = getDietsForDate(dateStr, savedDiets)}
            {@const shownDiets = Math.max(Number(effectiveShift?.diets) || 0, linkedDiets.count)}

            <button
                type="button"
                class="mc-day"
                class:is-today={isToday}
                class:is-cutoff={isCutoff}
                class:is-vacation={Boolean(inVac) && !effectiveShift}
                class:is-ordinaria={effectiveShift?.type === 'ordinaria'}
                class:is-complementaria={effectiveShift?.type === 'complementaria'}
                class:is-sunday={isSunday && !effectiveShift}
                class:hol-local={holType === 'local'}
                class:hol-especial={holType === 'especial'}
                class:hol-no-local={holType === 'no_local'}
                onclick={() => handleDayTap(date)}
            >
                <span class="mc-day-top">
                    <span class="mc-day-num">{date.getDate()}</span>
                    {#if holType}
                        <span class="mc-hol-dot" aria-hidden="true"></span>
                    {/if}
                </span>

                {#if effectiveShift}
                    <span class="mc-shift-dur">{effectiveShift.duration}h</span>
                    {#if effectiveShift.unidad}
                        <span class="mc-shift-unit">{effectiveShift.unidad}</span>
                    {/if}
                    <span class="mc-badges">
                        {#if effectiveShift.extraShift}
                            <span class="mc-extra-pill">+{effectiveShift.extraShift.duration}h</span>
                        {/if}
                        {#if shownDiets > 0}
                            <span
                                class="mc-mini-icon"
                                class:mc-diet-linked={linkedDiets.count > 0}
                                title={linkedDiets.count > 0
                                    ? `${linkedDiets.count} dieta(s) registrada(s) · ${linkedDiets.totalServices} servicio(s)`
                                    : `${shownDiets} dietas`}
                            >
                                🍽️{#if shownDiets > 1}<small>×{shownDiets}</small>{/if}
                            </span>
                        {/if}
                        {#if effectiveShift.prolongation > 0}
                            <span class="mc-mini-icon" title={`+${effectiveShift.prolongation}m`}>⏱️</span>
                        {/if}
                    </span>
                {:else if inVac}
                    <span class="mc-vac-icon" aria-hidden="true">🏖️</span>
                {:else if linkedDiets.count > 0}
                    <span class="mc-badges">
                        <span
                            class="mc-mini-icon mc-diet-linked"
                            title={`${linkedDiets.count} dieta(s) registrada(s) · ${linkedDiets.totalServices} servicio(s)`}
                        >
                            🍽️{#if linkedDiets.count > 1}<small>×{linkedDiets.count}</small>{/if}
                        </span>
                    </span>
                {/if}
            </button>
        {/each}
    </div>

    <!-- Legend -->
    <div class="mc-legend">
        <span class="mc-leg-item"><span class="mc-leg-box ord"></span>{t('cal.calendar.legend_ord')}</span>
        <span class="mc-leg-item"><span class="mc-leg-box comp"></span>{t('cal.calendar.legend_comp')}</span>
        <span class="mc-leg-item"><span class="mc-leg-box vac"></span>{t('cal.calendar.legend_vac')}</span>
        <span class="mc-leg-item"><span class="mc-leg-box floc"></span>{t('cal.calendar.legend_flocal')}</span>
        <span class="mc-leg-item"><span class="mc-leg-box fesp"></span>{t('cal.calendar.legend_fespec')}</span>
        <span class="mc-leg-item"><span class="mc-leg-box fnoloc"></span>{t('cal.calendar.legend_fnolocal')}</span>
    </div>

    <p class="mc-cutoff-note">{t('cal.calendar.cutoff_note')}</p>
</div>

<style>
    .mc-wrap {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    }

    .mc-diet-linked {
        background: #fef3c7;
        border: 1px solid #f59e0b;
        border-radius: 6px;
        padding: 0 2px;
    }

    .mc-nav {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.45rem 0.6rem;
    }

    .mc-nav-btn {
        width: 38px;
        height: 38px;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-surface);
        color: var(--color-text);
        font-size: 1.4rem;
        line-height: 1;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: var(--transition-fast);
    }

    .mc-nav-btn:hover {
        border-color: var(--color-primary);
        color: var(--color-primary);
    }

    .mc-title-group {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        flex-wrap: wrap;
    }

    .mc-title {
        font-size: 1.15rem;
        margin-bottom: 0;
        text-transform: capitalize;
    }

    .mc-today-pill {
        background: var(--color-primary-light);
        color: var(--color-primary);
        border: 1px solid var(--color-primary);
        border-radius: var(--radius-full);
        padding: 0.15rem 0.6rem;
        font-size: 0.75rem;
        font-weight: 700;
        cursor: pointer;
        font-family: inherit;
    }

    .mc-quick-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        flex-wrap: wrap;
    }

    .mc-quick-label {
        font-size: 0.8rem;
        font-weight: 700;
        color: var(--color-text-muted);
    }

    .mc-quick-pills {
        display: flex;
        gap: 0.35rem;
        flex-wrap: wrap;
    }

    .mc-qpill {
        padding: 0.35rem 0.65rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: inherit;
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
        transition: var(--transition-fast);
    }

    .mc-qpill.active {
        background: var(--color-text);
        border-color: var(--color-text);
        color: white;
    }

    .mc-grid {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 0.3rem;
        width: 100%;
    }

    @media (min-width: 640px) {
        .mc-grid {
            gap: 0.45rem;
        }
    }

    .mc-day-header {
        text-align: center;
        font-size: 0.72rem;
        font-weight: 800;
        color: var(--color-text-muted);
        text-transform: uppercase;
        padding-bottom: 0.15rem;
    }

    .mc-blank {
        min-height: 56px;
    }

    .mc-day {
        min-height: 58px;
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.25rem 0.15rem;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-start;
        gap: 0.12rem;
        cursor: pointer;
        font-family: inherit;
        color: var(--color-text);
        position: relative;
        overflow: hidden;
        transition: var(--transition-fast);
    }

    @media (min-width: 640px) {
        .mc-day {
            min-height: 76px;
            padding: 0.35rem 0.25rem;
        }
    }

    .mc-day:hover {
        border-color: var(--color-primary);
        transform: translateY(-1px);
    }

    .mc-day.is-today {
        box-shadow: inset 0 0 0 2px var(--color-primary);
    }

    .mc-day.is-cutoff::after {
        content: '';
        position: absolute;
        bottom: 2px;
        right: 3px;
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--color-text-muted);
        opacity: 0.55;
    }

    .mc-day.is-sunday {
        color: var(--color-primary);
    }

    .mc-day.is-vacation {
        background: var(--color-vacation-light);
        border-color: var(--color-vacation);
        color: #065f46;
    }

    .mc-day.is-ordinaria {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
    }

    .mc-day.is-complementaria {
        background: var(--color-secondary);
        border-color: var(--color-secondary);
        color: white;
    }

    .mc-day.hol-local {
        box-shadow: inset 0 -3px 0 var(--color-festivo-local);
    }

    .mc-day.hol-especial {
        box-shadow: inset 0 -3px 0 var(--color-festivo-especial);
    }

    .mc-day.hol-no-local {
        box-shadow: inset 0 -3px 0 var(--color-festivo-nolocal);
    }

    .mc-day.is-today.hol-local {
        box-shadow: inset 0 0 0 2px var(--color-primary), inset 0 -4px 0 var(--color-festivo-local);
    }

    .mc-day-top {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 2px;
        width: 100%;
    }

    .mc-day-num {
        font-size: 0.85rem;
        font-weight: 800;
        line-height: 1.1;
    }

    @media (min-width: 640px) {
        .mc-day-num {
            font-size: 0.95rem;
        }
    }

    .mc-hol-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        opacity: 0.8;
    }

    .mc-day.hol-local .mc-hol-dot { background: var(--color-festivo-local); opacity: 1; }
    .mc-day.hol-especial .mc-hol-dot { background: var(--color-festivo-especial); opacity: 1; }
    .mc-day.hol-no-local .mc-hol-dot { background: var(--color-festivo-nolocal); opacity: 1; }
    .mc-day.is-ordinaria .mc-hol-dot,
    .mc-day.is-complementaria .mc-hol-dot { background: white; }

    .mc-shift-dur {
        font-size: 0.72rem;
        font-weight: 800;
        background: rgba(0, 0, 0, 0.16);
        padding: 1px 4px;
        border-radius: 4px;
        line-height: 1.15;
    }

    .mc-shift-unit {
        display: none;
        font-size: 0.65rem;
        font-weight: 600;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        opacity: 0.92;
    }

    @media (min-width: 640px) {
        .mc-shift-unit {
            display: block;
        }
    }

    .mc-badges {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 2px;
        flex-wrap: wrap;
        line-height: 1;
    }

    .mc-extra-pill {
        font-size: 0.6rem;
        font-weight: 800;
        background: var(--color-secondary);
        color: white;
        padding: 1px 3px;
        border-radius: 3px;
    }

    .mc-mini-icon {
        font-size: 0.65rem;
        line-height: 1;
    }

    .mc-mini-icon small {
        font-size: 0.58rem;
        font-weight: 800;
    }

    .mc-vac-icon {
        font-size: 0.85rem;
        line-height: 1;
        margin-top: 2px;
    }

    .mc-legend {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.5rem 0.9rem;
        font-size: 0.75rem;
        color: var(--color-text-muted);
        margin-top: 0.25rem;
    }

    .mc-leg-item {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
    }

    .mc-leg-box {
        width: 11px;
        height: 11px;
        border-radius: 3px;
        display: inline-block;
    }

    .mc-leg-box.ord { background: var(--color-primary); }
    .mc-leg-box.comp { background: var(--color-secondary); }
    .mc-leg-box.vac { background: var(--color-vacation-light); border: 1.5px solid var(--color-vacation); }
    .mc-leg-box.floc { border: 2px solid var(--color-festivo-local); }
    .mc-leg-box.fesp { border: 2px solid var(--color-festivo-especial); }
    .mc-leg-box.fnoloc { border: 2px solid var(--color-festivo-nolocal); }

    .mc-cutoff-note {
        font-size: 0.75rem;
        text-align: center;
        color: var(--color-text-muted);
    }
</style>
