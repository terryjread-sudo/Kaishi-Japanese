import './game-hub.css';
import { createRomajiQuizQuestion, eligibleRomajiQuizWords, type RomajiQuizQuestion, type RomajiQuizWord } from '../domains/romaji-quiz/run';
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
let quizStreak = 0;
let answerTimer = 0;
let transitionTimer = 0;
let quizActive = false;

function clearQuizTimers(): void {
  window.clearTimeout(answerTimer);
  window.clearTimeout(transitionTimer);
  answerTimer = 0;
  transitionTimer = 0;
}

function openCheckpoint() {
  if (!getRuntimeConfig().features.signalDesk) return;
  host().show?.('senseiDesk');
  document.body.classList.add('experimental-immersive-active');
  window.dispatchEvent(new Event('kaishi-sensei-desk-host-ready'));
}

function startRomajiQuiz(): void {
  clearQuizTimers();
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
  quizStreak = 0;
  seenPromptIds = new Set();
  nextQuestion();
}

function showQuizError(message: string): void {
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
  target.innerHTML = `<main class="romaji-quiz-shell">
    <header class="romaji-quiz-heading">
      <button type="button" class="romaji-quiz-back" data-quiz-back>← Games</button>
      <div><span class="romaji-quiz-kicker">GAMES · WORD PLAY</span><h1>Romaji Recall</h1><p>Choose the Japanese reading that matches the English.</p></div>
      <div class="romaji-quiz-stats" aria-label="Quiz score">
        <span><strong>${quizCorrect}</strong><small>correct</small></span>
        <span><strong>${accuracy}%</strong><small>accuracy</small></span>
        <span><strong>${quizStreak}</strong><small>streak</small></span>
      </div>
    </header>
    <section class="romaji-quiz-card" aria-labelledby="romajiQuizPrompt">
      <div class="romaji-quiz-card-top"><span>WORD ${quizAnswers + 1}</span><span lang="ja" aria-hidden="true">ことば</span></div>
      <p class="romaji-quiz-prompt-label">What is this in Japanese?</p>
      <h2 id="romajiQuizPrompt">${escapeHtml(question.word.meaning)}</h2>
      <div class="romaji-quiz-options" role="group" aria-label="Choose the Romaji reading">
        ${question.options.map((option, index) => `<button type="button" class="romaji-quiz-option" data-quiz-option="${index}">${escapeHtml(option.romaji)}</button>`).join('')}
      </div>
      <p class="romaji-quiz-feedback" data-quiz-feedback role="status" aria-live="polite"></p>
    </section>
    <p class="romaji-quiz-footnote">From Lesson 1, words you’ve unlocked, and what’s next in your Journey.</p>
  </main>`;
  target.querySelector('[data-quiz-back]')?.addEventListener('click', () => { endQuiz(); render(); });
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
  if (!port?.recordAnswer || !feedback || buttons.length !== 3 || buttons.some(button => button.disabled)) return;
  try {
    port.recordAnswer(question.word.id, option.correct);
  } catch (error) {
    feedback.textContent = error instanceof Error ? `Progress could not be saved: ${error.message}` : 'Progress could not be saved. Please try that answer again.';
    feedback.classList.add('is-error');
    return;
  }
  quizAnswers++;
  if (option.correct) {
    quizCorrect++;
    quizStreak++;
  } else {
    quizStreak = 0;
  }
  buttons.forEach((button, index) => {
    button.disabled = true;
    if (question?.options[index]?.correct) button.classList.add('is-correct');
    if (index === optionIndex && !option.correct) button.classList.add('is-wrong');
  });
  feedback.textContent = option.correct
    ? '✓ Correct! Nice recall.'
    : `✕ Not quite — the answer is ${question.word.romaji}.`;
  feedback.classList.toggle('is-correct', option.correct);
  feedback.classList.toggle('is-wrong', !option.correct);
  root()?.querySelector<HTMLElement>('.romaji-quiz-stats')?.setAttribute('aria-label', `Score: ${quizCorrect} correct, ${quizAnswers ? Math.round(quizCorrect / quizAnswers * 100) : 0}% accuracy, ${quizStreak} answer streak`);
  root()?.querySelectorAll('.romaji-quiz-stats strong').forEach((value, index) => {
    value.textContent = [String(quizCorrect), `${quizAnswers ? Math.round(quizCorrect / quizAnswers * 100) : 0}%`, String(quizStreak)][index] || '';
  });
  const delay = option.correct ? 800 : 3000;
  answerTimer = window.setTimeout(() => {
    const card = root()?.querySelector<HTMLElement>('.romaji-quiz-card');
    card?.classList.add('is-leaving');
    transitionTimer = window.setTimeout(nextQuestion, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280);
  }, delay);
}

function endQuiz(): void {
  clearQuizTimers();
  quizActive = false;
  question = null;
  quizWords = [];
  seenPromptIds.clear();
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
  const quiz = `<button type="button" class="game-hub-card game-hub-card--quiz" data-games-romaji aria-label="Start the Romaji Recall quiz"><span class="game-hub-card-icon" aria-hidden="true">文</span><span class="game-hub-card-copy"><small class="game-hub-card-kicker">QUICK PLAY · VOCABULARY</small><strong>Romaji Recall</strong><small>Match English meanings to Japanese readings. Practice what you know and preview what’s next.</small></span><span class="game-hub-card-action">Start quiz <b aria-hidden="true">→</b></span></button>`;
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
    if (document.querySelector('#gameHub.active') && !quizActive) render();
  });
}
