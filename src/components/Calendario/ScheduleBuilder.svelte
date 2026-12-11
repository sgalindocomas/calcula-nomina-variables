<script>
    import {
        generateEveryNDaysDates,
        generateMultiWeekDates,
        generatePatternDates,
        getYearEndDateStr,
        getYearStartDateStr
    } from '../../lib/calendar-engine.js';
    import { formatDate, parseLocalDate } from '../../lib/payroll-logic.js';
    import {
        applyGeneratedShifts,
        calendarStore,
        clearShiftsInRange
    } from '../../lib/calendar-store.svelte.js';
    import { showToastMsg } from '../../lib/alert.svelte.js';
    import { t, localeState } from '../../lib/i18n/index.svelte.js';

    let { onApplied = null } = $props();

    const now = new Date();
    const currentYear = now.getFullYear();

    let mode = $state('pattern'); // 'pattern' | 'every_n' | 'weekdays'

    // Date range defaults: Jan 1 to Dec 31 of current year
    let rangeStart = $state(getYearStartDateStr(currentYear));
    let rangeEnd = $state(getYearEndDateStr(currentYear));
    let replacePattern = $state(true);

    // Mode 1: Pattern painter
    let cycleLength = $state(4);
    let patternSlots = $state([
        { active: true, time: null, duration: null, unidad: null },
        { active: false, time: null, duration: null, unidad: null },
        { active: false, time: null, duration: null, unidad: null },
        { active: false, time: null, duration: null, unidad: null }
    ]);
    let brush = $state('default'); // 'default' | 'custom' | 'rest'
    let brushTime = $state(calendarStore.profile.startTime || '07:00');
    let brushDuration = $state(calendarStore.profile.shiftDuration || 24);
    let brushUnidad = $state(calendarStore.profile.defaultUnidad || '');

    // Mode 2: Every N days
    let intervalDays = $state(5);

    // Mode 3: Multi-week weekday patterns (ordered Mon..Sun -> JS days [1,2,3,4,5,6,0])
    const ORDERED_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
    let weekPatterns = $state([[1]]);

    // Shared custom shift override for modes 2-3
    let useCustomShift = $state(false);
    let ruleTime = $state(calendarStore.profile.startTime || '07:00');
    let ruleDuration = $state(calendarStore.profile.shiftDuration || 24);
    let ruleUnidad = $state(calendarStore.profile.defaultUnidad || '');

    let dayHeaders = $derived(t('common.days'));
    let monthShort = $derived([
        t('common.months_short.1'), t('common.months_short.2'), t('common.months_short.3'),
        t('common.months_short.4'), t('common.months_short.5'), t('common.months_short.6'),
        t('common.months_short.7'), t('common.months_short.8'), t('common.months_short.9'),
        t('common.months_short.10'), t('common.months_short.11'), t('common.months_short.12')
    ]);

    let isWeeklyAligned = $derived(cycleLength % 7 === 0);

    let leadingBlanks = $derived.by(() => {
        if (isWeeklyAligned || !rangeStart) return [];
        const start = parseLocalDate(rangeStart);
        if (Number.isNaN(start.getTime())) return [];
        const jsDay = start.getDay();
        const monOffset = jsDay === 0 ? 6 : jsDay - 1;
        return Array(monOffset).fill(null);
    });

    function updateCycleLength(newLen) {
        const clamped = Math.max(2, Math.min(28, parseInt(newLen, 10) || 2));
        cycleLength = clamped;
        const next = [];
        for (let i = 0; i < clamped; i++) {
            next.push(
                patternSlots[i]
                    ? { ...patternSlots[i] }
                    : { active: false, time: null, duration: null, unidad: null }
            );
        }
        patternSlots = next;
    }

    function paintSlot(index) {
        const cur = patternSlots[index];
        if (brush === 'rest') {
            patternSlots[index] = { active: false, time: null, duration: null, unidad: null };
        } else if (brush === 'default') {
            if (cur.active && cur.time === null && cur.duration === null) {
                patternSlots[index] = { active: false, time: null, duration: null, unidad: null };
            } else {
                patternSlots[index] = { active: true, time: null, duration: null, unidad: null };
            }
        } else {
            patternSlots[index] = {
                active: true,
                time: brushTime || calendarStore.profile.startTime || '07:00',
                duration: Number(brushDuration) || calendarStore.profile.shiftDuration || 24,
                unidad: String(brushUnidad || '').trim()
            };
        }
    }

    function toggleWeekDay(weekIndex, dayNum) {
        const curWeek = weekPatterns[weekIndex] || [];
        if (curWeek.includes(dayNum)) {
            weekPatterns[weekIndex] = curWeek.filter((d) => d !== dayNum);
        } else {
            weekPatterns[weekIndex] = [...curWeek, dayNum];
        }
    }

    function setWeekCount(count) {
        const clamped = Math.max(1, Math.min(8, count));
        const next = [];
        for (let i = 0; i < clamped; i++) {
            next.push(weekPatterns[i] ? [...weekPatterns[i]] : []);
        }
        weekPatterns = next;
    }

    function addWeek() {
        if (weekPatterns.length < 8) {
            weekPatterns = [...weekPatterns, []];
        }
    }

    function removeWeek(index) {
        if (weekPatterns.length > 1) {
            weekPatterns = weekPatterns.filter((_, i) => i !== index);
        }
    }

    let activeShiftParams = $derived({
        time: useCustomShift ? ruleTime : (calendarStore.profile.startTime || '07:00'),
        duration: useCustomShift ? (Number(ruleDuration) || 24) : (Number(calendarStore.profile.shiftDuration) || 24),
        unidad: useCustomShift ? String(ruleUnidad || '').trim() : String(calendarStore.profile.defaultUnidad || '').trim()
    });

    let previewShifts = $derived.by(() => {
        if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) return [];
        if (mode === 'pattern') {
            return generatePatternDates({
                startDate: rangeStart,
                endDate: rangeEnd,
                patternSlots,
                defaultTime: calendarStore.profile.startTime || '07:00',
                defaultDuration: Number(calendarStore.profile.shiftDuration) || 24,
                defaultUnidad: calendarStore.profile.defaultUnidad || '',
                alignToMonday: isWeeklyAligned
            });
        }
        if (mode === 'every_n') {
            return generateEveryNDaysDates({
                startDate: rangeStart,
                endDate: rangeEnd,
                intervalDays,
                ...activeShiftParams
            });
        }
        return generateMultiWeekDates({
            startDate: rangeStart,
            endDate: rangeEnd,
            weeks: weekPatterns,
            ...activeShiftParams
        });
    });

    function formatPreviewChip(dateStr) {
        const d = parseLocalDate(dateStr);
        return `${d.getDate()} ${monthShort[d.getMonth()]}`;
    }

    function handleApply() {
        const count = applyGeneratedShifts(previewShifts, {
            mode: replacePattern ? 'replace_pattern' : 'append',
            rangeStart,
            rangeEnd
        });
        showToastMsg(t('cal.builder.applied_toast', { count }));
        if (onApplied) onApplied(count);
    }

    function handleClearRange() {
        const count = clearShiftsInRange(rangeStart, rangeEnd, false);
        showToastMsg(t('cal.builder.cleared_toast', { count }));
    }
</script>

<div class="sb-wrap" data-lang={localeState.lang}>
    <!-- Mode Tabs (3 modes) -->
    <div class="sb-tabs" role="tablist">
        <button
            type="button"
            role="tab"
            aria-selected={mode === 'pattern'}
            class="sb-tab"
            class:active={mode === 'pattern'}
            onclick={() => mode = 'pattern'}
        >
            {t('cal.builder.mode_pattern')}
        </button>
        <button
            type="button"
            role="tab"
            aria-selected={mode === 'every_n'}
            class="sb-tab"
            class:active={mode === 'every_n'}
            onclick={() => mode = 'every_n'}
        >
            {t('cal.builder.mode_every_n')}
        </button>
        <button
            type="button"
            role="tab"
            aria-selected={mode === 'weekdays'}
            class="sb-tab"
            class:active={mode === 'weekdays'}
            onclick={() => mode = 'weekdays'}
        >
            {t('cal.builder.mode_weekdays')}
        </button>
    </div>

    <!-- MODE 1: PATTERN PAINTER (Ordered Mon-Sun) -->
    {#if mode === 'pattern'}
        <div class="sb-panel">
            <div class="sb-row-between">
                <span class="sb-label mb-0">{t('cal.builder.cycle_length')}</span>
                <div class="sb-stepper">
                    <button type="button" class="sb-step-btn" onclick={() => updateCycleLength(cycleLength - 1)}>−</button>
                    <span class="sb-step-val">{cycleLength} {t('cal.builder.days_unit')}</span>
                    <button type="button" class="sb-step-btn" onclick={() => updateCycleLength(cycleLength + 1)}>+</button>
                </div>
            </div>

            <div class="sb-chips mt-05">
                {#each [4, 5, 7, 14, 21, 28] as preset}
                    <button
                        type="button"
                        class="sb-chip"
                        class:active={cycleLength === preset}
                        onclick={() => updateCycleLength(preset)}
                    >
                        {preset}d
                    </button>
                {/each}
            </div>

            <div class="mt-1">
                <span class="sb-label">{t('cal.builder.brush_label')}</span>
                <div class="sb-brush-group">
                    <button
                        type="button"
                        class="sb-brush-btn"
                        class:active={brush === 'default'}
                        onclick={() => brush = 'default'}
                    >
                        {t('cal.builder.brush_default', {
                            hours: calendarStore.profile.shiftDuration,
                            time: calendarStore.profile.startTime
                        })}
                    </button>
                    <button
                        type="button"
                        class="sb-brush-btn"
                        class:active={brush === 'custom'}
                        onclick={() => brush = 'custom'}
                    >
                        {t('cal.builder.brush_custom')}
                    </button>
                    <button
                        type="button"
                        class="sb-brush-btn"
                        class:active={brush === 'rest'}
                        onclick={() => brush = 'rest'}
                    >
                        {t('cal.builder.brush_rest')}
                    </button>
                </div>

                {#if brush === 'custom'}
                    <div class="sb-custom-grid mt-05">
                        <div>
                            <label for="sb-brush-time" class="sb-sublabel">{t('cal.builder.custom_time')}</label>
                            <input type="time" id="sb-brush-time" bind:value={brushTime} />
                        </div>
                        <div>
                            <label for="sb-brush-dur" class="sb-sublabel">{t('cal.builder.custom_hours')}</label>
                            <input type="number" id="sb-brush-dur" min="1" max="24" bind:value={brushDuration} />
                        </div>
                        <div>
                            <label for="sb-brush-unit" class="sb-sublabel">{t('cal.builder.custom_unidad')}</label>
                            <input type="text" id="sb-brush-unit" bind:value={brushUnidad} />
                        </div>
                    </div>
                {/if}
            </div>

            <p class="text-sm text-muted mt-075">{t('cal.builder.pattern_mon_sun_hint')}</p>

            <div class="sb-pattern-grid week-cols mt-05">
                {#each dayHeaders as dh}
                    <div class="sb-week-col-hdr">{dh}</div>
                {/each}

                {#each leadingBlanks as _}
                    <div class="sb-slot-blank" aria-hidden="true"></div>
                {/each}

                {#each patternSlots as slot, idx}
                    <button
                        type="button"
                        class="sb-slot"
                        class:active={slot.active}
                        onclick={() => paintSlot(idx)}
                    >
                        <span class="sb-slot-day">{idx + 1}</span>
                        {#if slot.active}
                            <span class="sb-slot-info">
                                {slot.duration ?? calendarStore.profile.shiftDuration}h
                            </span>
                            <span class="sb-slot-time">
                                {slot.time ?? calendarStore.profile.startTime}
                            </span>
                        {:else}
                            <span class="sb-slot-rest">—</span>
                        {/if}
                    </button>
                {/each}
            </div>
        </div>

    <!-- MODE 2: EVERY N DAYS -->
    {:else if mode === 'every_n'}
        <div class="sb-panel">
            <span class="sb-label">{t('cal.builder.every_n_label')}</span>
            <div class="sb-chips">
                {#each [3, 4, 5, 6, 7] as n}
                    <button
                        type="button"
                        class="sb-chip"
                        class:active={Number(intervalDays) === n}
                        onclick={() => intervalDays = n}
                    >
                        {t('cal.builder.every_n_chip', { n })}
                    </button>
                {/each}
            </div>
            <div class="mt-075 sb-inline-field">
                <label for="sb-interval-days" class="mb-0 text-md">{t('cal.builder.every_n_custom')}</label>
                <input type="number" id="sb-interval-days" min="1" max="60" bind:value={intervalDays} />
            </div>
        </div>

    <!-- MODE 3: MULTI-WEEK WEEKDAY PATTERNS -->
    {:else}
        <div class="sb-panel">
            <div class="sb-row-between">
                <span class="sb-label mb-0">{t('cal.builder.weekdays_label')}</span>
                <div class="sb-chips">
                    {#each [1, 2, 3, 4] as wc}
                        <button
                            type="button"
                            class="sb-chip"
                            class:active={weekPatterns.length === wc}
                            onclick={() => setWeekCount(wc)}
                        >
                            {wc}s
                        </button>
                    {/each}
                </div>
            </div>
            <p class="text-sm text-muted mt-05 mb-075">{t('cal.builder.weekdays_multi_hint')}</p>

            <div class="sb-weeks-stack">
                {#each weekPatterns as weekDays, wIdx}
                    <div class="sb-week-card">
                        <div class="sb-row-between mb-05">
                            <span class="text-sm font-700 text-primary">{t('cal.builder.week_n', { n: wIdx + 1 })}</span>
                            {#if weekPatterns.length > 1}
                                <button
                                    type="button"
                                    class="sb-mini-link"
                                    onclick={() => removeWeek(wIdx)}
                                >
                                    {t('cal.builder.btn_remove_week')}
                                </button>
                            {/if}
                        </div>
                        <div class="sb-weekday-row">
                            {#each ORDERED_WEEKDAYS as dayNum, idx}
                                <button
                                    type="button"
                                    class="sb-day-pill"
                                    class:active={weekDays.includes(dayNum)}
                                    onclick={() => toggleWeekDay(wIdx, dayNum)}
                                >
                                    {dayHeaders[idx]}
                                </button>
                            {/each}
                        </div>
                    </div>
                {/each}
            </div>

            {#if weekPatterns.length < 8}
                <button type="button" class="btn btn-outline sb-add-week-btn mt-075" onclick={addWeek}>
                    {t('cal.builder.btn_add_week')}
                </button>
            {/if}
        </div>
    {/if}

    {#if mode !== 'pattern'}
        <div class="sb-panel">
            <label for="sb-use-custom" class="sb-check-inline">
                <input type="checkbox" id="sb-use-custom" class="checkbox-md accent-primary" bind:checked={useCustomShift} />
                <span class="text-md font-600">{t('cal.builder.use_custom_shift')}</span>
            </label>
            {#if useCustomShift}
                <div class="sb-custom-grid mt-075">
                    <div>
                        <label for="sb-rule-time" class="sb-sublabel">{t('cal.builder.custom_time')}</label>
                        <input type="time" id="sb-rule-time" bind:value={ruleTime} />
                    </div>
                    <div>
                        <label for="sb-rule-dur" class="sb-sublabel">{t('cal.builder.custom_hours')}</label>
                        <input type="number" id="sb-rule-dur" min="1" max="24" bind:value={ruleDuration} />
                    </div>
                    <div>
                        <label for="sb-rule-unit" class="sb-sublabel">{t('cal.builder.custom_unidad')}</label>
                        <input type="text" id="sb-rule-unit" bind:value={ruleUnidad} />
                    </div>
                </div>
            {/if}
        </div>
    {/if}

    <!-- DATE RANGE -->
    <div class="sb-panel">
        <div class="sb-range-grid">
            <div>
                <div class="sb-row-between mb-05">
                    <label for="sb-range-start" class="mb-0 text-md">{t('cal.builder.range_from')}</label>
                    <div class="sb-quick-links">
                        <button type="button" class="sb-mini-link" onclick={() => rangeStart = getYearStartDateStr(currentYear)}>
                            {t('cal.builder.quick_jan1')}
                        </button>
                        <button type="button" class="sb-mini-link" onclick={() => rangeStart = formatDate(new Date())}>
                            {t('cal.builder.quick_today')}
                        </button>
                    </div>
                </div>
                <input type="date" id="sb-range-start" bind:value={rangeStart} />
            </div>

            <div>
                <div class="sb-row-between mb-05">
                    <label for="sb-range-end" class="mb-0 text-md">{t('cal.builder.range_to')}</label>
                    <div class="sb-quick-links">
                        <button type="button" class="sb-mini-link" onclick={() => rangeEnd = getYearEndDateStr(currentYear)}>
                            {t('cal.builder.quick_dec31')}
                        </button>
                    </div>
                </div>
                <input type="date" id="sb-range-end" bind:value={rangeEnd} min={rangeStart || undefined} />
            </div>
        </div>

        <label for="sb-replace-pattern" class="sb-check-inline mt-075">
            <input type="checkbox" id="sb-replace-pattern" class="checkbox-md accent-primary" bind:checked={replacePattern} />
            <span class="text-md">{t('cal.builder.replace_pattern')}</span>
        </label>
    </div>

    <!-- PREVIEW & APPLY -->
    <div class="sb-preview">
        {#if previewShifts.length > 0}
            <div class="sb-preview-title">
                {t('cal.builder.preview_title', { count: previewShifts.length })}
            </div>
            <div class="sb-preview-chips">
                {#each previewShifts.slice(0, 6) as item}
                    <span class="sb-preview-chip">{formatPreviewChip(item.dateStr)} · {item.duration}h</span>
                {/each}
                {#if previewShifts.length > 6}
                    <span class="sb-preview-more">+{previewShifts.length - 6}</span>
                {/if}
            </div>
        {:else}
            <div class="text-md text-muted">{t('cal.builder.preview_empty')}</div>
        {/if}

        <div class="sb-actions mt-1">
            <button
                type="button"
                class="btn btn-primary flex-1"
                disabled={previewShifts.length === 0}
                onclick={handleApply}
            >
                {t('cal.builder.btn_apply')}
            </button>
            <button
                type="button"
                class="btn btn-outline sb-clear-btn"
                onclick={handleClearRange}
            >
                {t('cal.builder.btn_clear_range')}
            </button>
        </div>
    </div>
</div>

<style>
    .sb-wrap {
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
    }

    .sb-tabs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.35rem;
        background: var(--color-bg);
        padding: 0.35rem;
        border-radius: var(--radius-md);
        border: 1px solid var(--color-border);
    }

    .sb-tab {
        padding: 0.55rem 0.35rem;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text-muted);
        font-family: inherit;
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
        transition: var(--transition-fast);
    }

    .sb-tab.active {
        background: var(--color-surface);
        color: var(--color-primary);
        box-shadow: var(--shadow-sm);
    }

    .sb-panel {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.9rem;
    }

    .sb-row-between {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        flex-wrap: wrap;
    }

    .sb-label {
        display: block;
        font-size: 0.85rem;
        font-weight: 700;
        color: var(--color-text);
        margin-bottom: 0.5rem;
    }

    .sb-sublabel {
        font-size: 0.75rem;
        margin-bottom: 0.25rem;
        color: var(--color-text-muted);
    }

    .sb-stepper {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.2rem;
    }

    .sb-step-btn {
        width: 30px;
        height: 30px;
        border: none;
        border-radius: var(--radius-sm);
        background: var(--color-bg);
        color: var(--color-text);
        font-weight: 800;
        font-size: 1rem;
        cursor: pointer;
    }

    .sb-step-btn:hover {
        background: var(--color-primary-light);
        color: var(--color-primary);
    }

    .sb-step-val {
        font-weight: 700;
        font-size: 0.85rem;
        min-width: 56px;
        text-align: center;
    }

    .sb-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
    }

    .sb-chip {
        padding: 0.35rem 0.65rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        background: var(--color-surface);
        color: var(--color-text);
        font-family: inherit;
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
        transition: var(--transition-fast);
    }

    .sb-chip.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
    }

    .sb-brush-group {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .sb-brush-btn {
        padding: 0.45rem 0.75rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-surface);
        color: var(--color-text);
        font-family: inherit;
        font-size: 0.8rem;
        font-weight: 600;
        cursor: pointer;
    }

    .sb-brush-btn.active {
        border-color: var(--color-primary);
        background: var(--color-primary-light);
        color: var(--color-primary);
        font-weight: 700;
    }

    .sb-custom-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 0.5rem;
    }

    .sb-pattern-grid.week-cols {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 0.35rem;
    }

    .sb-week-col-hdr {
        text-align: center;
        font-size: 0.72rem;
        font-weight: 800;
        color: var(--color-text-muted);
        text-transform: uppercase;
        padding-bottom: 0.1rem;
    }

    .sb-slot-blank {
        min-height: 54px;
    }

    .sb-slot {
        min-height: 54px;
        padding: 0.3rem 0.15rem;
        border-radius: var(--radius-sm);
        border: 1px solid var(--color-border);
        background: var(--color-surface);
        color: var(--color-text);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.08rem;
        cursor: pointer;
        font-family: inherit;
        transition: var(--transition-fast);
    }

    .sb-slot:hover {
        border-color: var(--color-primary);
    }

    .sb-slot.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
    }

    .sb-slot-day {
        font-size: 0.68rem;
        font-weight: 700;
        opacity: 0.85;
    }

    .sb-slot-info {
        font-size: 0.78rem;
        font-weight: 800;
        line-height: 1.1;
    }

    .sb-slot-time {
        font-size: 0.62rem;
        opacity: 0.9;
    }

    .sb-slot-rest {
        font-size: 0.85rem;
        color: var(--color-text-muted);
    }

    .sb-weeks-stack {
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
    }

    .sb-week-card {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.65rem;
    }

    .sb-weekday-row {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 0.35rem;
    }

    .sb-day-pill {
        padding: 0.5rem 0.2rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: inherit;
        font-weight: 700;
        font-size: 0.85rem;
        cursor: pointer;
    }

    .sb-day-pill.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
    }

    .sb-add-week-btn {
        width: 100%;
        padding: 0.5rem 0.9rem;
        font-size: 0.85rem;
    }

    .sb-inline-field {
        display: flex;
        align-items: center;
        gap: 0.75rem;
    }

    .sb-inline-field input {
        max-width: 100px;
        padding: 0.45rem 0.65rem;
    }

    .sb-range-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.75rem;
    }

    @media (min-width: 520px) {
        .sb-range-grid {
            grid-template-columns: 1fr 1fr;
        }
    }

    .sb-quick-links {
        display: flex;
        gap: 0.35rem;
    }

    .sb-mini-link {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.15rem 0.45rem;
        font-size: 0.7rem;
        font-weight: 700;
        color: var(--color-primary);
        cursor: pointer;
        font-family: inherit;
    }

    .sb-check-inline {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        cursor: pointer;
        margin-bottom: 0;
    }

    .sb-preview {
        background: var(--color-surface);
        border: 1px solid var(--color-primary-light);
        border-radius: var(--radius-md);
        padding: 0.9rem;
    }

    .sb-preview-title {
        font-weight: 700;
        font-size: 0.9rem;
        color: var(--color-primary);
        margin-bottom: 0.5rem;
    }

    .sb-preview-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
    }

    .sb-preview-chip {
        background: var(--color-primary-light);
        color: var(--color-primary);
        font-size: 0.75rem;
        font-weight: 700;
        padding: 0.2rem 0.55rem;
        border-radius: var(--radius-full);
    }

    .sb-preview-more {
        font-size: 0.75rem;
        font-weight: 700;
        color: var(--color-text-muted);
        padding: 0.2rem 0.4rem;
    }

    .sb-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
    }

    .sb-clear-btn {
        font-size: 0.85rem;
        padding: 0.65rem 1rem;
    }
</style>
