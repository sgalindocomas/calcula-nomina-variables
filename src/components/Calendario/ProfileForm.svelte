<script>
    import { data } from '../../lib/data.js';
    import { calendarStore, saveCalendarStore } from '../../lib/calendar-store.svelte.js';
    import { showToastMsg } from '../../lib/alert.svelte.js';
    import { t } from '../../lib/i18n/index.svelte.js';

    let { showSaveButton = false } = $props();

    const SHIFT_DURATIONS = [24, 16, 12, 8];

    const categorias = Object.entries(data.categorias)
        .map(([key, cat]) => ({
            key,
            nombre: cat.nombre,
            trienios: Object.keys(cat.trienios)
        }))
        .sort((a, b) => {
            const aIsTes = a.key.startsWith('tes_');
            const bIsTes = b.key.startsWith('tes_');
            if (aIsTes && !bIsTes) return -1;
            if (!aIsTes && bIsTes) return 1;
            return 0;
        });

    let selectedCatTrienios = $derived(
        categorias.find(c => c.key === calendarStore.profile.categoryKey)?.trienios || []
    );

    function handleCategoryChange(e) {
        calendarStore.profile.categoryKey = e.target.value;
        if (!selectedCatTrienios.includes(String(calendarStore.profile.trienio))) {
            calendarStore.profile.trienio = '0';
        }
        saveCalendarStore();
    }

    function setDuration(hours) {
        calendarStore.profile.shiftDuration = hours;
        saveCalendarStore();
    }

    function handleInputSave() {
        saveCalendarStore();
    }

    function handleManualSave() {
        saveCalendarStore();
        showToastMsg(t('cal.profile.saved_toast'));
    }
</script>

<div class="pf-wrap">
    <div class="pf-grid">
        <div class="form-group mb-0">
            <label for="cal-prof-category">{t('cal.profile.category')}</label>
            <select
                id="cal-prof-category"
                value={calendarStore.profile.categoryKey}
                onchange={handleCategoryChange}
            >
                <option value="">{t('cal.profile.category_placeholder')}</option>
                {#each categorias as cat}
                    <option value={cat.key}>{t(`calc.categories.${cat.key}`)}</option>
                {/each}
            </select>
        </div>

        <div class="form-group mb-0">
            <label for="cal-prof-seniority">{t('cal.profile.seniority')}</label>
            <select
                id="cal-prof-seniority"
                bind:value={calendarStore.profile.trienio}
                onchange={handleInputSave}
                disabled={!calendarStore.profile.categoryKey}
            >
                <option value="">{t('cal.profile.seniority_placeholder')}</option>
                {#each selectedCatTrienios as trienio}
                    <option value={trienio}>{trienio} {t('cal.profile.trienio_unit')}</option>
                {/each}
            </select>
        </div>
    </div>

    <div class="form-group mt-1 mb-0">
        <span class="pf-label">{t('cal.profile.shift_duration')}</span>
        <div class="pf-pills">
            {#each SHIFT_DURATIONS as hours}
                <button
                    type="button"
                    class="pf-pill"
                    class:active={Number(calendarStore.profile.shiftDuration) === hours}
                    onclick={() => setDuration(hours)}
                >
                    {hours} h
                </button>
            {/each}
        </div>
    </div>

    <div class="pf-grid pf-grid-3 mt-1">
        <div class="form-group mb-0">
            <label for="cal-prof-time">{t('cal.profile.start_time')}</label>
            <input
                type="time"
                id="cal-prof-time"
                bind:value={calendarStore.profile.startTime}
                onchange={handleInputSave}
            />
        </div>

        <div class="form-group mb-0">
            <label for="cal-prof-irpf">{t('cal.profile.irpf')}</label>
            <div class="pf-irpf-wrap">
                <input
                    type="number"
                    id="cal-prof-irpf"
                    min="0"
                    max="50"
                    step="0.5"
                    bind:value={calendarStore.profile.irpf}
                    onchange={handleInputSave}
                />
                <span class="pf-suffix">%</span>
            </div>
        </div>

        <div class="form-group mb-0">
            <label for="cal-prof-unidad">{t('cal.profile.default_unidad')}</label>
            <input
                type="text"
                id="cal-prof-unidad"
                placeholder={t('cal.profile.default_unidad_placeholder')}
                bind:value={calendarStore.profile.defaultUnidad}
                onchange={handleInputSave}
            />
        </div>
    </div>

    <label for="cal-prof-prorrata" class="pf-check-card mt-1">
        <span class="font-600 text-base">{t('cal.profile.prorrata')}</span>
        <input
            type="checkbox"
            id="cal-prof-prorrata"
            class="checkbox-md accent-primary"
            bind:checked={calendarStore.profile.isProrrateada}
            onchange={handleInputSave}
        />
    </label>

    {#if showSaveButton}
        <div class="mt-1">
            <button type="button" class="btn btn-primary w-full" onclick={handleManualSave}>
                {t('cal.modal.btn_save')}
            </button>
        </div>
    {/if}
</div>

<style>
    .pf-wrap {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .pf-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 1rem;
    }

    @media (min-width: 640px) {
        .pf-grid {
            grid-template-columns: 1fr 1fr;
        }
        .pf-grid-3 {
            grid-template-columns: 1fr 1fr 1fr;
        }
    }

    .pf-label {
        display: block;
        font-size: 0.875rem;
        font-weight: 600;
        margin-bottom: 0.5rem;
        color: var(--color-text);
    }

    .pf-pills {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 0.5rem;
    }

    .pf-pill {
        padding: 0.65rem 0.5rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: inherit;
        font-weight: 700;
        font-size: 0.95rem;
        cursor: pointer;
        transition: var(--transition-fast);
    }

    .pf-pill:hover {
        border-color: var(--color-primary);
    }

    .pf-pill.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
        box-shadow: var(--shadow-sm);
    }

    .pf-irpf-wrap {
        position: relative;
        display: flex;
        align-items: center;
    }

    .pf-irpf-wrap input {
        padding-right: 2.2rem;
    }

    .pf-suffix {
        position: absolute;
        right: 0.85rem;
        color: var(--color-text-muted);
        font-weight: 700;
        pointer-events: none;
    }

    .pf-check-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0.75rem 1rem;
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        cursor: pointer;
        margin-bottom: 0;
    }
</style>
