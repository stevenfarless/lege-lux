// perspectives.spec.js
// Perspectives sheet: verse matching, topic browsing, related-entry
// navigation, and modal behavior. The Different Views dataset is
// fetched at runtime from its GitHub Pages site, so its manifest and
// entry JSON are mocked here; the live sync is verified manually.

import { test, expect } from '@playwright/test';

const MANIFEST = {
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
                    question: 'Experience or result?',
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
            ],
        },
        {
            id: 'soul-sleep',
            title: 'Soul Sleep vs. Conscious Intermediate State',
            question: 'Are the dead conscious?',
            status: 'draft',
            entries: [
                {
                    id: 'soul-sleep/luke-16-19-31',
                    title: 'The rich man and Lazarus',
                    question: 'Parable or report?',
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
                    path: 'data/soul-sleep/entries/luke-16-19-31.json',
                },
            ],
        },
    ],
};

const MATTHEW_ENTRY = {
    id: 'conditional-immortality/matthew-25-31-46',
    status: 'draft',
    title: 'The sheep and the goats',
    passages: MANIFEST.topics[0].entries[0].passages,
    question: 'Experience or result?',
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
    related_entries: ['soul-sleep/luke-16-19-31'],
};

const LUKE_ENTRY = {
    id: 'soul-sleep/luke-16-19-31',
    status: 'draft',
    title: 'The rich man and Lazarus',
    passages: MANIFEST.topics[1].entries[0].passages,
    question: 'Parable or report?',
    framing: 'A story told to Pharisees.',
    views: [
        {
            view_id: 'sleep',
            name: 'Soul sleep',
            summary: 'A parable, not a map of the intermediate state.',
            arguments: [],
            response_to_other_views: 'Parables use scenery.',
        },
        {
            view_id: 'conscious',
            name: 'Conscious intermediate state',
            summary: 'The scenery reflects reality.',
            arguments: [],
            response_to_other_views: 'Names are used.',
        },
    ],
    related_entries: ['conditional-immortality/matthew-25-31-46'],
};

async function mockDataset(page) {
    await page.route('**/different-views/**', async (route) => {
        const url = route.request().url();
        const body = url.endsWith('/manifest.json')
            ? MANIFEST
            : url.includes('matthew-25')
              ? MATTHEW_ENTRY
              : url.includes('luke-16')
                ? LUKE_ENTRY
                : null;
        if (!body) return route.fulfill({ status: 404, body: '{}' });
        return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(body),
        });
    });
}

async function openAt(page, book, chapter, verse) {
    await mockDataset(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(
        ({ book, chapter }) => {
            localStorage.setItem('readingPosition', JSON.stringify({ book, chapter, scrollY: 0 }));
        },
        { book, chapter }
    );
    await page.reload();
    await page.waitForLoadState('networkidle');
    // Prev/next chapter panes carry same-numbered verses offscreen;
    // the current pane is the one inside the viewport horizontally.
    await page.waitForFunction(
        (v) =>
            [...document.querySelectorAll(`.verse[data-verse="${v}"]`)].some((el) => {
                const rect = el.getBoundingClientRect();
                return rect.left >= 0 && rect.left < window.innerWidth;
            }),
        verse,
        { timeout: 15000 }
    );
    const box = await page.evaluate((v) => {
        const el = [...document.querySelectorAll(`.verse[data-verse="${v}"]`)].find((candidate) => {
            const rect = candidate.getBoundingClientRect();
            return rect.left >= 0 && rect.left < window.innerWidth;
        });
        el.scrollIntoView({ block: 'center' });
        const rect = el.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }, verse);
    await page.waitForTimeout(300);
    // Verse selection is a 500ms press-and-hold.
    await page.mouse.move(box.x + 30, box.y + Math.min(12, box.height / 2));
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await page.locator('.verse-tools-trigger').click();
    await expect(page.locator('.verse-tools-tray--open')).toBeVisible();
}

test.describe('Perspectives sheet', () => {
    test('opens fullscreen with both views for a covered verse', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openAt(page, 'Matthew', 25, 46);
        await page.locator('[data-verse-tool="perspectives"]').click();

        const sheet = page.locator('[data-persp-sheet]');
        await expect(sheet).toBeVisible();
        const box = await sheet.boundingBox();
        expect(Math.round(box.width)).toBe(390);
        expect(Math.round(box.height)).toBe(844);
        await expect(page.locator('[data-persp-title]')).toHaveText('Matthew 25:46');
        // Entry starts collapsed, ready to expand; topics below.
        const card = page.locator(
            '[data-persp-expand="conditional-immortality/matthew-25-31-46"]'
        );
        await expect(card).toContainText('The sheep and the goats');
        // All topics is collapsed by default in the verse view.
        const allTopics = page.locator('[data-persp-all-topics]');
        await expect(allTopics).toContainText('All topics');
        await expect(allTopics).toHaveAttribute('aria-expanded', 'false');
        await expect(
            page.locator('[data-persp-all-topics-body] [data-persp-topic]').first()
        ).toBeHidden();
        await allTopics.click();
        await expect(allTopics).toHaveAttribute('aria-expanded', 'true');
        await expect(
            page.locator('[data-persp-all-topics-body] [data-persp-topic]').first()
        ).toBeVisible();
        await allTopics.click();
        await card.click();
        await expect(card).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('.persp-card-body')).toContainText('Conditional immortality');
        await expect(page.locator('.persp-card-body')).toContainText('Eternal conscious torment');
        await expect(card).toContainText('draft');
        await expect(page.locator('.persp-card-body')).toContainText('Annihilationism');
        await expect(page.locator('.persp-attribution')).toContainText('Different Views');
    });

    test('tray button hidden on uncovered verse; settings list browses topics', async ({ page }) => {
        await openAt(page, 'Genesis', 1, 1);
        await expect(page.locator('[data-verse-tool="perspectives"]')).toBeHidden();

        await page.getByRole('button', { name: 'Settings' }).click();
        await expect(page.locator('#perspectivesMarkersToggle')).toBeVisible();
        await page.locator('#perspectivesListButton').click();
        await expect(page.locator('[data-persp-title]')).toHaveText('All topics');
        await page.locator('[data-persp-topic="conditional-immortality"]').click();
        await expect(page.locator('[data-persp-title]')).toContainText('Conditional Immortality');
        await page.locator('[data-persp-entry="conditional-immortality/matthew-25-31-46"]').click();
        await expect(page.locator('[data-persp-title]')).toHaveText('Matthew 25:31-46');
        await expect(page.locator('.persp-body')).toContainText('The sheep and the goats');

        // Back walks the stack: topic entries, then all topics.
        await page.locator('[data-persp-back]').click();
        await expect(page.locator('.persp-body')).toContainText('The sheep and the goats');
        await page.locator('[data-persp-back]').click();
        await expect(page.locator('[data-persp-title]')).toHaveText('All topics');
        await expect(page.locator('[data-persp-back]')).toBeHidden();
    });

    test('related entries load in the sheet and name their topic', async ({ page }) => {
        await openAt(page, 'Matthew', 25, 46);
        await page.locator('[data-verse-tool="perspectives"]').click();
        await page
            .locator('[data-persp-expand="conditional-immortality/matthew-25-31-46"]')
            .click();
        const related = page.locator(
            '.persp-related-item[data-persp-entry="soul-sleep/luke-16-19-31"]'
        );
        await expect(related).toContainText('Soul Sleep vs. Conscious Intermediate State');
        await related.click();
        await expect(page.locator('[data-persp-title]')).toHaveText('Luke 16:19-31');
        await expect(page.locator('.persp-body')).toContainText('Soul sleep');
    });

    test('arrow keys do not navigate chapters; Escape keeps selection', async ({ page }) => {
        await openAt(page, 'Matthew', 25, 46);
        await page.locator('[data-verse-tool="perspectives"]').click();
        await expect(page.locator('.persp-body')).toContainText('The sheep and the goats');

        await page.keyboard.press('ArrowRight');
        await expect(page.locator('[data-persp-title]')).toHaveText('Matthew 25:46');
        await expect(page.locator('body')).toContainText('Matthew 25');

        // Clicking sheet text drops focus to <body>; Tab must not walk
        // the page behind the modal.
        await page.locator('.persp-verse-text').click();
        await page.keyboard.press('Tab');
        await expect(page.locator('[data-persp-close]')).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(page.locator('[data-persp-overlay]')).toBeHidden();
        await expect(page.locator('[data-verse-glow]')).toBeVisible();
        await expect(page.locator('.verse-tools-tray--open')).toBeVisible();
        await expect(page.locator('[data-verse-tool="perspectives"]')).toBeFocused();
    });

    test('opt-in markers appear on contested verses and open the sheet', async ({ page }) => {
        await openAt(page, 'Matthew', 25, 46);
        // Off by default: no markers.
        await expect(page.locator('.persp-marker')).toHaveCount(0);

        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: 'Settings' }).click();
        await page.locator('#perspectivesMarkersToggle').check();
        await page.locator('#closeSettingsModal').click();

        // Verses 31-46 are covered; markers sit beside verse numbers.
        const marker = page.locator('.persp-marker[data-persp-verse="46"]');
        await expect(marker).toBeVisible();
        await expect(page.locator('.persp-marker[data-persp-verse="30"]')).toHaveCount(0);
        await marker.scrollIntoViewIfNeeded();
        await marker.click();
        await expect(page.locator('[data-persp-title]')).toHaveText('Matthew 25:46');
        await expect(page.locator('.persp-body')).toContainText('The sheep and the goats');
    });

    test('desktop sheet is centered and views sit side by side', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await openAt(page, 'Matthew', 25, 46);
        await page.locator('[data-verse-tool="perspectives"]').click();
        const sheet = page.locator('[data-persp-sheet]');
        const box = await sheet.boundingBox();
        expect(box.width).toBeLessThanOrEqual(880);
        expect(box.x).toBeGreaterThan(100);
        await page
            .locator('[data-persp-expand="conditional-immortality/matthew-25-31-46"]')
            .click();
        const views = page.locator('.persp-card-body .persp-view');
        await expect(views).toHaveCount(2);
        const first = await views.nth(0).boundingBox();
        const second = await views.nth(1).boundingBox();
        // Side by side on desktop: same top, second to the right.
        expect(Math.abs(first.y - second.y)).toBeLessThan(4);
        expect(second.x).toBeGreaterThan(first.x + first.width - 4);
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
        );
        expect(overflow).toBeLessThanOrEqual(0);
    });

    test('phone views stack with no horizontal overflow', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        await openAt(page, 'Matthew', 25, 46);
        await page.locator('[data-verse-tool="perspectives"]').click();
        const box = await page.locator('[data-persp-sheet]').boundingBox();
        expect(Math.round(box.width)).toBe(360);
        await page
            .locator('[data-persp-expand="conditional-immortality/matthew-25-31-46"]')
            .click();
        const views = page.locator('.persp-card-body .persp-view');
        await expect(views).toHaveCount(2);
        const first = await views.nth(0).boundingBox();
        const second = await views.nth(1).boundingBox();
        expect(second.y).toBeGreaterThan(first.y + first.height - 4);
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
        );
        expect(overflow).toBeLessThanOrEqual(0);
    });

    test('closed verse tray is inert and cannot block taps', async ({ page }) => {
        await openAt(page, 'Genesis', 1, 1);
        // Close the tray again.
        await page.locator('.verse-tools-trigger').click();
        const state = await page.evaluate(() => {
            const tray = document.querySelector('.verse-tools-tray');
            return {
                inert: tray.inert,
                pointerEvents: getComputedStyle(tray).pointerEvents,
            };
        });
        expect(state.inert).toBe(true);
        expect(state.pointerEvents).toBe('none');
    });
});
