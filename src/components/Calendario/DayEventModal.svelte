<script>
    import { findRestViolations, getEffectiveDayShift, isDateInVacations } from '../../lib/calendar-engine.js';
    import { buildDietasUrl, getDietsForDate } from '../../lib/dietas-store.js';
    import { formatDate, getHolidayInfo } from '../../lib/payroll-logic.js';
    import {
        calendarStore,
        moveOrSwapShift,
        removeDayShift,
        setDayShift,
        toggleLocalHoliday
    } from '../../lib/calendar-store.svelte.js';
    import { showToastMsg } from '../../lib/alert.svelte.js';
    import { localeState, t } from '../../lib/i18n/index.svelte.js';

    let {
        show = $bindable(false),
        dateObj = null,
        initialIntent = 'edit',
        savedDiets = []
    } = $props();

    const DURATIONS = [24, 16, 12, 8];
    const PROLONG_PRESETS = [0, 15, 30, 45, 60];

    let dateStr = $derived(dateObj ? formatDate(dateObj) : '');
    let vacMatch = $derived(dateStr ? isDateInVacations(dateStr, calendarStore.vacations) : null);
    let baseHoliday = $derived(dateObj ? getHolidayInfo(dateObj, {}) : null);
    let linkedDayDiets = $derived(getDietsForDate(dateStr, savedDiets));

    let titleDate = $derived.by(() => {
        if (!dateObj) return '';
        const locale = localeState.lang === 'ca' ? 'ca-ES' : 'es-ES';
        return dateObj.toLocaleDateString(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
    });

    let isLocalHoliday = $state(false);
    let shiftType = $state('none');
    let startTime = $state('07:00');
    let duration = $state(24);
    let unidad = $state('');
    let diets = $state(0);
    let prolongation = $state(0);
    let note = $state('');

    let hasExtraSameDay = $state(false);
    let extraTime = $state('19:00');
    let extraDuration = $state(12);
    let extraUnidad = $state('');

    let hadExistingShift = $state(false);
    let moveToDate = $state('');
    let conflictMode = $state('swap');
    let pendingRestWarning = $state(null);

    let isMoving = $derived(Boolean(hadExistingShift && shiftType !== 'none' && moveToDate && moveToDate !== dateStr));
    let targetExistingShift = $derived(
        isMoving ? getEffectiveDayShift(moveToDate, calendarStore.shifts, calendarStore.vacations) : null
    );

    function formatShortDate(dStr) {
        if (!dStr) return '';
        const [y, m, d] = dStr.split('-');
        return `${d}/${m}/${y}`;
    }

    function selectShiftType(newType) {
        const defaultUn = (calendarStore.profile.defaultUnidad || '').trim();
        if (newType === 'complementaria') {
            if (!hadExistingShift || unidad.trim() === defaultUn) {
                unidad = '';
            }
        } else if (newType === 'ordinaria') {
            if (!hadExistingShift && !unidad.trim()) {
                unidad = defaultUn;
            }
        }
        shiftType = newType;
    }

    $effect(() => {
        if (show && dateStr) {
            isLocalHoliday = Boolean(calendarStore.localHolidays[dateStr]);
            moveToDate = dateStr;
            conflictMode = 'swap';
            pendingRestWarning = null;
            const cur = calendarStore.shifts[dateStr];
            if (cur && cur.type !== 'none') {
                hadExistingShift = true;
                shiftType = cur.type;
                startTime = cur.time || calendarStore.profile.startTime || '07:00';
                duration = Number(cur.duration) || calendarStore.profile.shiftDuration || 24;
                unidad = cur.unidad || '';
                diets = Number(cur.diets) || 0;
                prolongation = Number(cur.prolongation) || 0;
                note = cur.note || '';
                if (cur.extraShift && Number(cur.extraShift.duration) > 0) {
                    hasExtraSameDay = true;
                    extraTime = cur.extraShift.time || '19:00';
                    extraDuration = Number(cur.extraShift.duration) || 12;
                    extraUnidad = cur.extraShift.unidad || '';
                } else {
                    hasExtraSameDay = Boolean(initialIntent === 'extra' && cur.type === 'ordinaria' && Number(cur.duration) < 24);
                    extraTime = '19:00';
                    extraDuration = 12;
                    extraUnidad = '';
                }
            } else {
                hadExistingShift = false;
                shiftType = initialIntent === 'extra' ? 'complementaria' : 'none';
                startTime = calendarStore.profile.startTime || '07:00';
                duration = Number(calendarStore.profile.shiftDuration) || 24;
                unidad = '';
                diets = 0;
                prolongation = 0;
                note = '';
                hasExtraSameDay = false;
                extraTime = '19:00';
                extraDuration = 12;
                extraUnidad = '';
            }
        }
    });

    function close() {
        pendingRestWarning = null;
        show = false;
    }

    function handleKeydown(e) {
        if (show && e.key === 'Escape') {
            if (pendingRestWarning) {
                pendingRestWarning = null;
            } else {
                close();
            }
        }
    }

    function handleDelete() {
        toggleLocalHoliday(dateStr, isLocalHoliday);
        removeDayShift(dateStr);
        pendingRestWarning = null;
        show = false;
    }

    function formatRestDuration(totalMinutes) {
        const mins = Math.max(0, Math.round(totalMinutes));
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        if (h > 0 && m > 0) return `${h} h ${m} min`;
        if (h > 0) return `${h} h`;
        return `${m} min`;
    }

    function formatDateTimeParts(d) {
        const day = String(d.getDate()).padStart(2, '0');
        const mon = String(d.getMonth() + 1).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return { date: `${day}/${mon}`, time: `${hh}:${mm}` };
    }

    function buildRestWarningMessage(violation, targetDates) {
        if (violation.relation === 'overlap') {
            const targetSet = new Set(targetDates);
            const refInterval = !targetSet.has(violation.prevInterval.dateStr)
                ? violation.prevInterval
                : violation.nextInterval;
            const { date, time } = formatDateTimeParts(refInterval.start);
            return t('cal.modal.rest_warn_overlap', { date, time });
        }
        if (violation.relation === 'after_previous') {
            const { date, time } = formatDateTimeParts(violation.prevInterval.end);
            return t('cal.modal.rest_warn_after', {
                rest: formatRestDuration(violation.gapMinutes),
                date,
                time
            });
        }
        const { date, time } = formatDateTimeParts(violation.nextInterval.start);
        return t('cal.modal.rest_warn_before', {
            rest: formatRestDuration(violation.gapMinutes),
            date,
            time
        });
    }

    function commitSave(shiftPayload) {
        toggleLocalHoliday(dateStr, isLocalHoliday);
        if (hadExistingShift && isMoving) {
            const res = moveOrSwapShift(dateStr, moveToDate, shiftPayload, conflictMode);
            const targetFormatted = formatShortDate(moveToDate);
            if (res === 'swapped') {
                showToastMsg(t('cal.modal.toast_swapped', { date: targetFormatted }));
            } else if (res === 'moved') {
                showToastMsg(t('cal.modal.toast_moved', { date: targetFormatted }));
            }
        } else {
            setDayShift(dateStr, shiftPayload);
        }
        pendingRestWarning = null;
        show = false;
    }

    function handleSave() {
        if (shiftType === 'none') {
            toggleLocalHoliday(dateStr, isLocalHoliday);
            removeDayShift(dateStr);
            pendingRestWarning = null;
            show = false;
            return;
        }

        const shiftPayload = {
            type: shiftType,
            time: startTime,
            duration: Number(duration) || 24,
            unidad,
            diets,
            prolongation,
            note,
            extraShift: (shiftType === 'ordinaria' && Number(duration) < 24 && hasExtraSameDay)
                ? { time: extraTime, duration: Number(extraDuration) || 12, unidad: extraUnidad }
                : null
        };

        const cur = calendarStore.shifts[dateStr];
        const hadExtra = Boolean(cur?.extraShift && Number(cur.extraShift.duration) > 0);
        const hasExtraNow = Boolean(shiftPayload.extraShift);
        const scheduleChanged =
            !hadExistingShift ||
            isMoving ||
            shiftPayload.type !== cur?.type ||
            shiftPayload.time !== cur?.time ||
            Number(shiftPayload.duration) !== Number(cur?.duration) ||
            Number(shiftPayload.prolongation) !== Number(cur?.prolongation || 0) ||
            hadExtra !== hasExtraNow ||
            (hasExtraNow && (
                shiftPayload.extraShift.time !== cur?.extraShift?.time ||
                Number(shiftPayload.extraShift.duration) !== Number(cur?.extraShift?.duration)
            ));

        const shouldCheckRest = shiftPayload.type === 'complementaria' || hasExtraNow || scheduleChanged;

        if (shouldCheckRest) {
            const nextShifts = { ...calendarStore.shifts };
            let targetDates = [dateStr];

            if (hadExistingShift && isMoving) {
                const effectiveTarget = getEffectiveDayShift(
                    moveToDate,
                    calendarStore.shifts,
                    calendarStore.vacations
                );
                if (conflictMode === 'swap' && effectiveTarget) {
                    nextShifts[dateStr] = { ...effectiveTarget, source: 'manual' };
                    nextShifts[moveToDate] = { ...shiftPayload, source: 'manual' };
                    targetDates = [dateStr, moveToDate];
                } else {
                    delete nextShifts[dateStr];
                    nextShifts[moveToDate] = { ...shiftPayload, source: 'manual' };
                    targetDates = [moveToDate];
                }
            } else {
                nextShifts[dateStr] = { ...shiftPayload, source: 'manual' };
            }

            const violation = findRestViolations({
                targetDates,
                nextShifts,
                vacations: calendarStore.vacations,
                minRestHours: 12
            });

            if (violation) {
                pendingRestWarning = {
                    message: buildRestWarningMessage(violation, targetDates),
                    commit: () => commitSave(shiftPayload)
                };
                return;
            }
        }

        commitSave(shiftPayload);
    }

    function holidayLabel(type) {
        if (type === 'especial') return t('cal.calendar.legend_fespec');
        if (type === 'no_local') return t('cal.calendar.legend_fnolocal');
        return t('cal.calendar.legend_flocal');
    }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if show}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="dm-overlay" onclick={close}>
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div
            class="dm-content"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dm-title"
            tabindex="-1"
            onclick={(e) => e.stopPropagation()}
        >
            <div class="dm-header">
                <h3 id="dm-title" class="dm-title">{titleDate}</h3>
                <button type="button" class="dm-close-x" aria-label={t('cal.modal.btn_cancel')} onclick={close}>✕</button>
            </div>

            {#if vacMatch}
                <div class="dm-vac-banner">
                    🏖️ {t('cal.modal.vacation_banner', { label: vacMatch.label || '' })}
                </div>
            {/if}

            {#if baseHoliday}
                <div class="dm-hol-badge">
                    🎉 {t('cal.modal.holiday_badge', { type: holidayLabel(baseHoliday) })}
                </div>
            {/if}

            <label for="dm-local-holiday" class="dm-local-hol">
                <span class="font-700 text-primary text-md">{t('cal.modal.is_local_holiday')}</span>
                <input type="checkbox" id="dm-local-holiday" class="checkbox-md accent-primary" bind:checked={isLocalHoliday} />
            </label>

            <!-- Shift Type -->
            <div class="dm-section">
                <span class="dm-label">{t('cal.modal.shift_type')}</span>
                <div class="dm-type-pills">
                    <button
                        type="button"
                        class="dm-pill"
                        class:active={shiftType === 'none'}
                        onclick={() => selectShiftType('none')}
                    >
                        {t('cal.modal.shift_none')}
                    </button>
                    <button
                        type="button"
                        class="dm-pill ord"
                        class:active={shiftType === 'ordinaria'}
                        onclick={() => selectShiftType('ordinaria')}
                    >
                        {t('cal.modal.shift_ord')}
                    </button>
                    <button
                        type="button"
                        class="dm-pill comp"
                        class:active={shiftType === 'complementaria'}
                        onclick={() => selectShiftType('complementaria')}
                    >
                        {t('cal.modal.shift_comp')}
                    </button>
                </div>
            </div>

            {#if shiftType !== 'none'}
                <div class="dm-grid-2">
                    <div>
                        <label for="dm-time" class="dm-sublabel">{t('cal.modal.start_time')}</label>
                        <input type="time" id="dm-time" bind:value={startTime} />
                    </div>
                    <div>
                        <label for="dm-unidad" class="dm-sublabel">{t('cal.modal.unidad')}</label>
                        <input
                            type="text"
                            id="dm-unidad"
                            placeholder={shiftType === 'complementaria' ? t('cal.modal.unidad_extra_placeholder') : t('cal.modal.unidad_placeholder')}
                            bind:value={unidad}
                        />
                    </div>
                </div>

                <!-- Duration -->
                <div class="dm-section">
                    <span class="dm-label">{t('cal.modal.duration')}</span>
                    <div class="dm-dur-row">
                        {#each DURATIONS as h}
                            <button
                                type="button"
                                class="dm-chip"
                                class:active={Number(duration) === h}
                                onclick={() => duration = h}
                            >
                                {h}h
                            </button>
                        {/each}
                        <input
                            type="number"
                            aria-label={t('cal.modal.duration')}
                            class="dm-compact-input"
                            min="1"
                            max="24"
                            bind:value={duration}
                        />
                    </div>
                </div>

                <!-- Diets -->
                <div class="dm-section">
                    <span class="dm-label">{t('cal.modal.diets')}</span>
                    <div class="dm-diets-row">
                        {#each [0, 1, 2] as d}
                            <button
                                type="button"
                                class="dm-chip flex-1"
                                class:active={Number(diets) === d}
                                onclick={() => diets = d}
                            >
                                {d === 0 ? '0' : `${d} 🍽️`}
                            </button>
                        {/each}
                    </div>

                    {#if linkedDayDiets.count > 0}
                        <div class="dm-linked-diets">
                            <div class="dm-linked-head">
                                <span>📋 <strong>{linkedDayDiets.count}</strong> dieta(s) en Registro de Dietas ({linkedDayDiets.totalServices} serv.)</span>
                                {#if linkedDayDiets.count > Number(diets)}
                                    <button
                                        type="button"
                                        class="dm-apply-diet-btn"
                                        onclick={() => diets = Math.min(2, linkedDayDiets.count)}
                                    >
                                        Aplicar ({Math.min(2, linkedDayDiets.count)})
                                    </button>
                                {/if}
                            </div>

                            {#each linkedDayDiets.diets as ld (ld.id)}
                                <div class="dm-linked-diet-card">
                                    <div class="dm-linked-diet-top">
                                        <span class="dm-linked-badge" class:nocturna={ld.dietType === 'nocturna'}>
                                            {ld.dietType === 'diurna' ? '☀️ Diurna' : '🌙 Nocturna'}
                                        </span>
                                        <a href={buildDietasUrl(dateStr, ld.dietType)} class="dm-linked-edit">
                                            Ver / editar →
                                        </a>
                                    </div>
                                    <div class="dm-linked-services">
                                        {#each ld.services as svc (svc.id)}
                                            <div class="dm-linked-svc">
                                                <strong>Afec. {svc.afectado}</strong>
                                                <span>{svc.horaInicio}{svc.horaFin ? ` → ${svc.horaFin}` : ''}</span>
                                                {#if svc.lugarFin}
                                                    <span class="dm-linked-loc">· {svc.lugarFin}</span>
                                                {/if}
                                            </div>
                                        {/each}
                                    </div>
                                </div>
                            {/each}
                        </div>
                    {:else}
                        <a href={buildDietasUrl(dateStr)} class="dm-linked-add">
                            + Registrar detalle en Dietas →
                        </a>
                    {/if}
                </div>

                <!-- Prolongation -->
                <div class="dm-section">
                    <label for="dm-prolong" class="dm-label">{t('cal.modal.prolongation')}</label>
                    <div class="dm-dur-row">
                        {#each PROLONG_PRESETS as mins}
                            <button
                                type="button"
                                class="dm-chip"
                                class:active={Number(prolongation) === mins}
                                onclick={() => prolongation = mins}
                            >
                                {mins === 0 ? '0' : `+${mins}m`}
                            </button>
                        {/each}
                        <input
                            type="number"
                            id="dm-prolong"
                            class="dm-compact-input"
                            min="0"
                            step="5"
                            bind:value={prolongation}
                        />
                    </div>
                </div>

                <!-- Move / Swap Shift Date (when editing an existing shift) -->
                {#if hadExistingShift}
                    <div class="dm-move-box">
                        <label for="dm-move-date" class="dm-label">{t('cal.modal.move_date_label')}</label>
                        <input type="date" id="dm-move-date" bind:value={moveToDate} />

                        {#if isMoving}
                            {#if !targetExistingShift}
                                <p class="dm-move-info">
                                    {t('cal.modal.move_preview', { date: formatShortDate(moveToDate) })}
                                </p>
                            {:else}
                                <div class="dm-move-conflict">
                                    <p class="dm-conflict-text">
                                        {t('cal.modal.move_conflict', {
                                            date: formatShortDate(moveToDate),
                                            type: targetExistingShift.type === 'complementaria' ? t('cal.modal.shift_comp') : t('cal.modal.shift_ord'),
                                            hours: targetExistingShift.duration
                                        })}
                                    </p>
                                    <div class="dm-conflict-pills">
                                        <button
                                            type="button"
                                            class="dm-chip flex-1"
                                            class:active={conflictMode === 'swap'}
                                            onclick={() => conflictMode = 'swap'}
                                        >
                                            {t('cal.modal.conflict_swap')}
                                        </button>
                                        <button
                                            type="button"
                                            class="dm-chip flex-1"
                                            class:active={conflictMode === 'replace'}
                                            onclick={() => conflictMode = 'replace'}
                                        >
                                            {t('cal.modal.conflict_replace')}
                                        </button>
                                    </div>
                                </div>
                            {/if}
                        {/if}
                    </div>
                {/if}

                <!-- Note -->
                <div>
                    <label for="dm-note" class="dm-sublabel">{t('cal.modal.note')}</label>
                    <input type="text" id="dm-note" placeholder={t('cal.modal.note_placeholder')} bind:value={note} />
                </div>

                <!-- Optional Extra Shift on Same Day (if ordinary < 24h) -->
                {#if shiftType === 'ordinaria' && Number(duration) < 24}
                    <div class="dm-extra-box">
                        {#if !hasExtraSameDay}
                            <button
                                type="button"
                                class="dm-add-extra-btn"
                                onclick={() => hasExtraSameDay = true}
                            >
                                {t('cal.modal.add_extra_same_day')}
                            </button>
                        {:else}
                            <div class="dm-extra-head">
                                <span class="font-700 text-md" style="color: var(--color-secondary);">
                                    {t('cal.modal.shift_comp')}
                                </span>
                                <button
                                    type="button"
                                    class="dm-rem-extra-btn"
                                    onclick={() => hasExtraSameDay = false}
                                >
                                    {t('cal.modal.remove_extra_same_day')}
                                </button>
                            </div>
                            <div class="dm-extra-grid">
                                <div>
                                    <label for="dm-ex-time" class="dm-sublabel">{t('cal.modal.extra_time')}</label>
                                    <input type="time" id="dm-ex-time" bind:value={extraTime} />
                                </div>
                                <div>
                                    <label for="dm-ex-dur" class="dm-sublabel">{t('cal.modal.extra_duration')}</label>
                                    <input type="number" id="dm-ex-dur" min="1" max="24" bind:value={extraDuration} />
                                </div>
                                <div>
                                    <label for="dm-ex-unit" class="dm-sublabel">{t('cal.modal.extra_unidad')}</label>
                                    <input type="text" id="dm-ex-unit" placeholder={t('cal.modal.unidad_extra_placeholder')} bind:value={extraUnidad} />
                                </div>
                            </div>
                        {/if}
                    </div>
                {/if}
            {/if}

            <div class="dm-actions">
                <button type="button" class="btn btn-secondary" onclick={close}>{t('cal.modal.btn_cancel')}</button>
                {#if hadExistingShift}
                    <button type="button" class="btn btn-outline dm-del-btn" onclick={handleDelete}>{t('cal.modal.btn_delete')}</button>
                {/if}
                <button type="button" class="btn btn-primary flex-1" onclick={handleSave}>{t('cal.modal.btn_save')}</button>
            </div>
        </div>
    </div>

    {#if pendingRestWarning}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="dm-confirm-overlay" onclick={() => pendingRestWarning = null}>
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div
                class="dm-confirm-box"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="dm-rest-title"
                tabindex="-1"
                onclick={(e) => e.stopPropagation()}
            >
                <div class="dm-confirm-icon" aria-hidden="true">⚠️</div>
                <h3 id="dm-rest-title" class="dm-confirm-title">{t('cal.modal.rest_warn_title')}</h3>
                <p class="dm-confirm-msg">{pendingRestWarning.message}</p>
                <div class="dm-confirm-actions">
                    <button
                        type="button"
                        class="btn btn-secondary flex-1"
                        onclick={() => pendingRestWarning = null}
                    >
                        {t('cal.modal.btn_cancel')}
                    </button>
                    <button
                        type="button"
                        class="btn btn-primary flex-1"
                        onclick={() => pendingRestWarning.commit()}
                    >
                        {t('cal.modal.rest_warn_continue')}
                    </button>
                </div>
            </div>
        </div>
    {/if}
{/if}

<style>
    .dm-overlay {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.55);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        z-index: 1000;
    }

    .dm-content {
        background: var(--color-surface);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-lg);
        width: 100%;
        max-width: 460px;
        max-height: 90vh;
        overflow-y: auto;
        padding: 1.35rem;
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
    }

    .dm-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
    }

    .dm-title {
        color: var(--color-primary);
        font-size: 1.1rem;
        text-transform: capitalize;
    }

    .dm-close-x {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        width: 32px;
        height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        font-weight: 700;
        color: var(--color-text-muted);
    }

    .dm-vac-banner {
        background: var(--color-vacation-light);
        color: #065f46;
        border: 1px solid #a7f3d0;
        border-radius: var(--radius-sm);
        padding: 0.55rem 0.75rem;
        font-size: 0.8rem;
        font-weight: 600;
    }

    .dm-hol-badge {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.45rem 0.75rem;
        font-size: 0.8rem;
        font-weight: 700;
    }

    .dm-local-hol {
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: var(--color-primary-light);
        padding: 0.55rem 0.75rem;
        border-radius: var(--radius-md);
        cursor: pointer;
        margin-bottom: 0;
    }

    .dm-section {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .dm-label {
        font-size: 0.82rem;
        font-weight: 700;
        color: var(--color-text);
        margin-bottom: 0;
    }

    .dm-sublabel {
        font-size: 0.75rem;
        color: var(--color-text-muted);
        margin-bottom: 0.25rem;
    }

    .dm-type-pills {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 0.4rem;
    }

    .dm-pill {
        padding: 0.55rem 0.35rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: inherit;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
    }

    .dm-pill.active {
        background: var(--color-text);
        border-color: var(--color-text);
        color: white;
    }

    .dm-pill.ord.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
    }

    .dm-pill.comp.active {
        background: var(--color-secondary);
        border-color: var(--color-secondary);
    }

    .dm-grid-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.6rem;
    }

    .dm-dur-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        align-items: center;
    }

    .dm-diets-row {
        display: flex;
        gap: 0.4rem;
    }

    .dm-linked-diets {
        margin-top: 0.55rem;
        padding: 0.6rem;
        border: 1px solid #fde68a;
        background: #fffbeb;
        border-radius: var(--radius-sm);
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
    }

    .dm-linked-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.4rem;
        font-size: 0.78rem;
        color: #92400e;
    }

    .dm-apply-diet-btn {
        background: #f59e0b;
        color: #fff;
        border: none;
        border-radius: var(--radius-full);
        padding: 0.18rem 0.55rem;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;
    }

    .dm-linked-diet-card {
        background: #ffffff;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.45rem 0.55rem;
        display: flex;
        flex-direction: column;
        gap: 0.28rem;
    }

    .dm-linked-diet-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.4rem;
    }

    .dm-linked-badge {
        font-size: 0.72rem;
        font-weight: 700;
        padding: 0.1rem 0.45rem;
        border-radius: var(--radius-full);
        background: #fef3c7;
        color: #92400e;
    }

    .dm-linked-badge.nocturna {
        background: #e0e7ff;
        color: #3730a3;
    }

    .dm-linked-edit {
        font-size: 0.76rem;
        font-weight: 700;
        color: var(--color-primary);
        text-decoration: none;
    }

    .dm-linked-edit:hover {
        text-decoration: underline;
    }

    .dm-linked-services {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
    }

    .dm-linked-svc {
        font-size: 0.78rem;
        color: var(--color-text);
        display: flex;
        flex-wrap: wrap;
        gap: 0.3rem;
    }

    .dm-linked-loc {
        color: var(--color-text-muted);
    }

    .dm-linked-add {
        display: inline-block;
        margin-top: 0.45rem;
        font-size: 0.8rem;
        font-weight: 700;
        color: var(--color-secondary);
        text-decoration: none;
    }

    .dm-linked-add:hover {
        text-decoration: underline;
    }

    .dm-chip {
        padding: 0.45rem 0.65rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: inherit;
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
    }

    .dm-chip.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
    }

    .dm-compact-input {
        width: 72px !important;
        padding: 0.4rem 0.5rem !important;
        font-size: 0.9rem !important;
    }

    .dm-extra-box {
        background: var(--color-secondary-light);
        border: 1px solid #bfdbfe;
        border-radius: var(--radius-md);
        padding: 0.75rem;
    }

    .dm-add-extra-btn {
        width: 100%;
        background: transparent;
        border: none;
        color: #1d4ed8;
        font-family: inherit;
        font-weight: 700;
        font-size: 0.85rem;
        cursor: pointer;
        text-align: center;
    }

    .dm-extra-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 0.5rem;
    }

    .dm-rem-extra-btn {
        background: white;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.2rem 0.5rem;
        font-size: 0.72rem;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
    }

    .dm-extra-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 0.4rem;
    }

    .dm-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        margin-top: 0.35rem;
    }

    .dm-del-btn {
        color: var(--color-primary);
        border-color: var(--color-primary-light);
    }

    .dm-move-box {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.75rem;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .dm-move-info {
        font-size: 0.8rem;
        font-weight: 600;
        color: #1e40af;
        background: var(--color-secondary-light);
        padding: 0.45rem 0.65rem;
        border-radius: var(--radius-sm);
    }

    .dm-move-conflict {
        background: #fff3cd;
        border: 1px solid #ffeeba;
        border-radius: var(--radius-sm);
        padding: 0.6rem;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .dm-conflict-text {
        font-size: 0.8rem;
        font-weight: 700;
        color: #856404;
    }

    .dm-conflict-pills {
        display: flex;
        gap: 0.4rem;
    }

    .dm-confirm-overlay {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.65);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        z-index: 1100;
    }

    .dm-confirm-box {
        background: var(--color-surface);
        border-radius: var(--radius-lg);
        border-top: 5px solid var(--color-warning);
        box-shadow: var(--shadow-lg);
        width: 100%;
        max-width: 400px;
        padding: 1.5rem;
        text-align: center;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    }

    .dm-confirm-icon {
        font-size: 2.5rem;
        line-height: 1;
    }

    .dm-confirm-title {
        font-size: 1.1rem;
        color: var(--color-text);
        margin-bottom: 0;
    }

    .dm-confirm-msg {
        font-size: 0.92rem;
        color: var(--color-text);
        line-height: 1.45;
    }

    .dm-confirm-actions {
        display: flex;
        gap: 0.5rem;
        margin-top: 0.35rem;
    }
</style>
