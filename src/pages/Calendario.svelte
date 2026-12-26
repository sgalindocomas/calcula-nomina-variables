<script>
    import { onMount } from 'svelte';
    import { countVacationDaysInYear, extractPeriodShifts } from '../lib/calendar-engine.js';
    import { calculateTotals, generatePayrollCycle } from '../lib/payroll-logic.js';
    import { calendarStore, dismissPrivacyBanner } from '../lib/calendar-store.svelte.js';
    import { DIETAS_STORAGE_KEY, loadSavedDiets } from '../lib/dietas-store.js';
    import { t } from '../lib/i18n/index.svelte.js';

    import LanguageSelector from '../components/LanguageSelector.svelte';
    import CustomAlert from '../components/CustomAlert.svelte';
    import GlobalToast from '../components/GlobalToast.svelte';
    import InstallPrompt from '../components/InstallPrompt.svelte';

    import SetupWizard from '../components/Calendario/SetupWizard.svelte';
    import MonthCalendar from '../components/Calendario/MonthCalendar.svelte';
    import AnnualSummary from '../components/Calendario/AnnualSummary.svelte';
    import ScheduleBuilder from '../components/Calendario/ScheduleBuilder.svelte';
    import VacationsManager from '../components/Calendario/VacationsManager.svelte';
    import ProfileForm from '../components/Calendario/ProfileForm.svelte';
    import DayEventModal from '../components/Calendario/DayEventModal.svelte';
    import MonthPayrollModal from '../components/Calendario/MonthPayrollModal.svelte';

    const now = new Date();
    let viewYear = $state(now.getFullYear());
    let viewMonth = $state(now.getMonth() + 1);
    let activeView = $state('calendar'); // 'calendar' | 'builder' | 'vacations' | 'profile'

    let showDayModal = $state(false);
    let editingDateObj = $state(null);
    let modalIntent = $state('edit');
    let showPayrollModal = $state(false);
    let savedDiets = $state(loadSavedDiets());

    function refreshDiets() {
        savedDiets = loadSavedDiets();
    }

    onMount(() => {
        const onStorage = (e) => {
            if (!e.key || e.key === DIETAS_STORAGE_KEY) refreshDiets();
        };
        window.addEventListener('focus', refreshDiets);
        window.addEventListener('storage', onStorage);

        // Support deep-link from /dietas: ./calendario.html?fecha=YYYY-MM-DD
        const params = new URLSearchParams(window.location.search);
        const qDate = params.get('fecha');
        if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
            const [y, m, d] = qDate.split('-').map(Number);
            if (y && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                viewYear = y;
                viewMonth = m;
                activeView = 'calendar';
                if (calendarStore.isConfigured) {
                    openDayModal(new Date(y, m - 1, d), 'edit');
                }
            }
        }

        return () => {
            window.removeEventListener('focus', refreshDiets);
            window.removeEventListener('storage', onStorage);
        };
    });

    const fmt = (num) => (Number.isInteger(num) ? num : parseFloat(num.toFixed(2)));

    let viewedMonthName = $derived(t(`common.months.${viewMonth}`));
    let cycleDates = $derived(generatePayrollCycle(viewYear, viewMonth));
    let cycleRange = $derived.by(() => {
        if (!cycleDates.length) return { start: '', end: '' };
        const s = cycleDates[0];
        const e = cycleDates[cycleDates.length - 1];
        return {
            start: `${s.getDate()}/${s.getMonth() + 1}`,
            end: `${e.getDate()}/${e.getMonth() + 1}`
        };
    });

    let cycleShifts = $derived(
        extractPeriodShifts(cycleDates, calendarStore.shifts, calendarStore.vacations)
    );
    let cycleTotals = $derived(calculateTotals(cycleShifts, calendarStore.localHolidays));
    let totalHolidayHours = $derived(
        fmt(
            cycleTotals.sunday_hours +
            cycleTotals.f_local_hours +
            cycleTotals.f_especial_hours +
            cycleTotals.f_no_local_hours
        )
    );

    let profileCategoryLabel = $derived(
        calendarStore.profile.categoryKey
            ? t(`calc.categories.${calendarStore.profile.categoryKey}`)
            : '—'
    );
    let viewedYearVacationDays = $derived(
        countVacationDaysInYear(viewYear, calendarStore.vacations)
    );

    function openDayModal(date, intent = 'edit') {
        editingDateObj = date;
        modalIntent = intent;
        showDayModal = true;
    }

    function handleWizardComplete() {
        const cur = new Date();
        viewYear = cur.getFullYear();
        viewMonth = cur.getMonth() + 1;
        activeView = 'calendar';
    }
</script>

<div class="app-container shadow-glass cal-shell">
    <!-- Header -->
    <header class="header">
        <a href="./index.html" class="cal-brand-link" title={t('common.back_home')}>
            <span class="vt-header-title font-inter text-base font-800 text-black">{t('common.title')}</span>
            <img src="./ccoo.png" alt="Logo CCOO Catalunya" class="vt-header-logo h-35 mb-0" />
        </a>
        <div class="flex-center mb-1">
            <LanguageSelector />
        </div>
        <h1 class="mt-0">{t('cal.header.title')}</h1>
        <p>{t('cal.header.subtitle')}</p>
    </header>

    {#if !calendarStore.privacyBannerDismissed}
        <div class="cal-privacy-banner" role="region" aria-label={t('cal.privacy.title')}>
            <div class="cal-privacy-body">
                <span class="cal-privacy-ico" aria-hidden="true">🔒</span>
                <div>
                    <strong class="cal-privacy-title">{t('cal.privacy.title')}</strong>
                    <p class="cal-privacy-text">{t('cal.privacy.text')}</p>
                </div>
            </div>
            <button type="button" class="btn btn-primary cal-privacy-btn" onclick={dismissPrivacyBanner}>
                {t('cal.privacy.btn_ok')}
            </button>
        </div>
    {/if}

    {#if !calendarStore.isConfigured}
        <SetupWizard onComplete={handleWizardComplete} />
    {:else}
        <!-- View Switcher (3 main tabs) -->
        <nav class="cal-nav-tabs" aria-label={t('cal.header.title')}>
            <button
                type="button"
                class="cal-nav-tab"
                class:active={activeView === 'calendar'}
                onclick={() => activeView = 'calendar'}
            >
                <span class="cal-tab-ico" aria-hidden="true">📅</span>
                <span>{t('cal.tabs.calendar')}</span>
            </button>
            <button
                type="button"
                class="cal-nav-tab"
                class:active={activeView === 'summary'}
                onclick={() => activeView = 'summary'}
            >
                <span class="cal-tab-ico" aria-hidden="true">📊</span>
                <span>{t('cal.tabs.summary')}</span>
            </button>
            <button
                type="button"
                class="cal-nav-tab"
                class:active={activeView === 'vacations'}
                onclick={() => activeView = 'vacations'}
            >
                <span class="cal-tab-ico" aria-hidden="true">🏖️</span>
                <span>{t('cal.tabs.vacations')}</span>
            </button>
        </nav>

        {#if activeView !== 'vacations' && viewedYearVacationDays < 30}
            <div class="cal-vac-banner" role="status">
                <div class="cal-vac-banner-text">
                    <span aria-hidden="true">🏖️</span>
                    <span>{t('cal.vacations.banner_missing', { count: viewedYearVacationDays, year: viewYear })}</span>
                </div>
                <button
                    type="button"
                    class="cal-vac-banner-link"
                    onclick={() => activeView = 'vacations'}
                >
                    {t('cal.vacations.banner_link')}
                </button>
            </div>
        {/if}

        <main class="cal-main">
            {#if activeView === 'calendar'}
                <div class="cal-workspace">
                    <div class="cal-col-calendar">
                        <MonthCalendar
                            bind:year={viewYear}
                            bind:month={viewMonth}
                            {savedDiets}
                            onSelectDay={openDayModal}
                        />
                    </div>

                    <aside class="cal-col-sidebar">
                        <!-- Always-visible Calculate Payroll CTA & Monthly Summary -->
                        <div class="cal-summary-card">
                            <h3 class="cal-summary-title">
                                {t('cal.calendar.summary_title', cycleRange)}
                            </h3>

                            <div class="cal-stats-grid">
                                <div class="cal-stat">
                                    <span class="cal-stat-label">{t('cal.calendar.stat_ord')}</span>
                                    <strong class="cal-stat-val">{fmt(cycleTotals.ord_hours)} h</strong>
                                </div>
                                <div class="cal-stat">
                                    <span class="cal-stat-label">{t('cal.calendar.stat_comp')}</span>
                                    <strong class="cal-stat-val" style="color: var(--color-secondary);">{fmt(cycleTotals.comp_hours)} h</strong>
                                </div>
                                <div class="cal-stat">
                                    <span class="cal-stat-label">{t('cal.calendar.stat_night')}</span>
                                    <strong class="cal-stat-val">{fmt(cycleTotals.night_hours)} h</strong>
                                </div>
                                <div class="cal-stat">
                                    <span class="cal-stat-label">{t('cal.calendar.stat_holidays')}</span>
                                    <strong class="cal-stat-val">{totalHolidayHours} h</strong>
                                </div>
                                <div class="cal-stat">
                                    <span class="cal-stat-label">{t('cal.calendar.stat_diets')}</span>
                                    <strong class="cal-stat-val">{cycleTotals.diets}</strong>
                                </div>
                                <div class="cal-stat">
                                    <span class="cal-stat-label">{t('cal.calendar.stat_prolong')}</span>
                                    <strong class="cal-stat-val">{cycleTotals.prolongation_mins} m</strong>
                                </div>
                            </div>

                            <button
                                type="button"
                                class="btn btn-primary w-full cal-payroll-btn"
                                onclick={() => showPayrollModal = true}
                            >
                                💶 {t('cal.calendar.btn_calc_payroll', { month: viewedMonthName })}
                            </button>
                        </div>

                        <!-- Profile & Quick Links -->
                        <div class="cal-quick-info">
                            <div class="cal-quick-meta">
                                {t('cal.calendar.quick_profile', {
                                    cat: profileCategoryLabel,
                                    trienio: calendarStore.profile.trienio || '0',
                                    irpf: calendarStore.profile.irpf ?? 0
                                })}
                            </div>
                            <div class="cal-quick-actions">
                                <button type="button" class="cal-link-pill" onclick={() => activeView = 'summary'}>
                                    📊 {t('cal.tabs.summary')}
                                </button>
                                <button type="button" class="cal-link-pill" onclick={() => activeView = 'vacations'}>
                                    🏖️ {t('cal.tabs.vacations')}
                                </button>
                                <button type="button" class="cal-link-pill" onclick={() => activeView = 'profile'}>
                                    ⚙️ {t('cal.tabs.profile')}
                                </button>
                            </div>
                        </div>
                    </aside>
                </div>
            {:else if activeView === 'summary'}
                <AnnualSummary
                    year={viewYear}
                    onChangeYear={(y) => viewYear = y}
                    onJumpToMonth={(y, m) => { viewYear = y; viewMonth = m; activeView = 'calendar'; }}
                />
            {:else if activeView === 'vacations'}
                <div class="cal-section-head">
                    <h2>{t('cal.vacations.title')}</h2>
                    <p>{t('cal.vacations.desc')}</p>
                </div>
                <VacationsManager />
            {:else}
                <div class="cal-section-head">
                    <h2>{t('cal.profile.title')}</h2>
                    <p>{t('cal.profile.desc')}</p>
                </div>
                <ProfileForm showSaveButton={true} />

                <details class="cal-builder-details mt-15">
                    <summary class="cal-builder-summary">
                        <span>🎨 {t('cal.builder.title')}</span>
                    </summary>
                    <div class="cal-builder-body">
                        <p class="text-md mb-1">{t('cal.builder.desc')}</p>
                        <ScheduleBuilder />
                    </div>
                </details>
            {/if}
        </main>
    {/if}

    <!-- Back Home & Profile shortcut -->
    <div class="cal-bottom-actions">
        <a href="./index.html" class="btn btn-secondary" style="text-decoration: none;">
            ← {t('common.back_home')}
        </a>
        {#if calendarStore.isConfigured && activeView !== 'profile'}
            <button type="button" class="btn btn-outline" onclick={() => activeView = 'profile'}>
                ⚙️ {t('cal.tabs.profile')}
            </button>
        {/if}
    </div>

    <!-- Affiliation Banner -->
    <div class="affiliation-banner">
        <h3>{t('common.affiliation.title')}</h3>
        <p>{t('common.affiliation.text')}</p>
        <a href="https://www.ccoo.cat/afiliat" target="_blank" class="btn-white">{t('common.affiliation.btn')}</a>
    </div>
</div>

<!-- Contact Pre-footer -->
<div class="contact-prefooter">
    <p>{t('common.contact.text')}</p>
    <a href="mailto:ambulancies@ccoo.cat" class="btn-contact-prefooter">{t('common.contact.btn')}</a>
</div>

<!-- Global Footer -->
<footer class="global-footer">
    <a href="./index.html" class="footer-content cal-footer-link" title={t('common.back_home')}>
        <img src="./ccoo.png" alt="Logo CCOO" class="footer-logo" />
        <div class="footer-text">
            <strong>{t('common.subtitle')}</strong><br />
        </div>
    </a>
    <div class="footer-credits">
        {t('common.created_by')}
    </div>
</footer>

<DayEventModal bind:show={showDayModal} dateObj={editingDateObj} initialIntent={modalIntent} {savedDiets} />
<MonthPayrollModal bind:show={showPayrollModal} year={viewYear} month={viewMonth} />

<CustomAlert />
<GlobalToast />
<InstallPrompt />

<style>
    .cal-shell {
        max-width: 1040px;
    }

    .cal-privacy-banner {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        padding: 0.9rem 1.25rem;
        background: var(--color-secondary-light);
        border-bottom: 1px solid #bfdbfe;
    }

    @media (min-width: 640px) {
        .cal-privacy-banner {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
        }
    }

    .cal-privacy-body {
        display: flex;
        align-items: flex-start;
        gap: 0.65rem;
    }

    .cal-privacy-ico {
        font-size: 1.25rem;
        line-height: 1.2;
        flex-shrink: 0;
    }

    .cal-privacy-title {
        display: block;
        font-size: 0.88rem;
        color: #1e3a8a;
        margin-bottom: 0.15rem;
    }

    .cal-privacy-text {
        font-size: 0.8rem;
        color: #1e40af;
        line-height: 1.35;
    }

    .cal-privacy-btn {
        padding: 0.5rem 1rem;
        font-size: 0.85rem;
        flex-shrink: 0;
        align-self: flex-end;
    }

    @media (min-width: 640px) {
        .cal-privacy-btn {
            align-self: center;
        }
    }

    .cal-brand-link {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.8rem;
        margin-bottom: 1rem;
        text-decoration: none;
    }

    .cal-vac-banner {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        padding: 0.7rem 1rem;
        background: #fffbeb;
        border-bottom: 1px solid #fde68a;
        color: #92400e;
        font-size: 0.85rem;
        font-weight: 600;
    }

    @media (min-width: 640px) {
        .cal-vac-banner {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            padding: 0.7rem 1.5rem;
        }
    }

    .cal-vac-banner-text {
        display: flex;
        align-items: center;
        gap: 0.45rem;
    }

    .cal-vac-banner-link {
        align-self: flex-start;
        background: transparent;
        border: none;
        padding: 0;
        font-family: inherit;
        font-size: 0.85rem;
        font-weight: 800;
        color: #b45309;
        text-decoration: underline;
        cursor: pointer;
    }

    .cal-vac-banner-link:hover {
        color: #78350f;
    }

    @media (min-width: 640px) {
        .cal-vac-banner-link {
            align-self: center;
        }
    }

    .cal-bottom-actions {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 0.75rem;
        margin: 1.5rem 1rem;
    }

    .cal-footer-link {
        text-decoration: none;
        color: inherit;
    }

    .cal-nav-tabs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.4rem;
        padding: 0.65rem 0.75rem;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
    }

    .cal-nav-tab {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        gap: 0.35rem;
        padding: 0.6rem 0.4rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: inherit;
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
        transition: var(--transition-fast);
        text-align: center;
        line-height: 1.15;
    }

    .cal-tab-ico {
        font-size: 1rem;
        line-height: 1;
    }

    @media (min-width: 640px) {
        .cal-nav-tabs {
            padding: 0.85rem 1.5rem;
            gap: 0.5rem;
        }
        .cal-nav-tab {
            gap: 0.45rem;
            font-size: 0.92rem;
            padding: 0.65rem 0.75rem;
        }
    }

    .cal-builder-details {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        overflow: hidden;
    }

    .cal-builder-summary {
        padding: 0.9rem 1.15rem;
        font-weight: 700;
        font-size: 0.95rem;
        color: var(--color-primary);
        cursor: pointer;
        list-style: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: var(--color-bg);
    }

    .cal-builder-summary::-webkit-details-marker {
        display: none;
    }

    .cal-builder-summary::after {
        content: '+';
        font-size: 1.35rem;
        line-height: 1;
        transition: transform 0.2s ease;
    }

    .cal-builder-details[open] .cal-builder-summary::after {
        transform: rotate(45deg);
    }

    .cal-builder-body {
        padding: 1rem 1.15rem;
        border-top: 1px solid var(--color-border);
    }

    .cal-nav-tab.active {
        background: var(--color-primary);
        border-color: var(--color-primary);
        color: white;
        box-shadow: var(--shadow-sm);
    }

    .cal-main {
        padding: 1rem;
        background: var(--color-surface);
    }

    @media (min-width: 640px) {
        .cal-main {
            padding: 1.5rem;
        }
    }

    .cal-workspace {
        display: grid;
        grid-template-columns: 1fr;
        gap: 1.25rem;
        align-items: start;
    }

    @media (min-width: 900px) {
        .cal-workspace {
            grid-template-columns: minmax(0, 1.55fr) minmax(280px, 1fr);
            gap: 1.5rem;
        }
    }

    .cal-col-sidebar {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .cal-summary-card {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
    }

    .cal-summary-title {
        font-size: 0.95rem;
        color: var(--color-text);
        margin-bottom: 0;
        border-bottom: 1px solid var(--color-border);
        padding-bottom: 0.5rem;
    }

    .cal-stats-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 0.5rem;
    }

    .cal-stat {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.5rem 0.65rem;
        display: flex;
        flex-direction: column;
        gap: 0.1rem;
    }

    .cal-stat-label {
        font-size: 0.72rem;
        color: var(--color-text-muted);
        font-weight: 600;
    }

    .cal-stat-val {
        font-size: 1rem;
        font-weight: 800;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
    }

    .cal-payroll-btn {
        font-size: 1rem;
        padding: 0.85rem 1.1rem;
    }

    .cal-quick-info {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 0.85rem 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
    }

    .cal-quick-meta {
        font-size: 0.8rem;
        font-weight: 600;
        color: var(--color-text-muted);
    }

    .cal-quick-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .cal-link-pill {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-full);
        padding: 0.3rem 0.7rem;
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--color-text);
        cursor: pointer;
        font-family: inherit;
    }

    .cal-link-pill:hover {
        border-color: var(--color-primary);
        color: var(--color-primary);
    }

    .cal-section-head {
        margin-bottom: 1rem;
    }

    .cal-section-head h2 {
        margin-bottom: 0.3rem;
    }

    .cal-section-head p {
        font-size: 0.9rem;
    }
</style>
