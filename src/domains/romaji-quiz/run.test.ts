import { describe, expect, it } from 'vitest';
import { createRomajiQuizQuestion, eligibleRomajiQuizWords } from './run';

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
});
