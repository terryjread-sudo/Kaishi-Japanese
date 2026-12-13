import { expect, test } from '@playwright/test';

test.setTimeout(60_000);

async function resetDailyPromptDismissal(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    const key = 'kq-profile-v1:guest:kq-meta';
    const meta = JSON.parse(localStorage.getItem(key) || '{}') as { romajiQuizPromptDate?: string };
    meta.romajiQuizPromptDate = '2000-01-01';
    localStorage.setItem(key, JSON.stringify(meta));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
}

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

test('daily Romaji challenge reuses its theme and word set and records ordinary practice', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await page.locator('[data-experimental-nav="games"]').click();
  await page.getByRole('button', { name: 'Start today’s themed Romaji Recall challenge' }).click();

  const challenge = page.locator('[data-quiz-mode="daily"]');
  await expect(challenge).toBeVisible();
  const theme = challenge.locator('[data-daily-theme]');
  await expect(theme).toContainText('DAILY CHALLENGE');
  const themeId = (await theme.getAttribute('data-daily-theme')) || '';
  expect(themeId).not.toBe('');
  const firstMeaning = await page.locator('#romajiQuizPrompt').textContent();
  const options = await page.locator('.romaji-quiz-option').allTextContents();
  const initialState = await page.evaluate(() => {
    const meta = JSON.parse(localStorage.getItem('kq-profile-v1:guest:kq-meta') || '{}') as {
      totalAnswers?: number;
      romajiQuizDailyChallenge?: { date?: string; themeId?: string; wordIds?: string[] };
    };
    return {
      totalAnswers: meta.totalAnswers || 0,
      challenge: meta.romajiQuizDailyChallenge,
      eligibleWords: (window as Window & {
        KaishiActivityPolicy?: {
          kotobaCheckpoint?: { romajiQuiz?: { words?: () => Array<{ id: string; topicId?: string }> } };
        };
      }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz?.words?.() || [],
    };
  });
  expect(initialState.challenge?.themeId).toBe(themeId);
  expect(initialState.challenge?.wordIds?.length).toBeGreaterThanOrEqual(3);
  expect(initialState.challenge?.wordIds?.every(id => initialState.eligibleWords.some(word => word.id === id))).toBe(true);

  const correctAnswer = await page.evaluate(meaning => {
    const policy = (window as Window & {
      KaishiActivityPolicy?: { kotobaCheckpoint?: { romajiQuiz?: { words?: () => Array<{ meaning: string; romaji: string }> } } };
    }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
    return policy?.words?.().find(word => word.meaning === meaning)?.romaji;
  }, firstMeaning);
  expect(correctAnswer).toBeTruthy();
  await page.locator('.romaji-quiz-option').filter({ hasText: correctAnswer! }).click();
  await expect(page.locator('.romaji-quiz-card-top')).toContainText('WORD 2');

  const answersAfterChallenge = await page.evaluate(() => {
    const meta = JSON.parse(localStorage.getItem('kq-profile-v1:guest:kq-meta') || '{}') as { totalAnswers?: number };
    return meta.totalAnswers || 0;
  });
  expect(answersAfterChallenge).toBe(initialState.totalAnswers + 1);
  await page.getByRole('button', { name: 'Quit & summary' }).click();
  await expect(page.locator('.romaji-quiz-heading')).toContainText('You can replay today’s theme');
  await page.getByRole('button', { name: 'Play again' }).click();

  await expect(page.locator('[data-quiz-mode="daily"]')).toBeVisible();
  await expect(page.locator('[data-daily-theme]')).toHaveAttribute('data-daily-theme', themeId);
  await expect(page.locator('#romajiQuizPrompt')).toHaveText(firstMeaning!);
  expect(await page.locator('.romaji-quiz-option').allTextContents()).toEqual(options);
});

test('Romaji Recall ends after three mistakes and summarizes saved practice', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await page.locator('[data-experimental-nav="games"]').click();
  await page.getByRole('button', { name: 'Start the Romaji Recall quiz' }).click();

  await expect(page.locator('.romaji-quiz-lives')).toHaveAttribute('aria-label', '3 lives left');
  for (let mistake = 1; mistake <= 3; mistake++) {
    const prompt = page.locator('#romajiQuizPrompt');
    await expect(prompt).toBeVisible();
    const correctAnswer = await page.evaluate((meaning) => {
      const policy = (window as Window & {
        KaishiActivityPolicy?: {
          kotobaCheckpoint?: {
            romajiQuiz?: { words?: () => Array<{ meaning: string; romaji: string }> };
          };
        };
      }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
      return policy?.words?.().find(word => word.meaning === meaning)?.romaji;
    }, await prompt.textContent());
    expect(correctAnswer).toBeTruthy();

    const options = page.locator('.romaji-quiz-option');
    const wrongIndex = await options.evaluateAll((buttons, answer) =>
      buttons.findIndex(button => button.textContent?.trim() !== answer), correctAnswer);
    await options.nth(wrongIndex).click();
    await expect(page.locator('[data-quiz-feedback]')).toContainText(`the answer is ${correctAnswer}`);
    await expect(page.locator('.romaji-quiz-lives strong')).toHaveText(String(3 - mistake));

    if (mistake < 3) await expect(page.locator('.romaji-quiz-card-top')).toContainText(`WORD ${mistake + 1}`, { timeout: 5000 });
  }

  const summary = page.locator('.romaji-quiz-summary');
  await expect(summary).toBeVisible({ timeout: 5000 });
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(0)).toHaveText('3');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(1)).toHaveText('0');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(2)).toHaveText('3');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(3)).toHaveText('0');
  await expect(summary).toContainText('Your attempts still count as practice.');

  const totalAnswers = await page.evaluate(() => {
    const key = 'kq-profile-v1:guest:kq-meta';
    const meta = JSON.parse(localStorage.getItem(key) || '{}') as { totalAnswers?: number };
    return meta.totalAnswers || 0;
  });
  expect(totalAnswers).toBeGreaterThanOrEqual(3);
});

test('quitting Romaji Recall shows a summary with remaining lives', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await page.locator('[data-experimental-nav="games"]').click();
  await page.getByRole('button', { name: 'Start the Romaji Recall quiz' }).click();
  await expect(page.locator('.romaji-quiz-lives')).toHaveAttribute('aria-label', '3 lives left');

  const meaning = await page.locator('#romajiQuizPrompt').textContent();
  const correctAnswer = await page.evaluate(prompt => {
    const policy = (window as Window & {
      KaishiActivityPolicy?: { kotobaCheckpoint?: { romajiQuiz?: { words?: () => Array<{ meaning: string; romaji: string }> } } };
    }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
    return policy?.words?.().find(word => word.meaning === prompt)?.romaji;
  }, meaning);
  expect(correctAnswer).toBeTruthy();
  await page.locator('.romaji-quiz-option').filter({ hasText: correctAnswer! }).click();
  await expect(page.locator('.romaji-quiz-card-top')).toContainText('WORD 2');
  await page.getByRole('button', { name: 'Quit & summary' }).click();

  const summary = page.locator('.romaji-quiz-summary');
  await expect(summary).toBeVisible();
  await expect(page.locator('.romaji-quiz-heading')).toContainText('You chose to finish this round');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(0)).toHaveText('1');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(1)).toHaveText('1');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(2)).toHaveText('0');
  await expect(summary.locator('.romaji-quiz-summary-stats strong').nth(3)).toHaveText('3');
});

test('daily Journey prompt stays dismissed for the date and returns on a later date', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await resetDailyPromptDismissal(page);
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();

  const prompt = page.locator('#romajiDailyChallengePrompt');
  await expect(prompt).toBeVisible({ timeout: 5000 });
  await expect(page.locator('#experimentalProfile + #romajiDailyChallengePrompt')).toBeVisible();
  await prompt.getByRole('button', { name: 'Dismiss today’s challenge' }).click();
  await expect(prompt).not.toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.locator('[data-experimental-nav="collection"]').click();
  await nav.locator('[data-experimental-nav="journey"]').click();
  await expect(prompt).not.toBeVisible();

  const savedDate = await page.evaluate(() => {
    const meta = JSON.parse(localStorage.getItem('kq-profile-v1:guest:kq-meta') || '{}') as { romajiQuizPromptDate?: string };
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return { saved: meta.romajiQuizPromptDate, today: todayKey };
  });
  expect(savedDate.saved).toBe(savedDate.today);

  await page.evaluate(() => {
    const key = 'kq-profile-v1:guest:kq-meta';
    const meta = JSON.parse(localStorage.getItem(key) || '{}') as { romajiQuizPromptDate?: string };
    meta.romajiQuizPromptDate = '2000-01-01';
    localStorage.setItem(key, JSON.stringify(meta));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#romajiDailyChallengePrompt')).toBeVisible({ timeout: 5000 });
});

test('daily Journey prompt opens today’s challenge directly', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await resetDailyPromptDismissal(page);
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();

  const prompt = page.locator('#romajiDailyChallengePrompt');
  await expect(prompt).toBeVisible({ timeout: 5000 });
  await prompt.getByRole('button', { name: /Today’s challenge/ }).click();

  const quiz = page.locator('.romaji-quiz-shell[data-quiz-mode="daily"]');
  await expect(quiz).toBeVisible();
  await expect(quiz.locator('.romaji-quiz-kicker')).toContainText('DAILY CHALLENGE');
  await expect(quiz.locator('h1')).toHaveText('Romaji Recall Challenge');
});

test('daily challenge card opens the challenge and lets learners preview before sharing', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await resetDailyPromptDismissal(page);
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await expect(page.locator('#romajiDailyChallengePrompt')).toBeVisible({ timeout: 5000 });
  await page.locator('[data-experimental-nav="games"]').click();
  await expect(page.locator('#romajiDailyChallengePrompt')).not.toBeVisible();
  await expect(page.locator('.game-hub-card--quiz')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start today’s themed Romaji Recall challenge' })).toBeVisible();

  await page.evaluate(() => {
    const browser = window as Window & {
      KaishiCloud?: {
        listChallengeFriends?: () => Promise<Array<{ id: string; displayName: string }>>;
        sendRomajiChallengeEmail?: (payload: { friendIds: string[]; date: string; themeId: string; correct: number; total: number }) => Promise<{ sent: number; skipped: number; failed: number }>;
      };
      __romajiChallengePayload?: { friendIds: string[]; date: string; themeId: string; correct: number; total: number };
    };
    if (!browser.KaishiCloud) throw new Error('The cloud bridge is unavailable.');
    browser.KaishiCloud.listChallengeFriends = async () => [
      { id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Aiko' },
      { id: '550e8400-e29b-41d4-a716-446655440001', displayName: 'Emi' },
      { id: '550e8400-e29b-41d4-a716-446655440002', displayName: 'Hana' },
      { id: '550e8400-e29b-41d4-a716-446655440003', displayName: 'Ken' },
      { id: '550e8400-e29b-41d4-a716-446655440004', displayName: 'Mika' },
      { id: '550e8400-e29b-41d4-a716-446655440005', displayName: 'Ren' },
    ];
    browser.KaishiCloud.sendRomajiChallengeEmail = async payload => {
      browser.__romajiChallengePayload = payload;
      return { sent: 1, skipped: 0, failed: 0 };
    };
  });

  await page.getByRole('button', { name: 'Start today’s themed Romaji Recall challenge' }).click();
  for (let mistake = 1; mistake <= 3; mistake++) {
    const prompt = page.locator('#romajiQuizPrompt');
    await expect(prompt).toBeVisible();
    const answer = await page.evaluate(meaning => {
      const policy = (window as Window & {
        KaishiActivityPolicy?: { kotobaCheckpoint?: { romajiQuiz?: { words?: () => Array<{ meaning: string; romaji: string }> } } };
      }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
      return policy?.words?.().find(word => word.meaning === meaning)?.romaji;
    }, await prompt.textContent());
    expect(answer).toBeTruthy();
    await page.locator('.romaji-quiz-option').filter({ hasNotText: answer! }).first().click();
    await expect(page.locator('[data-quiz-feedback]')).toContainText(`the answer is ${answer}`);
    if (mistake < 3) await expect(page.locator('.romaji-quiz-card-top')).toContainText(`WORD ${mistake + 1}`, { timeout: 5000 });
  }

  await expect(page.locator('.romaji-quiz-summary')).toBeVisible();
  await page.getByRole('button', { name: 'Challenge friends by email' }).click();
  const dialog = page.locator('[data-quiz-share-dialog]');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Aiko').check();
  await dialog.getByLabel('Emi').check();
  await dialog.getByLabel('Hana').check();
  await dialog.getByLabel('Ken').check();
  await dialog.getByLabel('Mika').check();
  await dialog.getByLabel('Ren').click();
  await expect(dialog.getByLabel('Ren')).not.toBeChecked();
  await expect(dialog.locator('[data-share-status]')).toHaveText('You can select up to 5 friends per share.');
  await dialog.getByLabel('Emi').uncheck();
  await dialog.getByLabel('Hana').uncheck();
  await dialog.getByLabel('Ken').uncheck();
  await dialog.getByLabel('Mika').uncheck();
  await dialog.getByRole('button', { name: 'Preview email' }).click();
  const preview = dialog.locator('[data-share-preview]');
  await expect(preview).toContainText('To: Aiko');
  await expect(preview).toContainText('Subject: I beat today’s');
  await expect(preview).toContainText('0 correct out of 3 questions');
  await expect(dialog.getByRole('button', { name: 'Send email' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Send email' }).click();
  await expect(dialog.locator('[data-share-status]')).toHaveText('1 email sent.');

  const payload = await page.evaluate(() => (window as Window & {
    __romajiChallengePayload?: { friendIds: string[]; date: string; themeId: string; correct: number; total: number };
  }).__romajiChallengePayload);
  expect(payload).toMatchObject({
    friendIds: ['550e8400-e29b-41d4-a716-446655440000'],
    correct: 0,
    total: 3,
  });
  expect(payload?.themeId).toBeTruthy();
  expect(payload?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('Romaji Recall adds the next lesson after every word in the current expansion is practised twice', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Explore Journey', exact: true }).click();
  await page.locator('[data-experimental-nav="games"]').click();

  const expansion = await page.evaluate(() => {
    const policy = (window as Window & {
      KaishiActivityPolicy?: {
        kotobaCheckpoint?: {
          romajiQuiz?: {
            words?: () => Array<{ id: string; newlyUnlocked?: boolean }>;
            recordAnswer?: (wordId: string, correct: boolean) => void;
          };
        };
      };
    }).KaishiActivityPolicy?.kotobaCheckpoint?.romajiQuiz;
    if (!policy?.words || !policy.recordAnswer) throw new Error('Quiz progress bridge is unavailable.');
    const before = policy.words();
    const expansionIds = before.filter(word => word.newlyUnlocked).map(word => word.id);
    if (!expansionIds.length) throw new Error('The next lesson did not appear in the initial deck.');
    expansionIds.forEach(id => {
      policy.recordAnswer!(id, true);
      policy.recordAnswer!(id, true);
    });
    const after = policy.words();
    return { beforeIds: before.map(word => word.id), afterIds: after.map(word => word.id), afterNewIds: after.filter(word => word.newlyUnlocked).map(word => word.id) };
  });

  expect(expansion.afterIds.length).toBeGreaterThan(expansion.beforeIds.length);
  expect(expansion.afterNewIds.some(id => !expansion.beforeIds.includes(id))).toBe(true);
});
