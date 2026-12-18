export interface RomajiQuizWord {
  id: string;
  meaning: string;
  romaji: string;
  topicId?: string;
  lessonNumber?: number;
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

export interface RomajiQuizDailyTheme {
  id: string;
  title: string;
  topicIds: readonly string[];
}

export interface RomajiQuizDailyChallengeRecord {
  schemaVersion: 1;
  date: string;
  themeId: string;
  wordIds: string[];
}

export interface RomajiQuizDailyChallenge {
  record: RomajiQuizDailyChallengeRecord;
  theme: RomajiQuizDailyTheme;
  words: RomajiQuizWord[];
  reused: boolean;
}

export const ROMAJI_QUIZ_CORRECT_ANSWERS_TO_UNLOCK = 2;
export const ROMAJI_QUIZ_STARTING_LIVES = 3;

export const ROMAJI_QUIZ_DAILY_THEMES: readonly RomajiQuizDailyTheme[] = [
  { id: 'food-drink', title: 'Food & drink', topicIds: ['food-drink', 'restaurants-ordering', 'groceries-household'] },
  { id: 'introductions', title: 'Introductions & conversation', topicIds: ['greetings-politeness', 'introductions-people', 'questions-conversation', 'core-actions', 'core-descriptions', 'grammar-connectors', 'abstract-society'] },
  { id: 'people-family', title: 'People & family', topicIds: ['family-relationships'] },
  { id: 'home-belongings', title: 'Home & belongings', topicIds: ['home-objects'] },
  { id: 'hobbies-interests', title: 'Hobbies & interests', topicIds: ['hobbies-media'] },
  { id: 'time-routines', title: 'Time & routines', topicIds: ['numbers-quantities', 'daily-routine', 'time-dates-plans'] },
  { id: 'travel-directions', title: 'Travel & directions', topicIds: ['directions-places', 'travel-hotels'] },
  { id: 'transport', title: 'Transport', topicIds: ['transport-stations'] },
  { id: 'places-countries', title: 'Places & countries', topicIds: ['countries-languages'] },
  { id: 'shopping', title: 'Shopping', topicIds: ['shopping-prices', 'clothes-appearance'] },
  { id: 'weather-seasons', title: 'Weather & seasons', topicIds: ['weather-seasons'] },
  { id: 'nature-animals', title: 'Nature & animals', topicIds: ['nature-animals'] },
  { id: 'school-work', title: 'School & work', topicIds: ['school-learning', 'work-office'] },
  { id: 'feelings-health', title: 'Feelings & health', topicIds: ['health-body', 'feelings-opinions'] },
];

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
      ...(word.topicId?.trim() ? { topicId: word.topicId.trim() } : {}),
      ...(Number.isInteger(word.lessonNumber) && Number(word.lessonNumber) > 0 ? { lessonNumber: Number(word.lessonNumber) } : {}),
      ...(word.newlyUnlocked ? { newlyUnlocked: true } : {}),
    });
  }
  return [...words.values()];
}

export function resolveDailyRomajiQuizChallenge(
  words: readonly RomajiQuizWord[],
  date: string,
  storedRecord: unknown,
): RomajiQuizDailyChallenge | null {
  if (!isDateKey(date)) return null;

  const savedChallenge = restoreDailyChallenge(words, date, storedRecord);
  if (savedChallenge) return { ...savedChallenge, reused: true };

  const playableThemes = ROMAJI_QUIZ_DAILY_THEMES
    .map(theme => ({ theme, words: wordsForTheme(words, theme) }))
    .filter(candidate => createRomajiQuizQuestion(candidate.words, () => 0.5, new Set(), candidate.words) !== null);
  if (!playableThemes.length) return null;

  const daysSinceEpoch = Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 86_400_000);
  const selected = playableThemes[((daysSinceEpoch % playableThemes.length) + playableThemes.length) % playableThemes.length]!;
  return {
    record: {
      schemaVersion: 1,
      date,
      themeId: selected.theme.id,
      wordIds: selected.words.map(word => word.id).sort(),
    },
    theme: selected.theme,
    words: selected.words,
    reused: false,
  };
}

export function seededRomajiQuizRandom(seedText: string): () => number {
  let seed = 2_166_136_261;
  for (const character of seedText) {
    seed ^= character.charCodeAt(0);
    seed = Math.imul(seed, 16_777_619);
  }
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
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
  distractorWords: readonly RomajiQuizWord[] = words,
): RomajiQuizQuestion | null {
  const prompts = shuffle(words.filter(word => !excludedPromptIds.has(word.id)), random);
  for (const word of prompts) {
    const candidates = shuffle(distractorWords.filter(candidate =>
      candidate.id !== word.id
      && candidate.meaning !== word.meaning
      && candidate.romaji !== word.romaji,
    ), random);
    const distractors: RomajiQuizWord[] = [];
    const usedMeanings = new Set([word.meaning]);
    const usedRomaji = new Set([word.romaji]);
    for (const candidate of candidates) {
      if (usedMeanings.has(candidate.meaning) || usedRomaji.has(candidate.romaji)) continue;
      distractors.push(candidate);
      usedMeanings.add(candidate.meaning);
      usedRomaji.add(candidate.romaji);
      if (distractors.length === 2) break;
    }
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

function restoreDailyChallenge(
  words: readonly RomajiQuizWord[],
  date: string,
  storedRecord: unknown,
): Omit<RomajiQuizDailyChallenge, 'reused'> | null {
  if (!storedRecord || typeof storedRecord !== 'object') return null;
  const record = storedRecord as Partial<RomajiQuizDailyChallengeRecord>;
  if (
    record.schemaVersion !== 1
    || record.date !== date
    || typeof record.themeId !== 'string'
    || !Array.isArray(record.wordIds)
    || !record.wordIds.every(id => typeof id === 'string')
    || new Set(record.wordIds).size !== record.wordIds.length
  ) return null;

  const theme = ROMAJI_QUIZ_DAILY_THEMES.find(candidate => candidate.id === record.themeId);
  if (!theme || record.wordIds.length < 3) return null;
  const wordMap = new Map(words.map(word => [word.id, word]));
  const challengeWords = record.wordIds.map(id => wordMap.get(id));
  if (!challengeWords.every((word): word is RomajiQuizWord => Boolean(word && wordBelongsToTheme(word, theme)))) return null;
  if (!hasDistinctReadings(challengeWords) || !createRomajiQuizQuestion(challengeWords, () => 0.5, new Set(), challengeWords)) return null;
  return {
    record: { schemaVersion: 1, date, themeId: theme.id, wordIds: [...record.wordIds] },
    theme,
    words: challengeWords,
  };
}

function wordsForTheme(words: readonly RomajiQuizWord[], theme: RomajiQuizDailyTheme): RomajiQuizWord[] {
  const themedWords = words
    .filter(word => wordBelongsToTheme(word, theme))
    .sort((left, right) => left.id.localeCompare(right.id));
  return hasDistinctReadings(themedWords)
    && createRomajiQuizQuestion(themedWords, () => 0.5, new Set(), themedWords)
    ? themedWords
    : [];
}

function wordBelongsToTheme(word: RomajiQuizWord, theme: RomajiQuizDailyTheme): boolean {
  return Boolean(word.topicId && theme.topicIds.includes(word.topicId));
}

function hasDistinctReadings(words: readonly RomajiQuizWord[]): boolean {
  return new Set(words.map(word => word.romaji)).size >= 3;
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}
