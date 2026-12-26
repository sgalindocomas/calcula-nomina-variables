<script>
    import { classifyDietType, extractServicesFromPhoto } from '../lib/dietas-ocr.js';
    import GlobalToast from '../components/GlobalToast.svelte';

    const STORAGE_KEY = 'dietas_prototype_entries_v1';

    function loadSavedEntries() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    // Saved entries
    let entries = $state(loadSavedEntries());

    // Manual form state
    let editingId = $state(null);
    let formDate = $state(todayStr);
    let formDietType = $state('diurna');
    let formAfectado = $state('');
    let formHoraInicio = $state('');
    let formHoraFin = $state('');
    let formLugarFin = $state('');
    let formError = $state('');

    // Camera / OCR state
    let cameraInputEl = $state(null);
    let galleryInputEl = $state(null);
    let lastPhotoFile = $state(null);
    let currentRotation = $state(0);
    let isScanning = $state(false);
    let scanProgress = $state(0);
    let scanLabel = $state('');
    let scanError = $state('');
    let scanDone = $state(false);
    let detectedServices = $state([]);
    let showOutOfWindow = $state(false);

    // Toast feedback
    let toastMsg = $state('');
    let toastTimer = null;

    function notify(msg) {
        toastMsg = msg;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toastMsg = ''; }, 2600);
    }

    $effect(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
        } catch {
            // Ignore storage quota errors
        }
    });

    let visibleDetected = $derived(
        showOutOfWindow
            ? detectedServices
            : detectedServices.filter((s) => s.inWindow)
    );

    let inWindowCount = $derived(
        detectedServices.filter((s) => s.inWindow).length
    );

    let groupedEntries = $derived.by(() => {
        const map = new Map();
        for (const entry of entries) {
            const key = entry.date || 'sin-fecha';
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(entry);
        }
        return Array.from(map.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([date, items]) => {
                const sorted = [...items].sort((a, b) => {
                    if (a.dietType !== b.dietType) return a.dietType === 'diurna' ? -1 : 1;
                    return (a.horaInicio || '').localeCompare(b.horaInicio || '');
                });
                return {
                    date,
                    items: sorted,
                    hasDiurna: sorted.some((i) => i.dietType === 'diurna'),
                    hasNocturna: sorted.some((i) => i.dietType === 'nocturna')
                };
            });
    });

    function formatDisplayDate(isoDate) {
        if (!isoDate || !isoDate.includes('-')) return isoDate || '—';
        const [y, m, d] = isoDate.split('-');
        return `${d}/${m}/${y}`;
    }

    function handleStartTimeChange(value) {
        formHoraInicio = value;
        const detected = classifyDietType(value);
        if (detected) {
            formDietType = detected;
        }
    }

    function resetForm() {
        editingId = null;
        formAfectado = '';
        formHoraInicio = '';
        formHoraFin = '';
        formLugarFin = '';
        formError = '';
    }

    function saveEntry(e) {
        e.preventDefault();
        formError = '';

        if (!formDate) {
            formError = 'Selecciona un día.';
            return;
        }
        if (!formAfectado.trim()) {
            formError = 'Introduce el nº de afectado.';
            return;
        }
        if (!formHoraInicio) {
            formError = 'Introduce la hora de inicio.';
            return;
        }

        const payload = {
            id: editingId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            date: formDate,
            dietType: formDietType,
            afectado: formAfectado.trim(),
            horaInicio: formHoraInicio,
            horaFin: formHoraFin,
            lugarFin: formLugarFin.trim()
        };

        if (editingId) {
            entries = entries.map((item) => (item.id === editingId ? payload : item));
            notify('Dieta actualizada');
        } else {
            entries = [payload, ...entries];
            notify('Dieta guardada');
        }

        resetForm();
    }

    function editEntry(entry) {
        editingId = entry.id;
        formDate = entry.date;
        formDietType = entry.dietType;
        formAfectado = entry.afectado;
        formHoraInicio = entry.horaInicio;
        formHoraFin = entry.horaFin || '';
        formLugarFin = entry.lugarFin || '';
        formError = '';
        document.getElementById('dietas-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function deleteEntry(id) {
        entries = entries.filter((item) => item.id !== id);
        if (editingId === id) resetForm();
        notify('Registro eliminado');
    }

    function useDetectedService(svc) {
        editingId = null;
        formDate = svc.date;
        formAfectado = svc.afectado;
        formHoraInicio = svc.horaInicio;
        formDietType = svc.dietType || classifyDietType(svc.horaInicio) || 'diurna';
        formHoraFin = '';
        formLugarFin = '';
        formError = '';
        notify('Datos cargados en el formulario. Completa hora y lugar fin.');
        document.getElementById('dietas-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function runOcr(file, rotationDeg = 'auto') {
        if (!file) return;
        lastPhotoFile = file;
        isScanning = true;
        scanDone = false;
        scanError = '';
        scanProgress = 0.05;
        scanLabel = 'Preparando imagen...';
        detectedServices = [];

        try {
            const { services, rotationUsed } = await extractServicesFromPhoto(file, {
                rotationDeg,
                onProgress: ({ progress, label }) => {
                    scanProgress = progress;
                    scanLabel = label;
                }
            });
            currentRotation = rotationUsed;
            detectedServices = services;
            scanDone = true;

            if (services.length === 0) {
                scanError = 'No se detectaron filas con nº afectado + fecha y hora. Prueba a acercar la foto, evitar reflejos o rotar 90°.';
            } else if (services.every((s) => !s.inWindow)) {
                showOutOfWindow = false;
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

    function rotateAndRetry() {
        if (!lastPhotoFile || isScanning) return;
        const nextAngle = (currentRotation + 90) % 360;
        runOcr(lastPhotoFile, nextAngle);
    }

    function copySummary() {
        if (entries.length === 0) return;
        const lines = [];
        for (const group of groupedEntries) {
            lines.push(`📅 ${formatDisplayDate(group.date)}`);
            for (const item of group.items) {
                const label = item.dietType === 'diurna' ? 'Diurna (comida)' : 'Nocturna (cena)';
                const endPart = item.horaFin ? ` - ${item.horaFin}` : '';
                const lugarPart = item.lugarFin ? ` · Fin: ${item.lugarFin}` : '';
                lines.push(`  • ${label} | Afec. ${item.afectado} | ${item.horaInicio}${endPart}${lugarPart}`);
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
                <p>Filtra automáticamente servicios en franja de <strong>comida (13:00–16:00)</strong> o <strong>cena (20:00–23:00)</strong>.</p>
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
                {#if lastPhotoFile}
                    <button
                        type="button"
                        class="btn btn-secondary"
                        disabled={isScanning}
                        onclick={rotateAndRetry}
                    >
                        ↻ Rotar 90°
                    </button>
                {/if}
            </div>

            {#if isScanning}
                <div class="dietas-progress">
                    <div class="dietas-progress-bar">
                        <div class="dietas-progress-fill" style="width: {Math.max(8, Math.round(scanProgress * 100))}%;"></div>
                    </div>
                    <span>{scanLabel}</span>
                </div>
            {/if}

            {#if scanError}
                <div class="dietas-alert dietas-alert-warn">{scanError}</div>
            {/if}

            {#if scanDone && detectedServices.length > 0}
                <div class="dietas-detected-wrap">
                    <div class="dietas-detected-head">
                        <span>
                            <strong>{inWindowCount}</strong> en franja de dieta
                            <span class="text-muted">({detectedServices.length} detectados en total)</span>
                        </span>
                        <label class="dietas-toggle">
                            <input type="checkbox" bind:checked={showOutOfWindow} />
                            <span>Ver otros horarios</span>
                        </label>
                    </div>

                    {#if visibleDetected.length === 0}
                        <p class="dietas-empty-note">
                            Ningún servicio de esta foto empieza entre 13:00–16:00 ni 20:00–23:00.
                            Activa <strong>"Ver otros horarios"</strong> si alguno se alargó a la comida o cena.
                        </p>
                    {:else}
                        <div class="dietas-detected-list">
                            {#each visibleDetected as svc}
                                <div class="dietas-detected-item" class:out={!svc.inWindow}>
                                    <div class="dietas-detected-info">
                                        <div class="dietas-chip-row">
                                            {#if svc.dietType === 'diurna'}
                                                <span class="dietas-chip chip-diurna">☀️ Comida</span>
                                            {:else if svc.dietType === 'nocturna'}
                                                <span class="dietas-chip chip-nocturna">🌙 Cena</span>
                                            {:else}
                                                <span class="dietas-chip chip-other">Fuera de franja</span>
                                            {/if}
                                            {#if svc.uncertainTime}
                                                <span class="dietas-chip chip-warn">⚠️ Revisar hora</span>
                                            {/if}
                                        </div>
                                        <div class="dietas-detected-main">
                                            <strong>Afec. {svc.afectado}</strong>
                                            <span>· {formatDisplayDate(svc.date)}</span>
                                            <span>· {svc.horaInicio}</span>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        class="btn btn-outline dietas-use-btn"
                                        onclick={() => useDetectedService(svc)}
                                    >
                                        Usar
                                    </button>
                                </div>
                            {/each}
                        </div>
                    {/if}
                </div>
            {/if}
        </section>

        <!-- Manual Entry Form -->
        <section id="dietas-form-card" class="dietas-card">
            <div class="dietas-card-head">
                <h2>{editingId ? 'Editar dieta' : '2. Registrar dieta manualmente'}</h2>
                <p>Puedes guardar una dieta <strong>diurna</strong> y una <strong>nocturna</strong> para el mismo día.</p>
            </div>

            <form onsubmit={saveEntry} class="dietas-form">
                <div class="dietas-grid-2">
                    <div class="input-group">
                        <label for="dieta-fecha">Día</label>
                        <input id="dieta-fecha" type="date" bind:value={formDate} required />
                    </div>

                    <div class="input-group">
                        <label for="dieta-tipo">Tipo de dieta</label>
                        <select id="dieta-tipo" bind:value={formDietType}>
                            <option value="diurna">☀️ Diurna (Comida 13–16 h)</option>
                            <option value="nocturna">🌙 Nocturna (Cena 20–23 h)</option>
                        </select>
                    </div>
                </div>

                <div class="input-group">
                    <label for="dieta-afectado">Nº Afectado</label>
                    <input
                        id="dieta-afectado"
                        type="text"
                        inputmode="numeric"
                        placeholder="Ej. 262427317"
                        bind:value={formAfectado}
                        required
                    />
                </div>

                <div class="dietas-grid-2">
                    <div class="input-group">
                        <label for="dieta-inicio">Hora inicio</label>
                        <input
                            id="dieta-inicio"
                            type="time"
                            value={formHoraInicio}
                            oninput={(e) => handleStartTimeChange(e.currentTarget.value)}
                            required
                        />
                    </div>

                    <div class="input-group">
                        <label for="dieta-fin">Hora fin</label>
                        <input id="dieta-fin" type="time" bind:value={formHoraFin} />
                    </div>
                </div>

                <div class="input-group">
                    <label for="dieta-lugar">Lugar fin</label>
                    <input
                        id="dieta-lugar"
                        type="text"
                        placeholder="Ej. Hospital de Terrassa / Base"
                        bind:value={formLugarFin}
                    />
                </div>

                {#if formError}
                    <div class="dietas-alert dietas-alert-error">{formError}</div>
                {/if}

                <div class="dietas-form-actions">
                    <button type="submit" class="btn btn-primary">
                        {editingId ? 'Guardar cambios' : 'Guardar dieta'}
                    </button>
                    {#if editingId}
                        <button type="button" class="btn btn-secondary" onclick={resetForm}>
                            Cancelar
                        </button>
                    {/if}
                </div>
            </form>
        </section>

        <!-- Saved Entries Grouped by Day -->
        <section class="dietas-card">
            <div class="dietas-saved-head">
                <div>
                    <h2>3. Dietas guardadas ({entries.length})</h2>
                    <p>Guardadas localmente en este navegador.</p>
                </div>
                {#if entries.length > 0}
                    <button type="button" class="btn btn-outline dietas-copy-btn" onclick={copySummary}>
                        📋 Copiar resumen
                    </button>
                {/if}
            </div>

            {#if groupedEntries.length === 0}
                <p class="dietas-empty-note">Aún no hay dietas guardadas.</p>
            {:else}
                <div class="dietas-days-list">
                    {#each groupedEntries as group}
                        <div class="dietas-day-card">
                            <div class="dietas-day-head">
                                <strong>📅 {formatDisplayDate(group.date)}</strong>
                                <div class="dietas-chip-row">
                                    {#if group.hasDiurna}
                                        <span class="dietas-chip chip-diurna">☀️ Diurna</span>
                                    {/if}
                                    {#if group.hasNocturna}
                                        <span class="dietas-chip chip-nocturna">🌙 Nocturna</span>
                                    {/if}
                                </div>
                            </div>

                            {#each group.items as item}
                                <div class="dietas-entry-row">
                                    <div class="dietas-entry-info">
                                        <div class="dietas-entry-title">
                                            <span class="dietas-chip" class:chip-diurna={item.dietType === 'diurna'} class:chip-nocturna={item.dietType === 'nocturna'}>
                                                {item.dietType === 'diurna' ? 'Diurna' : 'Nocturna'}
                                            </span>
                                            <strong>Afec. {item.afectado}</strong>
                                        </div>
                                        <div class="dietas-entry-meta">
                                            <span>🕒 {item.horaInicio}{item.horaFin ? ` → ${item.horaFin}` : ''}</span>
                                            {#if item.lugarFin}
                                                <span>📍 {item.lugarFin}</span>
                                            {/if}
                                        </div>
                                    </div>
                                    <div class="dietas-entry-actions">
                                        <button type="button" class="dietas-icon-btn" title="Editar" onclick={() => editEntry(item)}>✏️</button>
                                        <button type="button" class="dietas-icon-btn" title="Eliminar" onclick={() => deleteEntry(item.id)}>🗑️</button>
                                    </div>
                                </div>
                            {/each}
                        </div>
                    {/each}
                </div>
            {/if}
        </section>
    </main>

    <div class="text-center mt-1 mb-2">
        <a href="./index.html" class="btn btn-secondary" style="text-decoration: none;">
            ← Volver al inicio
        </a>
    </div>
</div>

{#if toastMsg}
    <div class="dietas-toast" role="status">{toastMsg}</div>
{/if}

<GlobalToast />

<style>
    .dietas-shell {
        max-width: 780px;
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

    .dietas-detected-wrap {
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
        border-top: 1px solid var(--color-border);
        padding-top: 0.8rem;
    }

    .dietas-detected-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        font-size: 0.88rem;
    }

    .dietas-toggle {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.82rem;
        color: var(--color-text-muted);
        cursor: pointer;
    }

    .dietas-detected-list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
    }

    .dietas-detected-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        padding: 0.7rem 0.85rem;
        border-radius: var(--radius-sm);
        border: 1px solid var(--color-border);
        background: var(--color-bg);
    }

    .dietas-detected-item.out {
        opacity: 0.72;
    }

    .dietas-detected-info {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        min-width: 0;
    }

    .dietas-detected-main {
        font-size: 0.9rem;
        color: var(--color-text);
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
    }

    .dietas-use-btn {
        padding: 0.45rem 0.9rem;
        font-size: 0.85rem;
        flex-shrink: 0;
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
        gap: 0.75rem;
    }

    .dietas-day-card {
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        overflow: hidden;
        background: var(--color-bg);
    }

    .dietas-day-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0.4rem;
        padding: 0.55rem 0.8rem;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
        font-size: 0.9rem;
    }

    .dietas-entry-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.65rem;
        padding: 0.65rem 0.8rem;
        border-top: 1px solid var(--color-border);
    }

    .dietas-entry-row:first-of-type {
        border-top: none;
    }

    .dietas-entry-info {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        min-width: 0;
    }

    .dietas-entry-title {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.92rem;
    }

    .dietas-entry-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 0.65rem;
        font-size: 0.82rem;
        color: var(--color-text-muted);
    }

    .dietas-entry-actions {
        display: flex;
        gap: 0.25rem;
        flex-shrink: 0;
    }

    .dietas-icon-btn {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 0.3rem 0.45rem;
        cursor: pointer;
        font-size: 0.85rem;
    }

    .dietas-icon-btn:hover {
        border-color: var(--color-primary);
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

    .text-muted {
        color: var(--color-text-muted);
        font-size: 0.82rem;
    }
</style>
