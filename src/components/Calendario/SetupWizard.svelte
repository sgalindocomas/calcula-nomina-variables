<script>
    import { calendarStore, completeSetup } from '../../lib/calendar-store.svelte.js';
    import { customAlert } from '../../lib/alert.svelte.js';
    import { t } from '../../lib/i18n/index.svelte.js';
    import ProfileForm from './ProfileForm.svelte';
    import ScheduleBuilder from './ScheduleBuilder.svelte';
    import VacationsManager from './VacationsManager.svelte';

    let { onComplete = null } = $props();

    let step = $state(1);

    function nextStep() {
        if (step === 1) {
            if (!calendarStore.profile.categoryKey || calendarStore.profile.trienio === '') {
                customAlert(t('cal.wizard.alert_profile'));
                return;
            }
        }
        if (step < 3) {
            step++;
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    function prevStep() {
        if (step > 1) {
            step--;
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    function finishSetup() {
        completeSetup();
        if (onComplete) onComplete();
    }
</script>

<div>
    <!-- Stepper -->
    <div class="stepper-header">
        {#each [
            { num: 1, label: t('cal.wizard.step1') },
            { num: 2, label: t('cal.wizard.step2') },
            { num: 3, label: t('cal.wizard.step3') }
        ] as s}
            <div
                class="step-indicator"
                class:active={step === s.num}
                class:completed={step > s.num}
            >
                <div class="step-circle">{step > s.num ? '✓' : s.num}</div>
                <div class="step-label">{s.label}</div>
            </div>
        {/each}
    </div>

    <!-- Step Content -->
    <main class="step-content-container">
        {#if step === 1}
            <section class="step-pane active">
                <h2>{t('cal.wizard.step1_title')}</h2>
                <p class="mb-15">{t('cal.wizard.step1_desc')}</p>
                <ProfileForm />
            </section>
        {:else if step === 2}
            <section class="step-pane active">
                <h2>{t('cal.wizard.step2_title')}</h2>
                <p class="mb-15">{t('cal.wizard.step2_desc')}</p>
                <ScheduleBuilder />
            </section>
        {:else}
            <section class="step-pane active">
                <h2>{t('cal.wizard.step3_title')}</h2>
                <p class="mb-15">{t('cal.wizard.step3_desc')}</p>
                <VacationsManager />
            </section>
        {/if}
    </main>

    <!-- Actions -->
    <footer class="stepper-actions sw-actions">
        <button
            type="button"
            class="btn btn-secondary"
            style="visibility: {step === 1 ? 'hidden' : 'visible'}"
            onclick={prevStep}
        >
            {t('cal.wizard.btn_back')}
        </button>

        <div class="sw-right-actions">
            {#if step === 2}
                <button type="button" class="btn btn-outline" onclick={nextStep}>
                    {t('cal.wizard.btn_skip')}
                </button>
                <button type="button" class="btn btn-primary" onclick={nextStep}>
                    {t('cal.wizard.btn_next')}
                </button>
            {:else if step === 1}
                <button type="button" class="btn btn-primary" onclick={nextStep}>
                    {t('cal.wizard.btn_next')}
                </button>
            {:else}
                <button type="button" class="btn btn-primary" onclick={finishSetup}>
                    {t('cal.wizard.btn_finish')}
                </button>
            {/if}
        </div>
    </footer>
</div>

<style>
    .sw-actions {
        flex-wrap: wrap;
        gap: 0.75rem;
    }

    .sw-right-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        justify-content: flex-end;
    }
</style>
