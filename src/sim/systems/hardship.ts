import type { World } from '../model';

/**
 * The world's hardship (0.4.0, step 9), as a multiplier on how often
 * sickness, plague and curses strike: gentle halves them, harsh brings more.
 */
const HARDSHIP = { gentle: 0.5, normal: 1, harsh: 1.6 } as const;

export function hardshipOf(world: World): number {
  return HARDSHIP[world.settings.hardship ?? 'normal'];
}

/** Curses scale less steeply: a harsh world brings more, but not so many as to swamp it. */
const CURSE_HARDSHIP = { gentle: 0.5, normal: 1, harsh: 1.4 } as const;

/** How likely a curse is to strike, at a source's usual chance, in this world. */
export function curseOdds(world: World, chance: number): number {
  return Math.min(1, chance * CURSE_HARDSHIP[world.settings.hardship ?? 'normal']);
}
