# RISE FROM THE SUMP: Game Design Document

*v2.0 · 27 December 2026 · Replaces v1.1, which is kept at `docs/archive/game-design-document-v1.1.md`*

> **Status:** approved on 27 December 2026 as the version 1 design. Every number is still a starting value for playtesting. Sections 12 to 14 carry forward the July 2026 business decisions.
>
> **Title:** *Rise from the Sump* is the working title and may change. It holds the theme of the whole game: you build from the Sump at the bottom to the Clear sun at the top. See §16.

---

## 1. Vision

**One line:** Rise from the Sump: grow a neon tower out of a drowned city, through the smog and the rain, until it breaks into sunlight, using the weight of everything that falls to lift everyone who climbs.

**The world.** Harrow Sound flooded two generations ago. The city that remains lives on piers in the Sump, the drowned streets beneath the Lid, a permanent ceiling of smog. Rain falls above it all day and arrives below as brown drips. Nobody under forty has seen the sun. You are the **Steward**, elected by a residents' trust to build upward from an abandoned pier.

**Design pillars**

1. **Altitude changes everything.** Each band of the climb has its own light, weather, resources, people and problems. Deck 50 never plays like deck 5.
2. **What goes down pays for what goes up.** Lifts spend power climbing and return some when they descend loaded. Rain, crates and people are all weight. A good tower is a balanced one.
3. **Everyone is somebody.** Each person is simulated and visible. You see trouble in how people stand and walk before you read it in a panel.
4. **Every problem has an address.** Any complaint, shortage or outage can be clicked through to its cause.
5. **The tower is a community.** You advance by keeping promises to people, not by packing more of them in.

**Platform:** desktop browser, mouse and keyboard, single-player.

**Audience:** management players who like flow puzzles and strong atmosphere. Sessions of 20 to 60 minutes, and 15 to 25 hours for the full climb.

**Not in version 1:** multiplayer, mobile, free-to-play mechanics, mods, a free 3D camera, combat.

---

## 2. Core loop

- **Minute loop:** watch people and cargo move, spot a queue or a dark room, click to its cause, then build or retune.
- **Day loop:** dawn pays the accounts and prints the Tally, which names one thing that improved and one that is getting worse. You choose a promise to accept and build toward it.
- **Chapter loop:** meet a band's charter, break through to the next band, and face a new resource and a new kind of weather.
- **Whole game:** four bands, ending with one long night in which the tower must light the Beacon on its own.

**What keeps it tense:** every band makes something the other bands need. Growing taller gives you a better resource, further from the people who want it. The lift network is therefore never finished.

---

## 3. World structure

### 3.1 Grid and structure

- The tower is a side-on section on a grid of **bays**. One bay is 48 pixels wide and one **deck** is 48 pixels high. People are about 20 pixels tall. *The look test may change these sizes.*
- The plot is 28 bays wide. A finished tower is 64 decks tall.
- **Spines** hold everything up. A spine is a column one bay wide that carries lift tracks and supports decks up to 6 bays to either side. A wider tower needs another spine, which uses rentable space but adds lift capacity.
- You extend a spine first, then lay deck plating off it, then place modules on the plating. Nothing can float.
- An outer bay with nothing beneath it is an **overhang**. Up to 2 are allowed, and they are the best places to catch wind and rain.
- The **waterline** crosses deck 1. High water floods it for one day in every six.

### 3.2 The four bands

| Band | Decks | Light and accent colour | Weather | What it gives | What makes it hard |
|---|---|---|---|---|---|
| **Sump** | 1–12 | Sodium haze and signs; teal | Smog, drips, high water | Scrap and tidal power | Flooding, heat, noise |
| **Rainbelt** | 13–30 | Slate blue, lightning; violet | Constant rain, acid storms | Water | Corrosion, power surges |
| **Drift** | 31–48 | White-out, soft shafts of sun; rose | Cloud banks, strong wind | Wind power and clean signal | Low visibility, sway |
| **Clear** | 49–64 | Hard sun, stars; pale gold | Thin air, solar flares | Sunlight and fresh food | Cold nights, distance |

**The Lid** is a physical barrier between decks 12 and 13. Two softer boundaries follow: the **Cloudfloor** at deck 30 and the **Brightline** at deck 48. Crossing one is a set piece (§6).

### 3.3 The vertical trade

Four goods move through the tower as visible crates.

| Good | Made in | Wanted in | Used for |
|---|---|---|---|
| **Parts** | Sump, from scrap | Everywhere | Building above the Lid, repairs |
| **Water** | Rainbelt | Sump, Clear | Homes, cooling, crops |
| **Signal** | Drift | Sump, Rainbelt | Server halls, studios, forecasts |
| **Fresh** | Clear | Everywhere | Better food, health, trust |

Parts climb. Water and Fresh fall. That descending weight is what makes a tall tower affordable to run. Signal has no weight, but needs an unbroken cable up a spine.

### 3.4 Time

- One day lasts 6 real minutes at 1×, with speeds from 0.5× to 8× and a pause that allows building.
- A **turn** is six days: four shift days, a market day, then a high-water day.
- The tower runs three work shifts: early, late and night. You set the **shift bell** for each work module, so staggering start times is a real way to flatten a rush.
- **One clock rule:** the day is shown as Dawn, Day, Dusk and Night. Trips and waits are always shown in real seconds at 1×, everywhere in the game.

### 3.5 Starting plots

| Plot | Shape | Teaches or tests |
|---|---|---|
| **Pier Nine** | Flat pier, one old spine stub in the middle | The standard game and tutorial |
| **The Twins** | Two narrow piers 8 bays apart | Two spines joined by bridges |
| **Drowned Exchange** | Wide plot, decks 1 and 2 both below high water | Building off a flooded base |

**Example opening on Pier Nine**, around day 10. `S` is the spine.

```
deck 4   [loft][loft][loft] S [ bathhouse     ]
deck 3   [loft][loft][loft] S [noodle][stall]        
deck 2   [noodle][stall]    S [ fabricator    ]
deck 1   [grid tap][ pier hall     S          ][tide turbine]
~~~~~~~~~~~~~~~~~~~~~~~ waterline ~~~~~~~~~~~~~~~~~~~~~~~
```

The fabricator's heat rises to warm the bathhouse two decks up. Only a counter and a stall sit in between, and its noise spreads along deck 2, where no one sleeps.

---

## 4. Modules

Sizes are bays wide × decks high. Prices are in **glim**, the game's currency. Charge is power used per day.

### 4.1 Homes

| Module | Band | Size | Cost | People | Pays per day | Character |
|---|---|---|---|---|---|---|
| Capsule loft | Sump | 1×1 | 80 | 4 | 16 | Cheap and cramped; patience recovers slowly |
| Live-in workshop | Sump | 2×1 | 190 | 3 | 30 | Residents work at home, so no commute, but it is noisy |
| Courtyard cluster | Rainbelt | 4×2 | 900 | 18 | 95 | Shared court; neighbours lift each other's trust |
| Glasshouse home | Clear | 3×2 | 1,600 | 5 | 120 | Grows a little Fresh; hates being cut off |

### 4.2 Work

| Module | Band | Size | Cost | Jobs | Earns per day | Character |
|---|---|---|---|---|---|---|
| Repair stall | Sump | 1×1 | 120 | 3 | 26 | Mends worn modules within 3 decks |
| Fabricator | Sump | 3×1 | 300 | 6 | 70 | Turns scrap into Parts; hot and loud |
| Server hall | Rainbelt | 3×2 | 1,100 | 5 | 190 | Very hot; needs Water and Signal |
| Pirate studio | Drift | 2×1 | 700 | 4 | 80 | Broadcasts lift trust in one community you choose |
| Weather room | Drift | 2×1 | 800 | 4 | 0 | Longer, more accurate storm warnings |

### 4.3 Food and company

| Module | Band | Size | Cost | Seats | Earns | Character |
|---|---|---|---|---|---|---|
| Noodle counter | Sump | 1×1 | 150 | 8 | 1 per meal | Needs 2 staff present to open |
| Bathhouse | Sump | 3×1 | 380 | 14 | 2 per visit | Runs on waste heat; best patience recovery in the game |
| Listening bar | Rainbelt | 2×1 | 420 | 16 | 3 per visit | Loud at night; Signal crews love it |
| Market row | Rainbelt | 4×1 | 650 | 30 | Varies | Opens fully on market day; pulls crowds across the tower |
| Sky orchard | Clear | 5×2 | 2,200 | 24 | 2 per visit | Part farm, part park; makes Fresh |

Seats are real. When a venue is full, people queue, go elsewhere or give up, and they remember which.

### 4.4 Power, supply and care

| Module | Band | Size | Cost | Effect |
|---|---|---|---|---|
| Pier hall | Sump | 5×1 | Free | The tower's door to the city; one per plot |
| Grid tap | Sump | 1×1 | 100 | Buys up to 150 charge a day at 2 glim per 10; cannot feed decks above the Lid |
| Tide turbine | Sump, deck 1 | 1×1 | 300 | About 120 charge a day; more at high water |
| Battery vault | Any | 2×1 | 450 | Stores 400 charge for peaks and outages |
| Rain catch | Rainbelt, overhang | 2×1 | 350 | About 12 Water crates a day |
| Wind comb | Drift, overhang | 1×3 | 900 | About 350 charge a day, uneven |
| Sun sail | Clear, overhang | 3×1 | 1,200 | About 500 charge by day, none at night |
| Clinic | Rainbelt | 2×1 | 600 | Treats exhaustion and smog cough before people leave |
| Patch post | Rainbelt | 1×1 | 260 | Three wardens who fix leaks, sparks and corrosion |
| Drone dock | Rainbelt, overhang | 2×1 | 550 | Flies light crates outside the tower; grounded in storms |

### 4.5 Spill: heat rises, noise spreads, leaks fall

Modules affect their neighbours in directions a player can learn once and use forever.

- **Heat** moves up one or two decks. It ruins sleep but powers bathhouses and warms the cold Clear.
- **Noise** travels sideways along its own deck, and is stopped by a spine or an empty bay.
- **Leaks** fall straight down from worn or storm-damaged modules until something catches them.
- **Glow** from signs draws customers on the same deck and keeps nearby homes awake.

Good layouts use spill. A server hall under a bathhouse under a glasshouse is a small machine.

---

## 5. People, patience and trust

### 5.1 One person

Every person has a home or a workplace, a shift, a community and a **patience** value from 100 down to 0. Patience falls with waiting, crowding, broken promises, heat, noise and missed meals. It recovers at home, in company and fastest in a bathhouse.

**How it looks.** Characters stay in full colour. Posture and pace carry the message, supported by a small icon for anyone who can't read the pose.

| Patience | Body language | Icon |
|---|---|---|
| 70–100 | Upright, easy stride, chats in queues | None |
| 40–69 | Checks wrist, shifts weight, walks faster | Three dots |
| 15–39 | Slumped or pacing, arms crossed | Jagged line |
| 0–14 | Stops, sits down or turns back | Broken circle |

**Being stranded counts.** A person who cannot reach their destination loses patience as if waiting, complains by name and stops paying. An unreachable module earns nothing.

### 5.2 Five communities

| Community | Who they are | They want | They dislike |
|---|---|---|---|
| **Tidefolk** | Salvagers and boat families, first on the pier | Work near the water, cheap food, flood repairs | Being priced out or forgotten below |
| **Shiftworks** | Fabricators, cooks, cleaners, lift crews | Short trips, fair bells, bathhouses | Overlapping rushes |
| **Signal crews** | Broadcasters, coders, sound artists | Signal, late venues, uptime | Outages |
| **Lanternists** | Medics, teachers, carers | Clinics, quiet, Fresh for everyone | Neglected neighbours |
| **Highgrowers** | Farmers of the upper decks | Water, space, steady lifts | Isolation, waste |

Each community has a **trust** score from 0 to 100, starting at 40. It moves slowly each dawn toward its members' average patience, and jumps when a promise is kept or broken.

- **Above 70:** the community offers a perk, such as Tidefolk warning you a day early about high water.
- **Below 30:** members slow down, then hold a **sit-in** on a deck of their choosing, with their reason on the banner.
- **Below 15:** households begin to leave, telling you why.

### 5.3 Promises

Communities ask for specific things: *"A meal within five decks of the pump crews, by market day."* You may hold three promises at once. Accepting is optional. Keeping one adds 8 trust; breaking one costs 12. Promises are the tutorial, the side quests and the main route to trust.

### 5.4 Named characters

A small written cast lives in the simulation. They have homes and ride the lifts like everyone else.

| Character | Role | Voice |
|---|---|---|
| **Odalys Venn** | Pier boss who recruited you; guides the opening | Dry, practical, allergic to speeches |
| **Bram Okonjo-Reyes** | Lift engineer who talks to the machinery | Warm, technical, superstitious |
| **Suri Tallow** | Runs the first noodle counter; hears everything | Quick and nosy |
| **Dr. Anselm Wray** | Clinic lead who has counted every smog cough | Gentle and exact |
| **Juno Pell** | Pirate broadcaster; narrates your failures on air | Mocking until it matters |
| **Mirela Osk** | Highgrower who remembers a story about the sun | Patient and stubborn |
| **Corwin Slate** | Agent for Meridian Grid, which sells you power | Courteous, always has a contract |
| **Moth** | The tower's old maintenance drone; delivers alerts | Short, literal, accidentally funny |

**Regulars:** the game also notices ordinary simulated people. Someone who has ridden the same lift for 30 days, or survived three storms, gains a name tag and a line in the Tally.

---

## 6. Progression: charters

Population is never a goal. Each band has a **charter** with three tests, one for each dial at the top of the screen: **Power**, **Flow** and **Trust**. Tests can be passed in any order, and progress is always visible.

| Charter | Power test | Flow test | Trust test | The breakthrough |
|---|---|---|---|---|
| **1. Under the Lid** | Make half your own charge for 2 days running | 85% good trips for 2 days | Tidefolk and Shiftworks at 55 | Raise the **Lidbreaker**, a crown built from 60 Parts, and drive it through the smog |
| **2. The Long Rain** | Ride out a named storm with no unplanned outage | 40 Water crates a day reach the Sump | Any three communities at 60 | Seal the outer skin and pass the Cloudfloor in a single night |
| **3. Drift** | Buy nothing from Meridian Grid for a full turn | 85% good trips among journeys over 20 decks | Sign the **Compact**: any four communities at 65 | Climb blind through white-out using only sound and signal lamps |
| **4. Clear** | Store enough charge for a night | Fresh reaches every occupied band daily | All five communities at 70 | Light the **Beacon** |

A **good trip** finishes within 20 seconds at 1×, plus 1 second for every 2 decks travelled.

**Clauses.** Signing a charter lets you add one permanent rule from a pair, so towers differ between runs.

| Charter | Choose one | Or |
|---|---|---|
| 1 | *Open Pier:* more newcomers and trade | *Own Boats:* cheaper Parts, slower arrivals |
| 2 | *Rain Commons:* free water, higher trust | *Rain Rights:* water sells to the city |
| 3 | *Quiet Hours:* homes ignore venue noise | *Bright Nights:* venues earn more after dark |

**The ending: the Long Night.** The Beacon is not a room to buy. It is a task for the whole tower. From dusk to dawn it draws heavily on stored charge, while Parts, Water, Signal and Fresh must keep arriving at the top. Communities that trust you volunteer to help. Those that don't stay home. At dawn, other lights answer across Harrow Sound. Failing costs nothing but the night, and the report says what ran out.

**After the ending:** keep building, or start another plot with harder weather.

---

## 7. The lift network

Lifts are the deepest system. The player designs **lines**, much like a small transit map stood on its end.

### 7.1 Spines, tracks and lines

- Each spine has **two tracks**. A track can be split into sections, with one line per section.
- A **line** has a set of stops, a number of cabs and a behaviour. You draw it by dragging along the spine and clicking decks on or off.
- Cabs on one track cannot pass each other, so long lines with many stops slow themselves down.
- There is no fixed limit on cabs. Each spine has a **draw limit**, the most charge it can supply at once. Too many cabs climbing together will dim the lights and slow every cab.

### 7.2 Weight and return

- Lifting one person one deck costs 0.1 charge. A crate weighs as much as five people.
- A descending load returns 60% of what lifting it would have cost.
- The line panel shows **spent** and **returned** side by side.

As a guide, 4,000 people making one climb and one descent a day, averaging 28 decks each way, use about 4,500 charge after returns. Sending 400 Water crates down 22 decks gives back about 2,600, more than half of it. Rain really does run the tower.

### 7.3 Line behaviours

| Behaviour | What it does | Best for |
|---|---|---|
| **Sweep** | Runs end to end, stopping where asked | Short, busy sections |
| **Shuttle** | Runs between two stops only | Crossing a band quickly |
| **Freight** | Crates only, waits for a full load | Water down, Parts up |
| **Balance** | Holds a climbing cab briefly until another descends | Saving charge off-peak |
| **Pooled** *(Charter 3)* | Groups riders by destination | Large towers with less hand-tuning |

### 7.4 Interchanges

Any deck where two lines stop can be an **interchange**, wherever the player wants one. Without a built concourse, changing lines means a crowded corridor and lost patience. A concourse (3×1, 400 glim) gives waiting room, signs and space for a counter. Good interchanges become the tower's town squares.

### 7.5 Other ways to move

- **Ramps** (40 glim) join neighbouring decks and are free to run.
- **Sky bridges** cross up to 8 bays between two parts of a tower. They sway in the Drift, where high wind closes them.
- **Outriders** are exterior cabs: cheap, fast and beautiful, with the best view in the game. Storms stop them.
- **Drones** carry single crates and never people.

### 7.6 Tools for understanding

A live flow overlay, a queue view, a wait graph for each line, a "worst journeys" list and a ghost view that replays any person's trip from today.

---

## 8. Economy, weather and events

### 8.1 Money

- **Start:** 1,500 glim, an empty Pier Nine and one spine stub. There is no prebuilt tower.
- **Income:** homes and workplaces pay every dawn. Venues earn per visit. Spare goods sell to the city at the pier.
- **Costs:** construction, charge bought from the grid, wages for care modules, and repairs.
- **Removing a home** costs a rehousing payment of 10 days' rent per household, plus trust. Homes are never sold outright, so there is no build-and-sell loop.
- **Undo** covers the last 10 builds. Anything removed within a day of building returns 80%.
- **Grid advances:** Corwin Slate will lend 500 glim against 600 repaid over 10 days. Until it is repaid, grid charge costs 10% more. Running out of money means Meridian takes over one deck until you buy it back. It never ends the game.

**Pacing rule:** the player can afford something meaningful every 5 minutes at 1×.

**Opening check.** A simple spreadsheet-style model of these prices spends 1,330 glim on a four-deck opening and earns about 115 glim on day 1, 250 on day 5 and 530 on day 10. It fills the Sump's 12 decks around day 18, or about 110 minutes at 1× and 36 at 3×. One day, the sixth, passes without a purchase. After the band fills, money piles up quickly, so breakthroughs and later bands must absorb it. The model ignores queues, unhappy tenants and events, so real play will be slower.

### 8.2 Weather is a system

Each band has its own weather, forecast on a strip beside the tower. Weather always changes play as well as the picture. Rain fills catches and corrodes metal. Wind makes power and closes bridges. Cloud hides exterior lifts. Sun makes power and overheats unshaded decks.

### 8.3 Events

Every event is announced, offers a choice and leaves something good behind when handled well. Players pick **Gentle**, **Standard** or **Wild** intensity.

| Event | Band | What happens | Your choices | If handled well |
|---|---|---|---|---|
| **High water** | Sump | Deck 1 floods for a day | Shutter it, or run turbines at full output | Extra charge and drifting scrap |
| **Brownout** | Any | Demand passes supply; you pick what goes dark | Shed decks, drain batteries, or pay the grid | Trust from those you kept lit |
| **Acid storm** | Rainbelt | Exterior modules corrode; outriders stop | Seal, repair as it happens, or sacrifice a catch | Washed-clean signs glow brighter for days |
| **Signal hack** | Drift | A line starts obeying someone else | Trace it, cut the cable, or let Juno negotiate | A new line behaviour, briefly |
| **Drone swarm** | Rainbelt and up | Lost courier drones nest on warm walls | Lure them with heat, or adopt them | Free drone deliveries |
| **White-out** | Drift | Overlays and long views vanish for a night | Slow the lines, or trust the lamps | Calm; patience recovers faster |
| **Solar flare** | Clear | Sun sails spike and may trip | Unplug, or gamble on storing it | A huge charge windfall |
| **Block party** | Any | A happy deck celebrates | Fund it, steer it, or ask for quiet | Trust, and friendships between communities |

---

## 9. Comfort and fairness

- Pause and build at any time. No timers that reward leaving the game open.
- Every warning gives its cause and a button that goes there.
- Autosave each dawn, when the tab is hidden and on closing. Three tower slots.
- Settings for reduced flashing, reduced weather, lighting quality, text size, remappable keys and reduced motion.
- No information is carried by colour or sound alone.
- Each dawn is a natural stopping point.

---

## 10. Art, writing and sound

### 10.1 Art

Hand-made pixel art lit by real, moving light. Sprites stay crisp while light, rain and haze provide depth.

- **Base palette:** ink blue, wet concrete and oxidised steel, plus one accent colour per band (§3.2). Red and amber are kept for warnings.
- **Light is information.** Vacant rooms are dim, unpowered rooms are dark, and busy ones spill colour onto the street.
- **Materials by height:** patched iron and tarpaulin, then wet concrete and tiled skins, then pale composite and cable, then glass, brass and leaves.
- **Shape language:** the tower looks grown rather than designed. Rounded capsule windows, bundled cables, cloth awnings and hand-painted signs in an invented script.
- **Characters:** each community has its own silhouette. Tidefolk wear waxed capes, Shiftworks carry tool rolls, Signal crews wear bright headsets, Lanternists carry a clipped lamp and Highgrowers wear wide woven hats.
- **The big moments:** the first shaft of sunlight through the broken Lid should be the image people remember.

### 10.2 Writing

Plain, dry and kind. Short lines. No lore dumps. Problems are stated by people, not by the system.

- *Odalys, at the start:* "It's a pier, a pipe and a promise. I've started with less."
- *Moth, brownout:* "Deck nine is dark. Deck nine has noticed."
- *Bram, on lifts:* "She'll carry you up for nothing if you send enough rain down."
- *A complaint:* "Waited 26 seconds for Line B at deck 7. Missed the shift bell."
- *Juno, on air:* "Good evening to everyone except whoever routed the water through the bar."
- *Breaking the Lid:* "Oh. It's *blue*."

### 10.3 Music

The score is a single original piece that gains instruments as the tower climbs. Zooming or scrolling between bands crossfades the layers.

| Band | Sound |
|---|---|
| Sump | Slow dub pulse, detuned upright piano, hull creaks, dripping percussion |
| Rainbelt | Brushed drums that follow the rain, bowed bass, warm analogue synths |
| Drift | Held choir vowels, glass tones, long silences |
| Clear | Plucked strings, soft brass, the Sump melody played in a major key for the first time |

**The mix reflects the tower.** Smooth flow tightens the rhythm. Growing queues loosen it slightly. Brownouts drop the electric instruments and leave the acoustic ones. The Long Night brings every layer together.

**Informational sounds:** each line has its own two-note arrival chime, chosen to sit in key. Alerts, promises and milestones have distinct sounds with visual equivalents. Sounds are recorded or synthesised for this game.

---

## 11. Interface

The tower fills the screen. Panels are ordinary web interface elements over the scene, so text stays sharp.

```
+----------------------------------------------------------------+
| POWER o   FLOW o   TRUST o      Dusk, day 14    1,240 glim      |
+------+-----------------------------------------------+---------+
| B    |                                               | Promises|
| u    |                                               | (max 3) |
| i  W |                 THE TOWER                     +---------+
| l  e |                                               | Inspector|
| d  a |                                               | opens on |
|    t |                                               | click    |
|    h |                                               |          |
|    e |                                               |          |
|    r |                                               |          |
+------+-----------------------------------------------+---------+
|  pause 1x 3x 8x    overlays: flow power spill trust goods       |
+----------------------------------------------------------------+
```

- **Altitude strip:** the weather strip on the left doubles as a map of the tower. Click a band to go there.
- **Inspector:** click anyone or anything. It opens with what is wrong, why, and a link to the cause.
- **Line editor:** choosing a spine fades the rest of the tower and shows its lines as coloured routes.
- **The Tally:** the dawn summary, one screen, written as a neighbourhood newsletter.
- **Keys:** space pauses, 1 to 4 set speed, B builds, L opens lines, X removes, Tab cycles overlays.

**First ten minutes:** Odalys asks for a spine, a deck, a first loft and a lift line. The first resident steps off a boat within 60 seconds of the first loft. The first promise arrives on day 2, and the first shared rush on day 3.

---

## 12. Technical architecture

**Client:** TypeScript with three.js on WebGL 2, using a fixed side-on camera and lit sprites. The deterministic simulation runs at 20 steps a second in a Web Worker and sends snapshots to the renderer. WebGPU is a later option.

**Scale:** a finished tower is expected to hold 3,000 to 5,000 people. The 10,000-person, 60 frames a second target stays as the stress test.

**Server, saves and accounts (carried forward from v1.1):**

- Node.js and TypeScript, PostgreSQL and Redis on managed hosting, sharing the simulation code.
- Server-held saves made of snapshots plus an action log, with the last several kept for rollback. The server can replay the log to check a save.
- A 24-hour encrypted local cache covers dropped connections. The server wins conflicts.
- Purchase first: Paddle checkout creates the account and a magic link signs the player in. Google or Apple sign-in can be linked later.
- 14-day refunds. A refund removes access, and saves are deleted after a 7-day buffer.

---

## 13. Monetisation

One-time purchase with no microtransactions, adverts or subscription. Price is still open, with a working range of $10 to $20.

**Free demo:** the first six decks of the Sump, with no account and nothing saved. It ends as the tower first touches the underside of the Lid. Buying the game imports that tower into the first save slot.

**Main commercial risk:** paid browser games are unproven. The demo and a later Steam version of the same code are the mitigations.

---

## 14. Roadmap

| Step | Scope | Done when |
|---|---|---|
| **1. Look test** | One lit three.js scene: six decks, one line, 200 people, rain | It looks right and holds 60 frames a second on a thin, fanless laptop |
| **2. Solid simulation** | Fix the bugs found in the review | Each fix has a test |
| **3. Connect** | Simulation in a worker, new renderer, zoom and pan | Everything possible today works in the new view |
| **4. Sump** | Empty pier, spines, lines, Sump modules, patience, trust, promises, Charter 1, sound, menus | A stranger plays 30 minutes unaided and can explain why someone is unhappy |
| **5. Rainbelt** | Water, weight and return at scale, storms, Charter 2 | Rain visibly pays for lifts, and players notice |
| **6. Drift and Clear** | Remaining modules, events, clauses, the Long Night | A full climb is possible and the pacing rule holds |
| **7. Release** | Accounts, payments, server saves, demo, beta with free keys | Demo to purchase to second device works |

**Cut line:** if time runs short, ship Sump and Rainbelt as a complete game ending at the Cloudfloor, and add the rest later.

---

## 15. Risks

| Risk | Severity | Response |
|---|---|---|
| Weight and return is hard to grasp | High | Teach it in the Sump with one crate line; show spent and returned on every line |
| Too many systems at once | High | One new resource per band; nothing appears before its chapter |
| Lit pixel art misses the frame rate | High | The look test comes first; fewer moving lights is the first cut |
| Written cast costs more than planned | Medium | Eight characters, short lines, no voice acting |
| Drifting back toward older tower games | Medium | The originality rules in §16 |
| Paid browser conversion | High | Demo first, Steam version ready |

---

## 16. Decisions and open questions

**Carried forward from July 2026:** one-time purchase, Paddle, purchase-first accounts, free demo with import, 14-day refunds, 24-hour offline cache, free beta keys, solo developer with Claude.

**Decided 27 December 2026**

1. The game is an original work with its own setting, progression, modules, events, cast and sound.
2. three.js replaces PixiJS.
3. Charters replace population-based ratings.
4. Player-drawn lines on spines replace the previous elevator types and placement rules.
5. Daily payments replace quarterly rent, and homes are no longer sold.
6. The working title changes from CloudScraper to Rise from the Sump, and the lowest band is named the Sump to match. The old title was too close to [Cloudscrapers](https://www.gamespress.com/Cloudscrapers-Launches-on-Steam-This-September-Demo-Available-Now), a tower-building game released on Steam on 14 September 2026.

**Originality rules.** A new module, event or rule must come from this world: its water, weather, weight or communities. If the best argument for an idea is that another tower game had it, leave it out. No names, numbers, layouts, art, sound or text are taken from other games.

**Open questions**

1. **Final title.** A quick web search on 27 December 2026 found no game called Rise from the Sump, though there is an unrelated one called [Sump](https://steambase.io/games/sump/info). A trademark search and domain check are still needed before launch.
2. **Price.** Decide during beta.
3. **Bay and people size.** Settle after the look test.
4. **Demo length.** Is six decks enough to want more?

---

## 17. What this changes in the current code

| Today | Becomes | Size of change |
|---|---|---|
| Timebase, seeded randomness, action log, tuning system | Unchanged | None |
| Stress from 0 to 100 | Patience, which is 100 minus stress | Small |
| Satisfaction per unit | Kept per module, and feeds community trust | Medium |
| Tile grid and fixed roof | Bays, spines and floor construction | Large |
| Three elevator types | Lines with stops, cabs and behaviours; the existing cab control becomes Sweep | Large |
| Lobby zones | Player-placed interchanges | Medium |
| Current room list | The module table in §4 | Large, but mostly data |
| Quarterly rent and sale price | Daily payments | Small |
| Rating gate on population | Three charter tests | Medium |
| No goods or power | Crates, charge, draw limit and returns | Large and new |

Build order: spines and floors, then lines, then Sump modules, then charge, then promises and Charter 1.
