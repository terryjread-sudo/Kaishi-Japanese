import { describe, expect, it } from 'vitest';
import { createRomajiQuizQuestion, eligibleRomajiQuizWords, motivationForElapsedTime, nextPracticeLessonIndex, resolveDailyRomajiQuizChallenge, ROMAJI_QUIZ_CORRECT_ANSWERS_TO_UNLOCK, ROMAJI_QUIZ_DAILY_THEMES, seededRomajiQuizRandom } from './run';

const words = [
  { id: 'one', meaning: 'one', romaji: 'ichi' },
  { id: 'two', meaning: 'two', romaji: 'ni' },
  { id: 'three', meaning: 'three', romaji: 'san' },
];

describe('Romaji quiz rules', () => {
  const themedWords = [
    { id: 'food-one', meaning: 'rice', romaji: 'gohan', topicId: 'food-drink' },
    { id: 'food-two', meaning: 'tea', romaji: 'ocha', topicId: 'food-drink' },
    { id: 'food-three', meaning: 'water', romaji: 'mizu', topicId: 'food-drink' },
    { id: 'intro-one', meaning: 'hello', romaji: 'konnichiwa', topicId: 'greetings-politeness' },
    { id: 'intro-two', meaning: 'please', romaji: 'onegaishimasu', topicId: 'greetings-politeness' },
    { id: 'intro-three', meaning: 'thank you', romaji: 'arigatou', topicId: 'greetings-politeness' },
  ];

  it('combines lesson one, introduced, and next lesson words without duplicate ids', () => {
    expect(eligibleRomajiQuizWords(
      [words[0]!],
      [words[0]!, words[1]!],
      [words[2]!],
    )).toEqual(words);
  });

  it('ignores words without the required prompt or Romaji', () => {
    expect(eligibleRomajiQuizWords(
      [{ id: 'empty', meaning: '', romaji: 'empty' }],
      [{ id: 'no-romaji', meaning: 'word', romaji: ' ' }],
      words,
    )).toEqual(words);
  });

  it('preserves curriculum topic IDs for themed practice', () => {
    expect(eligibleRomajiQuizWords(
      [{ ...words[0]!, topicId: 'food-drink' }],
      [{ ...words[0]!, topicId: 'other-topic' }],
      [],
    )).toEqual([{ ...words[0]!, topicId: 'food-drink' }]);
  });

  it('defines fourteen daily themes and selects the same playable theme for the same date', () => {
    expect(ROMAJI_QUIZ_DAILY_THEMES).toHaveLength(14);

    const first = resolveDailyRomajiQuizChallenge(themedWords, '2026-12-13', null);
    const replay = resolveDailyRomajiQuizChallenge(themedWords, '2026-12-13', null);
    const nextDay = resolveDailyRomajiQuizChallenge(themedWords, '2026-12-14', null);

    expect(first).not.toBeNull();
    expect(replay?.record).toEqual(first?.record);
    expect(replay?.theme.id).toBe(first?.theme.id);
    expect(nextDay?.theme.id).not.toBe(first?.theme.id);
    expect(first?.words).toHaveLength(3);
    expect(first?.words.every(word => first.theme.topicIds.includes(word.topicId!))).toBe(true);
  });

  it('reuses the saved daily word set after the learner unlocks more words', () => {
    const first = resolveDailyRomajiQuizChallenge(themedWords, '2026-12-13', null);
    expect(first).not.toBeNull();
    const newWord = { id: 'food-four', meaning: 'soup', romaji: 'supu', topicId: 'food-drink' };
    const replay = resolveDailyRomajiQuizChallenge([...themedWords, newWord], '2026-12-13', first?.record);

    expect(replay?.reused).toBe(true);
    expect(replay?.record).toEqual(first?.record);
    expect(replay?.words.map(word => word.id)).toEqual(first?.words.map(word => word.id));
  });

  it('skips themes without three distinct readings and rejects invalid stored challenges', () => {
    const limitedWords = themedWords.slice(0, 2).concat(themedWords.slice(3));
    const challenge = resolveDailyRomajiQuizChallenge(limitedWords, '2026-12-13', {
      schemaVersion: 1,
      date: '2026-12-13',
      themeId: 'unknown',
      wordIds: ['food-one', 'food-two', 'food-three'],
    });

    expect(challenge?.theme.id).toBe('introductions');
    expect(resolveDailyRomajiQuizChallenge(themedWords, '2026-02-30', null)).toBeNull();
  });

  it('creates a repeatable random question sequence from the daily seed', () => {
    const generateSequence = () => {
      const random = seededRomajiQuizRandom('2026-12-13:food-drink');
      return Array.from({ length: 3 }, () => createRomajiQuizQuestion(themedWords.slice(0, 3), random)?.word.id);
    };

    expect(generateSequence()).toEqual(generateSequence());
  });

  it('creates three distinct Romaji options with one correct answer', () => {
    const question = createRomajiQuizQuestion(words, () => 0.5);

    expect(question).not.toBeNull();
    expect(question?.options).toHaveLength(3);
    expect(new Set(question?.options.map(option => option.romaji)).size).toBe(3);
    expect(question?.options.filter(option => option.correct)).toHaveLength(1);
    expect(question?.options.find(option => option.correct)?.romaji).toBe(question?.word.romaji);
  });

  it('avoids a just-seen word when another prompt is available', () => {
    const question = createRomajiQuizQuestion(words, () => 0.5, new Set(['one']));
    expect(question?.word.id).not.toBe('one');
  });

  it('does not create ambiguous options with duplicate meanings', () => {
    expect(createRomajiQuizQuestion([
      { id: 'one', meaning: 'same', romaji: 'ichi' },
      { id: 'two', meaning: 'same', romaji: 'ni' },
      { id: 'three', meaning: 'same', romaji: 'san' },
    ])).toBeNull();
  });

  it('unlocks only the first lesson whose words each have two correct answers', () => {
    const lessons = [
      { words: [{ correctAnswers: 0 }, { correctAnswers: 0 }, { correctAnswers: 0 }] },
      { words: [{ correctAnswers: 2 }, { correctAnswers: 2 }, { correctAnswers: 1 }] },
      { words: [{ correctAnswers: 0 }, { correctAnswers: 0 }, { correctAnswers: 0 }] },
    ];

    expect(ROMAJI_QUIZ_CORRECT_ANSWERS_TO_UNLOCK).toBe(2);
    expect(nextPracticeLessonIndex(lessons, 1)).toBe(1);
    lessons[1]!.words[2]!.correctAnswers = 2;
    expect(nextPracticeLessonIndex(lessons, 1)).toBe(2);
    lessons[2]!.words.forEach(word => { word.correctAnswers = 2; });
    expect(nextPracticeLessonIndex(lessons, 1)).toBeNull();
  });

  it('offers progressively more enthusiastic reminders after five, ten, and fifteen minutes', () => {
    expect(motivationForElapsedTime(4 * 60_000, 0)).toBeNull();
    expect(motivationForElapsedTime(5 * 60_000, 0)?.level).toBe(1);
    expect(motivationForElapsedTime(10 * 60_000, 1)?.level).toBe(2);
    expect(motivationForElapsedTime(15 * 60_000, 2)?.level).toBe(3);
    expect(motivationForElapsedTime(20 * 60_000, 3)).toBeNull();
  });
});
