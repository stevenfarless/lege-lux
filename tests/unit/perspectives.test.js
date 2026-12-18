// perspectives.test.js
// Different Views matching, merging, and rendering. The dataset is
// fetched at runtime, so these pin the contract with its manifest
// and entry shapes rather than any specific entry's content.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    bookUsfm,
    clearPerspectivesCaches,
    contestedVerseNumbers,
    loadManifest,
    renderEntryCard,
    findEntriesForVerse,
    findEntryById,
    mergeFurtherDebate,
    passageCoversVerse,
    renderEntry,
    renderEntryList,
    renderTopicList,
} from '../../perspectives.js';

const manifest = {
    topics: [
        {
            id: 'conditional-immortality',
            title: 'Conditional Immortality vs. Eternal Conscious Torment',
            question: 'Do the wicked remain conscious forever?',
            status: 'draft',
            terminology: [
                {
                    term: 'Annihilationism',
                    also_called: 'Annihilation',
                    plain: 'The wicked are finally destroyed.',
                },
            ],
            further_debate: [{ title: 'The Final State', url: null, status: 'coming-soon' }],
            entries: [
                {
                    id: 'conditional-immortality/matthew-25-31-46',
                    title: 'The sheep and the goats',
                    status: 'draft',
                    passages: [
                        {
                            book: 'MAT',
                            book_slug: 'matthew',
                            chapter: 25,
                            verse_start: 31,
                            verse_end: 46,
                            reference: 'Matthew 25:31-46',
                        },
                    ],
                    path: 'data/conditional-immortality/entries/matthew-25-31-46.json',
                },
                {
                    id: 'conditional-immortality/jude-7',
                    title: 'Sodom as an example',
                    status: 'draft',
                    passages: [
                        {
                            book: 'JUD',
                            book_slug: 'jude',
                            chapter: 1,
                            verse_start: 7,
                            verse_end: 7,
                            reference: 'Jude 7',
                        },
                    ],
                    path: 'data/conditional-immortality/entries/jude-7.json',
                },
            ],
        },
        {
            id: 'soul-sleep',
            title: 'Soul Sleep vs. Conscious Intermediate State',
            question: 'Are the dead conscious?',
            status: 'draft',
            entries: [
                {
                    id: 'soul-sleep/luke-16',
                    title: 'The rich man and Lazarus',
                    status: 'draft',
                    passages: [
                        {
                            book: 'LUK',
                            book_slug: 'luke',
                            chapter: 16,
                            verse_start: 19,
                            verse_end: 31,
                            reference: 'Luke 16:19-31',
                        },
                    ],
                    path: 'data/soul-sleep/entries/luke-16.json',
                },
                {
                    id: 'soul-sleep/psalm-146',
                    title: 'His breath departs',
                    status: 'draft',
                    passages: [
                        {
                            book: 'PSA',
                            book_slug: 'psalms',
                            chapter: 146,
                            reference: 'Psalm 146',
                        },
                    ],
                    path: 'data/soul-sleep/entries/psalm-146.json',
                },
            ],
        },
    ],
};

describe('bookUsfm', () => {
    it('maps app book names to USFM codes', () => {
        expect(bookUsfm('Genesis')).toBe('GEN');
        expect(bookUsfm('Psalm')).toBe('PSA');
        expect(bookUsfm('Song of Solomon')).toBe('SNG');
        expect(bookUsfm('2 Thessalonians')).toBe('2TH');
        expect(bookUsfm('Revelation')).toBe('REV');
        expect(bookUsfm('Tobit')).toBe('TOB');
        expect(bookUsfm('Nonsense')).toBeNull();
    });
});

describe('passageCoversVerse', () => {
    const range = manifest.topics[0].entries[0].passages[0];

    it('matches verses inside the range, endpoints included', () => {
        expect(passageCoversVerse(range, 'Matthew', 25, 31)).toBe(true);
        expect(passageCoversVerse(range, 'Matthew', 25, 46)).toBe(true);
        expect(passageCoversVerse(range, 'Matthew', 25, 30)).toBe(false);
        expect(passageCoversVerse(range, 'Matthew', 25, 47)).toBe(false);
        expect(passageCoversVerse(range, 'Matthew', 24, 40)).toBe(false);
        expect(passageCoversVerse(range, 'Mark', 25, 40)).toBe(false);
    });

    it('matches a whole-chapter reference for any verse', () => {
        const whole = manifest.topics[1].entries[1].passages[0];
        expect(passageCoversVerse(whole, 'Psalm', 146, 4)).toBe(true);
        expect(passageCoversVerse(whole, 'Psalm', 145, 4)).toBe(false);
    });

    it('handles single-chapter books keyed as chapter 1', () => {
        const jude = manifest.topics[0].entries[1].passages[0];
        expect(passageCoversVerse(jude, 'Jude', 1, 7)).toBe(true);
        expect(passageCoversVerse(jude, 'Jude', 1, 6)).toBe(false);
    });
});

describe('findEntriesForVerse', () => {
    it('finds covering entries across topics', () => {
        const matches = findEntriesForVerse(manifest, 'Matthew', 25, 46);
        expect(matches).toHaveLength(1);
        expect(matches[0].topic.id).toBe('conditional-immortality');
        expect(matches[0].entry.id).toBe('conditional-immortality/matthew-25-31-46');
    });

    it('returns nothing for an uncovered verse', () => {
        expect(findEntriesForVerse(manifest, 'Genesis', 1, 1)).toEqual([]);
        expect(findEntriesForVerse(null, 'Genesis', 1, 1)).toEqual([]);
    });
});

describe('findEntryById', () => {
    it('resolves related entry ids with their topic', () => {
        const found = findEntryById(manifest, 'soul-sleep/luke-16');
        expect(found.topic.id).toBe('soul-sleep');
        expect(found.entry.title).toBe('The rich man and Lazarus');
        expect(findEntryById(manifest, 'nope/nope')).toBeNull();
    });
});

describe('mergeFurtherDebate', () => {
    it('puts entry items first and dedupes by title and url', () => {
        const merged = mergeFurtherDebate(
            [
                { title: 'Entry piece', url: null, status: 'coming-soon' },
                { title: 'Shared', url: 'https://example.com/a', status: 'published' },
            ],
            [
                { title: 'Shared', url: 'https://example.com/a', status: 'published' },
                { title: 'Topic piece', url: null, status: 'coming-soon' },
            ]
        );
        expect(merged.map((item) => item.title)).toEqual(['Entry piece', 'Shared', 'Topic piece']);
    });
});

describe('renderEntry', () => {
    const topic = manifest.topics[0];
    const entry = {
        id: 'conditional-immortality/matthew-25-31-46',
        status: 'draft',
        title: 'The sheep and the <goats>',
        passages: topic.entries[0].passages,
        question: 'Eternal punishment: experience or result?',
        framing: 'Both sides agree the destinies are final.',
        views: [
            {
                view_id: 'ci',
                name: 'Conditional immortality',
                summary: 'Eternal in result.',
                arguments: [
                    {
                        claim: 'Eternal can describe a result.',
                        detail: 'Eternal redemption is a completed act.',
                        references: [{ reference: 'Hebrews 9:12' }],
                    },
                ],
                response_to_other_views: 'Finality does not require experience.',
            },
            {
                view_id: 'ect',
                name: 'Eternal conscious torment',
                summary: 'Eternal in experience.',
                arguments: [],
                response_to_other_views: 'The parallel is experiential.',
            },
        ],
        key_terms: [
            {
                term: 'aionios',
                language: 'Greek',
                original: 'αἰώνιος',
                note: 'Eternal, or age-long.',
            },
        ],
        sources: [{ author: 'Edward Fudge', title: 'The Fire That Consumes', year: 1982 }],
    };

    it('renders views side by side with a draft badge and escaping', () => {
        const html = renderEntry(topic, entry, [
            { topic: manifest.topics[1], entry: manifest.topics[1].entries[0] },
        ]);
        expect(html).toContain('persp-badge');
        expect(html).toContain('draft');
        expect(html).toContain('The sheep and the &lt;goats&gt;');
        expect(html).toContain('Conditional immortality');
        expect(html).toContain('Eternal conscious torment');
        expect(html).toContain('Response to the other view');
        expect(html).toContain('Hebrews 9:12');
        expect(html).toContain('aionios');
        expect(html).toContain('The Fire That Consumes');
        // Terminology from the topic, further debate inherited, related
        // entry names its other topic.
        expect(html).toContain('Annihilationism');
        expect(html).toContain('coming soon');
        expect(html).toContain('data-persp-entry="soul-sleep/luke-16"');
        expect(html).toContain('Soul Sleep vs. Conscious Intermediate State');
        // Coming-soon further debate is not a link.
        expect(html).not.toContain('href="null"');
    });

    it('never renders a non-https further-debate URL as a link', () => {
        const html = renderEntry(
            topic,
            {
                ...entry,
                further_debate: [
                    { title: 'Bad scheme', url: 'javascript:alert(1)', status: 'published' },
                    { title: 'Good link', url: 'https://example.com/a', status: 'published' },
                ],
            },
            []
        );
        expect(html).not.toContain('href="javascript:');
        expect(html).toContain('href="https://example.com/a"');
    });
});

describe('topic and entry lists', () => {
    it('renders browse lists with counts and references', () => {
        const topics = renderTopicList(manifest);
        expect(topics).toContain('data-persp-topic="conditional-immortality"');
        expect(topics).toContain('2 passages');
        const entries = renderEntryList(manifest.topics[0]);
        expect(entries).toContain('Matthew 25:31-46');
        expect(entries).toContain('Annihilationism');
    });
});

describe('dataset cache clearing', () => {
    it('keeps the manifest for contested detection, refetches on force', async () => {
        let calls = 0;
        const fetchImpl = async () => {
            calls += 1;
            return { ok: true, json: async () => manifest };
        };
        await loadManifest(fetchImpl, { force: true });
        const afterForce = calls;
        await loadManifest(fetchImpl);
        clearPerspectivesCaches();
        await loadManifest(fetchImpl);
        expect(calls).toBe(afterForce);
        await loadManifest(fetchImpl, { force: true });
        expect(calls).toBe(afterForce + 1);
    });
});

describe('contestedVerseNumbers', () => {
    it('collects covered verses and whole-chapter flags', () => {
        const matthew = contestedVerseNumbers(manifest, 'Matthew', 25);
        expect(matthew.wholeChapter).toBe(false);
        expect(matthew.verses.has(31)).toBe(true);
        expect(matthew.verses.has(46)).toBe(true);
        expect(matthew.verses.has(30)).toBe(false);
        const psalm = contestedVerseNumbers(manifest, 'Psalm', 146);
        expect(psalm.wholeChapter).toBe(true);
        const genesis = contestedVerseNumbers(manifest, 'Genesis', 1);
        expect(genesis.verses.size).toBe(0);
        expect(genesis.wholeChapter).toBe(false);
    });
});

describe('renderEntryCard', () => {
    it('renders a collapsed card with topic, title, and question', () => {
        const html = renderEntryCard(
            manifest.topics[0],
            manifest.topics[0].entries[0]
        );
        expect(html).toContain('data-persp-expand="conditional-immortality/matthew-25-31-46"');
        expect(html).toContain('aria-expanded="false"');
        expect(html).toContain('The sheep and the goats');
        expect(html).toContain('hidden');
    });
});

describe('stylesheet regressions', () => {
    const css = readFileSync(new URL('../../css/perspectives.css', import.meta.url), 'utf8');
    const interactions = readFileSync(
        new URL('../../css/interactions.css', import.meta.url),
        'utf8'
    );

    it('keeps hidden overlay parts hidden', () => {
        expect(css).toMatch(/\.persp-overlay\[hidden\]\s*\{[^}]*display:\s*none/);
        expect(css).toMatch(/\.persp-back\[hidden\]\s*\{[^}]*display:\s*none/);
        expect(css).toMatch(/\.persp-verse-text\[hidden\]\s*\{[^}]*display:\s*none/);
    });

    it('closed verse tray cannot block taps', () => {
        expect(interactions).toMatch(/\.verse-tools-tray\s*\{[^}]*pointer-events:\s*none/);
        expect(interactions).toMatch(/\.verse-tools-tray--open\s*\{[^}]*pointer-events:\s*auto/);
    });
});
