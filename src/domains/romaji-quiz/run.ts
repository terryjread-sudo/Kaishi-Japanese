export interface RomajiQuizWord {
  id: string;
  meaning: string;
  romaji: string;
}

export interface RomajiQuizOption {
  romaji: string;
  correct: boolean;
}

export interface RomajiQuizQuestion {
  word: RomajiQuizWord;
  options: RomajiQuizOption[];
}

export function eligibleRomajiQuizWords(
  lessonOneWords: readonly RomajiQuizWord[],
  introducedWords: readonly RomajiQuizWord[],
  nextLessonWords: readonly RomajiQuizWord[],
): RomajiQuizWord[] {
  const words = new Map<string, RomajiQuizWord>();
  for (const word of [...lessonOneWords, ...introducedWords, ...nextLessonWords]) {
    if (!word.id.trim() || !word.meaning.trim() || !word.romaji.trim() || words.has(word.id)) continue;
    words.set(word.id, { id: word.id, meaning: word.meaning.trim(), romaji: word.romaji.trim() });
  }
  return [...words.values()];
}

export function createRomajiQuizQuestion(
  words: readonly RomajiQuizWord[],
  random: () => number = Math.random,
  excludedPromptIds: ReadonlySet<string> = new Set(),
): RomajiQuizQuestion | null {
  const prompts = shuffle(words.filter(word => !excludedPromptIds.has(word.id)), random);
  const allWords = [...words];
  for (const word of prompts) {
    const distractors = shuffle(allWords.filter(candidate =>
      candidate.id !== word.id
      && candidate.meaning !== word.meaning
      && candidate.romaji !== word.romaji,
    ), random).slice(0, 2);
    if (distractors.length !== 2) continue;

    return {
      word,
      options: shuffle([
        { romaji: word.romaji, correct: true },
        ...distractors.map(candidate => ({ romaji: candidate.romaji, correct: false })),
      ], random),
    };
  }
  return null;
}

function shuffle<T>(values: readonly T[], random: () => number): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target]!, result[index]!];
  }
  return result;
}
