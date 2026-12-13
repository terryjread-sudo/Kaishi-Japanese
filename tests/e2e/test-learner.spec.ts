import { expect, test, type Page } from '@playwright/test';
test.setTimeout(60_000);

async function continuePastCommunicativeOpener(page: Page) {
  const choice = page.locator('[data-outcome-listen]').first();
  if (await choice.isVisible()) {
    await choice.click();
    await page.locator('#outcomeListenNext').click();
  }
}

test('migrates legacy progress into an isolated guest profile', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('kq-progress', JSON.stringify({ legacy: { stage: 1 } }));
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => ({
    legacy: window.localStorage.getItem('kq-progress'),
    guest: window.localStorage.getItem('kq-profile-v1:guest:kq-progress'),
  }))).toEqual({ legacy: null, guest: JSON.stringify({ legacy: { stage: 1 } }) });
});

test('reads separate browser profiles without exposing another account’s progress', async ({ page }) => {
  type CloudAdapter = { profileSnapshot: (id: string) => { progress: Record<string, unknown> } };
  await page.goto('/');
  const profiles = await page.evaluate(() => {
    const api = (window as typeof window & { KaishiQuestCloudAdapter: CloudAdapter }).KaishiQuestCloudAdapter;
    window.localStorage.setItem('kq-profile-v1:learner-a:kq-progress', JSON.stringify({ a: { stage: 1 } }));
    window.localStorage.setItem('kq-profile-v1:learner-b:kq-progress', JSON.stringify({ b: { stage: 1 } }));
    return { a: api.profileSnapshot('learner-a').progress, b: api.profileSnapshot('learner-b').progress };
  });
  expect(profiles).toEqual({ a: { a: { stage: 1 } }, b: { b: { stage: 1 } } });
});

test('lesson checkpoints save without presenting a modal', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('#missionCheckpointDialog')).toHaveCount(0);
});

test('first lesson preview does not offer an unavailable conversation', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const app = window as typeof window & { startJourneyChapter?: (index: number) => void };
    app.startJourneyChapter?.(0);
  });

  await expect(page.locator('#journeySessionPreviewDialog')).toBeVisible();
  await expect(page.locator('[data-lesson-immersive="conversation"]')).toHaveCount(0);
  await expect(page.locator('[data-lesson-immersive="manga"]')).toHaveCount(0);
});

test('focused lesson practice shows the learner-facing mastery path', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore Journey' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as typeof window & { KaishiBonsaiBridge?: { startFirst: () => void } }).KaishiBonsaiBridge))).toBe(true);
  await page.evaluate(() => (window as typeof window & { KaishiBonsaiBridge: { startFirst: () => void } }).KaishiBonsaiBridge.startFirst());
  await continuePastCommunicativeOpener(page);

  for (let index = 0; index < 3; index++) {
    await page.locator('#firstEncounterContinue').click();
    await page.locator('#continueBtn').click();
    await page.locator('#pronunciationSkip').click();
  }
  await continuePastCommunicativeOpener(page);
  for (let index = 0; index < 3; index++) {
    await page.locator('#revealBtn').click();
    await page.getByRole('button', { name: 'Easy' }).click();
  }

  await expect.poll(() => page.evaluate(() => {
    const api = (window as typeof window & { KaishiLessonMastery?: { snapshot: (chapter: number) => { complete: boolean } } }).KaishiLessonMastery;
    return api?.snapshot(0).complete;
  })).toBe(true);
  await expect(page.locator('#engagementCelebration[open]')).toHaveCount(0);
  await page.evaluate(() => (window as typeof window & { KaishiLessonMastery: { startPractice: (chapter: number) => boolean } }).KaishiLessonMastery.startPractice(0));

  await expect(page.locator('#journeySessionPreviewTitle')).toContainText('Focused practice');
  await page.locator('#journeySessionPreviewStart').click();
  await expect(page.locator('#sessionCounter .session-progress-chunk')).toHaveCount(6);
  await expect(page.locator('#sessionCounter .session-progress-chunk.current')).toHaveCount(1);
  await expect(page.locator('.lesson-shell-heading')).toContainText('Long-term strength');
  await expect(page.locator('.lesson-shell-heading')).toContainText('%');
  await page.getByRole('button', { name: 'How Sensei’s Path works' }).click();
  await expect(page.locator('#senseiPathHelpDialog')).toBeVisible();
  await expect(page.locator('#senseiPathHelpText')).toContainText('Completing a lesson opens the next one');
  await page.getByRole('button', { name: 'Got it' }).dispatchEvent('click');
  await expect(page.locator('#senseiPathHelpDialog')).not.toBeVisible();
});

test('test learner can launch an immersive activity after app initialization', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(message.text());
  });
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });

  await page.goto('/');

  const banner = page.locator('#adminTestBanner');
  const launch = page.locator('#adminTestActivityGo');
  await expect(page.locator('#restorePointsBtn')).toBeHidden();
  await expect(banner).toBeVisible();
  await expect(launch).toBeEnabled({ timeout: 30_000 });
  await expect(launch).toHaveText('Launch');

  await page.locator('#adminTestActivity').selectOption('sentenceLab');
  await launch.click();

  expect(runtimeErrors).toEqual([]);
  await expect(page.locator('#sentenceLab')).toHaveClass(/active/);
  await expect(page.locator('#sentenceLabHome')).toContainText('Sentence Lab');

  await page.locator('#adminTestActivity').selectOption('colosseum');
  await launch.click();
  await expect(page.locator('#listenBattle')).toHaveClass(/active/);
  await expect(page.locator('#appHeader')).toBeHidden();
  await page.locator('#kbCmdAttack').click();
  await expect(page.locator('#kbListen')).toBeVisible();
  await expect(page.locator('#kbListen')).toHaveAttribute('data-played', '1');
  await page.locator('#kbListen').click();

  await page.locator('#adminTestActivity').selectOption('kotobaEcho');
  await launch.click();
  await expect(page.locator('#kotobaEcho')).toHaveClass(/active/);
  await expect(page.locator('#kotobaEchoCard')).toContainText('Your line');
  await page.locator('#kotobaEchoSpeak').click();
  await expect(page.locator('#pronunciationCoachDialog')).toHaveCount(0);
  await expect(page.locator('#kotobaEchoStop')).toBeVisible();
});

test('an eligible lesson renders an Aiko and Kai story scene', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore Journey' }).click();

  await page.evaluate(async () => {
    const [catalog, words] = await Promise.all([
      fetch('data/lesson-story-scenes.json').then((response) => response.json()),
      fetch('data/vocabulary.json').then((response) => response.json()),
    ]);
    const policy = (window as typeof window & {
      KaishiActivityPolicy?: {
        selectLessonStoryScene: (catalog: unknown, lesson: number, words: Array<{ id: string; picture?: string }>) => unknown;
        lessonForIndex: (words: Array<{ id: string; picture?: string }>, index: number) => Array<{ id: string; picture?: string }>;
      };
    }).KaishiActivityPolicy;
    if (!policy) throw new Error('Expected Journey curriculum policy.');
    const lessonWords = policy.lessonForIndex(words, 1);
    const scene = policy.selectLessonStoryScene(catalog, 2, lessonWords);
    const target = lessonWords.find((word: { id: string }) => word.id === '1708637439854');
    if (!scene || !target) throw new Error('Expected the Lesson 2 story scene.');

    (0, eval)(`session=[{v:${JSON.stringify(target)},skill:'storySentence',storyScene:${JSON.stringify(scene)}}];index=0;current=null;show('study');renderCurrent();`);
  });

  await expect(page.locator('.lesson-story-scene')).toBeVisible();
  await expect(page.locator('.lesson-story-scene')).toContainText('Aiko');
  await expect(page.locator('.lesson-story-scene')).toContainText('Kai');
  await expect(page.getByRole('button', { name: '▶ Hear Kai’s line', exact: true })).toBeVisible();
  await expect(page.locator('.lesson-story-reveal')).toBeHidden();
  await page.getByRole('button', { name: 'Aiko', exact: true }).click();
  await expect(page.locator('.lesson-story-reveal')).toBeVisible();
  await expect(page.locator('.lesson-story-reveal')).toContainText('I am Kai.');
  await expect(page.locator('.lesson-answer-feedback')).toContainText('Let’s compare');
  await expect(page.getByRole('button', { name: '🔊 Hear the answer', exact: true })).toBeVisible();
});

test('the Journey uses the spoken-first foundation and tracks a connector card', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore Journey' }).click();

  await page.evaluate(async () => {
    const words = await fetch('data/vocabulary.json').then((response) => response.json());
    const policy = (window as typeof window & {
      KaishiActivityPolicy?: {
        lessonForIndex: (words: Array<{ id: string; word: string }>, index: number) => Array<{ id: string; word: string }>;
        connectorForLesson: (lesson: number) => { id: string; explanation: string } | null;
      };
    }).KaishiActivityPolicy;
    const first = policy?.lessonForIndex(words, 0) ?? [];
    if (first.map((word) => word.word).join(',') !== 'はい,いいえ,大丈夫') throw new Error('Expected spoken-first lesson one.');
    const target = policy?.lessonForIndex(words, 1)[0];
    const connector = policy?.connectorForLesson(2);
    if (!target || !connector) throw new Error('Expected lesson two connector.');
    (0, eval)(`session=[{v:${JSON.stringify(target)},skill:'connector',connectorStep:${JSON.stringify(connector)}}];index=0;current=null;show('study');renderCurrent();`);
  });

  await expect(page.locator('.connector-card')).toContainText('Topic marker');
  await page.locator('[data-connector-answer]').filter({ hasText: 'Marks what the sentence is about' }).click();
  await expect.poll(() => page.evaluate(() => (0, eval)('meta.connectorProgress["topic-wa"].attempts'))).toBe(1);
});

test('a scheduled connector does not displace its Aiko and Kai story card', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore Journey' }).click();
  await expect.poll(() => page.evaluate(() => (0, eval)('Boolean(storySceneCatalog?.scenes?.length)'))).toBe(true);

  const skills = await page.evaluate(() => (0, eval)('clearMissionResume(); makeSession(1); session.map(item => item.skill)')) as string[];
  expect(skills).toContain('storySentence');
  expect(skills).toContain('connector');
});

test('test learner lesson jump renders the same early Journey flow', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await page.locator('#adminTestLessonInput').fill('1');
  await page.locator('#adminTestLessonGo').click();

  await expect(page.locator('#journey')).toHaveClass(/active/);
  await expect(page.locator('#journeyHistoryTrack .experimental-journey-timeline')).toBeVisible();
  await expect(page.locator('#journeyHistoryTrack')).not.toContainText('Your lessons will appear here as you progress.');
  await expect.poll(() => page.locator('#journeyHistoryTrack .experimental-timeline-item').count()).toBeGreaterThanOrEqual(8);
  await expect(page.getByText('Next immersive event:', { exact: false })).toHaveCount(0);
});

test('new words offer optional compact pronunciation practice', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => Boolean((window as typeof window & { KaishiBonsaiBridge?: { startFirst: () => void } }).KaishiBonsaiBridge))).toBe(true);
  await page.evaluate(() => (window as typeof window & { KaishiBonsaiBridge: { startFirst: () => void } }).KaishiBonsaiBridge.startFirst());
  await continuePastCommunicativeOpener(page);

  await page.locator('#firstEncounterContinue').click();
  await page.locator('#continueBtn').click();
  await expect(page.locator('.word-pronunciation-card')).toBeVisible();
  await expect(page.locator('#pronunciationSkip')).toBeVisible();
  await expect(page.locator('#pronunciationCheck')).toBeEnabled();
  await page.locator('#pronunciationCheck').click();
  await expect(page.locator('#pronunciationCoachDialog')).toBeVisible();
  await expect(page.locator('#pronunciationCoachDialog')).toContainText('Word pronunciation');
  await expect(page.locator('#pronunciationCoachDialog .pronunciation-mode')).toBeHidden();
  await page.locator('#pronunciationCoachDialog .pronunciation-close').click();
  await page.locator('#pronunciationSkip').click();
  await expect(page.locator('#sessionCounter')).toHaveAttribute('aria-label', /card 5 of/);
});

test('compact pronunciation results let a learner continue their lesson', async ({ page }) => {
  await page.addInitScript(() => {
    class RecognitionStub {
      lang = '';
      interimResults = false;
      continuous = false;
      onresult?: (event: unknown) => void;
      onend?: () => void;

      start() {
        setTimeout(() => {
          this.onresult?.({ results: [Object.assign([{ transcript: 'こんにちは' }], { isFinal: true })] });
        }, 0);
      }

      stop() {
        this.onend?.();
      }

      abort() {
        this.onend?.();
      }
    }

    const appWindow = window as typeof window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    appWindow.SpeechRecognition = RecognitionStub;
    appWindow.webkitSpeechRecognition = RecognitionStub;
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => Boolean((window as typeof window & { KaishiBonsaiBridge?: { startFirst: () => void } }).KaishiBonsaiBridge))).toBe(true);
  await page.evaluate(() => (window as typeof window & { KaishiBonsaiBridge: { startFirst: () => void } }).KaishiBonsaiBridge.startFirst());
  await continuePastCommunicativeOpener(page);
  await page.locator('#firstEncounterContinue').click();
  await page.locator('#continueBtn').click();

  const counter = page.locator('#sessionCounter');
  const before = await counter.getAttribute('aria-label');
  await page.locator('#pronunciationCheck').click();
  await page.locator('#pronunciationCoachDialog .pronunciation-record').click();

  await expect(page.locator('#pronunciationCoachDialog .pronunciation-record')).toHaveText('🎙️ Check again');
  await expect(page.locator('#pronunciationCoachDialog .pronunciation-continue')).toBeVisible();
  await expect(page.locator('#pronunciationCoachDialog .pronunciation-actions')).toHaveClass(/compact-results/);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(page.locator('#pronunciationCoachDialog')).not.toHaveAttribute('open', '');
  await expect(page.locator('.word-pronunciation-card')).toBeVisible();
  await expect(counter).toHaveAttribute('aria-label', before || '');
});

test('a learner can save a word without losing their active lesson card', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => Boolean((window as typeof window & { KaishiBonsaiBridge?: { startFirst: () => void } }).KaishiBonsaiBridge))).toBe(true);
  await page.evaluate(() => (window as typeof window & { KaishiBonsaiBridge: { startFirst: () => void } }).KaishiBonsaiBridge.startFirst());
  await continuePastCommunicativeOpener(page);

  const counter = page.locator('#sessionCounter');
  const before = await counter.innerText();
  await expect(page.locator('[data-notebook-save-word]')).toBeVisible();
  await page.locator('[data-notebook-save-word]').click();
  await expect(page.locator('[data-notebook-save-word]')).toHaveText('★');
  await expect(page.locator('[data-notebook-save-word]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#studyNotebook').click();
  await expect(page.locator('#learningNotebookDialog')).toBeVisible();
  await expect(page.locator('#learningNotebookDialog')).toContainText('Saved words');
  await expect(page.locator('#learningNotebookDialog .notebook-ink')).toBeVisible();
  await expect(page.locator('#learningNotebookDialog .notebook-entry-actions')).toBeVisible();
  await expect(page.locator('#notebookResetAll')).toBeHidden();
  await page.getByLabel('Notebook options').click();
  await expect(page.locator('#notebookClearTab')).toBeVisible();
  await expect(page.locator('#notebookResetAll')).toBeVisible();
  await page.locator('#learningNotebookClose').click();
  await expect(counter).toHaveText(before);
});

test('the first notebook star explains how to save a word once', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => Boolean((window as typeof window & { KaishiBonsaiBridge?: { startFirst: () => void } }).KaishiBonsaiBridge))).toBe(true);
  await page.evaluate(() => (window as typeof window & { KaishiBonsaiBridge: { startFirst: () => void } }).KaishiBonsaiBridge.startFirst());
  await continuePastCommunicativeOpener(page);

  await expect(page.locator('.notebook-star-hint')).toContainText('Tap the star to save this word to your Notebook.');
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.locator('.notebook-star-hint')).toHaveCount(0);
  await page.locator('#firstEncounterContinue').click();
  await expect(page.locator('.notebook-star-hint')).toHaveCount(0);
});

test('image diagnostics includes imported Katakana Core mnemonic scenes', async ({ page }) => {
  await page.goto('/image-diagnostics.html');

  await expect(page.locator('#summary')).toContainText('100 Katakana Core');
  await expect(page.locator('#grid')).toContainText('Katakana Core');
});

test('Collection provides the shared notebook shortcut', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Explore Journey' }).click();

  const collection = page.locator('[data-experimental-nav="collection"]');
  await expect(collection).toBeVisible();
  await collection.click();
  const notebook = page.locator('[data-collection-notebook]');
  await expect(notebook).toBeVisible();
  await notebook.click();
  await expect(page.locator('#learningNotebookDialog')).toBeVisible();
  await expect(page.locator('#learningNotebookDialog')).toContainText('Saved words');
});

test('Sentence Lab saves remain available in the shared notebook', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const app = window as typeof window & {
      KaishiNotebook: { open: (tab: string) => void };
      KaishiSentenceLab: { saveSentence: (source: Record<string, unknown>) => void };
    };
    app.KaishiSentenceLab.saveSentence({
      id: 'notebook-test-sentence',
      sentence: 'お茶をください。',
      reading: 'おちゃをください。',
      meaning: 'Tea, please.'
    });
    app.KaishiNotebook.open('sentences');
  });

  await expect(page.locator('#learningNotebookDialog')).toBeVisible();
  await expect(page.locator('#learningNotebookDialog')).toContainText('Saved sentences');
  await expect(page.locator('#learningNotebookDialog .notebook-ink')).toContainText('お茶をください。');
});

test('Journey previews immersive missions through its ten-lesson horizon', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await page.locator('#adminTestLessonInput').fill('20');
  await page.locator('#adminTestLessonGo').click();

  await expect(page.locator('#journeyHistoryTrack')).toBeVisible();
  const journeyBackground = await page.locator('#journeyHistoryTrack').evaluate(element => getComputedStyle(element).backgroundImage);
  expect(journeyBackground).toContain('kaishi-journey-hero');
  await expect(page.locator('#journeyHistoryTrack .experimental-journey-hero-art')).toHaveCount(1);
  await expect(page.locator('#journeyHistoryTrack .experimental-timeline-item').first()).toBeVisible();
});

test('Journey shows ten upcoming lessons and explains that the path continues', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await page.locator('#adminTestLessonInput').fill('1');
  await page.locator('#adminTestLessonGo').click();

  await expect.poll(() => page.locator('#journeyHistoryTrack .experimental-timeline-item').count()).toBeGreaterThanOrEqual(8);
  await expect(page.getByText('Scroll through the timeline, then select a lesson to expand it.', { exact: true })).toBeVisible();
});

test('Journey hero controls and bottom navigation remain available', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('kq-admin-test-mode', '1');
  });
  await page.goto('/');
  await page.locator('#adminTestLessonInput').fill('1');
  await page.locator('#adminTestLessonGo').click();

  await expect(page.locator('[data-experimental-profile-trigger]')).toBeVisible();
  await expect(page.locator('[data-experimental-japan-ready]')).toHaveCount(0);
  await expect(page.locator('[data-experimental-nav="japan-ready"]')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.locator('.experimental-journey-utilities')).toHaveCount(0);
});
