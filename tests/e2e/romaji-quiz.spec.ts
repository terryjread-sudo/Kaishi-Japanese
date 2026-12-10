import { expect, test } from '@playwright/test';

test.setTimeout(60_000);

test('Romaji Recall grades answers, reveals misses, and advances through swipe cards', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await page.locator('[data-experimental-nav="games"]').click();
  await expect(page.locator('#gameHub')).toHaveAttribute('aria-hidden', 'false');
  await page.getByRole('button', { name: 'Start the Romaji Recall quiz' }).click();

  const prompt = page.locator('#romajiQuizPrompt');
  await expect(prompt).toBeVisible();
  const firstMeaning = await prompt.textContent();
  const firstAnswer = await page.evaluate((meaning) => {
    const policy = (window as Window & {
      KaishiActivityPolicy?: {
        kotobaCheckpoint?: {
          romajiQuiz?: { words?: () => Array<{ meaning: string; romaji: string }> };
        };
      };
    }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
    return policy?.words?.().find(word => word.meaning === meaning)?.romaji;
  }, firstMeaning);
  expect(firstAnswer).toBeTruthy();

  const firstOptions = page.locator('.romaji-quiz-option');
  const incorrect = firstOptions.filter({ hasNotText: firstAnswer! }).first();
  await incorrect.click();
  await expect(page.locator('[data-quiz-feedback]')).toContainText(`the answer is ${firstAnswer}`);
  await expect(incorrect).toHaveClass(/is-wrong/);
  await expect(firstOptions.filter({ hasText: firstAnswer! })).toHaveClass(/is-correct/);
  await expect(page.locator('.romaji-quiz-card-top')).toContainText('WORD 2', { timeout: 5000 });

  const secondMeaning = await prompt.textContent();
  const secondAnswer = await page.evaluate((meaning) => {
    const policy = (window as Window & {
      KaishiActivityPolicy?: {
        kotobaCheckpoint?: {
          romajiQuiz?: { words?: () => Array<{ meaning: string; romaji: string }> };
        };
      };
    }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
    return policy?.words?.().find(word => word.meaning === meaning)?.romaji;
  }, secondMeaning);
  expect(secondAnswer).toBeTruthy();
  await page.locator('.romaji-quiz-option').filter({ hasText: secondAnswer! }).click();
  await expect(page.locator('[data-quiz-feedback]')).toContainText('Correct!');
  await expect(page.locator('.romaji-quiz-stats')).toContainText('1');

  const progress = await page.evaluate(() => {
    const key = 'kq-profile-v1:guest:kq-meta';
    const meta = JSON.parse(localStorage.getItem(key) || '{}') as { totalAnswers?: number; totalCorrect?: number };
    return { totalAnswers: meta.totalAnswers || 0, totalCorrect: meta.totalCorrect || 0 };
  });
  expect(progress.totalAnswers).toBeGreaterThanOrEqual(2);
  expect(progress.totalCorrect).toBeGreaterThanOrEqual(1);
});
