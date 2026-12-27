/** Structure of the simulation. Gameplay numbers live in tuning.ts.
 *  One timebase for everything (GDD §3.4): 20 ticks a second at 1x, and one
 *  day is 6 real minutes. A day starts at dawn, so tick 0 is the first dawn. */

export const TICKS_PER_SECOND = 20;
export const TICKS_PER_DAY = 7200;
export const TICKS_PER_HOUR = TICKS_PER_DAY / 24; // 300
export const DAWN_HOUR = 6;

/** The plot (GDD §3.1). Floor 0 is deck 1, the pier itself. x counts bays. */
export const PLOT_BAYS = 28;
export const FLOORS = 12; // decks under the Lid
export const SPINE_REACH = 6; // bays of deck a spine carries on either side
export const OVERHANG = 2; // outer bays that may stand over nothing
export const SPINE_GAP = 4; // least distance between two spines, in bays
export const TRACKS = 2; // lift tracks in one spine

/** Pier Nine: the hall and the old spine stub that runs through it. */
export const HALL_X = 11;
export const STUB_BAY = 13;
/** Where boats land and the city begins, in bays. */
export const LANDING_X = 9.4;

/** Shifts start this many ticks after dawn and last SHIFT_TICKS. */
export const SHIFT_START = [600, 3000, 5400] as const; // early, late, night
export const SHIFT_TICKS = 2400;
export const BELL_STEP = 300; // moving a shift bell: 15 seconds at 1x

/** A turn is six days: four shift days, a market day, a high-water day. */
export const TURN_DAYS = 6;
export const MARKET_DAY = 4;
export const HIGH_WATER_DAY = 5;

export const POWER_STEP = 100; // the power network settles every 5 seconds
export const POWER_STEPS_PER_DAY = TICKS_PER_DAY / POWER_STEP;
export const THINK_TICKS = 10; // how often a resting person decides what to do

/** Weight in people. A crate weighs as much as five (GDD §7.2). */
export const CRATE_WEIGHT = 5;
export const CRATE_SPACE = 4; // room it takes in a cab

export const MAX_PROMISES = 3;
export const UNDO_DEPTH = 10;
export const UNDO_TICKS = 2400; // two minutes at 1x to change your mind for free
