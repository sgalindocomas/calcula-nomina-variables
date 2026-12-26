<script>
    import { onMount } from 'svelte';
    import { classifyDietType, extractServicesFromPhoto } from '../lib/dietas-ocr.js';
    import {
        createEmptyService,
        loadSavedDiets,
        makeDietaId as makeId,
        saveDiets
    } from '../lib/dietas-store.js';
    import GlobalToast from '../components/GlobalToast.svelte';

    const todayStr = new Date().toISOString().slice(0, 10);

    // Saved diets: Array<{ id, date, dietType, services: Array<{ id, afectado, horaInicio, horaFin, lugarFin }> }>
    let diets = $state(loadSavedDiets());
    let highlightedDate = $state('');

    // Manual form state (one diet = day + type + multiple services)
    let editingDietId = $state(null);
    let formDate = $state(todayStr);
    let formDietType = $state('diurna');
    let formServices = $state([createEmptyService()]);
    let formError = $state('');

    // Camera / OCR & popup state
    let cameraInputEl = $state(null);
    let galleryInputEl = $state(null);
    let lastPhotoFile = $state(null);
    let isScanning = $state(false);
    let scanProgress = $state(0);
    let scanLabel = $state('');
    let scanError = $state('');
    let showExtractModal = $state(false);
    let detectedServices = $state([]);
    let showOutOfWindow = $state(true);

    // Toast feedback
    let toastMsg = $state('');
    let toastTimer = null;

    function notify(msg) {
        toastMsg = msg;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toastMsg = ''; }, 2600);
    }

    $effect(() => {
        saveDiets(diets);
    });

    onMount(() => {
        const params = new URLSearchParams(window.location.search);
        const qDate = params.get('fecha');
        const qType = params.get('tipo');
        if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
            formDate = qDate;
            highlightedDate = qDate;
            if (qType === 'diurna' || qType === 'nocturna') {
                formDietType = qType;
                const match = diets.find((d) => d.date === qDate && d.dietType === qType);
                if (match) {
                    editDiet(match);
                }
            } else {
                setTimeout(() => {
                    document.getElementById(`dietas-day-${qDate}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 120);
            }
        }
    });

    let visibleDetected = $derived(
        showOutOfWindow
            ? detectedServices
            : detectedServices.filter((s) => s.inWindow || s.selected)
    );

    let inWindowCount = $derived(detectedServices.filter((s) => s.inWindow).length);
    let selectedDetectedCount = $derived(detectedServices.filter((s) => s.selected).length);

    let totalServicesCount = $derived(
        diets.reduce((acc, d) => acc + (d.services?.length || 0), 0)
    );

    // Grouped by day: date shown once per day, with Diurna & Nocturna sections inside
    let groupedDays = $derived.by(() => {
        const map = new Map();
        for (const diet of diets) {
            if (!diet.services || diet.services.length === 0) continue;
            if (!map.has(diet.date)) map.set(diet.date, []);
            map.get(diet.date).push(diet);
        }
        return Array.from(map.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([date, dayDiets]) => {
                const sortedDiets = [...dayDiets].sort((a, b) => {
                    if (a.dietType === b.dietType) return 0;
                    return a.dietType === 'diurna' ? -1 : 1;
                }).map((d) => ({
                    ...d,
                    services: [...d.services].sort((a, b) =>
                        (a.horaInicio || '').localeCompare(b.horaInicio || '')
                    )
                }));
                return {
                    date,
                    diets: sortedDiets,
                    hasDiurna: sortedDiets.some((d) => d.dietType === 'diurna'),
                    hasNocturna: sortedDiets.some((d) => d.dietType === 'nocturna')
                };
            });
    });

    function formatDisplayDate(isoDate) {
        if (!isoDate || !isoDate.includes('-')) return isoDate || '—';
        const [y, m, d] = isoDate.split('-');
        return `${d}/${m}/${y}`;
    }

    function addServiceRow() {
        formServices = [...formServices, createEmptyService()];
    }

    function removeServiceRow(rowId) {
        if (formServices.length <= 1) return;
        formServices = formServices.filter((s) => s.id !== rowId);
    }

    function handleFormStartTime(rowIndex, value) {
        formServices[rowIndex].horaInicio = value;
        // Auto-suggest diet type only when creating a new diet and editing the first row
        if (!editingDietId && rowIndex === 0) {
            const detected = classifyDietType(value);
            if (detected) formDietType = detected;
        }
    }

    function resetForm() {
        editingDietId = null;
        formServices = [createEmptyService()];
        formError = '';
    }

    function mergeServicesIntoDiet(targetDate, targetType, incomingServices) {
        const existingIdx = diets.findIndex(
            (d) => d.date === targetDate && d.dietType === targetType
        );

        if (existingIdx !== -1) {
            const current = diets[existingIdx];
            const existingKeys = new Set(
                current.services.map((s) => `${s.afectado}|${s.horaInicio}`)
            );
            const toAdd = incomingServices.filter(
                (s) => !existingKeys.has(`${s.afectado}|${s.horaInicio}`)
            );
            if (toAdd.length === 0) return 0;
            diets = diets.map((d, idx) =>
                idx === existingIdx
                    ? { ...d, services: [...d.services, ...toAdd] }
                    : d
            );
            return toAdd.length;
        }

        diets = [
            {
                id: makeId(),
                date: targetDate,
                dietType: targetType,
                services: incomingServices
            },
            ...diets
        ];
        return incomingServices.length;
    }

    function saveDietForm(e) {
        e.preventDefault();
        formError = '';

        if (!formDate) {
            formError = 'Selecciona un día.';
            return;
        }

        const cleaned = formServices
            .map((s) => ({
                id: s.id || makeId(),
                afectado: s.afectado.trim(),
                horaInicio: s.horaInicio,
                horaFin: s.horaFin || '',
                lugarFin: s.lugarFin.trim()
            }))
            .filter((s) => s.afectado || s.horaInicio || s.horaFin || s.lugarFin);

        if (cleaned.length === 0) {
            formError = 'Añade al menos un servicio.';
            return;
        }

        for (const s of cleaned) {
            if (!s.afectado) {
                formError = 'Todos los servicios deben tener nº de afectado.';
                return;
            }
            if (!s.horaInicio) {
                formError = 'Todos los servicios deben tener hora de inicio.';
                return;
            }
        }

        if (editingDietId) {
            const targetConflict = diets.find(
                (d) => d.id !== editingDietId && d.date === formDate && d.dietType === formDietType
            );
            if (targetConflict) {
                // Merge into existing day+type and remove old edited record
                diets = diets
                    .filter((d) => d.id !== editingDietId)
                    .map((d) =>
                        d.id === targetConflict.id
                            ? { ...d, services: [...d.services, ...cleaned] }
                            : d
                    );
            } else {
                diets = diets.map((d) =>
                    d.id === editingDietId
                        ? { ...d, date: formDate, dietType: formDietType, services: cleaned }
                        : d
                );
            }
            notify('Dieta actualizada');
        } else {
            const added = mergeServicesIntoDiet(formDate, formDietType, cleaned);
            notify(added > 0 ? `${added} servicio(s) guardados` : 'Esos servicios ya estaban guardados');
        }

        resetForm();
    }

    function editDiet(diet) {
        editingDietId = diet.id;
        formDate = diet.date;
        formDietType = diet.dietType;
        formServices = diet.services.map((s) => ({ ...s }));
        formError = '';
        document.getElementById('dietas-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function addServiceToDiet(diet) {
        editDiet(diet);
        formServices = [...formServices, createEmptyService()];
    }

    function deleteService(dietId, serviceId) {
        diets = diets
            .map((d) =>
                d.id === dietId
                    ? { ...d, services: d.services.filter((s) => s.id !== serviceId) }
                    : d
            )
            .filter((d) => d.services.length > 0);
        if (editingDietId === dietId) resetForm();
        notify('Servicio eliminado');
    }

    function deleteDiet(dietId) {
        diets = diets.filter((d) => d.id !== dietId);
        if (editingDietId === dietId) resetForm();
        notify('Dieta eliminada');
    }

    async function runOcr(file, rotationDeg = 'auto') {
        if (!file) return;
        lastPhotoFile = file;
        isScanning = true;
        scanError = '';
        scanProgress = 0.05;
        scanLabel = 'Preparando imagen...';

        try {
            const { services } = await extractServicesFromPhoto(file, {
                rotationDeg,
                fallbackDate: formDate || todayStr,
                onProgress: ({ progress, label }) => {
                    scanProgress = progress;
                    scanLabel = label;
                }
            });
            detectedServices = services.map((s) => ({
                ...s,
                uid: makeId(),
                dietType: s.dietType || 'diurna',
                selected: Boolean(s.inWindow)
            }));
            showOutOfWindow = true;
            showExtractModal = true;

            if (services.length === 0) {
                scanError = 'No se detectaron filas con nº de afectado y hora. Prueba a acercar la foto o evitar reflejos.';
            }
        } catch (err) {
            console.error(err);
            scanError = 'No se pudo analizar la imagen. Comprueba la conexión la primera vez que se descarga el motor OCR.';
        } finally {
            isScanning = false;
            scanProgress = 0;
            scanLabel = '';
        }
    }

    function handleFileSelected(event) {
        const file = event.target?.files?.[0];
        if (event.target) event.target.value = '';
        if (!file) return;
        runOcr(file, 'auto');
    }

    function toggleAllVisible(checked) {
        const visibleIds = new Set(visibleDetected.map((s) => s.uid));
        detectedServices = detectedServices.map((s) =>
            visibleIds.has(s.uid) ? { ...s, selected: checked } : s
        );
    }

    function handleDetectedTimeChange(item, value) {
        item.horaInicio = value;
        const classified = classifyDietType(value);
        item.inWindow = classified !== null;
        if (classified) item.dietType = classified;
        item.uncertainTime = false;
    }

    function confirmSelectedFromModal() {
        const chosen = detectedServices.filter(
            (s) => s.selected && s.afectado.trim() && s.horaInicio && s.date
        );
        if (chosen.length === 0) {
            notify('Marca al menos un servicio para añadir');
            return;
        }

        const groups = new Map();
        for (const s of chosen) {
            const key = `${s.date}|${s.dietType}`;
            if (!groups.has(key)) groups.set(key, { date: s.date, dietType: s.dietType, services: [] });
            groups.get(key).services.push(createEmptyService({
                afectado: s.afectado.trim(),
                horaInicio: s.horaInicio,
                horaFin: '',
                lugarFin: ''
            }));
        }

        let totalAdded = 0;
        for (const g of groups.values()) {
            totalAdded += mergeServicesIntoDiet(g.date, g.dietType, g.services);
        }

        showExtractModal = false;
        notify(
            totalAdded > 0
                ? `${totalAdded} servicio(s) añadidos. Completa hora y lugar fin si lo necesitas.`
                : 'Los servicios seleccionados ya estaban guardados.'
        );
        document.getElementById('dietas-saved-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function copySummary() {
        if (groupedDays.length === 0) return;
        const lines = [];
        for (const day of groupedDays) {
            lines.push(`📅 ${formatDisplayDate(day.date)}`);
            for (const diet of day.diets) {
                const label = diet.dietType === 'diurna' ? 'Diurna (comida)' : 'Nocturna (cena)';
                lines.push(`  ${label}:`);
                for (const s of diet.services) {
                    const endPart = s.horaFin ? ` - ${s.horaFin}` : '';
                    const lugarPart = s.lugarFin ? ` · Fin: ${s.lugarFin}` : '';
                    lines.push(`    • Afec. ${s.afectado} | ${s.horaInicio}${endPart}${lugarPart}`);
                }
            }
        }
        navigator.clipboard?.writeText(lines.join('\n'))
            .then(() => notify('Resumen copiado al portapapeles'))
            .catch(() => notify('No se pudo copiar automáticamente'));
    }
</script>

<div class="app-container shadow-glass dietas-shell">
    <header class="header">
        <a href="./index.html" class="dietas-brand-link" title="Volver al inicio">
            <span class="vt-header-title font-inter text-base font-800 text-black">Agrupació Ambulàncies</span>
            <img src="./ccoo.png" alt="Logo CCOO Catalunya" class="vt-header-logo h-35 mb-0" />
        </a>
        <h1 class="mt-0">Registro de Dietas</h1>
        <p>Extrae nº de afectado y hora de inicio desde una foto de la tablet</p>
    </header>

    <main class="dietas-main">
        <!-- Privacy notice -->
        <div class="dietas-privacy">
            <span aria-hidden="true">🔒</span>
            <span>La foto se analiza <strong>solo en tu dispositivo</strong> y se descarta al instante. No se guardan nombres de pacientes ni direcciones.</span>
        </div>

        <!-- OCR Extraction Card -->
        <section class="dietas-card">
            <div class="dietas-card-head">
                <h2>1. Extraer desde foto de la tablet</h2>
                <p>
                    Preselecciona servicios en franja de <strong>comida (12:00–16:00)</strong> y <strong>cena (19:00–23:00)</strong>.
                    Puedes subir la pantalla completa o solo la franja de <strong>nº de afectado y hora</strong>.
                </p>
            </div>

            <input
                bind:this={cameraInputEl}
                type="file"
                accept="image/*"
                capture="environment"
                class="sr-only"
                onchange={handleFileSelected}
            />
            <input
                bind:this={galleryInputEl}
                type="file"
                accept="image/*"
                class="sr-only"
                onchange={handleFileSelected}
            />

            <div class="dietas-ocr-actions">
                <button
                    type="button"
                    class="btn btn-primary dietas-camera-btn"
                    disabled={isScanning}
                    onclick={() => cameraInputEl?.click()}
                >
                    📷 {isScanning ? 'Analizando foto...' : 'Extraer información'}
                </button>
                <button
                    type="button"
                    class="btn btn-outline"
                    disabled={isScanning}
                    onclick={() => galleryInputEl?.click()}
                >
                    🖼️ Elegir de galería
                </button>
            </div>

            {#if isScanning}
                <div class="dietas-progress">
                    <div class="dietas-progress-bar">
                        <div class="dietas-progress-fill" style="width: {Math.max(8, Math.round(scanProgress * 100))}%;"></div>
                    </div>
                    <span>{scanLabel}</span>
                </div>
            {/if}

            {#if scanError && !showExtractModal}
                <div class="dietas-alert dietas-alert-warn">{scanError}</div>
            {/if}

            {#if lastPhotoFile && !isScanning && detectedServices.length > 0 && !showExtractModal}
                <button type="button" class="btn btn-secondary dietas-reopen-btn" onclick={() => showExtractModal = true}>
                    Ver última extracción ({detectedServices.length} servicios)
                </button>
            {/if}
        </section>

        <!-- Manual Multi-Service Diet Form -->
        <section id="dietas-form-card" class="dietas-card">
            <div class="dietas-card-head">
                <h2>{editingDietId ? 'Editar dieta' : '2. Añadir dieta manualmente'}</h2>
                <p>Cada dieta (<strong>diurna</strong> o <strong>nocturna</strong>) puede incluir varios servicios del mismo día.</p>
            </div>

            <form onsubmit={saveDietForm} class="dietas-form">
                <div class="dietas-grid-2">
                    <div class="input-group">
                        <label for="dieta-fecha">Día</label>
                        <input id="dieta-fecha" type="date" bind:value={formDate} required />
                    </div>

                    <div class="input-group">
                        <label for="dieta-tipo">Tipo de dieta</label>
                        <select id="dieta-tipo" bind:value={formDietType}>
                            <option value="diurna">☀️ Diurna (Comida 12–16 h)</option>
                            <option value="nocturna">🌙 Nocturna (Cena 19–23 h)</option>
                        </select>
                    </div>
                </div>

                <div class="dietas-services-editor">
                    <div class="dietas-services-editor-head">
                        <span>Servicios ({formServices.length})</span>
                        <button type="button" class="dietas-link-btn" onclick={addServiceRow}>
                            + Añadir servicio
                        </button>
                    </div>

                    {#each formServices as svc, idx (svc.id)}
                        <div class="dietas-service-form-row">
                            <div class="dietas-service-form-top">
                                <span class="dietas-service-num">Servicio {idx + 1}</span>
                                {#if formServices.length > 1}
                                    <button
                                        type="button"
                                        class="dietas-remove-row-btn"
                                        title="Quitar servicio"
                                        onclick={() => removeServiceRow(svc.id)}
                                    >
                                        ✕
                                    </button>
                                {/if}
                            </div>

                            <div class="dietas-grid-service">
                                <div class="input-group">
                                    <label for="svc-afec-{svc.id}">Nº Afectado</label>
                                    <input
                                        id="svc-afec-{svc.id}"
                                        type="text"
                                        inputmode="numeric"
                                        placeholder="Ej. 262427317"
                                        bind:value={svc.afectado}
                                        required
                                    />
                                </div>
                                <div class="input-group">
                                    <label for="svc-ini-{svc.id}">Hora inicio</label>
                                    <input
                                        id="svc-ini-{svc.id}"
                                        type="time"
                                        value={svc.horaInicio}
                                        oninput={(e) => handleFormStartTime(idx, e.currentTarget.value)}
                                        required
                                    />
                                </div>
                                <div class="input-group">
                                    <label for="svc-fin-{svc.id}">Hora fin</label>
                                    <input
                                        id="svc-fin-{svc.id}"
                                        type="time"
                                        bind:value={svc.horaFin}
                                    />
                                </div>
                                <div class="input-group">
                                    <label for="svc-dest-{svc.id}">Destino / Lugar fin</label>
                                    <input
                                        id="svc-dest-{svc.id}"
                                        type="text"
                                        placeholder="Ej. Hospital / Base"
                                        bind:value={svc.lugarFin}
                                    />
                                </div>
                            </div>
                        </div>
                    {/each}
                </div>

                {#if formError}
                    <div class="dietas-alert dietas-alert-error">{formError}</div>
                {/if}

                <div class="dietas-form-actions">
                    <button type="submit" class="btn btn-primary">
                        {editingDietId ? 'Guardar cambios' : 'Guardar dieta'}
                    </button>
                    {#if editingDietId}
                        <button type="button" class="btn btn-secondary" onclick={resetForm}>
                            Cancelar
                        </button>
                    {/if}
                </div>
            </form>
        </section>

        <!-- Saved Diets Grouped by Day -->
        <section id="dietas-saved-card" class="dietas-card">
            <div class="dietas-saved-head">
                <div>
                    <h2>3. Dietas guardadas ({groupedDays.length} días · {totalServicesCount} servicios)</h2>
                    <p>Agrupadas por día y tipo. Guardadas localmente en este navegador.</p>
                </div>
                {#if groupedDays.length > 0}
                    <button type="button" class="btn btn-outline dietas-copy-btn" onclick={copySummary}>
                        📋 Copiar resumen
                    </button>
                {/if}
            </div>

            {#if groupedDays.length === 0}
                <p class="dietas-empty-note">Aún no hay dietas guardadas.</p>
            {:else}
                <div class="dietas-days-list">
                    {#each groupedDays as day (day.date)}
                        <div id="dietas-day-{day.date}" class="dietas-day-card" class:highlighted={highlightedDate === day.date}>
                            <div class="dietas-day-head">
                                <strong>📅 {formatDisplayDate(day.date)}</strong>
                                <div class="dietas-chip-row">
                                    {#if day.hasDiurna}
                                        <span class="dietas-chip chip-diurna">☀️ Diurna</span>
                                    {/if}
                                    {#if day.hasNocturna}
                                        <span class="dietas-chip chip-nocturna">🌙 Nocturna</span>
                                    {/if}
                                    <a
                                        href="./calendario.html?fecha={day.date}"
                                        class="dietas-cal-day-link"
                                        title="Ver este día en Calendario"
                                    >
                                        Calendario →
                                    </a>
                                </div>
                            </div>

                            {#each day.diets as diet (diet.id)}
                                <div class="dietas-diet-block">
                                    <div class="dietas-diet-head">
                                        <span
                                            class="dietas-chip"
                                            class:chip-diurna={diet.dietType === 'diurna'}
                                            class:chip-nocturna={diet.dietType === 'nocturna'}
                                        >
                                            {diet.dietType === 'diurna' ? '☀️ Diurna (Comida)' : '🌙 Nocturna (Cena)'}
                                        </span>
                                        <div class="dietas-diet-actions">
                                            <button type="button" class="dietas-link-btn-sm" onclick={() => addServiceToDiet(diet)}>
                                                + Servicio
                                            </button>
                                            <button type="button" class="dietas-icon-btn" title="Editar dieta" onclick={() => editDiet(diet)}>✏️</button>
                                            <button type="button" class="dietas-icon-btn" title="Eliminar dieta" onclick={() => deleteDiet(diet.id)}>🗑️</button>
                                        </div>
                                    </div>

                                    <div class="dietas-service-list">
                                        {#each diet.services as s (s.id)}
                                            <div class="dietas-service-item">
                                                <div class="dietas-service-item-info">
                                                    <strong>Afec. {s.afectado}</strong>
                                                    <span class="dietas-service-meta">
                                                        🕒 {s.horaInicio}{s.horaFin ? ` → ${s.horaFin}` : ' → (sin fin)'}
                                                    </span>
                                                    {#if s.lugarFin}
                                                        <span class="dietas-service-meta">📍 {s.lugarFin}</span>
                                                    {/if}
                                                </div>
                                                <button
                                                    type="button"
                                                    class="dietas-remove-row-btn"
                                                    title="Eliminar servicio"
                                                    onclick={() => deleteService(diet.id, s.id)}
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        {/each}
                                    </div>
                                </div>
                            {/each}
                        </div>
                    {/each}
                </div>
            {/if}
        </section>
    </main>

    <div class="dietas-bottom-nav mt-1 mb-2">
        <a href="./calendario.html" class="btn btn-outline" style="text-decoration: none;">
            📅 Ir al Calendario
        </a>
        <a href="./index.html" class="btn btn-secondary" style="text-decoration: none;">
            ← Volver al inicio
        </a>
    </div>
</div>

<!-- Extraction Selection Modal -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
    class="modal-overlay"
    class:open={showExtractModal}
    onclick={(e) => { if (e.target === e.currentTarget && !isScanning) showExtractModal = false; }}
>
    <div class="modal-content dietas-modal" role="dialog" aria-modal="true" aria-labelledby="dietas-extract-title">
        <div class="dietas-modal-head">
            <div>
                <h3 id="dietas-extract-title" class="text-primary">Servicios detectados</h3>
                <p>
                    <strong>{inWindowCount}</strong> en franja (12–16 h / 19–23 h)
                    · <strong>{detectedServices.length}</strong> en total
                </p>
            </div>
            <button type="button" class="dietas-remove-row-btn" onclick={() => showExtractModal = false} aria-label="Cerrar">✕</button>
        </div>

        <div class="dietas-modal-toolbar">
            <label class="dietas-toggle">
                <input type="checkbox" bind:checked={showOutOfWindow} />
                <span>Ver otros horarios</span>
            </label>
            <div class="dietas-modal-toolbar-links">
                <button type="button" class="dietas-link-btn-sm" onclick={() => toggleAllVisible(true)}>Marcar todos</button>
                <button type="button" class="dietas-link-btn-sm" onclick={() => toggleAllVisible(false)}>Ninguno</button>
            </div>
        </div>

        {#if isScanning}
            <div class="dietas-progress">
                <div class="dietas-progress-bar">
                    <div class="dietas-progress-fill" style="width: {Math.max(8, Math.round(scanProgress * 100))}%;"></div>
                </div>
                <span>{scanLabel}</span>
            </div>
        {:else if detectedServices.length === 0}
            <div class="dietas-alert dietas-alert-warn">
                {scanError || 'No se encontraron servicios en esta foto.'}
                Prueba a hacer una foto más cercana solo de las columnas de nº afectado y hora.
            </div>
        {:else if visibleDetected.length === 0}
            <p class="dietas-empty-note">
                Ningún servicio detectado empieza entre 12:00–16:00 ni 19:00–23:00.
                Activa <strong>"Ver otros horarios"</strong> para seleccionarlos igualmente.
            </p>
        {:else}
            <div class="dietas-modal-list">
                {#each visibleDetected as item (item.uid)}
                    <div class="dietas-modal-item" class:selected={item.selected} class:out={!item.inWindow}>
                        <label class="dietas-modal-check">
                            <input type="checkbox" bind:checked={item.selected} />
                        </label>
                        <div class="dietas-modal-item-body">
                            <div class="dietas-chip-row">
                                {#if item.inWindow}
                                    <span class="dietas-chip" class:chip-diurna={item.dietType === 'diurna'} class:chip-nocturna={item.dietType === 'nocturna'}>
                                        {item.dietType === 'diurna' ? '☀️ Comida' : '🌙 Cena'}
                                    </span>
                                {:else}
                                    <span class="dietas-chip chip-other">Fuera de franja</span>
                                {/if}
                                {#if item.uncertainTime}
                                    <span class="dietas-chip chip-warn">⚠️ Revisar hora</span>
                                {/if}
                                {#if item.noDateInPhoto}
                                    <span class="dietas-chip chip-warn">Fecha por defecto</span>
                                {/if}
                            </div>

                            <div class="dietas-modal-fields">
                                <input
                                    type="text"
                                    inputmode="numeric"
                                    aria-label="Nº afectado"
                                    bind:value={item.afectado}
                                    placeholder="Nº afectado"
                                />
                                <input
                                    type="date"
                                    aria-label="Fecha"
                                    bind:value={item.date}
                                />
                                <input
                                    type="time"
                                    aria-label="Hora inicio"
                                    value={item.horaInicio}
                                    oninput={(e) => handleDetectedTimeChange(item, e.currentTarget.value)}
                                />
                                <select aria-label="Tipo de dieta" bind:value={item.dietType}>
                                    <option value="diurna">Diurna</option>
                                    <option value="nocturna">Nocturna</option>
                                </select>
                            </div>
                        </div>
                    </div>
                {/each}
            </div>
        {/if}

        <div class="dietas-modal-actions">
            <button
                type="button"
                class="btn btn-primary"
                disabled={isScanning || selectedDetectedCount === 0}
                onclick={confirmSelectedFromModal}
            >
                Añadir seleccionados ({selectedDetectedCount})
            </button>
            <button type="button" class="btn btn-secondary" onclick={() => showExtractModal = false}>
                Cerrar
            </button>
        </div>
    </div>
</div>

{#if toastMsg}
    <div class="dietas-toast" role="status">{toastMsg}</div>
{/if}

<GlobalToast />

<style>
    .dietas-shell {
        max-width: 820px;
    }

    .dietas-brand-link {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.8rem;
        margin-bottom: 0.8rem;
        text-decoration: none;
    }

    .dietas-main {
        padding: 1rem;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    @media (min-width: 640px) {
        .dietas-main {
            padding: 1.5rem;
            gap: 1.25rem;
        }
    }

    .dietas-privacy {
        display: flex;
        align-items: flex-start;
        gap: 0.6rem;
        padding: 0.75rem 0.95rem;
        border-radius: var(--radius-md);
        background: var(--color-secondary-light);
        border: 1px solid #bfdbfe;
        color: #1e3a8a;
        font-size: 0.85rem;
        line-height: 1.4;
    }

    .dietas-card {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 1.1rem;
        display: flex;
        flex-direction: column;
        gap: 0.9rem;
    }

    .dietas-card-head h2,
    .dietas-saved-head h2 {
        font-size: 1.1rem;
        margin: 0 0 0.25rem 0;
        color: var(--color-text);
    }

    .dietas-card-head p,
    .dietas-saved-head p {
        font-size: 0.88rem;
        color: var(--color-text-muted);
        margin: 0;
    }

    .dietas-ocr-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
    }

    .dietas-camera-btn {
        flex: 1 1 200px;
    }

    .dietas-reopen-btn {
        align-self: flex-start;
        font-size: 0.85rem;
        padding: 0.45rem 0.9rem;
    }

    .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
    }

    .dietas-progress {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--color-text-muted);
    }

    .dietas-progress-bar {
        width: 100%;
        height: 8px;
        border-radius: var(--radius-full);
        background: var(--color-bg);
        overflow: hidden;
        border: 1px solid var(--color-border);
    }

    .dietas-progress-fill {
        height: 100%;
        background: var(--color-primary);
        transition: width 0.2s ease;
    }

    .dietas-alert {
        padding: 0.7rem 0.9rem;
        border-radius: var(--radius-sm);
        font-size: 0.86rem;
        line-height: 1.4;
    }

    .dietas-alert-warn {
        background: #fffbeb;
        border: 1px solid #fde68a;
        color: #92400e;
    }

    .dietas-alert-error {
        background: #fef2f2;
        border: 1px solid #fecaca;
        color: #991b1b;
    }

    .dietas-chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        align-items: center;
    }

    .dietas-chip {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        padding: 0.14rem 0.5rem;
        border-radius: var(--radius-full);
        font-size: 0.73rem;
        font-weight: 700;
    }

    .chip-diurna {
        background: #fef3c7;
        color: #92400e;
    }

    .chip-nocturna {
        background: #e0e7ff;
        color: #3730a3;
    }

    .chip-other {
        background: #e5e7eb;
        color: #374151;
    }

    .chip-warn {
        background: #fee2e2;
        color: #991b1b;
    }

    .dietas-form {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
    }

    .dietas-grid-2 {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.85rem;
    }

    @media (min-width: 520px) {
        .dietas-grid-2 {
            grid-template-columns: 1fr 1fr;
        }
    }

    .dietas-services-editor {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
    }

    .dietas-services-editor-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 0.86rem;
        font-weight: 700;
        color: var(--color-text);
    }

    .dietas-link-btn,
    .dietas-link-btn-sm {
        background: transparent;
        border: none;
        color: var(--color-primary);
        font-weight: 700;
        font-family: inherit;
        cursor: pointer;
        padding: 0.15rem 0.25rem;
    }

    .dietas-link-btn {
        font-size: 0.85rem;
    }

    .dietas-link-btn-sm {
        font-size: 0.78rem;
    }

    .dietas-link-btn:hover,
    .dietas-link-btn-sm:hover {
        text-decoration: underline;
    }

    .dietas-service-form-row {
        background: var(--color-bg);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.7rem;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .dietas-service-form-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }

    .dietas-service-num {
        font-size: 0.76rem;
        font-weight: 800;
        color: var(--color-text-muted);
        text-transform: uppercase;
        letter-spacing: 0.4px;
    }

    .dietas-grid-service {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.55rem;
    }

    @media (min-width: 600px) {
        .dietas-grid-service {
            grid-template-columns: 1.1fr 0.7fr 0.7fr 1.3fr;
        }
    }

    .dietas-remove-row-btn {
        background: transparent;
        border: 1px solid transparent;
        color: var(--color-text-muted);
        font-size: 0.9rem;
        cursor: pointer;
        padding: 0.15rem 0.4rem;
        border-radius: var(--radius-sm);
    }

    .dietas-remove-row-btn:hover {
        color: #b91c1c;
        background: #fee2e2;
    }

    .dietas-form-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        margin-top: 0.2rem;
    }

    .dietas-saved-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.65rem;
    }

    .dietas-copy-btn {
        padding: 0.45rem 0.85rem;
        font-size: 0.84rem;
    }

    .dietas-empty-note {
        font-size: 0.88rem;
        color: var(--color-text-muted);
        margin: 0;
    }

    .dietas-days-list {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
    }

    .dietas-day-card {
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        overflow: hidden;
        background: var(--color-bg);
    }

    .dietas-day-card.highlighted {
        border-color: var(--color-primary);
        box-shadow: 0 0 0 2px rgba(230, 57, 70, 0.16);
    }

    .dietas-cal-day-link {
        font-size: 0.76rem;
        font-weight: 700;
        color: var(--color-secondary);
        text-decoration: none;
        padding: 0.12rem 0.45rem;
        border-radius: var(--radius-full);
        border: 1px solid #bfdbfe;
        background: var(--color-secondary-light);
    }

    .dietas-cal-day-link:hover {
        text-decoration: underline;
    }

    .dietas-bottom-nav {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0.6rem;
    }

    .dietas-day-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.4rem;
        padding: 0.6rem 0.85rem;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
        font-size: 0.95rem;
    }

    .dietas-diet-block {
        padding: 0.6rem 0.85rem;
        border-top: 1px solid var(--color-border);
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
    }

    .dietas-diet-block:first-of-type {
        border-top: none;
    }

    .dietas-diet-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
    }

    .dietas-diet-actions {
        display: flex;
        align-items: center;
        gap: 0.25rem;
    }

    .dietas-service-list {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
    }

    .dietas-service-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.6rem;
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.45rem 0.65rem;
    }

    .dietas-service-item-info {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.35rem 0.75rem;
        font-size: 0.86rem;
        min-width: 0;
    }

    .dietas-service-meta {
        color: var(--color-text-muted);
        font-size: 0.82rem;
    }

    .dietas-icon-btn {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.22rem 0.42rem;
        cursor: pointer;
        font-size: 0.8rem;
    }

    .dietas-icon-btn:hover {
        border-color: var(--color-primary);
    }

    /* Extraction modal */
    .dietas-modal {
        max-width: 680px;
        width: 94%;
        max-height: 88vh;
        overflow-y: auto;
        padding: 1.25rem;
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
        text-align: left;
    }

    .dietas-modal-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.5rem;
    }

    .dietas-modal-head h3 {
        margin: 0 0 0.2rem 0;
    }

    .dietas-modal-head p {
        margin: 0;
        font-size: 0.86rem;
        color: var(--color-text-muted);
    }

    .dietas-modal-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        padding-bottom: 0.6rem;
        border-bottom: 1px solid var(--color-border);
    }

    .dietas-modal-toolbar-links {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
    }

    .dietas-toggle {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--color-text);
        cursor: pointer;
    }

    .dietas-modal-list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        max-height: 46vh;
        overflow-y: auto;
        padding-right: 0.15rem;
    }

    .dietas-modal-item {
        display: flex;
        align-items: flex-start;
        gap: 0.6rem;
        padding: 0.6rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-bg);
    }

    .dietas-modal-item.selected {
        border-color: var(--color-primary);
        background: #fef2f2;
    }

    .dietas-modal-item.out:not(.selected) {
        opacity: 0.72;
    }

    .dietas-modal-check {
        padding-top: 0.25rem;
        cursor: pointer;
    }

    .dietas-modal-check input {
        width: 1.15rem;
        height: 1.15rem;
        accent-color: var(--color-primary);
        cursor: pointer;
    }

    .dietas-modal-item-body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
    }

    .dietas-modal-fields {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.4rem;
    }

    @media (min-width: 560px) {
        .dietas-modal-fields {
            grid-template-columns: 1.1fr 1fr 0.75fr 0.8fr;
        }
    }

    .dietas-modal-fields input,
    .dietas-modal-fields select {
        width: 100%;
        padding: 0.35rem 0.45rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        font-size: 0.84rem;
        background: white;
        font-family: inherit;
    }

    .dietas-modal-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        padding-top: 0.5rem;
        border-top: 1px solid var(--color-border);
    }

    .dietas-modal-actions .btn-primary {
        flex: 1 1 200px;
    }

    .dietas-toast {
        position: fixed;
        bottom: 1.25rem;
        left: 50%;
        transform: translateX(-50%);
        background: #111827;
        color: #fff;
        padding: 0.65rem 1.1rem;
        border-radius: var(--radius-full);
        font-size: 0.86rem;
        font-weight: 600;
        box-shadow: var(--shadow-lg);
        z-index: 100;
    }
</style>
