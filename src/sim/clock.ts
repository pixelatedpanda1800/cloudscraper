import { DAWN_HOUR, HIGH_WATER_DAY, MARKET_DAY, TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_SECOND, TURN_DAYS } from './constants';
import { hashJitter } from './rng';

export const dayOf = (tick: number): number => Math.floor(tick / TICKS_PER_DAY);
/** Ticks since this day's dawn. */
export const dayTick = (tick: number): number => tick % TICKS_PER_DAY;
export const hourOf = (tick: number): number => (DAWN_HOUR + dayTick(tick) / TICKS_PER_HOUR) % 24;
export const turnDay = (day: number): number => day % TURN_DAYS;
export const isMarketDay = (day: number): boolean => turnDay(day) === MARKET_DAY;
export const isHighWater = (day: number): boolean => turnDay(day) === HIGH_WATER_DAY;

/** The one conversion for showing a wait or trip to the player: real seconds
 *  at 1x speed (GDD §3.4). Never show these in game-clock time. */
export const ticksToSeconds = (ticks: number): number => ticks / TICKS_PER_SECOND;

/** The Sump's own weather (GDD §8.2). Haze is ordinary. Thick smog wears down
 *  everyone who goes outside. Drips from the Lid rust the topmost modules. */
export type SumpWeather = 'haze' | 'smog' | 'drips';
export function weatherOn(seed: number, day: number): SumpWeather {
  if (day < 2) return 'haze';
  const roll = hashJitter(seed, day, 0, 90);
  return roll < 0.4 ? 'haze' : roll < 0.7 ? 'drips' : 'smog';
}
