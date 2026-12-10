import { describe, expect, it } from 'vitest';
import { createRomajiQuizQuestion, eligibleRomajiQuizWords, motivationForElapsedTime, nextPracticeLessonIndex, ROMAJI_QUIZ_CORRECT_ANSWERS_TO_UNLOCK } from './run';

const words = [
  { id: 'one', meaning: 'one', romaji: 'ichi' },
  { id: 'two', meaning: 'two', romaji: 'ni' },
  { id: 'three', meaning: 'three', romaji: 'san' },
];

describe('Romaji quiz rules', () => {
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
