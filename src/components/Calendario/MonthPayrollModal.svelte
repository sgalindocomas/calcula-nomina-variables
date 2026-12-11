<script>
    import { extractPeriodShifts } from '../../lib/calendar-engine.js';
    import {
        calculateFullPayroll,
        calculateTotals,
        generateNaturalMonth,
        generatePayrollCycle
    } from '../../lib/payroll-logic.js';
    import { generateClaimText, generateInfoText } from '../../lib/text-generators.js';
    import { calendarStore, saveCalendarStore } from '../../lib/calendar-store.svelte.js';
    import { showToastMsg } from '../../lib/alert.svelte.js';
    import { t } from '../../lib/i18n/index.svelte.js';

    let {
        show = $bindable(false),
        year,
        month
    } = $props();

    const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
    const fmt = (num) => (Number.isInteger(num) ? num : parseFloat(num.toFixed(2)));

    let periodMode = $state('cycle'); // 'cycle' | 'natural'
    let activeTab = $state('nomina'); // 'nomina' | 'variables'

    let irpfLocal = $state(calendarStore.profile.irpf ?? 12);
    let prorrataLocal = $state(Boolean(calendarStore.profile.isProrrateada));

    // Text generator UI state
    let textTool = $state('none'); // 'none' | 'info' | 'claim'
    let generatedText = $state('');
    let claimHasOwed = $state(false);
    let owedData = $state({ comp: 0, prolong: 0, night: 0, sunday: 0, flocal: 0, fespecial: 0, festatal: 0, dietas: 0 });
    let abonadoData = $state({ comp: 0, prolong: 0, night: 0, sunday: 0, flocal: 0, fespecial: 0, festatal: 0, dietas: 0 });

    $effect(() => {
        if (show) {
            irpfLocal = calendarStore.profile.irpf ?? 12;
            prorrataLocal = Boolean(calendarStore.profile.isProrrateada);
            textTool = 'none';
            generatedText = '';
        }
    });

    let monthLabel = $derived(`${t(`common.months.${month}`)} ${year}`);

    let cycleDates = $derived(generatePayrollCycle(year, month));
    let naturalDates = $derived(generateNaturalMonth(year, month));

    function shortRange(dates) {
        if (!dates || dates.length === 0) return { start: '', end: '' };
        const s = dates[0];
        const e = dates[dates.length - 1];
        return {
            start: `${s.getDate()}/${s.getMonth() + 1}`,
            end: `${e.getDate()}/${e.getMonth() + 1}`
        };
    }

    let cycleRange = $derived(shortRange(cycleDates));
    let naturalRange = $derived(shortRange(naturalDates));

    let activeDates = $derived(periodMode === 'cycle' ? cycleDates : naturalDates);

    let periodShifts = $derived(
        extractPeriodShifts(activeDates, calendarStore.shifts, calendarStore.vacations)
    );
    let hasShifts = $derived(Object.keys(periodShifts).length > 0);
    let totals = $derived(calculateTotals(periodShifts, calendarStore.localHolidays));

    let payroll = $derived(
        calculateFullPayroll({
            totals,
            employee: {
                categoryKey: calendarStore.profile.categoryKey,
                trienio: calendarStore.profile.trienio
            },
            irpfPercent: irpfLocal,
            isProrrateada: prorrataLocal
        })
    );

    let variableRows = $derived.by(() => {
        if (!payroll) return [];
        const rows = [];
        const { variables: v, rates } = payroll;
        if (v.v_comp > 0) rows.push({ name: t('calc.step4.comp_hours'), val: v.v_comp, detail: `${fmt(totals.comp_hours)} h × ${eur.format(rates.p_hora)}` });
        if (v.v_prolong > 0) rows.push({ name: t('calc.step4.prolongation'), val: v.v_prolong, detail: `${fmt(v.prolongationHours)} h × ${eur.format(rates.p_hora)}` });
        if (v.v_night > 0) rows.push({ name: t('calc.step4.night_hours'), val: v.v_night, detail: `${fmt(totals.night_hours)} h × ${eur.format(rates.p_nocturnidad)}` });
        if (v.v_sunday > 0) rows.push({ name: t('calc.step4.sunday_hours'), val: v.v_sunday, detail: `${fmt(totals.sunday_hours)} h × ${eur.format(rates.p_domingo)}` });
        if (v.v_diets > 0) rows.push({ name: t('calc.step4.diets'), val: v.v_diets, detail: `${fmt(totals.diets)} uds × ${eur.format(rates.p_dieta)}` });
        if (v.v_flocal > 0) rows.push({ name: t('calc.step4.flocal'), val: v.v_flocal, detail: `${fmt(totals.f_local_hours)} h × ${eur.format(rates.p_flocal)}` });
        if (v.v_fespecial > 0) rows.push({ name: t('calc.step4.fespecial'), val: v.v_fespecial, detail: `${fmt(totals.f_especial_hours)} h × ${eur.format(rates.p_fespecial)}` });
        if (v.v_fnolocal > 0) rows.push({ name: t('calc.step4.fnolocal'), val: v.v_fnolocal, detail: `${fmt(totals.f_no_local_hours)} h × ${eur.format(rates.p_fnolocal)}` });
        return rows;
    });

    function syncProfileTaxes() {
        calendarStore.profile.irpf = Number(irpfLocal) || 0;
        calendarStore.profile.isProrrateada = Boolean(prorrataLocal);
        saveCalendarStore();
        showToastMsg(t('cal.profile.saved_toast'));
    }

    function openInfo() {
        textTool = 'info';
        generatedText = generateInfoText(periodShifts, totals, monthLabel, t);
    }

    function openClaim() {
        textTool = 'claim';
        generatedText = '';
    }

    function doGenerateClaim() {
        generatedText = generateClaimText(
            periodShifts,
            totals,
            monthLabel,
            { hasOwed: claimHasOwed, ...owedData },
            abonadoData,
            t
        );
    }

    function copyText() {
        navigator.clipboard.writeText(generatedText).then(() => {
            showToastMsg(t('calc.step4.toast_copy'));
        });
    }

    function close() {
        show = false;
    }

    function handleKeydown(e) {
        if (show && e.key === 'Escape') {
            close();
        }
    }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if show}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="mp-overlay" onclick={close}>
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div
            class="mp-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mp-title"
            tabindex="-1"
            onclick={(e) => e.stopPropagation()}
        >
            <div class="mp-header">
                <h2 id="mp-title" class="mp-title">{t('cal.payroll.title', { month: monthLabel })}</h2>
                <button type="button" class="mp-close" aria-label={t('calc.step4.btn_close')} onclick={close}>✕</button>
            </div>

            <!-- Period Mode Selector -->
            <div class="mp-period-switch">
                <button
                    type="button"
                    class="mp-pbtn"
                    class:active={periodMode === 'cycle'}
                    onclick={() => periodMode = 'cycle'}
                >
                    {t('cal.payroll.period_cycle', cycleRange)}
                </button>
                <button
                    type="button"
                    class="mp-pbtn"
                    class:active={periodMode === 'natural'}
                    onclick={() => periodMode = 'natural'}
                >
                    {t('cal.payroll.period_natural', naturalRange)}
                </button>
            </div>

            <!-- Sub-tabs -->
            <div class="mp-tabs">
                <button
                    type="button"
                    class="mp-tab"
                    class:active={activeTab === 'nomina'}
                    onclick={() => activeTab = 'nomina'}
                >
                    {t('cal.payroll.tab_nomina')}
                </button>
                <button
                    type="button"
                    class="mp-tab"
                    class:active={activeTab === 'variables'}
                    onclick={() => activeTab = 'variables'}
                >
                    {t('cal.payroll.tab_variables')}
                </button>
            </div>

            <div class="mp-body">
                {#if !payroll}
                    <div class="mp-warn">{t('cal.payroll.no_profile_warning')}</div>
                {:else}
                    {#if !hasShifts}
                        <div class="mp-info-note">{t('cal.payroll.empty_shifts_hint')}</div>
                    {/if}

                    {#if activeTab === 'nomina'}
                        <!-- Hero Net Pay -->
                        <div class="mp-hero">
                            <span class="mp-hero-label">{t('calc.step5.liquido')}</span>
                            <strong class="mp-hero-val">{eur.format(payroll.liquido)}</strong>
                            <div class="mp-hero-sub">
                                <span>{t('cal.payroll.bruto')}: <strong>{eur.format(payroll.totalDevengado)}</strong></span>
                                <span>·</span>
                                <span>{t('cal.payroll.deducciones')}: <strong>-{eur.format(payroll.totalDeducciones)}</strong></span>
                            </div>
                        </div>

                        <!-- Quick IRPF & Prorrata -->
                        <div class="mp-adjust-card">
                            <div class="mp-adjust-row">
                                <div class="mp-irpf-box">
                                    <label for="mp-irpf" class="mb-0 text-sm">{t('calc.step5.irpf')}</label>
                                    <input type="number" id="mp-irpf" min="0" max="50" step="0.5" bind:value={irpfLocal} />
                                </div>
                                <label for="mp-prorrata" class="mp-prorrata-box">
                                    <input type="checkbox" id="mp-prorrata" class="checkbox-md accent-primary" bind:checked={prorrataLocal} />
                                    <span class="text-sm font-600">{t('calc.step5.prorrata')}</span>
                                </label>
                            </div>
                            {#if irpfLocal !== calendarStore.profile.irpf || prorrataLocal !== Boolean(calendarStore.profile.isProrrateada)}
                                <button type="button" class="mp-sync-btn" onclick={syncProfileTaxes}>
                                    {t('cal.payroll.sync_profile_irpf')}
                                </button>
                            {/if}
                        </div>

                        <div class="mp-dev-warn">{t('calc.step5.dev_warning')}</div>

                        <!-- Devengos -->
                        <div class="mp-card">
                            <h3 class="mp-card-title text-primary">{t('calc.step5.devengos')}</h3>
                            <div class="result-row"><span>{t('calc.step5.base')}<span class="result-breakdown">30 d × {eur.format(payroll.salarioBase / 30)}</span></span><strong>{eur.format(payroll.salarioBase)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.formacion')}<span class="result-breakdown">30 d × {eur.format(payroll.compFormacion / 30)}</span></span><strong>{eur.format(payroll.compFormacion)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.antiguedad')}<span class="result-breakdown">30 d × {eur.format(payroll.antiguedad / 30)}</span></span><strong>{eur.format(payroll.antiguedad)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.asistencia')}<span class="result-breakdown">30 d × {eur.format(payroll.plusAsistencia / 30)}</span></span><strong>{eur.format(payroll.plusAsistencia)}</strong></div>

                            {#each variableRows as row}
                                <div class="result-row"><span>{row.name}<span class="result-breakdown">{row.detail}</span></span><strong>{eur.format(row.val)}</strong></div>
                            {/each}

                            {#if payroll.isProrrateada}
                                <div class="result-row"><span>{t('calc.step5.pp_verano')}</span><strong>{eur.format(payroll.prorrataUnaPaga)}</strong></div>
                                <div class="result-row"><span>{t('calc.step5.pp_invierno')}</span><strong>{eur.format(payroll.prorrataUnaPaga)}</strong></div>
                            {/if}

                            <div class="result-row"><span>{t('calc.step4.acuenta')}</span><strong>{eur.format(payroll.aCuentaConvenio)}</strong></div>
                            <div class="result-row mp-total-row">
                                <span class="font-700">{t('calc.step5.total_dev')}</span>
                                <strong class="text-primary">{eur.format(payroll.totalDevengado)}</strong>
                            </div>
                        </div>

                        <!-- Retenciones -->
                        <div class="mp-card">
                            <h3 class="mp-card-title text-muted">{t('calc.step5.retenciones')}</h3>
                            <div class="result-row"><span>{t('calc.step5.irpf')} ({payroll.irpfRate}%)<span class="result-breakdown">{eur.format(payroll.baseIRPF)} × {payroll.irpfRate}%</span></span><strong>-{eur.format(payroll.dedIRPF)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.cc')}<span class="result-breakdown">{eur.format(payroll.baseCC)} × 4.7%</span></span><strong>-{eur.format(payroll.dedCC)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.mei')}<span class="result-breakdown">{eur.format(payroll.baseCC)} × 0.15%</span></span><strong>-{eur.format(payroll.dedMEI)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.fp')}<span class="result-breakdown">{eur.format(payroll.baseAT)} × 0.10%</span></span><strong>-{eur.format(payroll.dedFP)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.desempleo')}<span class="result-breakdown">{eur.format(payroll.baseAT)} × 1.55%</span></span><strong>-{eur.format(payroll.dedDesempleo)}</strong></div>
                            <div class="result-row mp-total-row">
                                <span class="font-700">{t('calc.step5.total_ded')}</span>
                                <strong>-{eur.format(payroll.totalDeducciones)}</strong>
                            </div>
                        </div>

                        <!-- Bases -->
                        <div class="mp-card">
                            <h3 class="mp-card-title">{t('calc.step5.bases')}</h3>
                            <div class="result-row"><span>{t('calc.step5.base_prorrata')}</span><strong>{payroll.isProrrateada ? '—' : eur.format(payroll.prorrataMensualPagasExtras)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.base_irpf')}</span><strong>{eur.format(payroll.baseIRPF)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.base_cc')}</span><strong>{eur.format(payroll.baseCC)}</strong></div>
                            <div class="result-row"><span>{t('calc.step5.base_at')}</span><strong>{eur.format(payroll.baseAT)}</strong></div>
                        </div>
                    {:else}
                        <!-- VARIABLES TAB -->
                        <div class="mp-card">
                            <h3 class="mp-card-title">{t('calc.step4.breakdown')}</h3>
                            {#if variableRows.length === 0}
                                <p class="text-md text-muted">{t('cal.payroll.no_variables')}</p>
                            {:else}
                                {#each variableRows as row}
                                    <div class="result-row"><span>{row.name}<span class="result-breakdown">{row.detail}</span></span><strong>{eur.format(row.val)}</strong></div>
                                {/each}
                                <div class="result-row text-primary font-600">
                                    <span>{t('calc.step4.acuenta')}</span>
                                    <strong>{eur.format(payroll.variablesAcuenta)}</strong>
                                </div>
                                <div class="result-row mp-total-row">
                                    <span class="font-700">{t('cal.payroll.variables_total')}</span>
                                    <strong class="text-primary">{eur.format(payroll.totalVariables)}</strong>
                                </div>
                            {/if}
                        </div>

                        <p class="text-sm text-center text-muted">{t('calc.step4.note', { hours: totals.ord_hours })}</p>

                        {#if textTool === 'none'}
                            <div class="mp-text-btns">
                                <button type="button" class="btn btn-outline flex-1" onclick={openInfo}>{t('calc.step4.btn_info')}</button>
                                <button type="button" class="btn btn-outline flex-1" onclick={openClaim}>{t('calc.step4.btn_claim')}</button>
                            </div>
                        {:else if textTool === 'info'}
                            <div class="mp-card">
                                <h3 class="mp-card-title text-primary">{t('calc.step4.info_title')}</h3>
                                <textarea readonly class="w-full h-150 text-md p-05 border-border rounded-md bg-bg mb-1 resize-none" value={generatedText}></textarea>
                                <button type="button" class="btn btn-primary w-full" onclick={copyText}>{t('calc.step4.btn_copy')}</button>
                                <button type="button" class="btn btn-outline w-full mt-05" onclick={() => textTool = 'none'}>{t('calc.step4.btn_close')}</button>
                            </div>
                        {:else if textTool === 'claim'}
                            <div class="mp-card">
                                <h3 class="mp-card-title text-primary">{t('calc.step4.claim_title')}</h3>
                                <label for="mp-claim-owed" class="mp-claim-check mb-1">
                                    <span class="text-md font-600">{t('calc.step4.claim_owed')}</span>
                                    <input type="checkbox" id="mp-claim-owed" class="checkbox-md accent-primary" bind:checked={claimHasOwed} />
                                </label>

                                {#if claimHasOwed}
                                    <div class="mb-1 p-1 bg-bg rounded-md border-dashed">
                                        <p class="text-sm mb-05">{t('calc.step4.owed_desc')}</p>
                                        <div class="grid-2-col gap-05">
                                            <div><label for="ow-comp" class="text-sm">{t('calc.step4.h_comp_ad')}</label><input id="ow-comp" type="number" bind:value={owedData.comp} min="0" /></div>
                                            <div><label for="ow-prol" class="text-sm">{t('calc.step4.prolong_ad')}</label><input id="ow-prol" type="number" bind:value={owedData.prolong} min="0" /></div>
                                            <div><label for="ow-night" class="text-sm">{t('calc.step4.night_ad')}</label><input id="ow-night" type="number" step="0.1" bind:value={owedData.night} min="0" /></div>
                                            <div><label for="ow-sun" class="text-sm">{t('calc.step4.sunday_ad')}</label><input id="ow-sun" type="number" step="0.1" bind:value={owedData.sunday} min="0" /></div>
                                            <div><label for="ow-floc" class="text-sm">{t('calc.step4.flocal_ad')}</label><input id="ow-floc" type="number" step="0.1" bind:value={owedData.flocal} min="0" /></div>
                                            <div><label for="ow-fesp" class="text-sm">{t('calc.step4.fespecial_ad')}</label><input id="ow-fesp" type="number" step="0.1" bind:value={owedData.fespecial} min="0" /></div>
                                            <div><label for="ow-fno" class="text-sm">{t('calc.step4.fnolocal_ad')}</label><input id="ow-fno" type="number" step="0.1" bind:value={owedData.festatal} min="0" /></div>
                                            <div><label for="ow-diet" class="text-sm">{t('calc.step4.diets_ad')}</label><input id="ow-diet" type="number" bind:value={owedData.dietas} min="0" /></div>
                                        </div>
                                    </div>
                                {/if}

                                <p class="text-sm mb-05">{t('calc.step4.abonado_desc')}</p>
                                <div class="grid-2-col gap-05 mb-1">
                                    <div><label for="ab-comp" class="text-sm">{t('calc.step4.h_comp_ab')}</label><input id="ab-comp" type="number" bind:value={abonadoData.comp} min="0" /></div>
                                    <div><label for="ab-prol" class="text-sm">{t('calc.step4.prolong_ab')}</label><input id="ab-prol" type="number" bind:value={abonadoData.prolong} min="0" /></div>
                                    <div><label for="ab-night" class="text-sm">{t('calc.step4.night_ab')}</label><input id="ab-night" type="number" step="0.1" bind:value={abonadoData.night} min="0" /></div>
                                    <div><label for="ab-sun" class="text-sm">{t('calc.step4.sunday_ab')}</label><input id="ab-sun" type="number" step="0.1" bind:value={abonadoData.sunday} min="0" /></div>
                                    <div><label for="ab-floc" class="text-sm">{t('calc.step4.flocal_ab')}</label><input id="ab-floc" type="number" step="0.1" bind:value={abonadoData.flocal} min="0" /></div>
                                    <div><label for="ab-fesp" class="text-sm">{t('calc.step4.fespecial_ab')}</label><input id="ab-fesp" type="number" step="0.1" bind:value={abonadoData.fespecial} min="0" /></div>
                                    <div><label for="ab-fno" class="text-sm">{t('calc.step4.fnolocal_ab')}</label><input id="ab-fno" type="number" step="0.1" bind:value={abonadoData.festatal} min="0" /></div>
                                    <div><label for="ab-diet" class="text-sm">{t('calc.step4.diets_ab')}</label><input id="ab-diet" type="number" bind:value={abonadoData.dietas} min="0" /></div>
                                </div>

                                <button type="button" class="btn btn-outline w-full mb-1 text-md" onclick={doGenerateClaim}>{t('calc.step4.btn_gen_text')}</button>
                                <textarea readonly class="w-full h-150 text-md p-05 border-border rounded-md bg-bg mb-1 resize-none" value={generatedText}></textarea>
                                {#if generatedText}
                                    <button type="button" class="btn btn-primary w-full" onclick={copyText}>{t('calc.step4.btn_copy')}</button>
                                {/if}
                                <button type="button" class="btn btn-outline w-full mt-05" onclick={() => textTool = 'none'}>{t('calc.step4.btn_close')}</button>
                            </div>
                        {/if}
                    {/if}
                {/if}
            </div>
        </div>
    </div>
{/if}

<style>
    .mp-overlay {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.58);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0.75rem;
        z-index: 1000;
    }

    .mp-modal {
        background: var(--color-bg);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-lg);
        width: 100%;
        max-width: 640px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .mp-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 1rem 1.25rem;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
    }

    .mp-title {
        font-size: 1.2rem;
        color: var(--color-primary);
        margin-bottom: 0;
        text-transform: capitalize;
    }

    .mp-close {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        width: 34px;
        height: 34px;
        font-weight: 700;
        cursor: pointer;
        color: var(--color-text-muted);
    }

    .mp-period-switch {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.35rem;
        padding: 0.55rem 1.25rem;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
    }

    .mp-pbtn {
        padding: 0.4rem 0.5rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-bg);
        color: var(--color-text-muted);
        font-family: inherit;
        font-size: 0.75rem;
        font-weight: 700;
        cursor: pointer;
    }

    .mp-pbtn.active {
        background: var(--color-primary-light);
        border-color: var(--color-primary);
        color: var(--color-primary);
    }

    .mp-tabs {
        display: grid;
        grid-template-columns: 1fr 1fr;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
    }

    .mp-tab {
        padding: 0.65rem;
        border: none;
        border-bottom: 3px solid transparent;
        background: transparent;
        font-family: inherit;
        font-size: 0.9rem;
        font-weight: 700;
        color: var(--color-text-muted);
        cursor: pointer;
    }

    .mp-tab.active {
        color: var(--color-primary);
        border-bottom-color: var(--color-primary);
    }

    .mp-body {
        padding: 1.15rem 1.25rem;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
    }

    .mp-hero {
        background: var(--color-primary-light);
        border: 2px solid var(--color-primary);
        border-radius: var(--radius-md);
        padding: 1.15rem;
        text-align: center;
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
    }

    .mp-hero-label {
        font-size: 0.9rem;
        font-weight: 700;
        color: var(--color-primary);
    }

    .mp-hero-val {
        font-size: 2rem;
        font-weight: 900;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
    }

    .mp-hero-sub {
        display: flex;
        justify-content: center;
        gap: 0.5rem;
        font-size: 0.8rem;
        color: var(--color-text-muted);
        font-variant-numeric: tabular-nums;
    }

    .mp-adjust-card {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.75rem 0.9rem;
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    .mp-adjust-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        flex-wrap: wrap;
    }

    .mp-irpf-box {
        display: flex;
        align-items: center;
        gap: 0.5rem;
    }

    .mp-irpf-box input {
        width: 82px;
        padding: 0.35rem 0.55rem;
    }

    .mp-prorrata-box {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        cursor: pointer;
        margin-bottom: 0;
    }

    .mp-sync-btn {
        background: var(--color-primary-light);
        color: var(--color-primary);
        border: 1px solid var(--color-primary);
        border-radius: var(--radius-sm);
        padding: 0.35rem 0.65rem;
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
        font-family: inherit;
    }

    .mp-dev-warn {
        background: #fff3cd;
        color: #856404;
        border: 1px solid #ffeeba;
        border-radius: var(--radius-sm);
        padding: 0.65rem 0.8rem;
        font-size: 0.78rem;
    }

    .mp-warn {
        background: #fee2e2;
        color: #991b1b;
        border-radius: var(--radius-md);
        padding: 1rem;
        font-weight: 600;
    }

    .mp-info-note {
        background: var(--color-secondary-light);
        color: #1e40af;
        border-radius: var(--radius-sm);
        padding: 0.6rem 0.8rem;
        font-size: 0.8rem;
        font-weight: 600;
    }

    .mp-card {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.9rem 1rem;
    }

    .mp-card-title {
        font-size: 1rem;
        border-bottom: 1px solid var(--color-border);
        padding-bottom: 0.45rem;
        margin-bottom: 0.4rem;
    }

    .mp-total-row {
        border-top: 2px solid var(--color-border);
        margin-top: 0.45rem;
        padding-top: 0.6rem;
    }

    .mp-text-btns {
        display: flex;
        gap: 0.6rem;
        flex-wrap: wrap;
    }

    .mp-claim-check {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0.5rem 0.75rem;
        background: var(--color-bg);
        border-radius: var(--radius-sm);
        border: 1px solid var(--color-border);
        cursor: pointer;
    }
</style>
