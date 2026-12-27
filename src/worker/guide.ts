import { canSign, crownReady } from '../sim/charter';
import { isHome } from '../sim/spill';
import type { ModuleKind, SimState } from '../sim/types';

/** Odalys talks the player through the first days (GDD §11). Every step is read
 *  from the tower itself, so building out of order simply skips ahead. */
export function guideStep(s: SimState): { key: string; text: string; hint: string } | null {
  const has = (k: ModuleKind) => s.modules.some((m) => m.kind === k), top = Math.max(...s.spines.map((p) => p.top));
  const say = (key: string, text: string, hint: string) => ({ key, text, hint });
  if (s.charter.stage === 'through') return null;
  if (s.charter.stage === 'signed') {
    if (!has('crown')) return say('raise', 'One of those spines has to touch the Lid. Then we bolt the crown on.', top < 11 ? 'Extend a spine to deck 12, then open the charter to raise the Lidbreaker.' : 'Open the charter and raise the Lidbreaker.');
    if (crownReady(s)) return say('drive', 'Everyone’s stopped work to look up. Go on, then.', 'Open the charter and drive the Lidbreaker through the Lid.');
    return say('fit', 'Sixty Parts, all of them by lift. Weight going up costs, so mind the charge.', 'Fabricators send Parts to the Lidbreaker. A freight line on a spare track helps.');
  }
  if (canSign(s)) return say('sign', 'Power, flow and trust. I didn’t think we’d do it either.', 'Open the charter and sign it.');
  if (top < 2) return say('spine', 'It’s a pier, a pipe and a promise. I’ve started with less.', 'Choose Spine, then click deck 3 above the old stub. Spines hold everything up.');
  if (s.plates.every((p) => p === 0)) return say('plate', 'A spine on its own is only a chimney. Give it floors.', 'Choose Deck, then drag along decks 2 and 3 beside the spine.');
  if (!s.modules.some(isHome)) return say('loft', 'There are families on rafts out there. Give one a door.', 'Choose Capsule loft and place it on your new deck.');
  if (s.lines.length === 0) return say('line', 'They’ll not thank you for the climb.', 'Choose Lift line, then drag up the spine from deck 1.');
  if (!has('tap') && !has('turbine')) return say('power', 'It’s dark up there. Meridian will sell us charge. They sell everybody charge.', 'Place a Grid tap on deck 1, or a Tide turbine if you can pay for it.');
  if (!has('noodle')) return say('noodle', 'Suri Tallow wants a counter, and I want to stop hearing about it.', 'Place a Noodle counter. It needs a lift or ramp so its crew can reach it.');
  if (s.modules.filter(isHome).length < 6) return say('homes', 'Rent comes at dawn. So do the bills. More doors, please.', 'Add lofts until six homes stand. Lay more deck if you run out of room.');
  if (!has('stall')) return say('stall', 'Things wear out by the water. So do people, but we can fix the things.', 'Place a Repair stall within three decks of everything else.');
  if (s.promises.some((p) => !p.accepted) && !s.promises.some((p) => p.accepted)) return say('promise', 'They’ve asked you for something. Say yes only if you mean it.', 'Read the promise on the right. Keeping one earns trust. Breaking one costs more.');
  if (!has('fabricator')) return say('fab', 'Real work now. Bram has a fabricator crated up and nowhere to put it.', 'Place a Fabricator low down, away from homes. It is hot and loud.');
  if (!has('turbine')) return say('turbine', 'The tide comes twice a day and never sends a bill.', 'Place Tide turbines on deck 1. The charter needs half your charge to be your own.');
  if (!has('bathhouse')) return say('bath', 'All that heat going up. Somebody should sit in it.', 'Place a Bathhouse one or two decks above a fabricator.');
  if (s.lines.length < 2 && s.agents.length > 60) return say('second', 'Listen to that queue. One line can’t do it all.', 'Click a spine to see its lines. Add cabs, or draw a second line on the other track.');
  return say('charter', 'Three tests: power, flow, trust. Then we see about that ceiling.', 'Click a dial at the top to see what each test needs.');
}
