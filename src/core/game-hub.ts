import './game-hub.css';
import { createRomajiQuizQuestion, eligibleRomajiQuizWords, motivationForElapsedTime, ROMAJI_QUIZ_STARTING_LIVES, type RomajiQuizQuestion, type RomajiQuizWord } from '../domains/romaji-quiz/run';
import { getRuntimeConfig } from '../platform/runtime-config';

interface RomajiQuizPort {
  words?: () => RomajiQuizWord[];
  recordAnswer?: (wordId: string, correct: boolean) => void;
}
type HubHost = { show?: (id: string) => void; romajiQuiz?: RomajiQuizPort };
const host = (): HubHost => ((window as Window & { KaishiActivityPolicy?: { kotobaCheckpoint?: HubHost } }).KaishiActivityPolicy?.kotobaCheckpoint ?? {});
const root = () => document.querySelector<HTMLElement>('#gameHubRoot');
let quizWords: RomajiQuizWord[] = [];
let question: RomajiQuizQuestion | null = null;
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

function startRomajiQuiz(): void {
  clearQuizTimers();
  if (!getRuntimeConfig().features.romajiRecall) { render(); return; }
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
  if (!createRomajiQuizQuestion(quizWords)) {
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
  const target = root();
  if (!target) return;
  target.innerHTML = `<main class="romaji-quiz-shell"><button type="button" class="romaji-quiz-back" data-quiz-back>← Games</button><section class="romaji-quiz-error" role="alert"><span aria-hidden="true">文</span><h1>Romaji Recall</h1><p>${escapeHtml(message)}</p></section></main>`;
  target.querySelector('[data-quiz-back]')?.addEventListener('click', render);
}

function nextQuestion(): void {
  question = createRomajiQuizQuestion(quizWords, Math.random, seenPromptIds);
  if (!question && seenPromptIds.size) {
    seenPromptIds.clear();
    question = createRomajiQuizQuestion(quizWords);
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
  target.innerHTML = `<main class="romaji-quiz-shell">
    <header class="romaji-quiz-heading">
      <button type="button" class="romaji-quiz-back" data-quiz-finish>Quit &amp; summary</button>
      <div><span class="romaji-quiz-kicker">GAMES · WORD PLAY</span><h1>Romaji Recall</h1><p>Choose the Japanese reading that matches the English.</p></div>
      <div class="romaji-quiz-stats" aria-label="Quiz score">
        <span><strong>${quizCorrect}</strong><small>correct</small></span>
        <span><strong>${accuracy}%</strong><small>accuracy</small></span>
        <span><strong>${quizStreak}</strong><small>streak</small></span>
        <span class="romaji-quiz-lives" aria-label="${quizLives} lives left"><strong>${quizLives}</strong><small>lives</small></span>
      </div>
    </header>
    <section class="romaji-quiz-card" aria-labelledby="romajiQuizPrompt">
      <div class="romaji-quiz-card-top"><span>WORD ${quizAnswers + 1}</span>${isNewWord ? '<span class="romaji-quiz-new-word">✦ NEW WORD</span>' : '<span lang="ja" aria-hidden="true">ことば</span>'}</div>
      <p class="romaji-quiz-prompt-label">What is this in Japanese?</p>
      <h2 id="romajiQuizPrompt">${escapeHtml(question.word.meaning)}</h2>
      <div class="romaji-quiz-options" role="group" aria-label="Choose the Romaji reading">
        ${question.options.map((option, index) => `<button type="button" class="romaji-quiz-option" data-quiz-option="${index}">${escapeHtml(option.romaji)}</button>`).join('')}
      </div>
      <p class="romaji-quiz-feedback" data-quiz-feedback role="status" aria-live="polite"></p>
    </section>
    <p class="romaji-quiz-footnote">From Lesson 1, words you’ve unlocked, and what’s next in your Journey.</p>
  </main>`;
  target.querySelector('[data-quiz-finish]')?.addEventListener('click', () => renderQuizSummary('quit'));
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
  target.innerHTML = `<main class="romaji-quiz-shell">
    <header class="romaji-quiz-heading">
      <button type="button" class="romaji-quiz-back" data-quiz-games>← Games</button>
      <div><span class="romaji-quiz-kicker">SESSION COMPLETE</span><h1>${reason === 'lives' ? 'Lovely effort!' : 'Session wrapped up!'}</h1><p>${reason === 'lives' ? 'You used all three lives. Every answer has been added to your learning progress.' : 'You chose to finish this round. Here is what you practiced.'}</p></div>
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
      <div class="romaji-quiz-summary-actions"><button type="button" data-quiz-restart>Play again</button><button type="button" data-quiz-games>Back to Games</button></div>
    </section>
  </main>`;
  target.querySelector('[data-quiz-restart]')?.addEventListener('click', startRomajiQuiz);
  target.querySelectorAll('[data-quiz-games]').forEach(button => button.addEventListener('click', () => { endQuiz(); render(); }));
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
  const config = getRuntimeConfig();
  host().show?.('gameHub');
  target.closest<HTMLElement>('#gameHub')?.setAttribute('aria-hidden', 'false');
  const quiz = config.features.romajiRecall ? `<button type="button" class="game-hub-card game-hub-card--quiz" data-games-romaji aria-label="Start the Romaji Recall quiz"><span class="game-hub-card-icon" aria-hidden="true">文</span><span class="game-hub-card-copy"><small class="game-hub-card-kicker">QUICK PLAY · VOCABULARY</small><strong>Romaji Recall</strong><small>Match English meanings to Japanese readings. Practice what you know and preview what’s next.</small></span><span class="game-hub-card-action">Start quiz <b aria-hidden="true">→</b></span></button>` : '';
  const signal = config.features.signalDesk ? `<button type="button" class="game-hub-card game-hub-card--signal" data-games-checkpoint><span class="game-hub-card-icon" aria-hidden="true">☎</span><span class="game-hub-card-copy"><small class="game-hub-card-kicker">SECTION K · SIGNAL DESK</small><strong>${escapeHtml(config.gameHub.signalTitle)}</strong><small>${escapeHtml(config.gameHub.signalDescription)}</small></span><span class="game-hub-card-action">Open desk <b aria-hidden="true">→</b></span></button>` : '';
  const repair = config.features.deviceRepair ? `<button type="button" class="game-hub-card game-hub-card--repair" data-device-repair-launch><span class="game-hub-card-icon" aria-hidden="true">⌘</span><span class="game-hub-card-copy"><small class="game-hub-card-kicker">WORKSHOP · DEVICE REPAIR</small><strong>${escapeHtml(config.gameHub.deviceTitle)}</strong><small>${escapeHtml(config.gameHub.deviceDescription)}</small></span><span class="game-hub-card-action">Enter workshop <b aria-hidden="true">→</b></span></button>` : '';
  target.innerHTML = `<main class="game-hub"><header class="game-hub-heading"><span class="eyebrow">Games · ゲーム</span><h1>${escapeHtml(config.gameHub.heading)}</h1><p>${escapeHtml(config.gameHub.introduction)}</p></header><div class="game-hub-grid">${quiz}${signal}${repair}</div><button type="button" class="game-hub-back" data-games-back>← Return to Journey</button></main>`;
  target.querySelector('[data-games-romaji]')?.addEventListener('click', startRomajiQuiz);
  target.querySelector('[data-games-checkpoint]')?.addEventListener('click', openCheckpoint);
  target.querySelector('[data-games-back]')?.addEventListener('click', () => host().show?.('journey'));
}

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));

export function installGameHub() {
  window.addEventListener('kaishi-games-hub-open', render);
  document.addEventListener('kaishi-runtime-config-changed', () => {
    if (!getRuntimeConfig().features.romajiRecall && quizActive) { renderQuizSummary('quit'); return; }
    if (document.querySelector('#gameHub.active') && !quizActive) render();
  });
}
