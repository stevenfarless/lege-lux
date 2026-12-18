// tests/study.spec.js
// Study sheet (Root to Fruit notes) end-to-end coverage. Study data is
// generated at deploy time and gitignored, so these tests mock the
// per-chapter and glossary JSON the sheet fetches.

import { test, expect } from '@playwright/test';

const CHAPTER = {
    book: 'Genesis',
    book_slug: 'genesis',
    chapter: 1,
    verses: [
        {
            verse: 1,
            be_project_essence: 'God created everything.',
            historical_context: 'Ancient context.',
            meaning: 'God is the source.',
            life_lesson: 'Rest in that.',
            original_language_notes: 'Bereshit.',
            see_also: 'John 1:1',
        },
        {
            verse: 2,
            be_project_essence: 'The earth was formless.',
            meaning: 'Order from chaos.',
            life_lesson: 'Trust the process.',
        },
    ],
    devotional: {
        devotional_title: 'Beginnings',
        devotional_body: 'First paragraph.',
        reflection_questions: ['- What stands out?', '- What changes?'],
        life_application: 'Do this:\n1. Read it.\n2. Pray it.',
    },
};

const GLOSSARY = [
    { term: 'Abba', meaning: 'Father.', scripture_references: 'Mark 14:36' },
    { term: 'Atonement', meaning: 'Reconciliation.' },
];

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        try {
            localStorage.setItem('syncPromptDismissedV1', '1');
            localStorage.removeItem('studyFields');
        } catch (_) {}
    });
    await page.route('**/study/root-to-fruit/**', async (route) => {
        const url = route.request().url();
        const body = url.endsWith('glossary.json') ? GLOSSARY : CHAPTER;
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    });
});

async function openStudy(page) {
    await page.goto('/');
    await page.waitForSelector('body[data-app-ready]');
    await page.waitForFunction(
        () => document.querySelectorAll('#passageText .verse').length > 0
    );
    await page.evaluate(() => window._bibleApp.scrollToVerse(1));
    await page.locator('.verse-tools-trigger').click();
    await page.locator('[data-verse-tool="study"]').click();
    await expect(page.locator('[data-study-overlay]')).toBeVisible();
    await expect(page.locator('[data-study-body]')).toContainText('Essence');
}

test('study opens fullscreen with notes for the selected verse', async ({ page }) => {
    await openStudy(page);
    await expect(page.locator('[data-study-title]')).toHaveText('Genesis 1:1');
    await expect(page.locator('[data-study-body]')).toContainText('God created everything.');
    const sheet = await page.locator('[data-study-sheet]').boundingBox();
    const viewport = page.viewportSize();
    expect(Math.round(sheet.height)).toBe(viewport.height);
});

test('field chips keep working after a tab switch and hide off the verse tab', async ({
    page,
}) => {
    await openStudy(page);
    const chip = page.locator('[data-study-field="historical_context"]');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-study-body]')).toContainText('Ancient context.');

    await page.locator('.study-tab[data-study-tab="chapter"]').click();
    await expect(page.locator('[data-study-chips]')).toBeHidden();
    await expect(page.locator('[data-study-body] li')).toHaveCount(4);
    await expect(page.locator('[data-study-body]')).not.toContainText('- What stands out?');

    await page.locator('.study-tab[data-study-tab="glossary"]').click();
    await expect(page.locator('[data-study-chips]')).toBeHidden();
    await page.locator('[data-study-glossary-input]').fill('abba');
    await expect(page.locator('.study-glossary-entry')).toHaveCount(1);

    await page.locator('.study-tab[data-study-tab="verse"]').click();
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-study-body]')).not.toContainText('Ancient context.');
});

test('arrow keys on tabs switch tabs instead of navigating chapters', async ({ page }) => {
    await openStudy(page);
    await page.locator('.study-tab[data-study-tab="verse"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-study-title]')).toHaveText('Genesis 1');
    await expect(page.locator('#passageTitle')).toContainText('Genesis 1');
    await expect(page.locator('[data-study-overlay]')).toBeVisible();
});

test('prev/next verse moves inside the sheet and Escape keeps the selection', async ({
    page,
}) => {
    await openStudy(page);
    await expect(page.locator('[data-study-prev]')).toBeDisabled();
    await page.locator('[data-study-next]').click();
    await expect(page.locator('[data-study-title]')).toHaveText('Genesis 1:2');
    await expect(page.locator('[data-study-body]')).toContainText('The earth was formless.');
    await expect(page.locator('[data-study-next]')).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(page.locator('[data-study-overlay]')).toBeHidden();
    expect(await page.evaluate(() => window._bibleApp.state.selectedVerse)).toBe(2);
    await expect(page.locator('[data-verse-tool="study"]')).toBeFocused();
});

test('a closed verse tray does not block taps or take focus', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('body[data-app-ready]');
    await page.waitForFunction(
        () => document.querySelectorAll('#passageText .verse').length > 0
    );
    await page.evaluate(() => window._bibleApp.scrollToVerse(1));
    const tray = page.locator('.verse-tools-tray');
    expect(await tray.evaluate((el) => el.inert)).toBe(true);
    expect(
        await tray.evaluate((el) => getComputedStyle(el).pointerEvents)
    ).toBe('none');
});
