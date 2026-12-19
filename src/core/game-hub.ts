import './game-hub.css';
import { createRomajiQuizQuestion, eligibleRomajiQuizWords, motivationForElapsedTime, resolveDailyRomajiQuizChallenge, seededRomajiQuizRandom, ROMAJI_QUIZ_STARTING_LIVES, type RomajiQuizDailyChallengeRecord, type RomajiQuizQuestion, type RomajiQuizWord } from '../domains/romaji-quiz/run';
import { getRuntimeConfig } from '../platform/runtime-config';

interface RomajiQuizPort {
  words?: () => RomajiQuizWord[];
  recordAnswer?: (wordId: string, correct: boolean) => void;
  getDailyChallenge?: () => unknown;
  saveDailyChallenge?: (record: RomajiQuizDailyChallengeRecord) => void;
  listFriends?: () => Promise<RomajiQuizFriend[]>;
  sendChallengeEmail?: (payload: RomajiChallengeEmailPayload) => Promise<RomajiChallengeEmailResult>;
}
interface RomajiQuizFriend { id: string; displayName: string }
interface RomajiChallengeEmailPayload { friendIds: string[]; date: string; themeId: string; correct: number; total: number }
interface RomajiChallengeEmailResult { sent: number; skipped: number; failed: number; rateLimited?: boolean }
type HubHost = { show?: (id: string) => void; romajiQuiz?: RomajiQuizPort };
const host = (): HubHost => ((window as Window & { KaishiActivityPolicy?: { kotobaCheckpoint?: HubHost } }).KaishiActivityPolicy?.kotobaCheckpoint ?? {});
const root = () => document.querySelector<HTMLElement>('#gameHubRoot');
let quizWords: RomajiQuizWord[] = [];
let dailyChallenge: ReturnType<typeof resolveDailyRomajiQuizChallenge> = null;
let question: RomajiQuizQuestion | null = null;
let quizRandom: () => number = Math.random;
let seenPromptIds = new Set<string>();
let quizAnswers = 0;
let quizCorrect = 0;
let quizMistakes = 0;
let quizLives = ROMAJI_QUIZ_STARTING_LIVES;
let quizStreak = 0;
let quizBestStreak = 0;
let quizStartedAt = 0;
let highestMotivationLevel = 0;
let labeledNewWordIds = new Set<string>();
let newWordsSeen = new Set<string>();
let answerTimer = 0;
let transitionTimer = 0;
let motivationTimer = 0;
let motivationDismissTimer = 0;
let quizActive = false;

function showQuizInfo(): void {
  let dialog = document.querySelector<HTMLDialogElement>('#romajiQuizInfoDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'romajiQuizInfoDialog';
    dialog.className = 'romaji-quiz-info-dialog';
    dialog.innerHTML = '<section><div class="romaji-quiz-info-heading"><div><span class="romaji-quiz-kicker">HOW TO PLAY</span><h2>Romaji Recall</h2></div><button type="button" data-quiz-info-close aria-label="Close Romaji Recall help">×</button></div><p>Read the English meaning, then choose the matching Japanese reading in Romaji.</p><ul><li>Correct answers strengthen the word in your normal Journey progress.</li><li>Keep answering correctly to unlock words from later lessons.</li><li>Daily Challenge rounds use one theme and can be replayed during the day.</li></ul><p class="romaji-quiz-info-note">New words are marked clearly, and each question shows its source lesson.</p></section>';
    document.body.append(dialog);
    dialog.querySelector('[data-quiz-info-close]')?.addEventListener('click', () => dialog?.close());
  }
  dialog.showModal();
}

function clearQuizTimers(): void {
  window.clearTimeout(answerTimer);
  window.clearTimeout(transitionTimer);
  window.clearInterval(motivationTimer);
  window.clearTimeout(motivationDismissTimer);
  document.querySelector('.romaji-quiz-motivation')?.remove();
  answerTimer = 0;
  transitionTimer = 0;
  motivationTimer = 0;
  motivationDismissTimer = 0;
}

function openCheckpoint() {
  if (!getRuntimeConfig().features.signalDesk) return;
  host().show?.('senseiDesk');
  document.body.classList.add('experimental-immersive-active');
  window.dispatchEvent(new Event('kaishi-sensei-desk-host-ready'));
}

function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startRomajiQuiz(mode: 'regular' | 'daily' = 'regular'): void {
  clearQuizTimers();
  dailyChallenge = null;
  quizRandom = Math.random;
  if (!getRuntimeConfig().features.romajiRecall) { render(); return; }
  host().show?.('gameHub');
  const port = host().romajiQuiz;
  if (!port?.words || !port.recordAnswer) {
    showQuizError('The vocabulary quiz is unavailable right now. Please return to Games and try again.');
    return;
  }
  try {
    quizWords = eligibleRomajiQuizWords(port.words(), [], []);
  } catch {
    showQuizError('Your vocabulary could not be loaded. Please return to Games and try again.');
    return;
  }
  if (mode === 'daily') {
    if (!port.getDailyChallenge || !port.saveDailyChallenge) {
      showQuizError('The daily challenge is unavailable right now. Please return to Games and try again.');
      return;
    }
    try {
      dailyChallenge = resolveDailyRomajiQuizChallenge(quizWords, localDateKey(), port.getDailyChallenge());
      if (!dailyChallenge) {
        showQuizError('Today’s themed challenge needs a few more eligible words. Keep practicing in Romaji Recall and check back soon.');
        return;
      }
      if (!dailyChallenge.reused) port.saveDailyChallenge(dailyChallenge.record);
    } catch (error) {
      showQuizError(error instanceof Error
        ? `Today’s challenge could not be prepared: ${error.message}`
        : 'Today’s challenge could not be prepared. Please return to Games and try again.');
      return;
    }
    quizRandom = seededRomajiQuizRandom(`${dailyChallenge.record.date}:${dailyChallenge.theme.id}`);
  } else if (!createRomajiQuizQuestion(quizWords)) {
    showQuizError('There are not enough distinct Romaji words for a quiz yet. Learn a few more words and come back.');
    return;
  }
  quizActive = true;
  quizAnswers = 0;
  quizCorrect = 0;
  quizMistakes = 0;
  quizLives = ROMAJI_QUIZ_STARTING_LIVES;
  quizStreak = 0;
  quizBestStreak = 0;
  quizStartedAt = Date.now();
  highestMotivationLevel = 0;
  labeledNewWordIds = new Set();
  newWordsSeen = new Set();
  seenPromptIds = new Set();
  motivationTimer = window.setInterval(checkMotivationMilestone, 1000);
  nextQuestion();
}

function showQuizError(message: string): void {
  clearQuizTimers();
  quizActive = false;
  dailyChallenge = null;
  quizRandom = Math.random;
  const target = root();
  if (!target) return;
  target.innerHTML = `<main class="romaji-quiz-shell"><button type="button" class="romaji-quiz-back" data-quiz-back>← Games</button><section class="romaji-quiz-error" role="alert"><span aria-hidden="true">文</span><h1>Romaji Recall</h1><p>${escapeHtml(message)}</p></section></main>`;
  target.querySelector('[data-quiz-back]')?.addEventListener('click', render);
}

function nextQuestion(): void {
  const promptWords = dailyChallenge?.words ?? quizWords;
  question = createRomajiQuizQuestion(promptWords, quizRandom, seenPromptIds, promptWords);
  if (!question && seenPromptIds.size) {
    seenPromptIds.clear();
    question = createRomajiQuizQuestion(promptWords, quizRandom, seenPromptIds, promptWords);
  }
  if (!question) {
    showQuizError('A new question could not be prepared. Please return to Games and try again.');
    return;
  }
  seenPromptIds.add(question.word.id);
  renderQuestion();
}

function renderQuestion(): void {
  const target = root();
  if (!target || !question) return;
  const accuracy = quizAnswers ? Math.round((quizCorrect / quizAnswers) * 100) : 0;
  const isNewWord = Boolean(question.word.newlyUnlocked && !labeledNewWordIds.has(question.word.id));
  if (isNewWord) {
    labeledNewWordIds.add(question.word.id);
    newWordsSeen.add(question.word.id);
  }
  target.innerHTML = `<main class="romaji-quiz-shell" data-quiz-mode="${dailyChallenge ? 'daily' : 'regular'}">
    <header class="romaji-quiz-heading">
      <button type="button" class="romaji-quiz-back" data-quiz-finish>Quit &amp; summary</button>
      <div><span class="romaji-quiz-kicker"${dailyChallenge ? ` data-daily-theme="${escapeHtml(dailyChallenge.theme.id)}"` : ''}>${dailyChallenge ? 'DAILY CHALLENGE' : 'GAMES · WORD PLAY'}</span><div class="romaji-quiz-title-row"><h1>${dailyChallenge ? 'Romaji Recall Challenge' : 'Romaji Recall'}</h1><button type="button" class="romaji-quiz-info-button" data-quiz-info aria-label="How Romaji Recall works">i</button></div>${dailyChallenge ? `<p class="romaji-quiz-theme"><strong>Today’s theme</strong><span>${escapeHtml(dailyChallenge.theme.title)}</span></p>` : '<p>Choose the Japanese reading that matches the English.</p>'}</div>
      <div class="romaji-quiz-stats" aria-label="Quiz score">
        <span><strong>${quizCorrect}</strong><small>correct</small></span>
        <span><strong>${accuracy}%</strong><small>accuracy</small></span>
        <span><strong>${quizStreak}</strong><small>streak</small></span>
        <span class="romaji-quiz-lives" aria-label="${quizLives} lives left"><strong>${quizLives}</strong><small>lives</small></span>
      </div>
    </header>
    <section class="romaji-quiz-card" aria-labelledby="romajiQuizPrompt">
      <div class="romaji-quiz-card-top"><span>WORD ${quizAnswers + 1}${question.word.lessonNumber ? ` · LESSON ${question.word.lessonNumber}` : ''}</span>${isNewWord ? '<span class="romaji-quiz-new-word">✦ NEW WORD</span>' : '<span lang="ja" aria-hidden="true">ことば</span>'}</div>
      <p class="romaji-quiz-prompt-label">What is this in Japanese?</p>
      <h2 id="romajiQuizPrompt">${escapeHtml(question.word.meaning)}</h2>
      <div class="romaji-quiz-options" role="group" aria-label="Choose the Romaji reading">
        ${question.options.map((option, index) => `<button type="button" class="romaji-quiz-option" data-quiz-option="${index}">${escapeHtml(option.romaji)}</button>`).join('')}
      </div>
      <p class="romaji-quiz-feedback" data-quiz-feedback role="status" aria-live="polite"></p>
    </section>
    <p class="romaji-quiz-footnote">${dailyChallenge ? `Today’s theme: ${escapeHtml(dailyChallenge.theme.title)}. Your answers count toward normal Journey progress.` : 'From Lesson 1, words you’ve unlocked, and what’s next in your Journey.'}</p>
  </main>`;
  target.querySelector('[data-quiz-finish]')?.addEventListener('click', () => renderQuizSummary('quit'));
  target.querySelector('[data-quiz-info]')?.addEventListener('click', showQuizInfo);
  target.querySelectorAll<HTMLButtonElement>('[data-quiz-option]').forEach(button => {
    button.addEventListener('click', () => answerQuestion(Number(button.dataset.quizOption)));
  });
  target.querySelector<HTMLButtonElement>('[data-quiz-option]')?.focus({ preventScroll: true });
}

function answerQuestion(optionIndex: number): void {
  if (!question) return;
  const option = question.options[optionIndex];
  if (!option) return;
  const port = host().romajiQuiz;
  const feedback = root()?.querySelector<HTMLElement>('[data-quiz-feedback]');
  const buttons = [...(root()?.querySelectorAll<HTMLButtonElement>('[data-quiz-option]') || [])];
  if (!port?.recordAnswer || !port.words || !feedback || buttons.length !== 3 || buttons.some(button => button.disabled)) return;
  try {
    port.recordAnswer(question.word.id, option.correct);
  } catch (error) {
    feedback.textContent = error instanceof Error ? `Progress could not be saved: ${error.message}` : 'Progress could not be saved. Please try that answer again.';
    feedback.classList.add('is-error');
    return;
  }
  let vocabularyRefreshMessage = '';
  try {
    quizWords = eligibleRomajiQuizWords(port.words(), [], []);
  } catch (error) {
    vocabularyRefreshMessage = error instanceof Error
      ? ` New vocabulary could not be refreshed: ${error.message}`
      : ' New vocabulary could not be refreshed.';
  }
  quizAnswers++;
  if (option.correct) {
    quizCorrect++;
    quizStreak++;
    quizBestStreak = Math.max(quizBestStreak, quizStreak);
  } else {
    quizMistakes++;
    quizLives--;
    quizStreak = 0;
  }
  buttons.forEach((button, index) => {
    button.disabled = true;
    if (question?.options[index]?.correct) button.classList.add('is-correct');
    if (index === optionIndex && !option.correct) button.classList.add('is-wrong');
  });
  feedback.textContent = option.correct
    ? `✓ Correct! Nice recall.${vocabularyRefreshMessage}`
    : `✕ Not quite — the answer is ${question.word.romaji}.${vocabularyRefreshMessage}`;
  feedback.classList.toggle('is-correct', option.correct);
  feedback.classList.toggle('is-wrong', !option.correct);
  root()?.querySelector<HTMLElement>('.romaji-quiz-stats')?.setAttribute('aria-label', `Score: ${quizCorrect} correct, ${quizAnswers ? Math.round(quizCorrect / quizAnswers * 100) : 0}% accuracy, ${quizStreak} answer streak`);
  root()?.querySelectorAll('.romaji-quiz-stats strong').forEach((value, index) => {
    value.textContent = [String(quizCorrect), `${quizAnswers ? Math.round(quizCorrect / quizAnswers * 100) : 0}%`, String(quizStreak), String(quizLives)][index] || '';
  });
  root()?.querySelector<HTMLElement>('.romaji-quiz-lives')?.setAttribute('aria-label', `${quizLives} ${quizLives === 1 ? 'life' : 'lives'} left`);
  const delay = option.correct ? 800 : 3000;
  answerTimer = window.setTimeout(() => {
    const card = root()?.querySelector<HTMLElement>('.romaji-quiz-card');
    card?.classList.add('is-leaving');
    transitionTimer = window.setTimeout(() => {
      if (quizLives === 0) renderQuizSummary('lives');
      else nextQuestion();
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280);
  }, delay);
}

function renderQuizSummary(reason: 'lives' | 'quit'): void {
  clearQuizTimers();
  quizActive = false;
  question = null;
  const target = root();
  if (!target) return;
  const accuracy = quizAnswers ? Math.round((quizCorrect / quizAnswers) * 100) : 0;
  const elapsedSeconds = Math.max(0, Math.round((Date.now() - quizStartedAt) / 1000));
  const elapsed = `${Math.floor(elapsedSeconds / 60)}m ${elapsedSeconds % 60}s`;
  const canShareChallenge = Boolean(dailyChallenge && reason === 'lives');
  target.innerHTML = `<main class="romaji-quiz-shell" data-quiz-mode="${dailyChallenge ? 'daily' : 'regular'}">
    <header class="romaji-quiz-heading">
      <button type="button" class="romaji-quiz-back" data-quiz-games>← Games</button>
      <div><span class="romaji-quiz-kicker">${dailyChallenge ? `DAILY CHALLENGE · ${escapeHtml(dailyChallenge.theme.title)}` : 'SESSION COMPLETE'}</span><h1>${dailyChallenge ? (reason === 'lives' ? 'Challenge complete!' : 'Challenge wrapped up!') : (reason === 'lives' ? 'Lovely effort!' : 'Session wrapped up!')}</h1><p>${dailyChallenge ? 'Your answers count toward your regular Journey progress. You can replay today’s theme whenever you like.' : (reason === 'lives' ? 'You used all three lives. Every answer has been added to your learning progress.' : 'You chose to finish this round. Here is what you practiced.')}</p></div>
    </header>
    <section class="romaji-quiz-summary" aria-labelledby="romajiQuizSummaryTitle">
      <span class="romaji-quiz-summary-mark" aria-hidden="true">文</span>
      <h2 id="romajiQuizSummaryTitle">Your practice summary</h2>
      <div class="romaji-quiz-summary-stats">
        <span><strong>${quizAnswers}</strong><small>answered</small></span>
        <span><strong>${quizCorrect}</strong><small>correct</small></span>
        <span><strong>${quizMistakes}</strong><small>mistakes</small></span>
        <span><strong>${quizLives}</strong><small>lives left</small></span>
        <span><strong>${accuracy}%</strong><small>accuracy</small></span>
        <span><strong>${quizBestStreak}</strong><small>best streak</small></span>
        <span><strong>${newWordsSeen.size}</strong><small>new words met</small></span>
        <span><strong>${elapsed}</strong><small>practice time</small></span>
      </div>
      <p class="romaji-quiz-summary-note">${quizCorrect ? 'Your correct answers strengthen your saved word practice and help open future lessons.' : 'Your attempts still count as practice. A little review will make the next round easier.'}</p>
      ${canShareChallenge ? `<section class="romaji-quiz-share">
        <h3>Challenge your friends</h3>
        <p>Share your result and invite a friend to beat your score.</p>
        <button type="button" class="romaji-quiz-share-button" data-quiz-share>Challenge friends by email</button>
        <dialog class="romaji-quiz-share-dialog" data-quiz-share-dialog aria-labelledby="romajiQuizShareTitle">
          <div class="romaji-quiz-share-content">
            <span class="eyebrow">Daily challenge</span>
            <h2 id="romajiQuizShareTitle">Choose friends to challenge</h2>
            <p>Select up to 5 accepted friends per share. To prevent abuse, this account can send no more than 5 challenge emails in any 24-hour period. You’ll review the email before sending.</p>
            <div class="romaji-quiz-share-friends" data-share-friends></div>
            <pre class="romaji-quiz-share-preview" data-share-preview hidden></pre>
            <p class="romaji-quiz-share-status" data-share-status role="status" aria-live="polite"></p>
            <div class="romaji-quiz-share-actions">
              <button type="button" data-share-close>Cancel</button>
              <button type="button" data-share-preview-button>Preview email</button>
              <button type="button" class="primary" data-share-send hidden>Send email</button>
            </div>
          </div>
        </dialog>
      </section>` : ''}
      <div class="romaji-quiz-summary-actions"><button type="button" data-quiz-restart>Play again</button><button type="button" data-quiz-games>Back to Games</button></div>
    </section>
  </main>`;
  target.querySelector('[data-quiz-restart]')?.addEventListener('click', () => startRomajiQuiz(dailyChallenge ? 'daily' : 'regular'));
  target.querySelectorAll('[data-quiz-games]').forEach(button => button.addEventListener('click', () => { endQuiz(); render(); }));
  if (canShareChallenge && dailyChallenge) bindChallengeSharing(target, dailyChallenge.record, dailyChallenge.theme.title, quizCorrect, quizAnswers);
}

function bindChallengeSharing(
  target: HTMLElement,
  record: RomajiQuizDailyChallengeRecord,
  themeTitle: string,
  correct: number,
  total: number,
): void {
  const trigger = target.querySelector<HTMLButtonElement>('[data-quiz-share]');
  const dialog = target.querySelector<HTMLDialogElement>('[data-quiz-share-dialog]');
  const friendsTarget = dialog?.querySelector<HTMLElement>('[data-share-friends]');
  const preview = dialog?.querySelector<HTMLElement>('[data-share-preview]');
  const status = dialog?.querySelector<HTMLElement>('[data-share-status]');
  const previewButton = dialog?.querySelector<HTMLButtonElement>('[data-share-preview-button]');
  const sendButton = dialog?.querySelector<HTMLButtonElement>('[data-share-send]');
  let previewedFriendIds: string[] = [];
  if (!trigger || !dialog || !friendsTarget || !preview || !status || !previewButton || !sendButton) return;

  dialog.querySelector('[data-share-close]')?.addEventListener('click', () => dialog.close());
  trigger.addEventListener('click', async () => {
    dialog.showModal();
    friendsTarget.textContent = 'Loading your friends…';
    status.textContent = '';
    try {
      const friends = await host().romajiQuiz?.listFriends?.();
      if (!Array.isArray(friends)) throw new Error('Friend sharing is unavailable. Please try again later.');
      if (!friends.length) {
        friendsTarget.textContent = 'Sign in and add friends in Community before sharing a challenge.';
        previewButton.disabled = true;
        return;
      }
      friendsTarget.innerHTML = friends.map(friend => `<label class="romaji-quiz-share-friend">
        <input type="checkbox" data-share-friend value="${escapeHtml(friend.id)}">
        <span>${escapeHtml(friend.displayName)}</span>
      </label>`).join('');
      previewButton.disabled = false;
      friendsTarget.querySelectorAll<HTMLInputElement>('[data-share-friend]').forEach(input => {
        input.addEventListener('change', () => {
          const selectedFriends = friendsTarget.querySelectorAll<HTMLInputElement>('[data-share-friend]:checked');
          if (selectedFriends.length > 5) {
            input.checked = false;
            status.textContent = 'You can select up to 5 friends per share.';
          }
          preview.hidden = true;
          sendButton.hidden = true;
          previewedFriendIds = [];
          if (selectedFriends.length <= 5) status.textContent = '';
        });
      });
    } catch (error) {
      friendsTarget.textContent = 'Your friends could not be loaded.';
      status.textContent = error instanceof Error ? error.message : 'Friend sharing failed. Please try again.';
    }
  });

  previewButton.addEventListener('click', () => {
    const selected = [...friendsTarget.querySelectorAll<HTMLInputElement>('[data-share-friend]:checked')];
    if (!selected.length) {
      status.textContent = 'Choose at least one friend to preview the email.';
      return;
    }
    previewedFriendIds = selected.map(input => input.value);
    const names = selected.map(input => input.closest('label')?.querySelector('span')?.textContent?.trim() || 'Friend');
    const appUrl = new URL('./', window.location.href).href;
    preview.textContent = `To: ${names.join(', ')}\nSubject: I beat today’s ${themeTitle} Romaji challenge!\n\nI got ${correct} correct out of ${total} questions in today’s ${themeTitle} Romaji challenge (${total ? Math.round(correct / total * 100) : 0}% accuracy). Can you beat my score? Try today’s Daily Romaji Recall challenge: ${appUrl}`;
    preview.hidden = false;
    sendButton.hidden = false;
    status.textContent = 'Review the email above. Nothing will be sent until you confirm.';
  });

  sendButton.addEventListener('click', async () => {
    if (!previewedFriendIds.length) {
      status.textContent = 'Choose friends and preview the message before sending.';
      return;
    }
    sendButton.disabled = true;
    status.textContent = 'Sending challenge email…';
    try {
      const result = await host().romajiQuiz?.sendChallengeEmail?.({
        friendIds: previewedFriendIds,
        date: record.date,
        themeId: record.themeId,
        correct,
        total,
      });
      if (!result) throw new Error('Challenge email service is unavailable. Please try again later.');
      const parts = [`${result.sent} email${result.sent === 1 ? '' : 's'} sent`];
      if (result.skipped) parts.push(`${result.skipped} skipped (opted out or already sent)`);
      if (result.failed) parts.push(`${result.failed} failed`);
      if (result.rateLimited) parts.push('The 5-email limit for the last 24 hours was reached');
      status.textContent = `${parts.join('. ')}.`;
      sendButton.hidden = true;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Challenge email could not be sent. Please try again.';
      sendButton.disabled = false;
    }
  });
}

function checkMotivationMilestone(): void {
  if (!quizActive) return;
  const milestone = motivationForElapsedTime(Date.now() - quizStartedAt, highestMotivationLevel);
  if (!milestone) return;
  highestMotivationLevel = milestone.level;
  document.querySelector('.romaji-quiz-motivation')?.remove();
  window.clearTimeout(motivationDismissTimer);
  const overlay = document.createElement('aside');
  overlay.className = `romaji-quiz-motivation is-level-${milestone.level}`;
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.innerHTML = `<img src="${milestone.image}" alt=""><p>${escapeHtml(milestone.message)}</p>`;
  document.body.append(overlay);
  motivationDismissTimer = window.setTimeout(() => {
    overlay.classList.add('is-leaving');
    motivationDismissTimer = window.setTimeout(() => overlay.remove(), 350);
  }, 6500);
}

function endQuiz(): void {
  clearQuizTimers();
  quizActive = false;
  question = null;
  dailyChallenge = null;
  quizRandom = Math.random;
  quizWords = [];
  seenPromptIds.clear();
  labeledNewWordIds.clear();
  newWordsSeen.clear();
}

function render() {
  const target = root();
  if (!target) return;
  clearQuizTimers();
  quizActive = false;
  question = null;
  dailyChallenge = null;
  quizRandom = Math.random;
  const config = getRuntimeConfig();
  host().show?.('gameHub');
  target.closest<HTMLElement>('#gameHub')?.setAttribute('aria-hidden', 'false');
  const quiz = config.features.romajiRecall ? `<article class="game-hub-card game-hub-card--quiz" aria-label="Romaji Recall">
    <span class="game-hub-card-icon" aria-hidden="true">文</span>
    <span class="game-hub-card-copy"><small class="game-hub-card-kicker">QUICK PLAY · VOCABULARY</small><strong>Romaji Recall</strong><small>Match English meanings to Japanese readings. Practice what you know and preview what’s next.</small></span>
    <div class="romaji-quiz-card-actions">
      <button type="button" class="romaji-quiz-start" data-games-romaji aria-label="Start the Romaji Recall quiz">Start quiz <b aria-hidden="true">→</b></button>
      <button type="button" class="romaji-quiz-daily-pill" data-games-romaji-daily aria-label="Start today’s themed Romaji Recall challenge"><span aria-hidden="true">日</span> Today’s challenge</button>
    </div>
  </article>` : '';
  const signal = config.features.signalDesk ? `<button type="button" class="game-hub-card game-hub-card--signal" data-games-checkpoint><span class="game-hub-card-icon" aria-hidden="true">☎</span><span class="game-hub-card-copy"><small class="game-hub-card-kicker">SECTION K · SIGNAL DESK</small><strong>${escapeHtml(config.gameHub.signalTitle)}</strong><small>${escapeHtml(config.gameHub.signalDescription)}</small></span><span class="game-hub-card-action">Open desk <b aria-hidden="true">→</b></span></button>` : '';
  const repair = config.features.deviceRepair ? `<button type="button" class="game-hub-card game-hub-card--repair" data-device-repair-launch><span class="game-hub-card-icon" aria-hidden="true">⌘</span><span class="game-hub-card-copy"><small class="game-hub-card-kicker">WORKSHOP · DEVICE REPAIR</small><strong>${escapeHtml(config.gameHub.deviceTitle)}</strong><small>${escapeHtml(config.gameHub.deviceDescription)}</small></span><span class="game-hub-card-action">Enter workshop <b aria-hidden="true">→</b></span></button>` : '';
  target.innerHTML = `<main class="game-hub"><header class="game-hub-heading"><span class="eyebrow">Games · ゲーム</span><h1>${escapeHtml(config.gameHub.heading)}</h1><p>${escapeHtml(config.gameHub.introduction)}</p></header><div class="game-hub-grid">${quiz}${signal}${repair}</div><button type="button" class="game-hub-back" data-games-back>← Return to Journey</button></main>`;
  target.querySelector('[data-games-romaji]')?.addEventListener('click', () => startRomajiQuiz());
  target.querySelector('[data-games-romaji-daily]')?.addEventListener('click', () => startRomajiQuiz('daily'));
  target.querySelector('[data-games-checkpoint]')?.addEventListener('click', openCheckpoint);
  target.querySelector('[data-games-back]')?.addEventListener('click', () => host().show?.('journey'));
}

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));

export function installGameHub() {
  window.addEventListener('kaishi-games-hub-open', render);
  window.addEventListener('kaishi-romaji-daily-challenge-open', () => startRomajiQuiz('daily'));
  document.addEventListener('kaishi-runtime-config-changed', () => {
    if (!getRuntimeConfig().features.romajiRecall && quizActive) { renderQuizSummary('quit'); return; }
    if (document.querySelector('#gameHub.active') && !quizActive) render();
  });
}
