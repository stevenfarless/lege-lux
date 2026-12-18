// perspectives.js
// Perspectives: competing theological views on the selected passage,
// side by side with no verdict, from the Different Views dataset
// (https://github.com/stevenfarless/different-views).
//
// The dataset is fetched at runtime from its GitHub Pages site, which
// republishes on every push to that repo: a manifest listing every
// topic and entry with its passages, plus one JSON file per entry.
// New or edited entries therefore appear here with no Lege Lux deploy.
// The service worker caches responses network-first with a cache
// fallback, so edits sync on the next open and entries already read
// keep working offline. Nothing loads until the button is pressed.

import { escapeHtml } from './js/utils.js';

export const PERSPECTIVES_BASE = 'https://stevenfarless.github.io/different-views';

/** App book name -> USFM book code, the dataset's machine key. */
export const BOOK_USFM = {
    Genesis: 'GEN',
    Exodus: 'EXO',
    Leviticus: 'LEV',
    Numbers: 'NUM',
    Deuteronomy: 'DEU',
    Joshua: 'JOS',
    Judges: 'JDG',
    Ruth: 'RUT',
    '1 Samuel': '1SA',
    '2 Samuel': '2SA',
    '1 Kings': '1KI',
    '2 Kings': '2KI',
    '1 Chronicles': '1CH',
    '2 Chronicles': '2CH',
    Ezra: 'EZR',
    Nehemiah: 'NEH',
    Esther: 'EST',
    Job: 'JOB',
    Psalm: 'PSA',
    Psalms: 'PSA',
    Proverbs: 'PRO',
    Ecclesiastes: 'ECC',
    'Song of Solomon': 'SNG',
    Isaiah: 'ISA',
    Jeremiah: 'JER',
    Lamentations: 'LAM',
    Ezekiel: 'EZK',
    Daniel: 'DAN',
    Hosea: 'HOS',
    Joel: 'JOL',
    Amos: 'AMO',
    Obadiah: 'OBA',
    Jonah: 'JON',
    Micah: 'MIC',
    Nahum: 'NAM',
    Habakkuk: 'HAB',
    Zephaniah: 'ZEP',
    Haggai: 'HAG',
    Zechariah: 'ZEC',
    Malachi: 'MAL',
    Matthew: 'MAT',
    Mark: 'MRK',
    Luke: 'LUK',
    John: 'JHN',
    Acts: 'ACT',
    Romans: 'ROM',
    '1 Corinthians': '1CO',
    '2 Corinthians': '2CO',
    Galatians: 'GAL',
    Ephesians: 'EPH',
    Philippians: 'PHP',
    Colossians: 'COL',
    '1 Thessalonians': '1TH',
    '2 Thessalonians': '2TH',
    '1 Timothy': '1TI',
    '2 Timothy': '2TI',
    Titus: 'TIT',
    Philemon: 'PHM',
    Hebrews: 'HEB',
    James: 'JAS',
    '1 Peter': '1PE',
    '2 Peter': '2PE',
    '1 John': '1JN',
    '2 John': '2JN',
    '3 John': '3JN',
    Jude: 'JUD',
    Revelation: 'REV',
    // Deuterocanon, for translations that carry it.
    Tobit: 'TOB',
    Judith: 'JDT',
    'Wisdom of Solomon': 'WIS',
    Sirach: 'SIR',
    Baruch: 'BAR',
    'Letter of Jeremiah': 'LJE',
    '1 Maccabees': '1MA',
    '2 Maccabees': '2MA',
    '3 Maccabees': '3MA',
    '4 Maccabees': '4MA',
    '1 Esdras': '1ES',
    '2 Esdras': '2ES',
    'Prayer of Manasseh': 'MAN',
    'Psalm 151': 'PS2',
    'Additions to Esther': 'ESG',
    Susanna: 'SUS',
    'Bel and the Dragon': 'BEL',
};

export function bookUsfm(book) {
    return BOOK_USFM[book] || null;
}

/** Does a structured passage reference cover this verse? */
export function passageCoversVerse(passage, book, chapter, verse) {
    if (!passage || passage.book !== bookUsfm(book)) return false;
    if (Number(passage.chapter) !== Number(chapter)) return false;
    if (passage.verse_start == null && passage.verse_end == null) return true;
    const v = Number(verse);
    if (!Number.isInteger(v)) return false;
    const start = passage.verse_start ?? passage.verse_end;
    const end = passage.verse_end ?? passage.verse_start;
    return v >= start && v <= end;
}

/**
 * Entries covering a verse, as { topic, entry } pairs in manifest
 * order. A verse can sit in more than one topic (Luke 16 is in both
 * the intermediate-state and conditional-immortality topics).
 */
export function findEntriesForVerse(manifest, book, chapter, verse) {
    const matches = [];
    for (const topic of manifest?.topics || []) {
        for (const entry of topic.entries || []) {
            if (
                (entry.passages || []).some((passage) =>
                    passageCoversVerse(passage, book, chapter, verse)
                )
            ) {
                matches.push({ topic, entry });
            }
        }
    }
    return matches;
}

export function findEntryById(manifest, id) {
    for (const topic of manifest?.topics || []) {
        const entry = (topic.entries || []).find((candidate) => candidate.id === id);
        if (entry) return { topic, entry };
    }
    return null;
}

/** Entry-level further-debate items first, then the topic's, deduped. */
export function mergeFurtherDebate(entryItems, topicItems) {
    const seen = new Set();
    const merged = [];
    for (const item of [...(entryItems || []), ...(topicItems || [])]) {
        const key = `${item.title}|${item.url || ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
    }
    return merged;
}

// The manifest is kept for the session so contested verses can be
// detected (tray button, markers) without refetching; opening the
// sheet revalidates it so dataset edits sync. Entry bodies are
// cached only while the sheet is open. Offline copies live in the
// service worker cache.
let manifestData = null;
let manifestPromise = null;
const entryCache = new Map();

export function clearPerspectivesCaches() {
    entryCache.clear();
}

async function fetchJson(url, fetchImpl) {
    // no-cache forces ETag revalidation, so the browser HTTP cache
    // cannot serve a stale manifest inside its freshness lifetime.
    const response = await fetchImpl(url, { cache: 'no-cache' });
    if (!response?.ok) throw new Error(`Perspectives request failed: ${url}`);
    return response.json();
}

export async function loadManifest(fetchImpl = fetch, { force = false } = {}) {
    if (manifestData && !force) return manifestData;
    if (!manifestPromise) {
        manifestPromise = fetchJson(
            `${PERSPECTIVES_BASE}/manifest.json`,
            fetchImpl
        )
            .then((manifest) => {
                manifestData = manifest;
                return manifest;
            })
            .finally(() => {
                manifestPromise = null;
            });
    }
    try {
        return await manifestPromise;
    } catch (error) {
        // A failed revalidation keeps the last known manifest, so
        // contested detection keeps working offline.
        if (manifestData) return manifestData;
        throw error;
    }
}

/**
 * Is this verse covered by a Perspectives entry? True/false when the
 * manifest is loaded, null while it is still unknown.
 */
export function isVerseContested(book, chapter, verse) {
    if (!manifestData) return null;
    return findEntriesForVerse(manifestData, book, chapter, verse).length > 0;
}

/** Verse numbers in a chapter covered by entries, for markers. */
export function contestedVerseNumbers(manifest, book, chapter) {
    const verses = new Set();
    let wholeChapter = false;
    for (const topic of manifest?.topics || []) {
        for (const entry of topic.entries || []) {
            for (const passage of entry.passages || []) {
                if (passage.book !== bookUsfm(book)) continue;
                if (Number(passage.chapter) !== Number(chapter)) continue;
                if (passage.verse_start == null && passage.verse_end == null) {
                    wholeChapter = true;
                    continue;
                }
                const start = passage.verse_start ?? passage.verse_end;
                const end = passage.verse_end ?? passage.verse_start;
                for (let verse = start; verse <= end; verse += 1) {
                    verses.add(verse);
                }
            }
        }
    }
    return { verses, wholeChapter };
}

export async function loadEntry(path, fetchImpl = fetch) {
    if (!entryCache.has(path)) {
        entryCache.set(path, fetchJson(`${PERSPECTIVES_BASE}/${path}`, fetchImpl));
    }
    try {
        return await entryCache.get(path);
    } catch (error) {
        entryCache.delete(path);
        throw error;
    }
}

function paragraphs(text) {
    return String(text || '')
        .split(/\n{2,}/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
        .join('');
}

function statusBadge(status) {
    return status && status !== 'reviewed'
        ? `<span class="persp-badge">${escapeHtml(status)}</span>`
        : '';
}

function referenceList(references) {
    if (!references?.length) return '';
    const items = references
        .map((ref) => `<span class="persp-ref">${escapeHtml(ref.reference || '')}</span>`)
        .join(' ');
    return `<p class="persp-refs">${items}</p>`;
}

function renderView(view) {
    const argumentsHtml = (view.arguments || [])
        .map(
            (argument) => `
        <div class="persp-argument">
          <p class="persp-claim">${escapeHtml(argument.claim || '')}</p>
          ${paragraphs(argument.detail)}
          ${referenceList(argument.references)}
        </div>`
        )
        .join('');
    return `
      <section class="persp-view">
        <h4 class="persp-view-name">${escapeHtml(view.name || '')}</h4>
        ${paragraphs(view.summary)}
        ${argumentsHtml}
        ${
            view.response_to_other_views
                ? `<div class="persp-response">
                     <h5>Response to the other view</h5>
                     ${paragraphs(view.response_to_other_views)}
                   </div>`
                : ''
        }
      </section>`;
}

function renderTerminology(terminology) {
    if (!terminology?.length) return '';
    const items = terminology
        .map(
            (term) => `
        <div class="persp-term">
          <p><strong>${escapeHtml(term.term || '')}</strong>${
              term.also_called
                  ? ` <span class="persp-also">also called ${escapeHtml(term.also_called)}</span>`
                  : ''
          }</p>
          ${paragraphs(term.plain)}
          ${term.detail ? paragraphs(term.detail) : ''}
        </div>`
        )
        .join('');
    return `<section class="persp-section"><h4 class="persp-section-title">Terms</h4>${items}</section>`;
}

function renderFurtherDebate(items) {
    if (!items.length) return '';
    const list = items
        .map((item) => {
            const title =
                item.status === 'published' &&
                typeof item.url === 'string' &&
                item.url.startsWith('https://')
                    ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
                    : `<span class="persp-coming-soon">${escapeHtml(item.title)} <span class="persp-badge">coming soon</span></span>`;
            return `<li>${title}${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}</li>`;
        })
        .join('');
    return `<section class="persp-section"><h4 class="persp-section-title">Further debate</h4><ul class="persp-further">${list}</ul></section>`;
}

/** Full entry body. `related` is [{ topic, entry }] resolved from ids. */
export function renderEntry(topic, entry, related = [], { compact = false } = {}) {
    const passages = (entry.passages || [])
        .map((passage) => passage.reference)
        .filter(Boolean)
        .join('; ');
    const keyTerms = (entry.key_terms || [])
        .map(
            (term) => `
        <div class="persp-term">
          <p><strong>${escapeHtml(term.term || '')}</strong>${
              term.original ? ` <span lang="auto">${escapeHtml(term.original)}</span>` : ''
          } <span class="persp-also">${escapeHtml(term.language || '')}</span></p>
          ${paragraphs(term.note)}
        </div>`
        )
        .join('');
    const relatedHtml = related.length
        ? `<section class="persp-section"><h4 class="persp-section-title">Related passages</h4>
             <div class="persp-related">${related
                 .map(
                     ({ topic: relatedTopic, entry: relatedEntry }) => `
               <button type="button" class="persp-related-item" data-persp-entry="${escapeHtml(relatedEntry.id)}">
                 <span class="persp-related-ref">${escapeHtml(
                     (relatedEntry.passages || []).map((p) => p.reference).join('; ')
                 )}</span>
                 <span class="persp-related-title">${escapeHtml(relatedEntry.title || '')}</span>
                 ${
                     relatedTopic.id !== topic.id
                         ? `<span class="persp-related-topic">${escapeHtml(relatedTopic.title || '')}</span>`
                         : ''
                 }
               </button>`
                 )
                 .join('')}</div></section>`
        : '';
    const sources = (entry.sources || [])
        .map(
            (source) =>
                `<li>${escapeHtml(source.author || '')}, <em>${escapeHtml(source.title || '')}</em>${
                    source.year ? ` (${escapeHtml(String(source.year))})` : ''
                }${source.note ? `. ${escapeHtml(source.note)}` : ''}</li>`
        )
        .join('');

    // Compact form is for expandable cards, whose head already shows
    // the topic, title, and question.
    const head = compact
        ? passages
            ? `<p class="persp-passages">${escapeHtml(passages)}</p>`
            : ''
        : `<p class="persp-topic-line">${escapeHtml(topic.title || '')} ${statusBadge(entry.status)}</p>
      <h3 class="persp-entry-title">${escapeHtml(entry.title || '')}</h3>
      ${passages ? `<p class="persp-passages">${escapeHtml(passages)}</p>` : ''}
      ${entry.question ? `<p class="persp-question">${escapeHtml(entry.question)}</p>` : ''}`;
    return `
    <article class="persp-entry">
      ${head}
      ${paragraphs(entry.framing)}
      ${renderTerminology(topic.terminology)}
      <div class="persp-views">${(entry.views || []).map(renderView).join('')}</div>
      ${
          keyTerms
              ? `<section class="persp-section"><h4 class="persp-section-title">Key terms</h4>${keyTerms}</section>`
              : ''
      }
      ${relatedHtml}
      ${renderFurtherDebate(mergeFurtherDebate(entry.further_debate, topic.further_debate))}
      ${
          sources
              ? `<section class="persp-section"><h4 class="persp-section-title">Sources</h4><ul class="persp-sources">${sources}</ul></section>`
              : ''
      }
    </article>`;
}

/**
 * Collapsed entry card for the verse view: topic, title, and question
 * up front, full entry loaded on expand.
 */
export function renderEntryCard(topic, entry) {
    return `
      <div class="persp-card">
        <button type="button" class="persp-card-head" data-persp-expand="${escapeHtml(entry.id)}"
          aria-expanded="false">
          <span class="persp-card-topic">${escapeHtml(topic.title || '')} ${statusBadge(entry.status)}</span>
          <span class="persp-card-title">${escapeHtml(entry.title || '')}</span>
          <span class="persp-card-question">${escapeHtml(entry.question || '')}</span>
          <span class="persp-card-chevron" aria-hidden="true">&#9662;</span>
        </button>
        <div class="persp-card-body" data-persp-card-body hidden></div>
      </div>`;
}

export function renderTopicList(manifest) {
    const items = (manifest?.topics || [])
        .map(
            (topic) => `
        <button type="button" class="persp-list-item" data-persp-topic="${escapeHtml(topic.id)}">
          <span class="persp-list-title">${escapeHtml(topic.title || '')} ${statusBadge(topic.status)}</span>
          <span class="persp-list-meta">${escapeHtml(topic.question || '')}</span>
          <span class="persp-list-count">${(topic.entries || []).length} passages</span>
        </button>`
        )
        .join('');
    return `<div class="persp-list">${items}</div>`;
}

export function renderEntryList(topic) {
    const items = (topic.entries || [])
        .map(
            (entry) => `
        <button type="button" class="persp-list-item" data-persp-entry="${escapeHtml(entry.id)}">
          <span class="persp-list-title">${escapeHtml(entry.title || '')} ${statusBadge(entry.status)}</span>
          <span class="persp-list-meta">${escapeHtml(
              (entry.passages || []).map((p) => p.reference).join('; ')
          )}</span>
          <span class="persp-list-meta">${escapeHtml(entry.question || '')}</span>
        </button>`
        )
        .join('');
    return `
      <p class="persp-topic-line">${escapeHtml(topic.title || '')}</p>
      ${topic.question ? `<p class="persp-question">${escapeHtml(topic.question)}</p>` : ''}
      ${renderTerminology(topic.terminology)}
      <div class="persp-list">${items}</div>`;
}

const ATTRIBUTION_HTML = `
  <p class="persp-attribution">
    Competing views presented side by side, with no verdict, from
    <a href="https://stevenfarless.github.io/different-views/" target="_blank" rel="noopener noreferrer">Different Views</a>.
    Entries marked draft are still under review.
  </p>`;

function overlayHtml() {
    return `
  <div class="persp-overlay" data-persp-overlay hidden>
    <div class="persp-sheet" id="perspectivesSheet" role="dialog" aria-modal="true"
      aria-labelledby="perspTitle" data-persp-sheet>
      <header class="persp-header">
        <div class="persp-heading">
          <p class="persp-eyebrow">Perspectives</p>
          <h2 class="persp-title" id="perspTitle" data-persp-title>Perspectives</h2>
          <p class="persp-verse-text" data-persp-verse-text hidden></p>
        </div>
        <div class="persp-header-actions">
          <button type="button" class="persp-back" data-persp-back hidden>Back</button>
          <button type="button" class="persp-close" data-persp-close
            aria-label="Close perspectives">&times;</button>
        </div>
      </header>
      <div class="persp-body" data-persp-body aria-live="polite"></div>
      <footer class="persp-footer">${ATTRIBUTION_HTML}</footer>
    </div>
  </div>`;
}

// One fullscreen sheet at a time, on <body> outside the verse tray so
// tray sizing can never clip or overlap it.
let openState = null;
let renderSequence = 0;

function ensureOverlay() {
    let overlay = document.querySelector('[data-persp-overlay]');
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
 * Open or close the Perspectives sheet for the selected verse.
 * Returns a promise resolving when the first view has rendered.
 */
export async function togglePerspectivesPanel(app, tray, button, options = {}) {
    if (openState) {
        closePerspectivesPanel();
        return;
    }
    const overlay = ensureOverlay();
    const verseEl = tray?.closest('[data-verse-glow]')?.querySelector('.verse');
    openState = {
        app,
        button,
        overlay,
        verseText:
            options.verseText ??
            verseEl?.textContent?.replace(/^\s*\d+\s*/, '').trim() ??
            '',
        // Explicit verse context (marker tap); defaults to selection.
        context: options.context || null,
        manifest: null,
        // Navigation stack of views: { kind: 'verse' | 'topics' |
        // 'topic' | 'entry', topicId?, entryId? }
        stack: [{ kind: options.view || 'verse' }],
    };
    overlay.hidden = false;
    document.body.classList.add('persp-scroll-lock');
    requestAnimationFrame(() => overlay.classList.add('persp-overlay--open'));
    button?.setAttribute('aria-expanded', 'true');
    button?.classList.add('verse-tool-btn--active');
    overlay.querySelector('[data-persp-close]')?.focus();
    await renderCurrentView();
}

export function isPerspectivesPanelOpen() {
    return openState !== null;
}

/** Pull keyboard focus back into the modal sheet. */
export function focusPerspectivesSheet() {
    openState?.overlay.querySelector('[data-persp-close]')?.focus();
}

export function closePerspectivesPanel() {
    if (!openState) return;
    const { overlay, button } = openState;
    openState = null;
    clearPerspectivesCaches();
    renderSequence += 1;
    overlay.classList.remove('persp-overlay--open');
    overlay.hidden = true;
    document.body.classList.remove('persp-scroll-lock');
    button?.setAttribute('aria-expanded', 'false');
    button?.classList.remove('verse-tool-btn--active');
    if (button?.isConnected) button.focus();
}

async function toggleEntryCard(head) {
    const cardBody = head.parentElement.querySelector('[data-persp-card-body]');
    const expanded = head.getAttribute('aria-expanded') === 'true';
    if (expanded) {
        head.setAttribute('aria-expanded', 'false');
        cardBody.hidden = true;
        return;
    }
    head.setAttribute('aria-expanded', 'true');
    cardBody.hidden = false;
    if (cardBody.dataset.loaded) return;
    cardBody.innerHTML = `<p class="persp-empty">Loading…</p>`;
    try {
        const manifest = openState.manifest;
        const found = findEntryById(manifest, head.dataset.perspExpand);
        const entry = await loadEntry(found.entry.path);
        const related = (entry.related_entries || [])
            .map((id) => findEntryById(manifest, id))
            .filter(Boolean);
        cardBody.innerHTML = renderEntry(found.topic, entry, related, { compact: true });
        cardBody.dataset.loaded = 'true';
    } catch (error) {
        cardBody.innerHTML = `<p class="persp-empty">This entry could not be loaded. Check your connection and try again.</p>`;
    }
}

function pushView(view) {
    openState.stack.push(view);
    return renderCurrentView();
}

function wireOverlay(overlay) {
    overlay.addEventListener('click', async (event) => {
        if (event.target === overlay || event.target.closest('[data-persp-close]')) {
            closePerspectivesPanel();
            return;
        }
        if (event.target.closest('[data-persp-back]')) {
            openState.stack.pop();
            await renderCurrentView();
            return;
        }
        if (event.target.closest('[data-persp-retry]')) {
            await renderCurrentView();
            return;
        }
        const allTopicsHead = event.target.closest('[data-persp-all-topics]');
        if (allTopicsHead) {
            const expanded = allTopicsHead.getAttribute('aria-expanded') === 'true';
            allTopicsHead.setAttribute('aria-expanded', String(!expanded));
            overlay.querySelector('[data-persp-all-topics-body]').hidden = expanded;
            return;
        }
        if (event.target.closest('[data-persp-topics]')) {
            await pushView({ kind: 'topics' });
            return;
        }
        const topicButton = event.target.closest('[data-persp-topic]');
        if (topicButton) {
            await pushView({ kind: 'topic', topicId: topicButton.dataset.perspTopic });
            return;
        }
        const expandButton = event.target.closest('[data-persp-expand]');
        if (expandButton) {
            await toggleEntryCard(expandButton);
            return;
        }
        const entryButton = event.target.closest('[data-persp-entry]');
        if (entryButton) {
            await pushView({ kind: 'entry', entryId: entryButton.dataset.perspEntry });
        }
    });

    overlay.addEventListener('keydown', (event) => {
        // Modal: reading shortcuts must not fire behind the sheet.
        event.stopPropagation();
        if (event.key === 'Escape') {
            event.preventDefault();
            closePerspectivesPanel();
        } else if (event.key === 'Tab') {
            trapTabKey(overlay, event);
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

function referenceLabel(app) {
    const { currentBook, currentChapter, selectedVerse } = app.state;
    return selectedVerse == null
        ? `${currentBook} ${currentChapter}`
        : `${currentBook} ${currentChapter}:${selectedVerse}`;
}

async function renderCurrentView() {
    if (!openState) return;
    const { app, overlay, verseText, stack } = openState;
    const sequence = ++renderSequence;
    const body = overlay.querySelector('[data-persp-body]');
    const view = stack[stack.length - 1];

    overlay.querySelector('[data-persp-back]').hidden = stack.length <= 1;
    const verseTextEl = overlay.querySelector('[data-persp-verse-text]');
    verseTextEl.textContent = verseText;
    verseTextEl.hidden = view.kind !== 'verse' || !verseText;

    body.innerHTML = `<p class="persp-empty">Loading perspectives…</p>`;
    body.scrollTop = 0;
    try {
        if (!openState.manifest) {
            // Revalidate on open so dataset edits sync; a failed
            // revalidation falls back to the last known manifest.
            openState.manifest = await loadManifest(fetch, { force: true });
            if (sequence !== renderSequence || !openState) return;
        }
        const manifest = openState.manifest;

        if (view.kind === 'topics') {
            overlay.querySelector('[data-persp-title]').textContent = 'All topics';
            body.innerHTML = renderTopicList(manifest);
            return;
        }
        if (view.kind === 'topic') {
            const topic = manifest.topics.find((t) => t.id === view.topicId);
            overlay.querySelector('[data-persp-title]').textContent = topic?.title || 'Topic';
            body.innerHTML = topic
                ? renderEntryList(topic)
                : `<p class="persp-empty">Topic not found.</p>`;
            return;
        }
        if (view.kind === 'entry') {
            const found = findEntryById(manifest, view.entryId);
            if (!found) {
                body.innerHTML = `<p class="persp-empty">Entry not found.</p>`;
                return;
            }
            const entry = await loadEntry(found.entry.path);
            if (sequence !== renderSequence || !openState) return;
            overlay.querySelector('[data-persp-title]').textContent =
                (entry.passages || []).map((p) => p.reference).join('; ') ||
                entry.title ||
                'Perspectives';
            const related = (entry.related_entries || [])
                .map((id) => findEntryById(manifest, id))
                .filter(Boolean);
            body.innerHTML = renderEntry(found.topic, entry, related);
            return;
        }

        // Verse view: entries covering the verse, collapsed and ready
        // to expand, with every topic browsable below.
        const context = openState.context || {
            book: app.state.currentBook,
            chapter: app.state.currentChapter,
            verse: app.state.selectedVerse,
        };
        const label =
            context.verse == null
                ? `${context.book} ${context.chapter}`
                : `${context.book} ${context.chapter}:${context.verse}`;
        overlay.querySelector('[data-persp-title]').textContent = label;
        const matches = findEntriesForVerse(
            manifest,
            context.book,
            context.chapter,
            context.verse
        );
        const verseSection = matches.length
            ? `<section class="persp-section">
                 <h4 class="persp-section-title">Perspectives on ${escapeHtml(label)}</h4>
                 ${matches.map(({ topic, entry }) => renderEntryCard(topic, entry)).join('')}
               </section>`
            : `<p class="persp-empty">No perspectives entry covers ${escapeHtml(label)} yet.</p>`;
        // All topics stays collapsed here: the verse's own entries are
        // the point, and the full list is one tap away when wanted.
        body.innerHTML = `
          ${verseSection}
          <section class="persp-section">
            <button type="button" class="persp-all-topics-head" data-persp-all-topics
              aria-expanded="false">
              <span>All topics</span>
              <span class="persp-card-chevron" aria-hidden="true">&#9662;</span>
            </button>
            <div data-persp-all-topics-body hidden>${renderTopicList(manifest)}</div>
          </section>`;
    } catch (error) {
        if (sequence !== renderSequence || !openState) return;
        body.innerHTML = `
          <p class="persp-empty">Perspectives could not be loaded. Check your connection and try again.</p>
          <button type="button" class="persp-retry" data-persp-retry>Try again</button>`;
    }
}

// --- Contested-verse markers and settings ---------------------------
// Opt-in, off by default. When on, verses covered by a Perspectives
// entry carry a small scales marker beside the verse number; tapping
// it opens the sheet to that verse's entries. The Settings section
// explains the toggle and offers the full topic list, so the feature
// can be explored before anything is turned on.

const MARKERS_KEY = 'perspectivesMarkers';

export function markersEnabled() {
    try {
        return localStorage.getItem(MARKERS_KEY) === 'true';
    } catch {
        return false;
    }
}

function setMarkersEnabled(enabled) {
    try {
        localStorage.setItem(MARKERS_KEY, String(enabled));
    } catch {
        // Storage unavailable; the toggle still applies this session.
    }
}

const SCALES_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v18"/><path d="M8 21h8"/><path d="M12 6H5m7 0h7"/><path d="M5 6l-2.5 6a3.5 3.5 0 0 0 5 0L5 6z"/><path d="M19 6l-2.5 6a3.5 3.5 0 0 0 5 0L19 6z"/><circle cx="12" cy="4" r="1" fill="currentColor"/></svg>`;

/**
 * Add or remove markers in the current chapter pane. Safe to call
 * repeatedly; existing markers are left in place.
 */
export function applyPerspectivesMarkers(app) {
    const pane = app?.passageText;
    if (!pane) return;
    if (!markersEnabled() || !manifestData) {
        pane.querySelectorAll('.persp-marker').forEach((el) => el.remove());
        return;
    }
    const { verses, wholeChapter } = contestedVerseNumbers(
        manifestData,
        app.state.currentBook,
        app.state.currentChapter
    );
    pane.querySelectorAll('.verse[data-verse]').forEach((verseEl) => {
        const verse = Number(verseEl.dataset.verse);
        const contested = wholeChapter || verses.has(verse);
        const existing = verseEl.querySelector('.persp-marker');
        if (!contested) {
            existing?.remove();
            return;
        }
        if (existing) return;
        const marker = document.createElement('button');
        marker.type = 'button';
        marker.className = 'persp-marker';
        marker.dataset.perspVerse = String(verse);
        marker.setAttribute(
            'aria-label',
            `Perspectives on ${app.state.currentBook} ${app.state.currentChapter}:${verse}`
        );
        marker.title = 'Perspectives';
        marker.innerHTML = SCALES_ICON;
        const verseNum = verseEl.querySelector('.verse-num');
        if (verseNum) verseNum.after(marker);
        else verseEl.prepend(marker);
    });
}

/**
 * Wire Perspectives into the app: preload the manifest in the
 * background for contested detection, settings toggle and full-list
 * button, marker taps, and marker refresh as chapters render.
 */
export function initPerspectives(app) {
    loadManifest()
        .then(() => applyPerspectivesMarkers(app))
        .catch(() => {
            // Offline with no cached manifest: no markers, no tray
            // button, sheet reports the load failure if opened.
        });

    const toggle = document.getElementById('perspectivesMarkersToggle');
    if (toggle) {
        toggle.checked = markersEnabled();
        toggle.addEventListener('change', () => {
            setMarkersEnabled(toggle.checked);
            if (toggle.checked) {
                loadManifest()
                    .then(() => applyPerspectivesMarkers(app))
                    .catch(() => {});
            } else {
                applyPerspectivesMarkers(app);
            }
        });
    }

    const listButton = document.getElementById('perspectivesListButton');
    listButton?.addEventListener('click', () => {
        togglePerspectivesPanel(app, null, listButton, { view: 'topics' });
    });

    // Marker taps open the sheet; keep them out of verse selection.
    document.addEventListener(
        'pointerdown',
        (event) => {
            if (event.target.closest('.persp-marker')) {
                event.stopPropagation();
            }
        },
        true
    );
    document.addEventListener('click', (event) => {
        const marker = event.target.closest('.persp-marker');
        if (!marker) return;
        event.preventDefault();
        event.stopPropagation();
        const verse = Number(marker.dataset.perspVerse);
        const verseEl = marker.closest('.verse');
        togglePerspectivesPanel(app, null, marker, {
            context: {
                book: app.state.currentBook,
                chapter: app.state.currentChapter,
                verse,
            },
            verseText:
                verseEl?.textContent?.replace(/^\s*\d+\s*/, '').trim() || '',
        });
    });

    // Chapters re-render on navigation and swipe; refresh markers.
    const container = document.querySelector('.passage-container');
    if (container) {
        let timer = null;
        const observer = new MutationObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(() => applyPerspectivesMarkers(app), 150);
        });
        observer.observe(container, { childList: true, subtree: true });
    }
}
