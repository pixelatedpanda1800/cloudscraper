import type { AgentRole, FacilityKind, ShaftType } from './sim/types';

/** What the player reads on screen. The simulation still uses the prototype's
 *  internal kinds; these names come from this game's world (GDD §4) and will
 *  be replaced by the real module table in roadmap step 4. */
export const MODULE_NAMES: Record<FacilityKind, string> = {
  lobby: 'Pier hall',
  office: 'Workshop',
  condo: 'Capsule lofts',
  fastfood: 'Noodle counter',
  hotel: 'Guest berth',
  housekeeping: 'Wash house',
  security: 'Warden post',
};
export const CONCOURSE_NAME = 'Concourse';

export const LIFT_NAMES: Record<ShaftType, string> = {
  standard: 'Lift',
  service: 'Crew lift',
  express: 'Through lift',
};

export const ROLE_NAMES: Record<AgentRole, string> = {
  officeWorker: 'Workshop hand',
  resident: 'Resident',
  staff: 'Crew',
  hotelGuest: 'Guest',
  housekeeper: 'Wash house crew',
};

export const glim = (n: number): string => `${Math.round(n).toLocaleString('en-US')} glim`;

/** Ground is deck 1, as in the design document (GDD §3.1). */
export const deck = (floor: number): string => `deck ${floor + 1}`;
