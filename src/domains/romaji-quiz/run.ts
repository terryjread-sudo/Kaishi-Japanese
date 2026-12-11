export interface RomajiQuizWord {
  id: string;
  meaning: string;
  romaji: string;
  newlyUnlocked?: boolean;
}

export interface RomajiQuizOption {
  romaji: string;
  correct: boolean;
}

export interface RomajiQuizQuestion {
  word: RomajiQuizWord;
  options: RomajiQuizOption[];
}

export interface RomajiQuizLesson {
  words: readonly { correctAnswers: number }[];
}

export interface RomajiQuizMotivation {
  level: 1 | 2 | 3;
  image: string;
  message: string;
}

export const ROMAJI_QUIZ_CORRECT_ANSWERS_TO_UNLOCK = 2;
export const ROMAJI_QUIZ_STARTING_LIVES = 3;

const MOTIVATION_MILESTONES: readonly RomajiQuizMotivation[] = [
  { level: 1, image: 'media/guides/sensei/sensei-encouraging.webp', message: 'Five minutes of focused practice! You’re doing great—keep it up!' },
  { level: 2, image: 'media/guides/sensei/sensei-celebrating.webp', message: 'Ten minutes! That is wonderful dedication. Sensei is cheering you on!' },
  { level: 3, image: 'media/guides/aiko-guide-large.webp', message: 'Fifteen minutes of learning! Incredible effort—you’re on fire!' },
];

export function eligibleRomajiQuizWords(
  lessonOneWords: readonly RomajiQuizWord[],
  introducedWords: readonly RomajiQuizWord[],
  nextLessonWords: readonly RomajiQuizWord[],
): RomajiQuizWord[] {
  const words = new Map<string, RomajiQuizWord>();
  for (const word of [...lessonOneWords, ...introducedWords, ...nextLessonWords]) {
    if (!word.id.trim() || !word.meaning.trim() || !word.romaji.trim() || words.has(word.id)) continue;
    words.set(word.id, {
      id: word.id,
      meaning: word.meaning.trim(),
      romaji: word.romaji.trim(),
      ...(word.newlyUnlocked ? { newlyUnlocked: true } : {}),
    });
  }
  return [...words.values()];
}

export function nextPracticeLessonIndex(
  lessons: readonly RomajiQuizLesson[],
  firstCandidateIndex: number,
  correctAnswerTarget = ROMAJI_QUIZ_CORRECT_ANSWERS_TO_UNLOCK,
): number | null {
  for (let index = Math.max(0, Math.floor(firstCandidateIndex)); index < lessons.length; index++) {
    const words = lessons[index]?.words ?? [];
    if (!words.length || !words.every(word => word.correctAnswers >= correctAnswerTarget)) return index;
  }
  return null;
}

export function motivationForElapsedTime(elapsedMs: number, highestLevelShown: number): RomajiQuizMotivation | null {
  const eligible = MOTIVATION_MILESTONES.filter(milestone =>
    milestone.level > highestLevelShown && elapsedMs >= milestone.level * 5 * 60 * 1000,
  );
  return eligible.at(-1) ?? null;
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
