<script>
    import {
        addDays,
        countTotalVacationDays,
        getVacationPeriodDays
    } from '../../lib/calendar-engine.js';
    import { formatDate } from '../../lib/payroll-logic.js';
    import { calendarStore, saveCalendarStore } from '../../lib/calendar-store.svelte.js';
    import { t } from '../../lib/i18n/index.svelte.js';

    let totalDays = $derived(countTotalVacationDays(calendarStore.vacations));

    function getPeriodTitle(period, index) {
        if (index === 0) return t('cal.vacations.quincena', { n: 1 });
        if (index === 1) return t('cal.vacations.quincena', { n: 2 });
        return t('cal.vacations.period_n', { n: index + 1 });
    }

    function handleStartChange(index, value) {
        const period = calendarStore.vacations[index];
        period.start = value;
        if (value && (!period.end || period.end < value)) {
            period.end = formatDate(addDays(value, 14));
        }
        saveCalendarStore();
    }

    function handleEndChange(index, value) {
        calendarStore.vacations[index].end = value;
        saveCalendarStore();
    }

    function fill15Days(index) {
        const period = calendarStore.vacations[index];
        const base = period.start || formatDate(new Date());
        period.start = base;
        period.end = formatDate(addDays(base, 14));
        saveCalendarStore();
    }

    function addPeriod() {
        const nextNum = calendarStore.vacations.length + 1;
        calendarStore.vacations.push({
            id: `v_${Date.now()}_${nextNum}`,
            label: String(nextNum),
            start: '',
            end: ''
        });
        saveCalendarStore();
    }

    function removePeriod(index) {
        calendarStore.vacations.splice(index, 1);
        saveCalendarStore();
    }
</script>

<div class="vac-wrap">
    <div class="vac-list">
        {#each calendarStore.vacations as period, idx (period.id)}
            {@const daysCount = getVacationPeriodDays(period)}
            <div class="vac-card">
                <div class="vac-card-head">
                    <span class="vac-title">🏖️ {getPeriodTitle(period, idx)}</span>
                    <div class="vac-head-actions">
                        {#if daysCount > 0}
                            <span class="vac-badge">{t('cal.vacations.days_count', { count: daysCount })}</span>
                        {/if}
                        <button
                            type="button"
                            class="vac-chip-btn"
                            title="15 días"
                            onclick={() => fill15Days(idx)}
                        >
                            {t('cal.vacations.btn_15d')}
                        </button>
                        <button
                            type="button"
                            class="vac-del-btn"
                            onclick={() => removePeriod(idx)}
                        >
                            {t('cal.vacations.btn_delete')}
                        </button>
                    </div>
                </div>

                <div class="vac-dates">
                    <div>
                        <label for={`vac-start-${period.id}`} class="vac-date-label">{t('cal.vacations.start')}</label>
                        <input
                            type="date"
                            id={`vac-start-${period.id}`}
                            value={period.start}
                            onchange={(e) => handleStartChange(idx, e.currentTarget.value)}
                        />
                    </div>
                    <div>
                        <label for={`vac-end-${period.id}`} class="vac-date-label">{t('cal.vacations.end')}</label>
                        <input
                            type="date"
                            id={`vac-end-${period.id}`}
                            value={period.end}
                            min={period.start || undefined}
                            onchange={(e) => handleEndChange(idx, e.currentTarget.value)}
                        />
                    </div>
                </div>
            </div>
        {/each}
    </div>

    <div class="vac-footer">
        <button type="button" class="btn btn-outline vac-add-btn" onclick={addPeriod}>
            {t('cal.vacations.btn_add')}
        </button>
        <div class="vac-total-pill">
            {t('cal.vacations.total_days', { count: totalDays })}
        </div>
    </div>

    <p class="vac-hint">{t('cal.vacations.hint')}</p>
</div>

<style>
    .vac-wrap {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .vac-list {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    }

    .vac-card {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.9rem;
    }

    .vac-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.5rem;
        margin-bottom: 0.75rem;
    }

    .vac-title {
        font-weight: 700;
        font-size: 0.95rem;
        color: var(--color-text);
    }

    .vac-head-actions {
        display: flex;
        align-items: center;
        gap: 0.4rem;
    }

    .vac-badge {
        background: var(--color-vacation-light);
        color: #047857;
        border: 1px solid #a7f3d0;
        font-size: 0.75rem;
        font-weight: 700;
        padding: 0.2rem 0.55rem;
        border-radius: var(--radius-full);
    }

    .vac-chip-btn {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.25rem 0.55rem;
        font-size: 0.75rem;
        font-weight: 700;
        color: var(--color-text);
        cursor: pointer;
        font-family: inherit;
    }

    .vac-chip-btn:hover {
        border-color: var(--color-primary);
        color: var(--color-primary);
    }

    .vac-del-btn {
        background: transparent;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.25rem 0.55rem;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--color-text-muted);
        cursor: pointer;
        font-family: inherit;
    }

    .vac-del-btn:hover {
        border-color: var(--color-primary);
        color: var(--color-primary);
    }

    .vac-dates {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.65rem;
    }

    @media (min-width: 520px) {
        .vac-dates {
            grid-template-columns: 1fr 1fr;
        }
    }

    .vac-date-label {
        font-size: 0.75rem;
        color: var(--color-text-muted);
        margin-bottom: 0.25rem;
    }

    .vac-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 0.75rem;
    }

    .vac-add-btn {
        padding: 0.55rem 1rem;
        font-size: 0.9rem;
    }

    .vac-total-pill {
        background: var(--color-vacation-light);
        color: #047857;
        font-weight: 700;
        font-size: 0.85rem;
        padding: 0.45rem 0.9rem;
        border-radius: var(--radius-full);
        border: 1px solid #a7f3d0;
    }

    .vac-hint {
        font-size: 0.8rem;
        color: var(--color-text-muted);
        background: var(--color-bg);
        border-left: 3px solid var(--color-vacation);
        padding: 0.65rem 0.85rem;
        border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    }
</style>
