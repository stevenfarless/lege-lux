// study.js
// Root to Fruit devotional study notes, opened from the verse-tools
// toolbox into a fullscreen study sheet.
//
// Data is generated at deploy time by scripts/build-study-data.py into
// study/root-to-fruit/<book-slug>/<chapter>.json (plus glossary.json), so
// only the chapter being studied is ever downloaded. The service worker
// caches each chapter file after first use, so studied chapters keep
// working offline. Reading never waits on study data: nothing here loads
// until the Study button is pressed.
//
// Notes: Root to Fruit (https://root-to-fruit.faith), CC BY 4.0.
// The essence field is the dataset's own paraphrase, not a translation.

import { escapeHtml } from './js/utils.js';

const STUDY_BASE = './study/root-to-fruit';

export const STUDY_FIELDS = [
    { key: 'be_project_essence', label: 'Essence', hint: 'Dataset paraphrase' },
    { key: 'historical_context', label: 'Historical context' },
    { key: 'meaning', label: 'Meaning' },
    { key: 'life_lesson', label: 'Life lesson' },
    { key: 'original_language_notes', label: 'Original language' },
    { key: 'see_also', label: 'See also' },
];

const DEFAULT_FIELDS = ['be_project_essence', 'meaning', 'life_lesson'];
const FIELDS_STORAGE_KEY = 'studyFields';

/** Book name as used in the app -> dataset book slug. */
export function studyBookSlug(book) {
    if (!book) return null;
    if (book === 'Psalm') return 'psalms';
    return book
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function studyChapterUrl(book, chapter) {
    const slug = studyBookSlug(book);
    if (!slug || !chapter) return null;
    return `${STUDY_BASE}/${slug}/${chapter}.json`;
}

export function loadStudyFieldPrefs(storage) {
    try {
        const raw = storage?.getItem(FIELDS_STORAGE_KEY);
        if (!raw) return [...DEFAULT_FIELDS];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [...DEFAULT_FIELDS];
        // A saved empty array means every field was turned off; only a
        // missing or corrupt preference falls back to defaults.
        return parsed.filter((key) => STUDY_FIELDS.some((field) => field.key === key));
    } catch {
        return [...DEFAULT_FIELDS];
    }
}

export function saveStudyFieldPrefs(storage, fields) {
    try {
        storage?.setItem(FIELDS_STORAGE_KEY, JSON.stringify(fields));
    } catch {
        // Preference persistence is best-effort.
    }
}

const chapterCache = new Map();
let glossaryCache = null;

async function fetchJson(url, fetchImpl) {
    const response = await fetchImpl(url);
    if (!response?.ok) {
        const error = new Error(`Study data request failed: ${url}`);
        error.studyNotFound = response?.status === 404;
        throw error;
    }
    return response.json();
}

export async function loadStudyChapter(book, chapter, fetchImpl = fetch) {
    const url = studyChapterUrl(book, chapter);
    if (!url) return null;
    if (!chapterCache.has(url)) {
        chapterCache.set(url, fetchJson(url, fetchImpl));
    }
    try {
        return await chapterCache.get(url);
    } catch (error) {
        chapterCache.delete(url);
        throw error;
    }
}

export async function loadStudyGlossary(fetchImpl = fetch) {
    if (!glossaryCache) {
        glossaryCache = fetchJson(`${STUDY_BASE}/glossary.json`, fetchImpl);
    }
    try {
        return await glossaryCache;
    } catch (error) {
        glossaryCache = null;
        throw error;
    }
}

function paragraphs(text) {
    const joined = Array.isArray(text) ? text.join('\n\n') : text;
    return String(joined || '')
        .split(/\n{2,}/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map(renderBlock)
        .join('');
}

// Dataset fields carry markdown-style list lines ("- item", "1. item");
// render them as lists instead of showing the markers literally.
function renderBlock(block) {
    const lines = block
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    const html = [];
    let list = null;
    const flushList = () => {
        if (list) html.push(`<${list.tag}>${list.items.join('')}</${list.tag}>`);
        list = null;
    };
    for (const line of lines) {
        const bullet = line.match(/^[-\u2022]\s+(.*)$/);
        const numbered = line.match(/^\d+[.)]\s+(.*)$/);
        if (bullet || numbered) {
            const tag = bullet ? 'ul' : 'ol';
            if (list?.tag !== tag) {
                flushList();
                list = { tag, items: [] };
            }
            list.items.push(`<li>${escapeHtml((bullet || numbered)[1])}</li>`);
        } else {
            flushList();
            html.push(`<p>${escapeHtml(line)}</p>`);
        }
    }
    flushList();
    return html.join('');
}

export function renderVerseNotes(note, enabledFields) {
    if (!note) {
        return `<p class="study-empty">No study notes for this verse.</p>`;
    }
    const sections = STUDY_FIELDS.filter(
        (field) => enabledFields.includes(field.key) && note[field.key]
    )
        .map(
            (field) => `
        <section class="study-field">
          <h4 class="study-field-label">${escapeHtml(field.label)}${
              field.hint ? ` <span class="study-field-hint">${escapeHtml(field.hint)}</span>` : ''
          }</h4>
          ${paragraphs(note[field.key])}
        </section>`
        )
        .join('');
    return sections || `<p class="study-empty">Choose a field above to read.</p>`;
}

export function renderChapterDevotional(chapter) {
    if (!chapter) {
        return `<p class="study-empty">No chapter devotional available.</p>`;
    }
    const parts = [];
    if (chapter.devotional_title) {
        parts.push(
            `<h4 class="study-devotional-title">${escapeHtml(chapter.devotional_title)}</h4>`
        );
    }
    if (chapter.devotional_body) parts.push(paragraphs(chapter.devotional_body));
    for (const [key, label] of [
        ['reflection_questions', 'Reflection'],
        ['life_application', 'Life application'],
        ['modern_relevance', 'Today'],
    ]) {
        if (chapter[key]) {
            parts.push(
                `<section class="study-field"><h4 class="study-field-label">${label}</h4>${paragraphs(chapter[key])}</section>`
            );
        }
    }
    return parts.join('') || `<p class="study-empty">No chapter devotional available.</p>`;
}

export function renderGlossary(entries, query = '') {
    const needle = query.trim().toLowerCase();
    const matches = (entries || []).filter(
        (entry) =>
            !needle ||
            entry.term?.toLowerCase().includes(needle) ||
            entry.meaning?.toLowerCase().includes(needle)
    );
    if (!matches.length) {
        return `<p class="study-empty">No glossary terms match.</p>`;
    }
    return matches
        .map(
            (entry) => `
        <section class="study-glossary-entry">
          <h4 class="study-field-label">${escapeHtml(entry.term || '')}</h4>
          ${paragraphs(entry.meaning)}
          ${
              entry.scripture_references
                  ? `<p class="study-glossary-refs">${escapeHtml(entry.scripture_references)}</p>`
                  : ''
          }
        </section>`
        )
        .join('');
}

const ATTRIBUTION_HTML = `
  <p class="study-attribution">
    Devotional study notes by
    <a href="https://root-to-fruit.faith" target="_blank" rel="noopener noreferrer">Root to Fruit</a>,
    licensed under
    <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.
    Split into per-chapter files for loading; note text unchanged.
  </p>`;

/** Heading for the study sheet, per tab. */
export function studyReferenceLabel(book, chapter, verse, tab) {
    if (tab === 'glossary') return 'Glossary';
    if (!book || !chapter) return 'Study';
    if (tab === 'chapter' || verse == null || verse === '') return `${book} ${chapter}`;
    return `${book} ${chapter}:${verse}`;
}

export function renderStudyError(error, tab) {
    const message = error?.studyNotFound
        ? tab === 'glossary'
            ? 'The glossary could not be found.'
            : 'No study notes for this passage.'
        : 'Study notes could not be loaded. Check your connection and try again.';
    return `<p class="study-empty">${message}</p>
      <button type="button" class="study-retry" data-study-retry>Try again</button>`;
}

function overlayHtml() {
    const chips = STUDY_FIELDS.map(
        (field) => `
      <button type="button" class="study-chip" data-study-field="${field.key}"
        aria-pressed="false">${escapeHtml(field.label)}</button>`
    ).join('');
    return `
  <div class="study-overlay" data-study-overlay hidden>
    <div class="study-sheet" id="studySheet" role="dialog" aria-modal="true"
      aria-labelledby="studyTitle" data-study-sheet>
      <header class="study-header">
        <div class="study-heading">
          <p class="study-eyebrow">Study notes</p>
          <h2 class="study-title" id="studyTitle" data-study-title>Study</h2>
          <p class="study-verse-text" data-study-verse-text hidden></p>
        </div>
        <div class="study-header-actions">
          <button type="button" class="study-nav" data-study-prev
            aria-label="Previous verse">&lsaquo;</button>
          <button type="button" class="study-nav" data-study-next
            aria-label="Next verse">&rsaquo;</button>
          <button type="button" class="study-close" data-study-close
            aria-label="Close study">&times;</button>
        </div>
      </header>
      <div class="study-tabs" role="tablist" aria-label="Study">
        <button type="button" class="study-tab" role="tab" id="studyTabVerse"
          data-study-tab="verse" aria-selected="true" aria-controls="studyBody">Verse</button>
        <button type="button" class="study-tab" role="tab" id="studyTabChapter"
          data-study-tab="chapter" aria-selected="false" aria-controls="studyBody"
          tabindex="-1">Chapter</button>
        <button type="button" class="study-tab" role="tab" id="studyTabGlossary"
          data-study-tab="glossary" aria-selected="false" aria-controls="studyBody"
          tabindex="-1">Glossary</button>
      </div>
      <div class="study-chips" data-study-chips role="group" aria-label="Note fields">${chips}</div>
      <label class="study-glossary-search" data-study-glossary-search hidden>
        <span class="study-visually-hidden">Search glossary</span>
        <input type="search" data-study-glossary-input placeholder="Search glossary" />
      </label>
      <div class="study-body" id="studyBody" role="tabpanel" aria-labelledby="studyTabVerse"
        data-study-body aria-live="polite"></div>
      <footer class="study-footer">${ATTRIBUTION_HTML}</footer>
    </div>
  </div>`;
}

// One fullscreen study sheet at a time. It lives on <body>, outside the
// verse tray, so tray sizing can never clip or overlap it.
let openState = null;

function ensureOverlay() {
    let overlay = document.querySelector('[data-study-overlay]');
    if (!overlay) {
        const holder = document.createElement('div');
        holder.innerHTML = overlayHtml();
        overlay = holder.firstElementChild;
        document.body.appendChild(overlay);
        wireOverlay(overlay);
    }
    return overlay;
}

/**
 * Open or close the fullscreen study sheet for the selected verse.
 * Returns a promise resolving when the sheet content has rendered.
 */
export async function toggleStudyPanel(app, tray, button) {
    if (openState) {
        closeStudyPanel();
        return;
    }
    const overlay = ensureOverlay();
    const verseEl = tray?.closest('[data-verse-glow]')?.querySelector('.verse');
    openState = {
        app,
        button,
        overlay,
        verseText: verseEl?.textContent?.replace(/^\s*\d+\s*/, '').trim() || '',
        maxVerse: null,
        verseChanged: false,
    };
    overlay.dataset.studyActiveTab = 'verse';
    const search = overlay.querySelector('[data-study-glossary-input]');
    if (search) search.value = '';
    overlay.hidden = false;
    document.body.classList.add('study-scroll-lock');
    // Force a frame so the entrance transition runs from the closed state.
    requestAnimationFrame(() => overlay.classList.add('study-overlay--open'));
    button?.setAttribute('aria-expanded', 'true');
    button?.classList.add('verse-tool-btn--active');
    overlay.querySelector('[data-study-close]')?.focus();
    await renderPanel();
}

export function isStudyPanelOpen() {
    return openState !== null;
}

export function closeStudyPanel() {
    if (!openState) return;
    const { app, overlay, button, verseChanged } = openState;
    openState = null;
    renderSequence += 1;
    overlay.classList.remove('study-overlay--open');
    overlay.hidden = true;
    document.body.classList.remove('study-scroll-lock');
    button?.setAttribute('aria-expanded', 'false');
    button?.classList.remove('verse-tool-btn--active');
    if (verseChanged && app.state.selectedVerse != null) {
        // The verse moved inside the sheet; re-anchor the reading view
        // on it with the tray open, as it was when Study was pressed.
        app.scrollToVerse(app.state.selectedVerse);
        app.toggleVerseTray?.();
        app.passageText?.querySelector('[data-verse-tool="study"]')?.focus();
    } else if (button?.isConnected) {
        button.focus();
    }
}

function stepVerse(delta) {
    if (!openState) return;
    const { app, overlay, maxVerse } = openState;
    const verse = Number(app.state.selectedVerse);
    if (!Number.isInteger(verse) || !maxVerse) return;
    const next = verse + delta;
    if (next < 1 || next > maxVerse) return;
    app.state.selectedVerse = next;
    if (app.currentVerseSpan) app.currentVerseSpan.textContent = `${next}`;
    const verseEl = app.passageText?.querySelector(`#v${app.state.currentChapter}-${next}`);
    openState.verseText = verseEl?.textContent?.replace(/^\s*\d+\s*/, '').trim() || '';
    openState.verseChanged = true;
    overlay.dataset.studyActiveTab = 'verse';
    selectTab(overlay, overlay.querySelector('.study-tab[data-study-tab="verse"]'));
    renderPanel();
}

function selectTab(overlay, tab, { focus = false } = {}) {
    overlay.dataset.studyActiveTab = tab.dataset.studyTab;
    overlay.querySelectorAll('.study-tab').forEach((el) => {
        const selected = el === tab;
        el.setAttribute('aria-selected', String(selected));
        el.tabIndex = selected ? 0 : -1;
    });
    overlay.querySelector('[data-study-body]')?.setAttribute('aria-labelledby', tab.id);
    if (focus) tab.focus();
}

function wireOverlay(overlay) {
    overlay.addEventListener('click', async (event) => {
        if (event.target === overlay) {
            closeStudyPanel();
            return;
        }
        if (event.target.closest('[data-study-close]')) {
            closeStudyPanel();
            return;
        }
        if (event.target.closest('[data-study-prev]')) {
            stepVerse(-1);
            return;
        }
        if (event.target.closest('[data-study-next]')) {
            stepVerse(1);
            return;
        }
        if (event.target.closest('[data-study-retry]')) {
            await renderPanel({ forceLoading: true });
            return;
        }
        const tab = event.target.closest('.study-tab');
        if (tab) {
            selectTab(overlay, tab);
            await renderPanel();
            return;
        }
        const chip = event.target.closest('[data-study-field]');
        if (chip) {
            const fields = loadStudyFieldPrefs(window.localStorage);
            const key = chip.dataset.studyField;
            const next = fields.includes(key)
                ? fields.filter((field) => field !== key)
                : [...fields, key];
            saveStudyFieldPrefs(window.localStorage, next);
            await renderPanel();
        }
    });

    overlay
        .querySelector('[data-study-glossary-input]')
        ?.addEventListener('input', () => renderPanel());

    overlay.addEventListener('keydown', (event) => {
        // The sheet is modal: reading shortcuts (including Escape
        // clearing the verse selection) must not fire behind it.
        event.stopPropagation();
        if (event.key === 'Escape') {
            event.preventDefault();
            closeStudyPanel();
            return;
        }
        if (event.key === 'Tab') {
            trapTabKey(overlay, event);
            return;
        }
        const tab = event.target.closest?.('.study-tab');
        if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const tabs = [...overlay.querySelectorAll('.study-tab')];
            const index = tabs.indexOf(tab);
            const next =
                event.key === 'Home'
                    ? tabs[0]
                    : event.key === 'End'
                      ? tabs[tabs.length - 1]
                      : tabs[
                            (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) %
                                tabs.length
                        ];
            selectTab(overlay, next, { focus: true });
            renderPanel();
        }
    });
}

function trapTabKey(overlay, event) {
    const focusable = [
        ...overlay.querySelectorAll(
            'button:not([disabled]), input, a[href], [tabindex]:not([tabindex="-1"])'
        ),
    ].filter((el) => !el.hidden && el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function updateNavButtons(overlay, app, maxVerse) {
    const verse = Number(app.state.selectedVerse);
    const prev = overlay.querySelector('[data-study-prev]');
    const next = overlay.querySelector('[data-study-next]');
    if (prev) prev.disabled = !maxVerse || !(verse > 1);
    if (next) next.disabled = !maxVerse || !(verse < maxVerse);
}

let renderSequence = 0;

async function renderPanel({ forceLoading = false } = {}) {
    if (!openState) return;
    const { app, overlay, verseText } = openState;
    const sequence = ++renderSequence;
    const body = overlay.querySelector('[data-study-body]');
    const chips = overlay.querySelector('[data-study-chips]');
    const glossarySearch = overlay.querySelector('[data-study-glossary-search]');
    const tab = overlay.dataset.studyActiveTab || 'verse';
    const fields = loadStudyFieldPrefs(window.localStorage);
    const { currentBook, currentChapter, selectedVerse } = app.state;

    overlay.querySelector('[data-study-title]').textContent = studyReferenceLabel(
        currentBook,
        currentChapter,
        selectedVerse,
        tab
    );
    const verseTextEl = overlay.querySelector('[data-study-verse-text]');
    verseTextEl.textContent = verseText;
    verseTextEl.hidden = tab === 'glossary' || !verseText;

    updateNavButtons(overlay, app, openState.maxVerse);
    chips.hidden = tab !== 'verse';
    glossarySearch.hidden = tab !== 'glossary';
    overlay.querySelectorAll('[data-study-field]').forEach((chip) => {
        const active = fields.includes(chip.dataset.studyField);
        chip.setAttribute('aria-pressed', String(active));
        chip.classList.toggle('study-chip--active', active);
    });

    // Show the loading state whenever what is on screen is for a
    // different tab or passage; chip toggles keep the current notes
    // up until the re-render lands.
    const renderKey = `${tab}|${currentBook}|${currentChapter}|${selectedVerse}`;
    if (forceLoading || body.dataset.studyRenderKey !== renderKey) {
        body.innerHTML = `<p class="study-empty">Loading study notes…</p>`;
        body.scrollTop = 0;
    }
    try {
        if (tab === 'glossary') {
            const entries = await loadStudyGlossary();
            if (sequence !== renderSequence || !openState) return;
            const query = overlay.querySelector('[data-study-glossary-input]')?.value || '';
            body.innerHTML = renderGlossary(entries, query);
        } else {
            const data = await loadStudyChapter(currentBook, currentChapter);
            if (sequence !== renderSequence || !openState) return;
            openState.maxVerse =
                data?.verses?.reduce((max, entry) => Math.max(max, entry.verse), 0) || null;
            updateNavButtons(overlay, app, openState.maxVerse);
            if (tab === 'chapter') {
                body.innerHTML = renderChapterDevotional(data?.devotional);
            } else {
                const verse = Number(selectedVerse);
                const note = data?.verses?.find((entry) => entry.verse === verse);
                body.innerHTML = renderVerseNotes(note, fields);
            }
        }
        body.dataset.studyRenderKey = renderKey;
    } catch (error) {
        if (sequence !== renderSequence || !openState) return;
        body.innerHTML = renderStudyError(error, tab);
        delete body.dataset.studyRenderKey;
    }
}
