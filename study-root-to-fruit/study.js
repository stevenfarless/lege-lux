// study.js
// Root to Fruit devotional study notes, shown in the verse-tools toolbox.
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
        .map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
        .join('');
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

function panelHtml() {
    const chips = STUDY_FIELDS.map(
        (field) => `
      <button type="button" class="study-chip" data-study-field="${field.key}"
        aria-pressed="false">${escapeHtml(field.label)}</button>`
    ).join('');
    return `
    <div class="study-panel" data-study-panel hidden>
      <div class="study-tabs" role="tablist" aria-label="Study">
        <button type="button" class="study-tab" role="tab" data-study-tab="verse"
          aria-selected="true">Verse</button>
        <button type="button" class="study-tab" role="tab" data-study-tab="chapter"
          aria-selected="false">Chapter</button>
        <button type="button" class="study-tab" role="tab" data-study-tab="glossary"
          aria-selected="false">Glossary</button>
      </div>
      <div class="study-chips" data-study-chips role="group" aria-label="Note fields">${chips}</div>
      <label class="study-glossary-search" data-study-glossary-search hidden>
        <span class="study-visually-hidden">Search glossary</span>
        <input type="search" data-study-glossary-input placeholder="Search glossary" />
      </label>
      <div class="study-body" data-study-body aria-live="polite"></div>
      ${ATTRIBUTION_HTML}
    </div>`;
}

/**
 * Toggle the study section inside an open verse-tools tray.
 * Returns a promise resolving when the panel content has rendered.
 */
export async function toggleStudyPanel(app, tray, button) {
    if (!tray) return;
    let panel = tray.querySelector('[data-study-panel]');
    if (!panel) {
        const holder = document.createElement('div');
        holder.innerHTML = panelHtml();
        panel = holder.firstElementChild;
        tray.appendChild(panel);
        wirePanel(app, tray, panel);
    }

    const opening = panel.hidden;
    if (opening) {
        panel.hidden = false;
        // Force a frame so the expansion transition runs from the closed state.
        requestAnimationFrame(() => panel.classList.add('study-panel--open'));
        tray.classList.add('verse-tools-tray--study');
        button?.setAttribute('aria-expanded', 'true');
        button?.classList.add('verse-tool-btn--active');
        await renderPanel(app, panel);
    } else {
        panel.classList.remove('study-panel--open');
        tray.classList.remove('verse-tools-tray--study');
        button?.setAttribute('aria-expanded', 'false');
        button?.classList.remove('verse-tool-btn--active');
        panel.hidden = true;
    }
}

function wirePanel(app, tray, panel) {
    panel.addEventListener('click', async (event) => {
        const tab = event.target.closest('[data-study-tab]');
        if (tab) {
            panel.dataset.studyTab = tab.dataset.studyTab;
            panel
                .querySelectorAll('[data-study-tab]')
                .forEach((el) => el.setAttribute('aria-selected', String(el === tab)));
            await renderPanel(app, panel);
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
            await renderPanel(app, panel);
        }
    });

    panel
        .querySelector('[data-study-glossary-input]')
        ?.addEventListener('input', () => renderPanel(app, panel));

    // Keep toolbox gestures (outside-tap close, swipe) from treating study
    // scrolling and text selection as reading gestures.
    panel.addEventListener('pointerdown', (event) => event.stopPropagation());
    void tray;
}

let renderSequence = 0;

async function renderPanel(app, panel) {
  const sequence = ++renderSequence;
    const body = panel.querySelector('[data-study-body]');
    const chips = panel.querySelector('[data-study-chips]');
    const glossarySearch = panel.querySelector('[data-study-glossary-search]');
    const tab = panel.dataset.studyTab || 'verse';
    const fields = loadStudyFieldPrefs(window.localStorage);

    chips.hidden = tab !== 'verse';
    glossarySearch.hidden = tab !== 'glossary';
    panel.querySelectorAll('[data-study-field]').forEach((chip) => {
        const active = fields.includes(chip.dataset.studyField);
        chip.setAttribute('aria-pressed', String(active));
        chip.classList.toggle('study-chip--active', active);
    });

    if (!body.querySelector(".study-field, .study-glossary-entry, .study-devotional-title")) {
    body.innerHTML = `<p class="study-empty">Loading study notes…</p>`;
  }
    try {
        if (tab === 'glossary') {
            const entries = await loadStudyGlossary();
      if (sequence !== renderSequence) return;
            const query = panel.querySelector('[data-study-glossary-input]')?.value || '';
            body.innerHTML = renderGlossary(entries, query);
            return;
        }
        const data = await loadStudyChapter(app.state.currentBook, app.state.currentChapter);
        if (sequence !== renderSequence) return;
        if (tab === 'chapter') {
            body.innerHTML = renderChapterDevotional(data?.devotional);
            return;
        }
        const verse = Number(app.state.selectedVerse);
        const note = data?.verses?.find((entry) => entry.verse === verse);
        body.innerHTML = renderVerseNotes(note, fields);
    } catch (error) {
        if (sequence !== renderSequence) return;
        body.innerHTML = error?.studyNotFound
            ? `<p class="study-empty">No study notes for this book.</p>`
            : `<p class="study-empty">Study notes could not be loaded. Check your connection and try again.</p>`;
    }
}
