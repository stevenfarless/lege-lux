// tests/unit/study.test.js
// Unit tests for study.js pure helpers: slug mapping, chapter urls,
// field preferences, and note rendering.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    studyBookSlug,
    studyChapterUrl,
    loadStudyFieldPrefs,
    saveStudyFieldPrefs,
    renderVerseNotes,
    renderChapterDevotional,
    renderGlossary,
    studyReferenceLabel,
    renderStudyError,
} from '../../study.js';

describe('studyBookSlug', () => {
    it('lowercases and hyphenates book names', () => {
        expect(studyBookSlug('Genesis')).toBe('genesis');
        expect(studyBookSlug('1 Corinthians')).toBe('1-corinthians');
        expect(studyBookSlug('Song of Solomon')).toBe('song-of-solomon');
    });

    it('maps Psalm to the dataset slug', () => {
        expect(studyBookSlug('Psalm')).toBe('psalms');
    });

    it('returns null for empty input', () => {
        expect(studyBookSlug('')).toBeNull();
        expect(studyBookSlug(null)).toBeNull();
    });
});

describe('studyChapterUrl', () => {
    it('builds a per-chapter data url', () => {
        expect(studyChapterUrl('Romans', 9)).toBe('./study/root-to-fruit/romans/9.json');
    });

    it('returns null without a book or chapter', () => {
        expect(studyChapterUrl('Romans', 0)).toBeNull();
        expect(studyChapterUrl(null, 9)).toBeNull();
    });
});

describe('study field preferences', () => {
    function fakeStorage(initial = {}) {
        const map = new Map(Object.entries(initial));
        return {
            getItem: (key) => map.get(key) ?? null,
            setItem: (key, value) => map.set(key, value),
        };
    }

    it('defaults to essence, meaning, and life lesson', () => {
        expect(loadStudyFieldPrefs(fakeStorage())).toEqual([
            'be_project_essence',
            'meaning',
            'life_lesson',
        ]);
    });

    it('round-trips saved fields and drops unknown keys', () => {
        const storage = fakeStorage();
        saveStudyFieldPrefs(storage, ['meaning', 'bogus', 'see_also']);
        expect(loadStudyFieldPrefs(storage)).toEqual(['meaning', 'see_also']);
    });

    it('falls back to defaults on corrupt storage', () => {
        const storage = fakeStorage({ studyFields: 'not json' });
        expect(loadStudyFieldPrefs(storage)).toContain('meaning');
    });
});

describe('renderVerseNotes', () => {
    const note = {
        verse: 1,
        be_project_essence: 'In the beginning <God> created.',
        meaning: 'A <b>bold</b> claim & more.',
        life_lesson: 'Rest.',
    };

    it('renders only enabled fields, labeled and escaped', () => {
        const html = renderVerseNotes(note, ['be_project_essence', 'meaning']);
        expect(html).toContain('Essence');
        expect(html).toContain('Dataset paraphrase');
        expect(html).toContain('&lt;God&gt;');
        expect(html).toContain('Meaning');
        expect(html).not.toContain('Life lesson');
    });

    it('handles a missing note', () => {
        expect(renderVerseNotes(null, ['meaning'])).toContain('No study notes');
    });
});

describe('renderChapterDevotional', () => {
    it('renders title and body', () => {
        const html = renderChapterDevotional({
            devotional_title: 'Beginnings',
            devotional_body: 'First paragraph.\n\nSecond paragraph.',
        });
        expect(html).toContain('Beginnings');
        expect(html).toContain('First paragraph.');
        expect(html).toContain('Second paragraph.');
    });
});

describe('renderGlossary', () => {
    const entries = [
        { term: 'Abba', meaning: 'Father.', scripture_references: 'Mark 14:36' },
        { term: 'Atonement', meaning: 'Reconciliation.' },
    ];

    it('filters by search query', () => {
        const html = renderGlossary(entries, 'abba');
        expect(html).toContain('Abba');
        expect(html).not.toContain('Atonement');
    });

    it('reports no matches', () => {
        expect(renderGlossary(entries, 'zzzz')).toContain('No glossary terms');
    });
});

describe('review regressions', () => {
    it('keeps a saved empty field list empty', () => {
        const storage = {
            getItem: () => '[]',
            setItem: () => {},
        };
        expect(loadStudyFieldPrefs(storage)).toEqual([]);
    });

    it('renders list-valued reflection questions as separate paragraphs', () => {
        const html = renderChapterDevotional({
            devotional_title: 'T',
            reflection_questions: ['One?', 'Two?'],
        });
        expect(html).toContain('<p>One?</p>');
        expect(html).toContain('<p>Two?</p>');
        expect(html).not.toContain('One?,Two?');
    });
});

describe('studyReferenceLabel', () => {
    it('labels verse, chapter, and glossary tabs', () => {
        expect(studyReferenceLabel('Genesis', 1, 1, 'verse')).toBe('Genesis 1:1');
        expect(studyReferenceLabel('Genesis', 1, 1, 'chapter')).toBe('Genesis 1');
        expect(studyReferenceLabel('Genesis', 1, 1, 'glossary')).toBe('Glossary');
        expect(studyReferenceLabel(null, null, null, 'verse')).toBe('Study');
    });
});

describe('renderStudyError', () => {
    it('distinguishes a missing passage from a load failure and offers retry', () => {
        const notFound = renderStudyError({ studyNotFound: true }, 'verse');
        expect(notFound).toContain('No study notes for this passage.');
        expect(notFound).toContain('data-study-retry');
        const glossary = renderStudyError({ studyNotFound: true }, 'glossary');
        expect(glossary).toContain('glossary');
        expect(glossary).not.toContain('this passage');
        const offline = renderStudyError(new Error('offline'), 'verse');
        expect(offline).toContain('Check your connection');
        expect(offline).toContain('data-study-retry');
    });
});

describe('study sheet CSS regressions', () => {
    const studyCss = readFileSync(new URL('../../css/study.css', import.meta.url), 'utf8');
    const interactionsCss = readFileSync(
        new URL('../../css/interactions.css', import.meta.url),
        'utf8'
    );

    it('hides field chips and glossary search when hidden is set', () => {
        // .study-chips is display:flex, which beats the UA [hidden]
        // rule; without this the chips showed on every tab.
        expect(studyCss).toMatch(/\.study-chips\[hidden\]/);
        expect(studyCss).toMatch(/\.study-glossary-search\[hidden\]/);
    });

    it('keeps a closed verse tray from blocking taps', () => {
        expect(interactionsCss).toMatch(/\.verse-tools-tray \{[^}]*pointer-events: none;/);
        expect(interactionsCss).toMatch(/\.verse-tools-tray--open \{[^}]*pointer-events: auto;/);
    });
});

describe('list rendering in notes', () => {
    it('renders markdown-style list lines as lists, markers stripped', () => {
        const html = renderChapterDevotional({
            devotional_title: 'T',
            reflection_questions: ['- First?', '- Second?'],
            life_application: 'Do this:\n1. Read it.\n2. Pray it.',
        });
        expect(html).toContain('<ul><li>First?</li></ul>');
        expect(html).toContain('<ol><li>Read it.</li><li>Pray it.</li></ol>');
        expect(html).not.toContain('- First?');
        expect(html).not.toContain('1. Read it.');
    });
});
