import { PLOT_BAYS } from '../sim/constants';

/** Where bays and decks land in the picture (GDD §3.1): both are 48 pixels.
 *  y grows downward. */
export const DECK = 48;
export const BAY = 48;
export const LOT_X = 378;
export const LOT_END = LOT_X + PLOT_BAYS * BAY;
export const PIER = { x0: LOT_X - 78, x1: LOT_END + 78 };
export const W = LOT_END + LOT_X;
export const H = 530;
export const GROUND = 450;
export const SEA = 468;
export const HIGH_SEA = 439; // high water: shin deep on deck 1

export const bayX = (bay: number): number => LOT_X + bay * BAY;
/** The line people stand on for a floor; works for fractional floors. */
export const feetY = (floor: number): number => GROUND - floor * DECK;
export const toBay = (x: number): number => (x - LOT_X) / BAY;
export const toFloor = (y: number): number => Math.floor((GROUND - y) / DECK);

export const CAB_W = 21;
export const CAB_H = 40;
/** A spine is one bay wide and holds two tracks. */
export const cabX = (bay: number, track: number): number => bayX(bay) + 2 + track * 23;
