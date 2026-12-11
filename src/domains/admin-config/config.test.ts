import { describe, expect, it } from 'vitest';
import { DEFAULT_RUNTIME_CONFIG, parseRuntimeConfig, runtimeConfigSchema, validPublicUrl } from './config';

describe('live application configuration', () => {
  it('accepts a complete safe configuration', () => {
    expect(runtimeConfigSchema.parse(DEFAULT_RUNTIME_CONFIG)).toEqual(DEFAULT_RUNTIME_CONFIG);
  });

  it('falls back atomically when remote configuration is incomplete', () => {
    const parsed = parseRuntimeConfig({ schemaVersion: 1, features: { games: false } });
    expect(parsed).toEqual(DEFAULT_RUNTIME_CONFIG);
    expect(parsed).not.toBe(DEFAULT_RUNTIME_CONFIG);
  });

  it('limits owner-editable text before it reaches the interface', () => {
    expect(runtimeConfigSchema.safeParse({ ...DEFAULT_RUNTIME_CONFIG, announcement: { ...DEFAULT_RUNTIME_CONFIG.announcement, message: 'x'.repeat(281) } }).success).toBe(false);
  });

  it('keeps older published configurations compatible with default avatar limits', () => {
    const olderConfig: Record<string, unknown> = structuredClone(DEFAULT_RUNTIME_CONFIG);
    delete olderConfig.avatarUnlocks;
    expect(parseRuntimeConfig(olderConfig).avatarUnlocks).toEqual(DEFAULT_RUNTIME_CONFIG.avatarUnlocks);
  });

  it('keeps Romaji Recall enabled for existing published configurations', () => {
    const olderConfig = structuredClone(DEFAULT_RUNTIME_CONFIG);
    delete (olderConfig.features as Partial<typeof olderConfig.features>).romajiRecall;
    expect(parseRuntimeConfig(olderConfig).features.romajiRecall).toBe(true);
  });

  it('rejects unsafe avatar unlock limits', () => {
    expect(runtimeConfigSchema.safeParse({ ...DEFAULT_RUNTIME_CONFIG, avatarUnlocks: { ...DEFAULT_RUNTIME_CONFIG.avatarUnlocks, journeyGirlRhythmDays: -1 } }).success).toBe(false);
  });

  it('rejects executable links while allowing web and email destinations', () => {
    expect(validPublicUrl('javascript:alert(1)')).toBe(false);
    expect(validPublicUrl('https://kaishi.uk/help')).toBe(true);
    expect(validPublicUrl('mailto:help@kaishi.uk')).toBe(true);
  });
});
