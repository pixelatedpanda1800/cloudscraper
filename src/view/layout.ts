import { LOT_WIDTH } from '../sim/constants';

/** Where simulation tiles and decks land in the picture (GDD §3.1): a deck is
 *  48 pixels high and a bay of 48 pixels is eight tiles. y grows downward. */
export const TILE = 6;
export const DECK = 48;
export const BAY = 48;
export const LOT_X = 330;
export const LOT_END = LOT_X + LOT_WIDTH * TILE;
export const PIER = { x0: LOT_X - 30, x1: LOT_END + 30 };
export const W = LOT_END + LOT_X;
export const H = 530;
export const GROUND = 450;
export const SEA = 468;

export const tileX = (tile: number): number => LOT_X + tile * TILE;
/** The line people stand on for a floor; works for fractional floors. */
export const feetY = (floor: number): number => GROUND - floor * DECK;
export const toTile = (x: number): number => (x - LOT_X) / TILE;
export const toFloor = (y: number): number => Math.floor((GROUND - y) / DECK);

export const LANE_W = 28;
export const CAB_W = 21;
export const CAB_H = 40;
/** Left edge of a lift's lane. People board at the lane's middle. */
export const laneX = (shaftTile: number): number => tileX(shaftTile) - 5;
export const cabX = (shaftTile: number): number => laneX(shaftTile) + 4;
