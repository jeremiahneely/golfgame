# Realm Golf+

A realistic 3D golf game for the browser. It plays real courses, each one a continuous course built from public elevation, lidar and map data.

```sh
npm install
npm run dev      # play at the address it prints
npm test         # everything, in two to three minutes
npm run build    # type check, then a static site in dist/
```

Add `?q=low`, `?q=medium`, `?q=high` or `?q=ultra` to the address to fix the graphics quality; otherwise the game uses the choice in Settings, Graphics. `?course=<id>` opens the menus at a course. `?bench` times each part of the WebGPU picture, and the loading, nine seconds into a hole and leaves the answer on the screen after most of a minute. The whole picture is timed again after every part, because a phone slows down as it warms up, and each part is set against the whole just before and after it. Frames follow each other without a pause and the eye walks meanwhile, as in play. Its last line is for stutters: it runs and looks about, and tells the slowest frames. `?helpers=0` opens a course without the background helpers that build shaders in Safari, and `?helpers=4` keeps four at work whether or not they help. `?manual` stops the frame loop and exposes `window.golf` for scripted play; with a course it goes straight to the 1st tee, or to one hole with `&hole=<n>`. With the frame rate on show, a tap on it runs a check of some 20 seconds while the game is slow: how fast the processor and the graphics chip are by themselves against when play began, and how often the same picture comes as in play, without the controls, out of sight and at half the pixels (`checkup` in `bench.ts`).

## Hosting

The build is a plain static site, so any static host works for everything but playing with friends, which needs the small Worker in `worker/`. `wrangler.jsonc` describes both for Cloudflare Workers. Only `/api/*` runs the script, so ordinary visits never use the account's daily Worker requests. To put it there, import the repository under Workers & Pages with the build command `npm run build`; each push to `main` then publishes. `npx wrangler deploy --dry-run` checks the setup without publishing. The page asks search engines not to list it.

## Layout

- `src/physics` ball flight, bounce, roll and shot execution, in SI units with no rendering code
- `src/course` course data, ground lookups, tree positions, and each hole's tees, pins and line of play
- `src/actors` the golfer (skinned body, inverse kinematics, swing, walk and run), clubs and cart
- `src/render` three.js scene; `src/render/gpu` the same scene for WebGPU
- `src/menu` everything before and after play: title, course choice, round setup, golfers, records and settings
- `src/game` planning, caddie, swing, third-person movement, sound, scoring, cart crashes and the screens during play
- `src/net` the connection to a room of friends, and `worker` the room itself
- `tools` scripts that make the files in `public/assets`

## Menus

Courses are chosen on a globe (`src/menu/globe.ts`), a satellite picture drawn by one small shader. From afar it pins regions (West Coast, Southwest, Great Plains, Scotland); tapping one comes closer and pins the places in it, and tapping a place lists its courses. The bar at the foot turns it between North America, Europe and Asia Pacific. The tiers are fixed and named by hand in `WORLD` in `src/menu/places.ts`. A new course joins the nearest place within its reach once `npm run assets:menu` has run. A course somewhere new needs a line there, which `test/places.test.ts` asks for. `src/start.ts` holds the game's large downloads back until the earth's pictures are in (`earth-small.webp` shows first, `earth.webp` replaces it). The picture is NASA's Blue Marble (public domain, from Wikimedia Commons, "Whole world - land and oceans") with Natural Earth's state and country borders drawn on by `tools/earth.py`.

The title screen stays short: Continue when there is something to continue, Play now, Multiplayer, and a quiet row for Records and Settings, none with a line of explanation. The golfer is chosen on the round setup and multiplayer screens. A new kind of play goes in the tabs above the courses (Round, Tournament, One hole, Practice), not on the title.

`src/start.ts` opens the menus at once and fetches the 3D game (`src/main.ts`) behind them. A course is only fetched when a round on it starts, and stays in memory behind the menus so the next round there starts at once. The menus know each course from `src/menu/menu-data.json` (scorecard, how far each golfer hits it there) and draw its map from its own file in `src/menu/maps/`, fetched when the course is looked at. Both are written by `npm run assets:menu`. Run that after changing a course, a golfer or the ball flight; a test fails when it is out of date. The pictures in `public/menu` are taken in the game by `tools/menu-pictures.mjs` and graded by `tools/menu-pictures.py`; a new course needs a line in the first. They are drawn with WebGPU at Ultra: `view` shows the course's signature hole and is also cut down to its thumbnail. `MENU_SHOTS=view,view-tall MENU_SCALE=2` takes just those, at twice the size for smooth edges. `src/style.css` holds one set of colours and parts for the menus and the controls during play.

## Courses

To add one, follow [docs/adding-a-course.md](docs/adding-a-course.md); friends send theirs as pull requests, as [CONTRIBUTING.md](CONTRIBUTING.md) says, and [docs/reviewing-a-course.md](docs/reviewing-a-course.md) is for whoever checks them. `node tools/course-check.mjs <id>` lists what a course still lacks.

Each course is a small Python file in `tools/courses`, described in `tools/courses/README.md`. `tools/fetch_course.py <id>` reads it, downloads the survey data and writes its ground, its data and the card the course picker finds. `src/courses/<id>.ts` can add landmarks. `COURSE=<id> npx vitest run every-course` tests one course alone. What has to be true of any course is in `test/every-course.ts`, its scorecard goes in `test/cards.ts`, and what is true of that course only goes in `test/courses/<id>.ts`.

## Weather, pins and course conditions

These are three separate choices, along with the time of day.

- **Weather** (`src/course/weather.ts`) is drawn from what a course really gets. `tools/climate.py` reads six years (2018 to 2023) of hourly reports from the airport nearest each course, out of NOAA's Integrated Surface Database (public domain), and writes `src/course/climate.json`: how common each kind of weather is in each part of the day over the months a course is played, which way the wind blows in it before and after noon, how hard, and the usual temperatures. The menus only offer what a course really sees. Snow and frost are offered where winter brings them. `rollDay` draws a day, and `weatherAt` says what it is like at each hole.
- **Time of day.** Each hole takes a quarter of an hour, so the sun, the light, the temperature and the wind change during a round, fog lifts and frost thaws. The last putt always drops before dark. LaFortune's par 3 and Shadow Creek at Night stay under their lights, and Balloon Fiesta Park stays at the mass ascension.
- **Pins** are easy, fair, hard or Sunday. Each green ranks its own five spots by how near the edge and the trouble they are.
- **Conditions** are how the course was set up: poor, soft, normal, firm or fast. Poor is a course left to go to seed: see [below](#a-course-in-poor-condition). The weather works on top: rain slows and softens greens, wet grass holds the ball back, snow stops it, frozen ground throws it on.
- **Tournaments** make the pins harder from day to day; the weather is drawn anew each day. Tee times are given out, morning and afternoon halves swap before the cut, and the leaders go last at the weekend.

`src/render/sun.ts` holds what stands over a course at the moment as numbers that both renderers share, so a change of weather never builds a shader. The sky is the same photograph, turned and stretched until its sun stands where the real one does, with clear blue or a closed cover of cloud laid over it. Snow, frost and water lie on every lit material (`weatherOn` in `actorShadow.ts`, `lies` in `gpu/material.ts`), but not on people; what falls is `falling.ts`.

**A new course** needs its id in `PLACES` in `src/course/weather.ts`, or the tests fail. Somewhere with a climate of its own also needs a line in `tools/climate.py` with the nearest station; run `python3 tools/climate.py` after.

Estimated: how the cloud over New Zealand is divided, because its station does not report it, and how much each kind of weather changes the greens and the ground.

### A course in poor condition

Dead patches with bare soil at their hearts, clumps of weeds and lumps cover the short grass, the same ones for everybody on every visit. `src/course/blight.ts` says where, in whole-number hashing written three times (TypeScript for the ball, GLSL and WGSL for the picture), so what a player sees is what the ball meets. Change all three together, and raise `VERSION` in `src/net/protocol.ts`.

- **Rolling:** lumps tilt the ground under the ball, weeds grab it and bare soil lets it run. The caddie's line for a putt reads the slope but not the lumps.
- **Landing:** a ball kicks off at random, a little anywhere and a lot in a patch. Bare soil bounces it on, weeds deaden it. The shot pattern allows for this.
- **Looks:** the whole course is drawn as kept to no more than about 1.5 stars. Pitch marks stay unmended.

Tournaments are never played on one. All the numbers are guesses, tuned by feel and not measured.

## Leaderboard

Every finished round goes on one board for all friends, under Leaderboard on the main menu. A card has the name typed on that device, the course, holes, tees, golfer (handicap), conditions, caddie help, score, and what was spent on food and drink. The caddie's help is fixed from the first shot of a round to its last. Rounds with a hole picked up, single holes, practice and mini golf stay off. The board has three views: the best rounds on one course, the last 10 to 100 finished on any course, and all of them, in order of score to par or of money spent. The last two come a page at a time. Money is shown as it was paid and put in order by rough dollar rates in `src/net/card.ts`. The last screen of a round also has `Share`, which gives a few lines of squares and a link to the game.

The board is a second Durable Object (`worker/board.ts`); `src/net/card.ts` holds the card's rules for both ends, and `src/net/board.ts` keeps rounds on the device until they can be sent. Scores come from each player's own game, so it trusts friends. Nothing removes an entry.

### Cart path time trials

On a round played alone, driving off from the first tee before hitting a shot starts a time trial. Nothing asks: a start gate, a clock, a map and a speedometer appear once the cart moves, with a button to put them away until the first gate is driven through. `src/course/loop.ts` works out the route when the golfer first walks off the tee, past every tee and green in turn. It follows the cart paths and crosses the grass only where the mapped paths stop, with a gate at both ends of each such gap. The paths are a network of stretches, each of which can be driven either way, and the route is the cheapest way through it: it starts by the first tee, keeps to the path of the hole being driven and goes round behind a green where a path does, while turning round and driving a stretch twice cost many times its length. Where a course has only one path to a tee or green, the route still has to come back along it. A short break in a path over mown ground or a shallow creek is driven straight across. Time in a gap counts on the clock but neither as on the path nor off it. Driving off the path costs nothing but is counted. A missed gate has to be driven back for. A gate is two beams of light (`src/render/gates.ts`): green along the path, amber where there is none, white at the finish.

A run ends at the last green, when the cart or the driver is past saving, or when the player gives up. Nothing that happens in one follows the golfer into the round: no injuries, no lost cart, nothing on the tab. Runs go on their own tab of the leaderboard (`/api/runs`, rules in `src/net/run.ts`), finished ones by time and the rest by how much of the loop was driven, with a second view of the latest on any course. Courses without carts have none, and neither has Paradise Hills, whose mapped paths are too short. There are none in tournaments or with friends.

Each run is listed with its weather, and the fastest on a course can be narrowed to one kind of it, because weather changes how a cart drives (`footing` in `src/game/explore.ts`, in every round and not only here). Rain takes away grip, more of it on grass than on a path, so a cart slides wider and needs longer to stop. In snow the cleared paths are icy, and the snow beside them holds a cart to less than half its speed. How much of each is a guess.

At the end of a run, Share sends its recap (`trialRecap` in `src/game/recap.ts`): the time or how far it got, and a square for each hole that is green, yellow or red by how much of the driving was on the path.

A run also shows the driver's blood alcohol (BAC), at its highest during the run, when it was 0.02% or more, where it starts to tell on driving. It is an estimate.

## Practice

Every course includes its real driving range, putting green and chipping area, or the parts of them it really has: UNM North has only a putting green. A course file must say where they are under `practice`, and the fetch script and `test/practice.test.ts` fail without it. Players get there from Play now, Practice on the menus, from Warm up first in the pause menu before the first shot of a round, or on foot.

`src/course/practice.ts` turns the data into areas. Each range flag and practice green is a `Hole`, so the caddie, the map and the planning screen work there unchanged. `src/game/practice.ts` runs a session: where the next ball lies, when to move on, and the averages. `src/render/practice.ts` draws the range balls, baskets, bag stands, yardage boards and practice pins in a few instanced draws.

### Ball collectors

Two caged carts pick up balls on every range. `src/course/collecting.ts` finds each a closed route, one on either side, clear of trees, sand, water and steep ground. `src/game/collectors.ts` drives them and decides what a hit does:

- **Under 100 mph off the club:** the ball clangs off, the cart stops and the driver complains. The first hit earns a shaken head, the next two a fist, and after that the driver gets out.
- **100 mph or more off the club:** the cart blows up. The driver is singed and furious but unhurt, and a new collector arrives after about half a minute. The speed is taken off the club because even a tour drive has slowed to about 70 mph by the time it lands. A ball that has nearly stopped only clangs.

`Game.fly` moves the ball in small steps so it cannot pass through a cart, and `BallSim.ricochet` bounces it off anything that is not part of the course. The drivers' lines are in `src/game/operators.ts`.

## Rebuilding assets

A course file lists its holes: par, stroke index, where to find each tee and green, and the line the hole is played on. The fetch script prints each hole's length beside the scorecard's. `npm run assets:trees` grows the trees and dresses them in photographed leaves; tree heights in `tools/bake-trees.mjs` must match `src/course/treeSpecs.ts`. Both tree scripts take a set as their last argument: `high-desert` (the default), `cottonwood` (the tall, forked ones at Prairie Dunes, drawn by `tools/cottonwoods.mjs`) or `georgia`, which holds the loblolly pines, magnolia, dogwood, live oak and azaleas of Augusta National. `tools/photo-assets.py` prepares the sky, sand and dry grass; the sky and `src/render/sun.ts` must agree on the sun's position. `node tools/bake-turf.mjs <playwright module> <work dir>` grows the mown and rough turf textures blade by blade. `tools/build-golfer.py` builds the golfer from the npm package `ara3d-data`, and `tools/build-sounds.py` packs the listening-ready recorded takes and crossfaded loops in `tools/recordings/recorded-bank.zip` (no network or synthesis required). Sources, licenses and edits are in `public/assets/sounds-CREDITS.txt`.

## Golfer profiles

`src/physics/player.ts` holds twenty golfers, from +8 to 36 handicap. Each starts from the averages for their handicap (clubhead speed and a spread of face, path and strike) and has strengths and weaknesses of their own. Scores are kept by handicap, not by golfer. Amateurs' distances were fitted to Shot Scope's published averages by handicap; tour golfers follow Trackman's PGA Tour averages, with the two longest styled on published figures for today's best (`Club.tour` in `src/physics/shot.ts`), and directions to the errors by scoring level in Broadie (2008). Scratch is the standard player: two drives in three finish within about 12 yards of the line. A left-hander is drawn and swung in a mirror (`Golfer.left`), and each golfer also has a running speed that the menus never show.

**How they look.** `src/people/golfers.ts` has a `Look` for each golfer, and `Body.dress()` puts one on. `src/actors/build.ts` shapes the figure and face, `hair.ts` grows hair and beards, and `wardrobe.ts` paints clothes and makes hats, glasses and the rest. The body, its clothes and hats come out of `tools/build-golfer.py`: MakeHuman's figure, a shirt and trousers cut from pattern pieces and draped on it in Blender (`tools/golfer-cloth.py`, needs the `bpy` package), and shoes and caps drawn by the script. The men's combed hair is grown strand by strand: `tools/hair/groom.py` lays out the cut and has Blender's own hair nodes (CC0) fill in some 50,000 hairs, `tools/hair/cards.py` gathers them into about 3,700 ribbons, and `tresses.ts` draws those, a third of them from afar. Every golfer has a face of their own, named by `Look.face`. `tools/golfer_faces.py` mixes each from MakeHuman's people (CC0) and its measures of skull, eyes, nose, mouth and jaw; Jerry's is in `FACES` in `build-golfer.py`. `python tools/build-golfer.py package/assets work faces` puts changed faces in the game's file in seconds, without Blender. Other people on the course share one face. After changing any of them, take the pictures for the menus again with `tools/golfer-portraits.mjs`, which writes `public/menu/golfers`. A new golfer needs a line in all three files and a picture.

## Crashing the cart

`src/game/explore.ts` drives the cart and decides when control is lost; `src/game/wreck.ts` takes over from there.

- **Tipping.** `tipping()` weighs the pull of a turn against the slope. On the level only a hard turn above about 14 m/s goes over; across a hill much less does. The inside wheels lift and the tyres squeal first, so there is time to let go.
- **Tumbling.** `Wreck` is a small rigid body that slides, rolls, meets trunks and walls, and floats for a moment. The driver is thrown out as a `Ragdoll` (`src/actors/ragdoll.ts`), which is turned back into an ordinary pose for the rig.
- **Water.** A creek can be driven through. Past the hubs the motor drowns, and only well out from the bank is a pond deep enough to cover the roof. Pond depths are estimates.
- **Damage.** Knocks dent the bodywork where they land (`Cart.dent`), slow the cart and make it pull and smoke. A cart on its side can be tipped up.
- **Writing one off.** The first cart of a round that is finished, whoever did it, is replaced from the walking panel, and its price goes on the tab: US$6,000, about what councils paid per car for new fleets, turned into the course's money. It counts toward Most spent. After the second the pro shop sends no more, and there is no skipping walks or jumping to a bar for the rest of the round.
- **Injuries.** `src/physics/injury.ts` turns a crash into an injury by its kind and speed. Several compound, with no floor under the distance left. An injury is a slower `Player`, so the caddie, the clubs and the shot patterns all follow from it. Light ones heal after a few holes. They are kept with a saved round.
- **Piling up.** Every injury still hurting makes the next crash in the cart more dangerous. Unhurt, only a flat-out crash can kill. Badly enough hurt, one at around 30 mph can.
- **Dying.** A flat-out crash into something solid can kill. Playing alone, that ends the round, drops the saved one and leaves the records alone. The words for all of this are in `src/game/crashes.ts`.

## Roads and traffic

Public roads beside and through a course carry traffic, and nothing keeps a golfer, a cart or a ball off them. `tools/roads.py` finds them in Overture Maps and writes them into each course's data as `roads`, with `verge`, the land past the edge of the course that is open all the same.

- **Traffic** (`src/course/roads.ts`). Where every vehicle is follows from the clock alone, so friends in one round see the same cars. Vehicles slow for bends, and are timed so that none meet where lanes cross or join. Drivers go round somebody who is standing over a ball. They do not stop for anybody who walks or drives out in front of them.
- **Being hit** (`Game.motoring`). The harm follows from the speed: a car at 20 mph breaks something, one at turnpike speed kills. A cart left on the road is smashed. A ball bounces off whatever it meets.
- **The ball.** One that stops on a road, or beside it past the edge of the course, may be played where it lies at the player's own risk. The other choice is what the rules say: stroke and distance where the road is out of bounds, a free drop where it lies inside the course, and a stroke where the road counts as part of the course (`whole`, the Road Hole and Grannie Clark's Wynd). The caddie and the computer golfers keep to the rules.
- **The ground** under a road is levelled when a course loads (`grade`), because the survey shows the ditch but not the pipe under the road.
- **Tournaments** close the roads that run through the course, and leave the ones beside it open.
- `src/render/traffic.ts` draws the vehicles, one instanced mesh for each part of each kind, and the lines on the asphalt.

`test/every-course.ts` runs three minutes of traffic on every course and fails if a vehicle meets another, a tree or a wall, or leaves the ground.

## Walking-only courses

Augusta National, the Old Course, Royal County Down, Bethpage Black, Bandon Dunes and the pitch and putt at Balloon Fiesta Park are walked. `src/course/walking.ts` names them; add a course id there, with the caddie's clothes, to make it walking only. On these there is no cart and no drinks cart. A caddie (`src/game/looper.ts`) follows with the clubs and carries whatever is bought at the clubhouse or a turn window. Before the first tee, and again at each tee beside a place to buy, a reminder says how far the next one is. It can be dismissed, or turned off in Settings.

## Other golfers
Two to four at a time, other people play the course ahead of you and behind you, and some practise on the range and the putting green. They are in `src/people`, and `Other golfers` in the settings turns them off.

- **In the way.** When a group is within reach of your shot, a card offers `Ask to play through` and `Wait`, or you can just hit. A group in a good mood usually steps aside; hitting into them, or near them, spoils the mood. `Wait` runs time quickly until they are clear.
- **Hit into them.** A hard shot knocks somebody down. An annoyed group may send one back.
- **Holding them up.** The group behind waits, for two or three minutes at first. After that somebody shouts and hits. A ball that finds you on foot is an injury of kind `ball` in `src/physics/injury.ts`: it shortens your shots for some holes and is never fatal. In the cart it only bounces off the roof.
- **How it works.** `field.ts` decides who is where and draws nothing, so that real players could take the place of some of them. `others.ts` draws them: up to four close to the eye are full golfers, and the rest are one plain figure drawn many times (`crowd.ts`, `figure.ts`) in poses taken from the real golfer's own movements (`poses.ts`). Low settings bring fewer people.
- **Guesses.** How patient people are, how often they agree and how badly a ball hurts are chosen, not measured.

## Food and drink

Every clubhouse has a door you can walk through, and the courses with a halfway house or stands have windows to walk up to. The score card and the pause menu offer the nearest one when it is close.

- **What a course sells and where** is in `src/course/bars.ts`, which also finds a place on the building's wall for the door. `src/render/bars.ts` draws the outside and `src/render/room.ts` the room, whose textures load only when somebody goes in (`tools/room-textures.py`).
- **The rules** are in `src/physics/refreshment.ts`: what each item does, and how food and drink wear off by the hole. They act through a changed `Player`, as injuries do.
- **Birdie juice.** Luck gives a shot several fates and keeps the best one. It peaks at two or three drinks and is gone about five holes after the last one, long before the drink itself does. Every drink also takes away strength, with no floor, and past about four the shots get worse instead.
- **Weight.** Every golfer has one (`player.ts`, never shown), and each drink or plate counts against a 180 lb golfer's, so Tank takes half as much again as most and Priya or Trevor a good deal less. The counts below are for 180 lb.
- **Only holes sober anybody up,** a quarter of a drink for each one finished, which is the usual one drink an hour at about four holes an hour. Food, water and coffee do not, and nor do balls hit on the practice ground.
- **Too much.** `src/game/stagger.ts` makes the golfer weave, trip and see double. A drunk golfer can miss the ball altogether. Nobody is cut off at the bar. At a higher fictional drink load (11 game units) they pass out, sleep through one or two holes with random scores (twice par to three times par), and come to with new injuries. At 14 game units the round is over. The earlier impairment curves are unchanged; the units are gameplay balance, not a real-world drinking guide. A card with holes slept through counts for no records. With friends, the holes are slept through one at a time as the group reaches them, and are marked as picked up.
- **At the wheel** it is blood alcohol that counts (`bloodAlcohol` and `impaired`), worked out by Widmark's rule from what was drunk, the golfer's weight and whether they are a man or a woman: about 0.025% a drink at 180 lb. A cart starts to feel it at 0.02%, and steering and braking come later, and steering by a less certain amount, through 0.05, 0.08, 0.10 and 0.15%, the steps in the US road safety agency's table ([NHTSA](https://www.nhtsa.gov/risky-driving/drunk-driving)). The cart never swerves by itself, so a drunk driver still gets up to speed and finds out at the next bend. How much each step takes is a guess. Coffee does not help a driver.
- **Caffeine.** Coffee, tea and soft drinks hide a little of the drink (it still counts towards passing out). More than about a cup and a half gives the shakes, which spoil putts and short shots, somewhat less after a few drinks.
- **Early starts.** A round that tees off before 9 AM finds amateurs half asleep until about 10:30 unless they have had caffeine. Golfers of +4 and better are professionals and are not affected.
- **Hunger** begins after five holes without food. It costs strength, and putting suffers most.
- **Too much food** makes a golfer sluggish: shorter, wilder and slower on foot. Far enough past that, nothing more goes down until some holes have passed.
- **Drink** of every sort has its own room in the stomach: twenty at once, two more with each hole, more for a heavy golfer and less for a light one. It is set so high that nobody playing normally meets it, and is there so that the tab cannot be run up on water.
- **The cooler** in the cart holds eight things, opened with the food button at the top of the screen or `B`. It is lost with a sunk or wrecked cart.
- **Sharing.** `src/game/fare.ts` keeps all of it: `state` is plain data and is saved with the round, `tipsy` is how drunk somebody looks from 0 to 1, and `Sip.id` is what they have in hand. The clock never stops for a menu.

Real menus were found for Sandia's grille (prices too), the Masters concessions and the St Andrews halfway house. Travel sites confirm grills at Cochiti and Blackjack Ridge, and the university names the Lobo Grill at UNM Championship. The city says Ladera's clubhouse has a cantina with a patio, LaFortune names its LaFortune Grill, and listings say South Lakes has a restaurant. All other menus and prices, and every interior and door position, are invented. So is a visitor being let into the clubhouse at St Andrews.

### The homeowner

One hole of one course has a neighbour who has had enough: `YARDS` in `src/people/neighbour.ts` says which, with the plot, the way out for the car and where the eye stands. A ball that comes down on that plot, or on the house, brings a blue Subaru Outback through the gardens, through the fence and onto the course, where it runs the player over, on foot or in a cart. That injures but never ends a round. It happens once a round, and only alone: not with friends, in a tournament or while practising. Whoever drives it is made up, and nothing in the menus mentions it.

- **What it does** is in `src/people/neighbour.ts`, which draws nothing. It waits, on the horn, while a menu is up or a ball is in the air.
- **What it looks like** is in `src/actors/outback.ts`: plain vertex-coloured shapes in seven draw calls, parked in the drive until it is needed. `src/game/driveway.ts` puts it on the course, and `breach` in `src/render/buildings.ts` leaves the gap in the fence.
- **The garden** has a pool, a covered patio (`cover` on a house) and a grill (`grill`).

### The drinks cart

A cart with a bar on the back comes round about every third hole, and sooner for somebody who is hungry. The food button (`B`) and the pause menu call it at any time, so there is always something to eat. It stops beside the ball, or beside the golfer when they are on foot, and sells the best of what the course's own bars do at the same prices. Turning other golfers off stops it calling by itself, but it still comes when asked. Women and men take turns at the wheel.

- **Hit a woman, or her cart,** with a ball, a club or your own cart, and she gets back in and drives at you until she has run you over, or for about a minute. It injures, by the rules for being run over, and does not kill in a round alone. Dodging works, because a cart turns badly at speed. A new driver comes next time. **Hit a man** and he does nothing at all.
- **Where it goes.** `src/people/trolley.ts` is the cart's day: finding a place to stop, driving there, waiting, leaving and chasing. It draws nothing. `src/people/way.ts` finds the route: `politeToll` keeps off greens, tees, sand and steep ground and likes the path; `wildToll` only cares about what would stop a cart.
- **What it looks like** is in `src/actors/drinksCart.ts`, and `src/game/drinks.ts` puts it on the course with its driver.
- **With friends** each player's game runs its own cart and sends it to the rest (`v` in `Move`). Anybody can order from any of them. Only the first player's comes round uninvited. A hit on somebody else's cart is reported in `h`, and whoever is run over works out their own injury.

No course was found that says what its drinks cart sells, or whether it has one, so every cart here is invented, those at Augusta National and St Andrews above all.

## Tournaments
Every course has a tournament of its own size, from `Tournament` on the first screen. Augusta's is the Masters, in a serif of its own (`classic` in `src/tour/events.ts`). The other events, and every channel, rival and handle, are made up.

| Size | Where | Crowd | Shown by |
| --- | --- | --- | --- |
| Championship, four rounds | Augusta National, the Old Course, Royal County Down, Royal Portrush, Greatest Hits: Links, Shinnecock Hills, Oakmont, Winged Foot West, Bethpage Black, Pinehurst No. 2, Pebble Beach, TPC Sawgrass, Greatest Hits: Parkland | Ropes, grandstands on every hole and three at the last, camera towers, a big leaderboard | A network |
| Tour event, four rounds | Prairie Dunes, TPC Scottsdale, Shadow Creek (one round at night) | Ropes, stands at the last hole, and the stadium at Scottsdale's 16th | A network |
| Regional open, two rounds | Sandia, Cochiti, Blackjack Ridge, LaFortune, UNM Championship, Paako Ridge, Ladera, Paradise Hills, Arroyo del Oso, South Lakes, Royal Portrush Valley, Lost Marsh | A few dozen people, one small stand | A local sports channel |
| Local event, one round | Dam 9, UNM North, both Los Altos courses, Little Miami, Ladera Executive, Puerto del Sol, LaFortune Par 3 | Friends in folding chairs, a tent and a cooler | Somebody's phone |

- **Playing.** `Final round` starts a few strokes behind the leader. The whole event can be played instead, with a cut after two rounds of the big ones, and is kept after every hole. A tie at the end is settled by sudden death on the last hole. Penalties count, and a golfer who dies has withdrawn.
- **Rivals.** `src/tour/tournament.ts` decides every score of every rival from one seed, with no drawing, so the leaderboard moves as the day goes on and is the same after a reload. Their averages come from letting the caddie play each course as each golfer, so they are as good as whoever you play as; `Rivals` makes them better or worse. A course with a changed yardage or a new course needs its `hard` in `src/tour/events.ts` measured again.
- **The crowd.** `src/tour/gallery.ts` finds room for people, ropes and stands on each hole, clear of play, trees, sand and water, and `src/render/gallery.ts` draws them. They are posed in the shader from the same baked clips as the other golfers, so hundreds cost the processor nothing. How many are drawn follows the picture level: 200, 420, 900 or 1,500. More of them turn up when you are near the lead. They step aside for a shot, turn to follow the ball, clap, cheer and duck.
- **Hitting them.** A ball knocks people down and costs nothing. Running one over or swinging a club at one costs two strokes. A ball that stops on or against a grandstand gets a free drop.
- **Television.** `src/tour/show.ts` runs the cameras: a flight up the hole, a rival holing out on the green for the score on their card, and the crowd after a birdie. Shots are filmed by the director below, who also uses the towers that stand on the hole; at a local event somebody's phone follows them instead. `src/tour/broadcast.ts` lays the graphics over it. A tap, a click or the space bar skips anything between shots, and `Tournaments on television` in the settings turns some or all of it off.
- **Sound.** Real recordings and Foley supply club impact, putts, walking, birds, wind, distant spectators, cheers and cart sounds. The sound engine varies recorded takes, timing, volume, direction and playback rate; ocean-facing holes hear a real coastal surf loop at a distance. See the credits for exact source objects and substitutions.

## The two addresses
The game was Veeter Golf+ at `veeter-golf.jeremiah-neely.workers.dev` and is now at `realm-golf.jeremiah-neely.workers.dev`.

- Two Workers build from this repository. `veeter-golf` (`wrangler.jsonc`) keeps the rooms, leaderboard and voice key. `realm-golf` (`wrangler.realm.jsonc`) serves the same files and passes `/api` to it.
- A browser keeps saves apart for each address. `src/move.ts` hands them from the old one to the new one, after `#` so no server sees them. Every visit to the old address goes on to the new one (`REDIRECT`), keeping room codes and other parameters.
- The saved items keep their `veeter` names. Renaming them, or removing the old Worker, would lose people's saves.

## Playing with friends
Up to four people play the same course at the same time from `Multiplayer`. One opens a room and sends the link or the five-letter code. Everybody plays their own ball at once, and nobody goes on to the next hole until all are in.

- **Rules.** Same wind, pins and tees for all; each player keeps their own golfer. Anyone may pick up, for twice par, and those who are in can go on without somebody. A connection lost for a minute stops holding the group up, and coming back to the room restores the strokes and the ball. The computer's golfers stay at home in a round with friends.
- **Trouble.** Balls, carts and clubs hurt friends (`run`, `club` and `ball` in `src/physics/injury.ts`) and can kill them: being run over flat out usually does, and so do about four or five hits with a club or two full drives. Whoever dies, by a friend's hand or their own driving, is back beside their ball a few seconds later with no injuries and two penalty strokes (`DEATH` in `src/net/protocol.ts`). Someone who dies after finishing a hole pays on that hole. The player who is hit works out their own injury, so nobody else's game can decide it.
- **Swing club.** On foot, `Swing club` or the space bar takes a swing at whoever is in reach. It works on friends and on the computer's golfers, with or without a connection.
- **Food and drink** work as they do alone. Friends see each other drink and stagger, and a friend inside a clubhouse is off the course and cannot be hit. Each player's own game keeps what they have had, and remembers it on their device if they drop out and come back.
- **The room** is a Cloudflare Durable Object in `worker/`: `room.ts` holds the rules and `index.ts` the connections. Only `/api/*` reaches it; the rest of the site stays plain files. It keeps names, scores and where each ball lies, and forgets the room a day after it was last used.
- **Movement** is sent eight times a second, and only while something moves (`src/game/party.ts`). `src/net/friend.ts` shows friends 170 ms behind and fills in between. The free plan counts 20 of these messages as one of its 100,000 requests a day.
- **Voice chat** (`src/net/voice.ts`) goes straight from device to device, one connection per friend; the room only passes on how to connect, and the friend in the earlier seat always makes the call. `carry` sets how voices fade with distance, measured from the golfer and not the camera. Muting closes the microphone after 12 seconds, because an iPhone plays the game more quietly while a microphone is open. Friends in a call can see each other's internet address, as with any direct call.
- **Voice relay.** Some mobile networks block direct connections. With the secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` set on the Worker (a Cloudflare Realtime TURN key), the room also hands out day-long passes for Cloudflare's relay. Without them everything else still works. `/api/voice`, or Settings, Credits, Check voice relay, says whether Cloudflare accepts the key.
- **Trying it here.** `npm run rooms` serves the built game with a room server on this machine. `npm run dev` has no rooms.


## The short game

Chip, pitch, flop and splash (`src/physics/shot.ts`) are shots with a setup: how far the face is open, where the ball sits in the stance and how far the hands lean ahead. Each shot starts from its usual setup and the player can change any of it. `deliver` turns the setup into loft on the ball, angle of descent and how the sole meets the ground; `touch` turns those into launch and spin for the lie. An open face adds loft and takes off distance, a ball further back comes out lower and cleaner from grass, and a sole that digs or skids on that ground makes a miss more likely. Published numbers for a 30-yard pitch and a chip anchor it; sand is an estimate. The caddie's distances are for level ground in still air.

The panel is `Hud.setup` with the stance picture in `src/game/stancePicture.ts`, which can be dragged. The swing control is the same as for a full shot. Keys: Q and E turn the face, A and D move the ball, Z and C the hands, S and W the swing length.

`src/actors/finesse.ts` moves the golfer for these four shots; full swings stay in `strokes.ts`. A style's `roll` turns the club about its shaft with the forearms, or the trail elbow would have to stick out. The putting grip, `PUTT_GRIP` in `grip.ts`, is a reverse overlap, solved offline against the putter's flat-fronted grip: thumbs down the front, lead index over the trail fingers.

## Putting with a wood

On the green the driver, 3 wood and 5 wood can be picked instead of the putter, and are swung as a putt: held down the shaft, with the same pace slider and meter (`isPutt` in `src/physics/shot.ts`, the `roll` shot type). The meter gains an amber line a little past the mark, closer for more loft (`hopRoom`). A stroke past it sends the ball hopping off the face, with its line and pace thrown off. On a putt longer than 18 metres (60 feet) a putter stroke is being forced and scatters more, up to about twice as much (`puttScatter`), while a wood stays at a quarter more than a short putt. These numbers are chosen for play, not measured.

## How the ground takes a ball

`SURFACES` in `src/physics/ball.ts` says how each kind of ground bounces, grabs and slows a ball.

- **Fairways** are watered turf: a full drive runs about 10 yards on level ground at sea level, more in thin mountain air, and side slopes hold the ball.
- **Rough** takes speed off at every bounce and stops a rolling ball within a couple of paces.
- **Desert** (`waste`) is very fine gravel, hardly better than a bunker: a drive runs 2 or 3 yards. Lies in it cost about what sand does, the splash shot works from it.
- **Links turf** runs on and on. Only a course whose region is `links` has it, and that is the Old Course alone; new courses should leave it so.

These numbers are tuned by feel and by how well fairways hold drives, not measured. `test/surfaces.test.ts` guards them.

## Marks on the course

`src/course/wear.ts` keeps divots, pitch marks, craters, footprints and wheel ruts for a round. It is what the ball and the cart feel: a ball in a divot or rut has a worse lie, and a rut turns a putt. `src/render/marks.ts` draws the marks near the camera into a height and colour map that the ground and grass shaders read. `src/game/scars.ts` decides what makes a mark. Walking near a pitch mark on a green repairs it.

## How the golfer moves

The full swing is one real driver swing, measured from a slow-motion film taken from the front and from behind. Every joint, the head, both feet and the club were found in the film and put together into one motion in space that fits both views, on a skeleton of Jerry's size. That motion is `src/actors/swing-keys.ts`, and `src/actors/strokes.ts` plays it back. The hips, neck, head, legs, hands and club were then each drawn as one smooth curve, a few centimetres off the measured points where the measuring trembled, because joints that hurry and wait look jerky however good each still picture is; `test/motion.test.ts` counts how often each one slows down and speeds up again. The film itself is not in this repository, and neither are the tools that read it. Where the club is a blur, near the ball, its speed and the turn of the hips and the chest are evened out by typical numbers: hips first, then chest, then hands, then club. The film shows only a driver, so the iron is worked out: the same body and rhythm, solved again for a shorter club and a steeper shaft, with the ball further back and struck on the way down. The driver's table serves the woods; the iron's serves hybrids, irons and wedges. A shorter shot leaves the way back early, comes to rest and starts down from there, while a full one flows through the top (`stop`).

Change this motion as a whole, not one joint at a time: rounds of fixing an elbow here and a wrist there gave good poses and a bad swing. Judge it at full speed first. Its joints go exactly where the table puts them (`worked` in `rig.ts`), and `aim` in `strokes.ts` only makes up the few centimetres between the clubface and the ball. A wider golfer's shoulders sit further forward and the arms hang further out (`girth` in `rig.ts`), and `test/arms.test.ts` plays every kind of shot with a slim, a broad and a round golfer to check that no arm goes into the body.

`src/actors/steps.ts` keeps feet where they land. A foot that ends up away from its place, on stopping, turning on the spot, addressing the ball or walking off, is lifted and put down again, one at a time. `src/actors/creases.ts` folds the clothes where the body bends. The trousers' folds come from a cloth simulation: `tools/golfer-folds.py` drapes them in Blender on straight legs, on bent knees and on bent hips. The first is in the cloth's normal map, and what a bend adds to it is in `golfer-folds.webp`, mixed in as far as each leg is bent, so in-between poses are a blend and not simulated. The pull of the shirt when the chest turns against the hips is a guess by eye. To drape the trousers afresh, delete `folds*` in the work folder and run `tools/build-golfer.py` (about four minutes).

`src/actors/grip.ts` is how both hands hold a club, solved against the grip's surface from photographs of good grips. Every joint sits where the real one turns: `tools/build-golfer.py` places the shoulders, hips, spine and toes where the real joints are, and ends every bone where the next begins, and `src/actors/knuckles.ts` moves the finger joints from the webs back to the knuckles. Any change there means solving both grips again. When changing any of this, check clubhead speed over time as well as still frames. The swing runs on its own clock: the golfer waits at address while the player drags or taps, then swings at a real golfer's pace whatever the player's timing. `src/actors/gait.ts` walks and runs from one set of curves with planted feet. `src/actors/rig.ts` turns either into bone rotations.

## Television cameras
`src/game/cameras.ts` films every shot the way a broadcast does, in ordinary rounds as in tournaments.

- **Stepping up** cuts to a camera that stands still: low behind the golfer, level with them from across the ball, up a tower behind the tee, or beyond the flag for putts and chips. `Camera` beside the swing meter (or C) changes it, `Player` keeps the planning view, and the choice is kept. `Auto` lets the director choose.
- **In the air** the director picks a camera on the landing side by the hole and the shot: a tower past the green, one that looks across the ball's path, somebody's shoulder, a drone over water and par 5s, or the long lens from the tee. Each candidate is tried against the ball's real path, worked out as it is struck, and passed over when a tree, a building, a bank or a spectator is in the way. The same camera rarely comes twice running.
- **Speed.** Flight has always played in real time. A ball held in the middle of the picture against the sky seems to hang all the same, above all in the middle third of its flight, so a camera holds on where the ball will land and turns only as far as it must. Keep that when changing one: what counts is how fast the ball moves against the scenery, in picture heights a second.
- **Sound** comes from a microphone near the ball, not from a camera 60 yards off.
- `Cameras on your shots` in the settings goes back to following the ball. The range and the mini golf keep their own views.

## How a frame is drawn

`src/render/post.ts` draws the scene in high dynamic range, adds soft shading where surfaces meet, glow and a film grade, then sharpens onto a full-resolution canvas. Only the scene behind it drops resolution when the frame rate falls. A computer without a powerful graphics chip also has a most number of scene pixels for each level, and the grass and reflections of a phone; Sharpness at Sharpest lifts the pixel limit. It also adds haze from distance and the lens blur on putting views. `src/render/graphics.ts` holds the graphics levels and picks one for the device; `src/game/graphicsMenu.ts` is its page in the settings, and `world.apply()` makes a change take effect without reloading. The ground shader uses 15 of the 16 textures phones guarantee, so pack new ones into existing textures.

### How the light is staged

The sun stands where it really would, and everything round it is pushed the way a landscape photographer or a film grader would push it. The numbers are choices by eye, not measurements, and they live in `setAir` (`src/render/sun.ts`) as uniforms: `mood` holds how far the light is staged, how much mist lies about and how golden the hour is.

- **Warm key, cool fill.** The sun is stronger and golder than it was, from about 34 degrees down, and the light of the sky, which is all that shade gets, is a little weaker and bluer.
- **Sky.** Deeper overhead and away from the sun, as through a polarizing filter. A low sun lights the clouds, with gold round it and violet across from it.
- **Air.** Haze a third thicker, gold toward the sun and blue away from it, so that each line of trees stands off from the next. On still, clear mornings mist lies in the low ground (`airFog`, WebGPU only), as much of it as the place's fog reports suggest (`mistiness`). It starts 60 m off and hides at most about half of anything.
- **Shadows of clouds** on the land from 60 m on are darker and larger, so that light and dark lie in bands.
- **Shafts of light** (`gather` and `spread` in `gpu/film.ts`, WebGPU only) run from the sun through gaps in the trees, at a quarter of the picture's size, and only when the view is toward the sun. Keep them weak: more veils the trees and they turn flat.
- **The print.** Cool shade, warm light, turf a little less green, more contrast in the middle tones, darker corners. Deep shade is opened up a little so that a lie under a tree can be read.
- **Tee times.** A round in the morning starts more than an hour earlier than it did (7:24 by the sun, later where the sun rises late), to be out in the long shadows.

Under lamps and at the balloons' ascent `mood` is zero and the picture is as it was. Under cloud the sun, sky and shafts have no part, and only the print differs. `WEATHER=sunny@7,sunny@17 node tools/compare-renderers.mjs ...` takes the same views at several hours. Not measured on a real phone.

### Playing under the lights

`look=dict(night=True)` in a course file plays it after dusk, and `lights` lists its floodlight poles. LaFortune's par 3 is the first. `look.towers` is for hired towers, as on Shadow Creek at Night: how strong they are, and how little they spill behind them; the course's own scenery draws those. The scene is drawn as if one white lamp hung high over everything, so no floodlight costs anything on its own. The last step of the picture (`post.ts`, or `gpu/film.ts` with WebGPU) finds where on the ground each pixel stands from its depth and multiplies its colour by a small map of how far the lamps reach (`src/course/lamps.ts`, worked out once as the course opens). That is one texture read a pixel, however many lamps there are, and no material needs a night version. The cost of this way is that everything has one soft shadow, not one from each pole. `src/render/lamps.ts` draws the poles and their glare, and the lit windows of the town, in four calls. The sky is worked out, not a photograph: the last blue of the evening, a glow in the west, and stars. The ball shines a little by itself so it can be followed above the lamps.

`src/render/rush.ts` blurs the picture in a fast cart as an open shutter would: each spot is found from its depth and smeared along the way it crosses the screen as the cart travels, so the ground and trees going by blur, the distance stays sharp, and the cart, which travels with the eye, is left alone. It begins at 18 mph and is full by 45. The camera also opens from 54 to 76 degrees and moves 1.2 m closer. Both are off for anyone whose device asks for less movement. The blur costs a depth read a pixel and up to 24 more reads where something streaks, only while driving fast. Not measured on a phone. WebGPU works the streaks out at half the picture's width and height (`streak` in `gpu/film.ts`) and keeps the cart itself in full.

`src/render/pace.ts` leaves out frames to spare a phone's battery: a 120 Hz screen draws at 60, the course behind a dialog or the map draws at 30, and Battery saver (Settings, Graphics, off by default) holds the whole game to 30.

## The WebGPU picture

The game has two renderers. **WebGPU** (`src/render/gpu`) is the default and looks better. **WebGL** (`src/render/world.ts`) runs everywhere and takes over by itself where WebGPU cannot run.

- **Choose:** Settings, Graphics, Renderer, or add `?renderer=webgl` or `?renderer=webgpu` to the address. The address wins over the setting, for that visit only.
- **After a failure** the device stays with WebGL for a day, unless the player picks WebGPU again. Without WebGPU in the browser the game simply uses WebGL, and only Settings mentions it.
- **See which is drawing:** the same page names the renderer that is really in use and, after a fallback, says why. The frame rate counter names it too, as in `60 fps, 9 ms, WebGL`, where the milliseconds are what the processor spends on a frame. Close to 16 or more means the processor holds the frame rate back, and much less means the graphics chip does.

`src/render/backend.ts` makes the choice. Without WebGPU, a graphics chip or a secure page, or when anything throws on the way up, it opens WebGL on a fresh canvas and keeps the reason. While the course loads, the WebGPU view draws it once and looks at the result. A device that goes away, a shader that is refused or a black picture sends the course to WebGL, with the reason on screen. So does losing the device within a minute of loading; later on, the hole restarts, and after two losses in one visit the game stays on WebGL. Each renderer is a chunk of its own, downloaded only when it draws.

Both renderers fill the same `View` (`src/render/view.ts`), and neither touches the ball, the rules or the friends' rooms. Players in one room can use different renderers.

How it fits together:

- **No stops in play.** Every shader is built while the course loads (`actorsReady` in `src/render/gpu/world.ts`), scenery goes to the graphics card a few pieces at a time before it is seen, and a golfer who comes close is prepared beside the running game while the simple figure stands in. A number that differs from one person to the next belongs in a uniform: written into the shader, it makes a new shader, and a phone stops for a second to build it.
- **The clubhouse** builds its own shaders while the door is dark (`furnish` in `gpu/world.ts`), and the picture in its windows takes the film's four samples, so the course's shaders serve for it. Without both, going in built over sixty shaders at once and Safari's graphics process died.
- **Shaders are shared between courses.** A phone keeps the shaders it has built, but only finds one again if its code is the same to the letter. So a number that belongs to a course or a hole (the height of the ground in `airFog`, for one) must be a uniform in anything that every shader includes. Only the ground, water, cliffs and other materials of a course's own may write such numbers in.
- **Shader helpers in Safari** (`gpu/crew.ts`, `gpu/helper.ts`). Safari builds the shaders of one graphics device one after another, about a second each on a phone. Four background workers with devices of their own build them side by side first, in the hope that the real device then finds them ready. The first few are timed, and the helpers stop if they bring nothing, if one fails, or after 15 seconds of silence. A graphics crash while they work leaves two of them for a week, and a second one none; a loss while the game is out of sight does not count, because the phone does that by itself (`away.ts`). Nor does such a loss send the player to WebGL: the course is loaded once more as it was. `?bench` tells when fewer start. The shaders of other golfers seen close up are finished while the game already runs, and the simple figure stands in until then.
- **Lighter shaders on phones.** There (`compact` in the settings) only the ground near by works out how soft each shadow is, and the ground's close-up pictures are read once each. What never changes on a course is written into the ground's shader as a constant. The opening over the cup is cut out of the mesh (`Terrain.pierce`), because a shader that can leave pixels out stops a phone's chip from skipping ground that is hidden.
- **Each shader worked out once** (`tellApart` in `gpu/world.ts`). Three keeps what it worked out for a material in a list, named after every field of the material. A field that is written while the shader is worked out changes the name, and then everything lit is worked out again when it first comes into view, 10 to 20 ms of script each. Start the name of such a field with an underscore, which three leaves out.
- **Shared scenery** (cliffs, buildings, scrub, people, clothes) is built once. A material with a shader of its own calls `port(material, name, data)`, which does nothing under WebGL and swaps in the version named in `gpu/things.ts`, `gpu/people.ts` or `gpu/cliffs.ts` under WebGPU. `test/webgpu.test.ts` fails when a shader has no such version.
- **Trees** (`gpu/trees.ts`) shed leaf sprays as they get smaller on screen, in three bands, then fade to pictures taken from eight sides. A budget of triangles for each graphics level holds however dense the wood is. The pictures keep the colour of each leaf, which way it faces and, in the length of that direction, how deep in the crown it sits, so a picture is lit like the tree it stands for. The shadow maps are too coarse for a crown to shade itself, so `sunIn` works out how much sun is left at each leaf by taking the crown for a soft ball, for the models and the pictures alike. Light through leaves must stay weak deep in a crown, or trees turn pale and flat, worst against the sun. Compare the two with `trees.range`. Three ignores `maskNode` on a material with a `fragmentNode`: cut such a thing out with `Discard`, or every spray in the pictures turns into a solid square.
- **Leaves are lit once.** A crown is many leaves deep and every leaf has holes, so a phone's chip cannot tell which one will show. On an iPhone each layer was lit in full, about five for every pixel, and trees took some 16 of 25 milliseconds. So an `Outline` with almost no work in it first lays down where the leaves are, and the real material then draws only where its distance is exactly the same. Both must put a leaf in the same place to the last digit, which `sameEverywhere` asks of the chip (`@invariant`); a new material for leaves needs the same. Each leaf card is also cut close round its leaves as the course loads (`gpu/trim.ts`), which leaves out about a third to a half of its empty area. While a course loads, `checkLeaves` in `gpu/world.ts` draws three trees with the outline in red: where the light misses it, the device cannot do this, and leaves go back to one step. The sky is drawn last, where nothing else stands. Drawing in software hides all this, because it can skip hidden leaves by itself: count how often a pixel is worked on, not the time.
- **Skylight under plants** (`canopy` in `ground.ts`, `roofAt` in `gpu/turf.ts`): how much of the sky trees and bushes hide is worked out once as the course loads and kept in a third layer of the ground's cover, which only WebGPU has. Ground and grass read it to dim the skylight there. It is a judgment by eye, not a measurement.
- **Grass** (`gpu/grass.ts`) is planted on the graphics chip around the camera and, except in Safari, drawn without the processor counting it.
- **Distant tall grass** (`gpu/far-grass.ts`): on courses with prairie or dune grass, single blades end 62 to 99 m off, where they get thinner than a pixel, and small cards with a picture of a whole tussock take over. The handover depends on how many pixels tall the grass is, so a zoomed lens or a sharper screen keeps blades for longer, and no card is ever drawn within 47 m. Each card stands on the ground under every corner and is only as tall as the grass there, so none reaches over a fairway or a path. Gorse has two more shapes for afar, three grown-together crowns instead of a dome (`crown` in `gorse.ts`). Take pictures from 2 to 150 m with `tools/vegetation-shots.mjs`.
- **Sea and ponds** (`gpu/sea.ts`, `gpu/ponds.ts`): fourteen trains of waves, breakers and foam near the shore, and colour from depth; ponds mirror what is around them.
- **Light** (`gpu/sunlight.ts`, `gpu/film.ts`): sun and sky at believable strengths, soft shadows, shade where surfaces meet, haze, and a film response. The two large shadow maps follow the eye in steps of 9 and 45 m. Redrawing one at once was more work than a whole ordinary frame and made the picture stutter, so it is drawn out of sight over several frames (`Turns`), one map at a time, and then takes the place of the old one. Only a jump to somewhere else is drawn at once.
- **Frame blending** (`gpu/steady.ts`, `settle` in `gpu/film.ts`): each picture is laid over the ones before it, so the grain in soft shadows and thinning leaves evens out. The sun's shafts are added to each picture before it is laid over, so they are blended with everything else (the mist is part of the scene itself). The soft shade read from the frame before (`shadeAt`) leaves out what moving things would cast, and ground that somebody hid in that frame, or that lay outside it, takes the shade of the ground around it; without that a low sun shows it as a bright copy of whoever moved. That grain changes every frame and still things are drawn a third of a pixel aside; both are uniforms that rest at nothing outside the scene's own picture, in mirrors for one. Whatever moves by itself is never blended, or it would leave a trail: people and what `userData.dry` marks, and anything with `userData.moves`. Such things write nothing into the scene's fourth channel, see-through things take their share out of it, and leaves leave it alone (`keepShare`). Paint on the ground, such as the aim line, is see-through too but is drawn aside with the ground and fully blended (`userData.painted`), or its edges would flicker. Mark a new moving thing with one of the two. The four samples a pixel stay: another number would build every shader again.
- **A smaller scene on phones** (`rise` in `gpu/film.ts`, `share` in `graphics.ts`): a phone draws the scene at 60 to 80% of the picture's width and height, each frame a different part of a pixel aside, and the blending puts the full-size picture together from some twenty frames. At Sharpest the picture has two and a half pixels to a point and is sharpened a little more, which is hard to tell from the screen's full three, with a third fewer pixels to work out. Textures are read as finely as the picture wants (`finer` and the patch of `TextureNode` in `steady.ts`), or surfaces would go soft. What moves by itself has only the frame at hand, so its rim is smoothed instead. As soon as pictures come late the scene shrinks further, and it grows back by steps too small to see (`ease.ts`): down to 45% of the picture's width at Sharpest, where the picture is largest, 50% at Auto and Normal, and not at all at Soft. It goes by single late pictures, because an average of 55 a second hides a stutter several times a second, and an iPhone's chip slows by a fifth and more as it warms up. Late pictures have other causes too, so it also checks itself: on a screen that asks for 30 a second it tries the smallest scene for a few seconds, and at the smallest scene it tries the full one. Where neither helps, the full size stays. What helps is fewer late pictures or, where all are late, a shorter time for each. The scene is drawn in a corner of its target (`narrow` in `gpu/film.ts`), so a change makes nothing anew; targets of another size took some fourteen new textures and over a hundred new binding lists, which held up the next frames. Read the scene and its depth by pixel (`full`), or divide by `room`, never by plain `uv()`. Computers and WebGL keep the older, coarser steps of `sharpness.ts`. The frame rate shown in play also counts the late pictures of the last ten seconds, and how many of them were the chip's: there the game left a picture out to wait for the chip. Few of those do not clear the chip, because a browser can wait for it too. `rise` works out the weights of its nine samples by row and column and reads the nearest depths in one look. Computers use `settle`, with scene and picture the same size.
- **A phone that stays cool** (`Rest` in `pace.ts`, `moving` in `game.ts`): a phone draws 30 pictures a second while the eye stands still, nobody touches it and nothing crosses the view fast enough for 60 to look better, and 60 again at the first touch. Its chip slows down a lot once it is warm, so work saved while standing over a ball is speed later on. The frame rate shown in play says when it rests, and those pictures count for nothing else.
- **Ponds that mirror only what they show** (`within` in `gpu/ponds.ts`): the upside-down picture for the ponds is drawn only where the screen has water. It is drawn anew when the eye has turned or gone far enough for that to show, and after five pictures at the latest. What is on layer 2 (`MIRROR`) is drawn for it alone.
- **Scenery by its distance** (`Scatter` in `scatter.ts`): many copies of a small thing, such as stones and clumps of grass, each in as much detail as its distance asks for. Use it in place of an `InstancedMesh` of anything over some 50 triangles that stands all over a course. An `InstancedMesh` draws every copy in full.
- **A blended picture in ten bits** (`lay` in `gpu/film.ts`): each colour is kept as the root of its share of the brightest there can be, with grain below one step. It takes half the memory of half floats, and a phone spends much of its heat on moving pictures through memory.
- **One hand-over a frame** (`gpu/bundle.ts`): Three hands the graphics card a pass at a time and sends every changed buffer by itself, over a hundred a frame. In Safari each of those crosses to another process, and a phone's chip rests between two hand-overs. `Bundle` notes down all that Three asks for while a frame is drawn and hands it over once, with one upload. It stands in for the device's queue and encoders only inside `frame`; loading and everything else go straight through.
- **Ground kept ready** (`gpu/kept.ts`): what the turf is like at a spot, from the course's maps and noise, does not change, so it is worked out once into two square windows round the eye, 16 m and 65 m wide, and read from there. As the eye moves only the strip that comes into view is worked out. Grain, marks, light and everything that changes stay live. Plain grass is marked by a nothing in the first layer, so that two of the others are not read there. Where a surface is mixed from several looks at one picture, a phone takes one of them by chance, as often as it counts (`freelyOne`, `detail`), and the blended frames make up the mix. Past the windows each pixel works it all out as before.
- **Grass is planted for a step, not for a frame** (`Plot` in `gpu/grass.ts`): a little is planted past the edges of the picture, and it serves until the eye has gone 30 cm (15 on courses with tall grass), turned 2.5 degrees, or somebody in it has moved. While walking the camera never rests, so it used to be planted for every picture, and on an iPhone the counts were read back every time as well. `count.ts` now asks for them all at once.
- **Scenery in pieces** (`src/render/cells.ts`): hills, houses, reeds, tee markers and clubhouses are cut into pieces that lie together, so that those behind the eye or past their reach are left out. Bodies cast their shadow through a simpler shape (`simpler` in `src/actors/body.ts`).
- **The ground is drawn last** of all that is solid, because it is the dearest thing to work out, so nothing is spent on ground that something covers. Blocks more than 450 m off leave out corners where the ground is even (`thin` in `terrain.ts`). WebGL keeps its own order and mesh.

Safari, and so every browser on an iPhone, has faults of its own:

- When its graphics process crashes it calls the loss `destroyed`, which Three takes for its own doing and says nothing about. `Health` in `gpu/world.ts` listens to the device directly.
- It ends that process when work has waited for three seconds, so the game never lets more than two frames queue.
- Before Safari 27.3, drawing with a count written by the graphics chip could hang it, so there the grass count is read back.
- On an iPhone 17, `dFdx` and `dFdy` of the shirt's crease noise went wrong along the edge of every triangle and drew the mesh on the cloth in dark dots. The pictures here never show it. So a long calculation should return its own slope, as `shirtFolds` does, and take screen derivatives only of plain varyings.

Traps: keep numbers small inside `tanh`, `exp` and the like, because they overflow on graphics chips. Three widens small whole numbers in shared models in place, so `keepNumbers` puts them back when the view closes. Render targets are stored top down, the other way from WebGL.

`node tools/compare-renderers.mjs <playwright> <folder> webgpu|webgl [view ...]` takes the same views with either renderer.

## How the big course stays fast

All holes share one frame of metres; on the Dam 9 the origin is the back tee of the 6th. `src/render/terrain.ts` meshes the ground finely near the camera and coarsely far away. `WorldView` draws one shadow map around the camera and redraws it only when the view leaves it; past its edge, `distantShade` in `src/render/ground.ts` supplies tree shade worked out at load time.

## What a player downloads

The build (`vite.config.ts`) stores each course's ground heights as the differences between neighbouring points (`src/course/packing.ts`), which compresses to about half as much. `public/assets` and the tools that write it are unchanged, and `npm run dev` serves those files as they are. Short sounds go out as FLAC, which loses nothing (`tools/build-sounds.py`, needs ffmpeg). Phones load the four 2048-pixel turf pictures at 1024 (`*-phone.webp`, resized from the originals with Pillow; redo them when an original changes). `public/_headers` lets a browser keep built scripts and styles, whose names change with their contents.

## What is measured and what is inferred

Ground shape comes from the USGS 1 m elevation model and tree positions from USGS lidar. Greens, bunkers, water and buildings come from map outlines. Lengths follow the mapped tees and come within 5% of the scorecard, except the 2nd and 6th, whose back tees are mapped well forward of their scorecard yardage. The arroyo is drawn as sand and desert scrub. House roofs take their height and shape from lidar; walls, windows and colours are invented. Bunker depth, pond beds, pin positions, lines of play, tree species, pond reeds and green speeds are estimates.

The brush of the desert and of the sea cliffs (`src/render/scrub.ts`) is built the same way as gorse: cards of leaves from a picture (`tools/bake-desert-brush.py`), sage and chamisa where it grows, never bare triangles for leaves.

### Practice grounds

The map outlines Augusta's tournament practice ground in full. At Dam 9, UNM North, Sandia and Cochiti the greens, range tees and range turf that the map lacks were traced from USGS aerial photographs of 2023, and the ground is surveyed. Cochiti's photograph shows one practice green, so putting and chipping share it. Estimated everywhere: hole positions, baskets, stands and boards, and, except at Augusta, where the range flags stand.

### Prairie Dunes

Measured: ground, trees and building heights from USGS lidar of 2018; greens, fairways, tees, bunkers, paths, the range and its five target greens from OpenStreetMap; pars, stroke indexes and yardages from the scorecard. The map numbers no holes, so greens were matched to the card by length and description, and all but the 2nd (158 yards against 170) come within about 5% of it.

The edge between turf and prairie is measured too. The prairie had been burned shortly before the lidar flight, so its echo is nearly black where watered turf is nearly white. `tools/courses/prairie_dunes_survey.py` turns that into the height of the grass, which `fetch_course.py` stores in 2.5 m cells.

The 15th is played through old cottonwoods. Where their trunks stand comes from lidar returns below 10 m, as their crowns lean away from their feet, and matches a photograph from Jeremiah taken from the back tee. The back markers stand on the spot it was taken from.

The map was traced from a photograph that sat up to 5 m off the ground, which left tees and greens hanging over the edges of their own pads. `prairie_dunes_survey.py` compares 443 mapped features with the level ground, bright turf and dark sand in the lidar and writes `prairie_dunes_shift.json`, how far to move the map in each part of the course. Each tee then slides up to 4 m onto its flat and is levelled to a slope of at most 1 in 80.

The 12th's cottonwoods are placed the same way as the 15th's, one by one, and match a photograph from above its fairway. They have broad, low crowns, as they stand in the open.

The plum and sumac thickets are built as the gorse is (`src/render/gorse.ts`), from a picture of leaves of their own (`tools/bake-prairie-thicket.py`).

Estimated: how tall the grass stands (knee to chest high) and its colours, which stems are plum or sumac thickets, tree species, the look of the clubhouse, pins, lines of play, bunker depth and green speed.

How tall grass works, on any course whose file has a `plant` function:

- `course.tall(x, z)` is its height in metres. A ball loses speed for every metre it cuts through it, and rests in one of three lies that cost between a fifth and more than half of the speed. From the worse two the game also offers an unplayable drop for one stroke.
- `src/render/prairie.ts` draws it in three distance bands of opaque blades without textures: single blades and seed heads to 15 m, broader ones to 46 m, and clumps to 100 to 170 m, by the grass setting. Past that the ground shader takes the canopy's colour. Only patches in view are drawn.
- Gusts cross it as waves in the direction of the wind in play. It parts round the golfer, the cart and the ball, stays down where wheels have been, and is cut short where it would hide the golfer.

### Wynn Golf Club
The resort course behind the Wynn on the Las Vegas Strip, par 70.

- **Measured or mapped:** ground and trees from USGS lidar of 2022; greens, tees, fairways, bunkers, water, building footprints and heights and the monorail from Overture Maps; mulch beds from USDA aerial photographs; pars, stroke indexes and yardages from the scorecard as GolfPass lists it.
- **Worked out:** the order of the holes, which no map numbers, from the card's lengths, the doglegs and the water. Eight teeing grounds that the map lacks are laid at the card's lengths.
- **Landmarks** (`src/courses/wynn.ts`, modelled in Blender by `tools/wynn`): the Strip round the course, a Sphere that has something to say about your shots, the High Roller, the 18th's waterfall, the event pavilion.
- **Guessed:** colours and shapes of the towers, the clubhouse front and the Tee House, the waterfall's rock, pins, lines of play, tree species, green speed 11, the chipping green, the food and the tournament.

### Tobacco Road
Mike Strantz's course of 1998 in old sand quarries at Sanford, North Carolina, par 71. `tools/courses/tobacco-road.md` has the sources, a list of what each hole is known for, and every guess.

- **Surveyed:** the ground (North Carolina's 1 m lidar of 2015), and the greens, fairways, tees and lake of OpenStreetMap. The islands of grass in the great sands are traced from a USGS aerial photograph of 2022.
- **Landmarks** (`src/courses/tobacco-road.ts`): the board and tin clubhouse, the log house by the 14th, the boardwalks, the bells past the blind shots, the timber stairs, the silos behind the 13th.
- **Guessed:** heights of buildings and trees, and the forward tees of eight holes, which no map shows.

### Lost Marsh
Charles Howard's course of 2003 in Hammond, Indiana, par 72, on a hill of steelworks slag beside George Lake. `tools/courses/lost-marsh.md` has the sources, a list of what each hole is known for, and every guess.

- **Surveyed:** the ground, trees and tee islands (USGS lidar of 2017), and the greens, fairways, lake and paths of OpenStreetMap. The plans and heights of the clubhouse, tanks and pylons come from the lidar too.
- **Landmarks** (`src/courses/lost-marsh.ts`): the timber-walled islands and bridges, the clubhouse, the oil tanks, the bell tower of Whiting, the refinery and Chicago.
- **From photographs:** the clubhouse's brick and eaves, the timber walls and the white slag beach by the 10th.
- **Guessed:** the far skyline and the inside of the clubhouse. The 7th and 16th play 33 and 69 yards short of the card, because no tee stands further back.

### Southern Hills
The championship course in Tulsa, par 71. The West Nine beside it is scenery.

- **Measured:** ground and trees from USGS lidar of 2016-17; greens, fairways, bunkers, creeks, paths and buildings from OpenStreetMap, which was redrawn after Hanse's restoration of 2018-19; pars, stroke indexes and yardages from the scorecard. The 7th plays at the 489 yards of the 2022 PGA Championship.
- **Changed by hand, as the lidar is older than the restoration** (`tools/courses/southern_hills_survey.py`): filled bunkers closed, new ones dug, the 6th, 7th, 14th and 17th greens relaid as gentle slopes, creek beds cut to run downhill, and teeing grounds added where the map lacks them.
- **Landmarks** (`src/courses/southern-hills.ts`): the pink clubhouse, the clock tower, the shelter under the lawn and downtown Tulsa, shaped from the lidar and photographs.
- **Guessed:** windows and trim, creek depth, bunker depth, pins, lines of play, tree species, green speed 11, range flags, the food and the tournament.

### Little Miami
The par 3 course at Little Miami Golf Center in Newtown, Ohio, with its range and mini golf. The regulation nine next to it is left out.

- **Measured:** ground, greens, tees and trees from the 2021 Ohio survey, which has about 45 laser points in every square metre. That is enough to see the mini golf too: the outline and slope of all eighteen carpets, the humps, the boulders and the little house come from it.
- **From the Great Parks scorecard:** pars, stroke indexes and tees. Holes measure within about 5 yards of the card.
- **Guessed:** the mini golf's playing order, cups, pars and hole names; what the arch, the house and the post on the last look like; brick edging and colours. On the course: pins, tree species and which range target is which.

**How the mini golf works.** It is an Easter egg, so no menu, record or description mentions it. Walk up to it beside the clubhouse during a round, a single hole or practice and the game offers it. Leaving puts the golfer back where they stood, with everything else as it was. `src/course/minigolf.ts` holds the carpets as a surface of their own above the ground, with kerbs, boulders and walls a ball bounces off. `src/game/minigolf.ts` keeps score: six strokes at most, one penalty for leaving the carpet, a free drop for a ball that stops in a tunnel. `src/render/minigolf.ts` draws it in a few meshes that are hidden from far away. Branches over it are cut up to head height in `trees.ts`, so nothing hangs in front of a putt. Any course can have one: see `mini` in [tools/courses](tools/courses/README.md).

### The Old Course at St Andrews

Measured: ground, building heights and gorse from the Scottish Government's half-metre laser survey of 2021 (`tools/courses/st_andrews_survey.py`); greens, tees, bunkers, burn, paths, walls and buildings from OpenStreetMap; pars, stroke indexes and the 2022 championship yardages from published cards. All but the 13th come within about 5% of the card: its furthest tee is not on the map, so it plays 433 yards against 465. The course is as it was surveyed, before the changes that began in late 2025.

Estimated: how tall the fescue and marram stand, grass colours, how each shared green divides between its two holes, bunker depth, pins, lines of play and green speed; the look of the houses; and on the landmarks (`src/courses/st-andrews.ts`) the windows, colours and trim, which follow listings and descriptions. The starter's box stands roughly in its place. The lettering on the sheds is plain type, and no club's crest is used.

What a links adds, on any course whose `look` asks for it:

- `region='links'`: dry, faintly striped turf, fescue and gorse in place of prairie, a beach in place of desert, slate-roofed streets drawn in blocks, and Fife on the horizon.
- Gorse (`src/render/gorse.ts`): the bushes the survey found, with a picture of their own (`tools/bake-links-gorse.py`). About half stand in full flower, in drifts, and the rest have a few flowers. Which ones flower is a guess, and the flowers stay all year. They only change the picture.
- `revetted=True`: bunkers get level floors and near-vertical walls of stacked turf.
- `sea`: open water to the horizon (`src/render/sea.ts`). It is one sheet that mirrors only the sky, so it never draws the scene twice.
- Two holes can name the same green. Each keeps its pins to its own part, clear of the other's, and flies its own `flag`.


The other seven St Andrews Links courses share surveyed Scottish terrain, real golf outlines, mapped tees, estate and coastal scenery, practice grounds and clubhouses. The full eight-course resort includes Craigtoun, added in 2026. See [St Andrews resort course notes](tools/courses/st-andrews-resort.md) for sources, reproduction, and limitations.

### South Lakes

- **Measured:** ground and trees from the USGS survey of winter 2016 to 2017; greens, fairways, tees, bunkers, ponds, paths and buildings from OpenStreetMap. The map lacks three greens, traced from the survey's picture of the ground.
- **From the scorecard (TheGrint, GolfLink and GolfPass agree):** pars, yardages and stroke indexes.
- **Deduced:** which hole is which. No course map was found and the map numbers no holes. The order was worked out from the card: the four short greens are the par 3s, each green leads to the next tees, and every hole then measures within 17 yards of the card.
- **Guessed:** the chipping green, the teeing grounds the map lacks, the range's flags, lines of play, pins, bunker depth, green speed, the clubhouse's colours and windows, and tree species.

### The Canyons at Blackjack Ridge

- **Measured:** ground and trees from the USGS survey of winter 2016 to 2017, which has more than 20 laser points in every square metre; greens, fairways, tees, bunkers, paths and buildings from OpenStreetMap; the edge of the woods from how the crowns close over in the survey; bare rock and dirt from steep walls and the 2022 photograph (`tools/courses/blackjack_ridge_survey.py`). The course climbs and falls about 65 metres. The towers of downtown Tulsa (`src/courses/blackjack-ridge.ts`) stand ten kilometres off at their mapped places and heights.
- **From the club's scorecard (June 2018):** pars, yardages, stroke indexes (the gold and silver row) and hole numbers. OpenStreetMap numbers no holes, but the card has a course map: laid over the survey, all 18 of its flags fall on the right greens.
- **From photographs on the club's site, Oklahoma's golf trail and GolfPass:** white sand, brown clubhouse, yellow sticks with a red, yellow or blue flag for a front, middle or back pin, the pines by the 10th and the range, how clearly Tulsa shows, and a bunker each at the 4th, 11th, 15th and 16th that is newer than the map. Those four are placed by eye, to within a few metres. The long grass on the canyon's banks, where the ground is too steep to mow, is from the photographs too (`weeds()` in the survey). The photographs themselves are not in the game.
- **Shorter than the card from the back tees:** the 1st (322 yards against 360), 4th (292, 336), 5th (438, 510), 10th (338, 360), 11th (278, 310), 13th (439, 474), 15th (297, 330) and 18th (335, 380). The tees and greens stand where the map has them. The other ten come within about 7%.
- **Guessed:** the property line, tree species beyond oak, cedar and pine, the clubhouse's windows, pins, lines of play, bunker depth, green speed and range flags. The map shows one practice green, so putting and chipping share it.

`look=dict(forest=True)` covers the hills with oak woods to the horizon, browns the bare ground, and names lies after leaves and dirt. It works on any course.

### TPC Scottsdale (Stadium Course)

- **Measured:** ground, trees and most saguaros from the USGS lidar survey of November 2020; greens, fairways, tees, bunkers, water, paths and buildings from OpenStreetMap; turf edges from a USGS aerial photograph of 2021 and Sentinel-2. All 18 holes come within 8 yards of the card.
- **The 16th's stadium** stands in every round, not only in tournaments: three storeys of skyboxes down both sides and behind the tees, open bleachers by the green, a video board and the tunnel onto the tee. Its outline is the half-built one the survey caught, finished from satellite photographs of tournament week. `src/course/coliseum.ts` makes it solid (a ball that finishes in the seats gets a free drop) and has the crowd cheer a tee shot on the green and boo one that misses. `src/courses/tpc-scottsdale.ts` draws it. Heights, colours, seating and banners are estimates, and no sponsor's or club's mark is used.
- **The desert:** palo verde, mesquite, saguaro and ocotillo are grown from scratch by `tools/bake-sonoran.py`. Desert ground plays as fine gravel, close to sand.
- **Guessed:** where 28 of the 43 saguaros stand (planted by eye near tees and greens), the stone footbridge at the 15th, building colours, pins, bunker depth, green speed, range flags and the rerouted cart path round the stadium.

### Shinnecock Hills

The 2026 championship course on Long Island: eighteen holes, the range, a putting green and a chipping green.

- **Measured:** ground from the USGS lidar survey of 2024 and trees from that of 2014; greens, fairways, tees, bunkers, paths, the pond and buildings from OpenStreetMap.
- **From published cards:** pars, hole names, yardages and the men's stroke indexes. The back tees are the 2026 U.S. Open's; Red, Green, Blue and White are the members'. The map numbers no holes, so greens were matched to the card by length and published descriptions. Every hole measures within 3 yards of the card except the 5th (588 against 592), 6th (486 against 495) and 16th (603 against 614).
- **Placed by Claude:** tees the map lacks, the sand along the north edge, and the range's mown landing area, traced by eye from a 2023 USGS aerial photograph.
- **The fescue** (`tools/courses/shinnecock_survey.py`) covers whatever is not mown, built, paved or under trees. Its height, 0.3 to 0.85 m, and colour are chosen. It plays as long grass, the same rules as Prairie Dunes, and the fairways run like any other watered fairway.
- **Guessed:** the clubhouse's gables, verandas, windows and flag (`src/courses/shinnecock.ts`; only its footprint and ground are surveyed), pins, lines of play, bunker depth, green speed, tree species, range flags, the menus, and the tournament's name.

### Shadow Creek and Shadow Creek at Night

Tom Fazio's course of 1989 in North Las Vegas, pine woods and creeks raised out of bare desert: eighteen holes, the range, two putting greens and four chipping greens. It can be played by day, or after dark with every hole lit. `tools/courses/shadow-creek.md` has the sources and every guess.

- **Surveyed:** the ground (USGS 1 m lidar of 2022), the trees from the same flight, and the greens, tees, bunkers, creeks and ponds of OpenStreetMap. Every Championship tee but the 11th's, 28 yards short, is within 14 yards of the card.
- **Landmarks** (`src/courses/shadow-creek.ts`): the waterfalls of the 17th and 18th, red stone ledges, the fieldstone bridge, willows, log-edged paths to the tees, red telephone boxes, and the white clubhouse with its green awnings.
- **Night** (`src/courses/shadow-creek-night.ts`): 144 screened light towers, like those of The Showdown in December 2024, and the lights of Las Vegas on the horizon. The real event lit holes 5 to 18. Where its towers stood was never published, so these are placed by rule.

### Winged Foot West

A. W. Tillinghast's West Course in Mamaroneck, New York, as Gil Hanse restored it: eighteen holes, the range, a putting green and a chipping green. `tools/courses/winged-foot-west.md` has the sources and every guess.

- **Surveyed:** the ground (USGS 1 m lidar of 2018), the trees from the same flight, and the greens, fairways, bunkers and paths of OpenStreetMap. The Blue tees match the card to a yard or two.
- **Landmarks** (`src/courses/winged-foot-west.ts`): the stone and slate clubhouse with its striped awning over the 18th green, its roofs measured from lidar, and the creek by the 6th and 15th.

### Oakmont

The course near Pittsburgh as it was for the 2025 U.S. Open, after its restoration: eighteen holes, the range, two putting greens and a chipping green. `tools/courses/oakmont.md` has the sources and every guess.

- **Traced from the ground itself:** the map and the photographs are older than the restoration, so `tools/courses/oakmont_survey.py` finds the bunkers, the Church Pews, the ditches and the new tees in the 1 m survey of 2024.
- **Islands in the sand:** where a bunker's shape has holes in it, `fetch_course.py` writes one outline with a cut of no width run in to each island, and `Course.rasterise` looks past the cut.
- **Landmarks** (`src/courses/oakmont.ts`): the turnpike in its cutting, the railway, the bridges, the shelters, the lodges and the flagpole. The clubhouse is in `src/courses/oakmont-clubhouse.ts`: roofs measured from lidar, its front from a photograph.

### Bethpage Black

The state park course in Farmingdale, New York, with the warning sign at the first tee: eighteen holes, the range, two putting greens and a chipping green. `tools/courses/bethpage-black.md` has the sources and every guess.

- **Look:** `plants: 'bluestem'` keeps a wooded fescue course in stripes with paved paths, and turns its tallest grass russet. `uForest` is 1.25 for it in both renderers.
- **Landmarks** (`src/courses/bethpage-black.ts`): the sign on the 1st tee's railing, the car court and the range canopy. The clubhouse is in `src/courses/bethpage-clubhouse.ts`: its plan and roofs are measured from lidar, and its walls, windows and glass ballroom follow photographs. `src/courses/plan.ts` raises buildings from their plans, and Pinehurst uses it too.

### Greatest Hits: Parkland

Eighteen famous inland holes on an island that does not exist, from Royal Melbourne's 6th to Winged Foot's 18th, with Amen Corner whole. `tools/courses/fantasy-parkland.md` has the source of each hole and every guess.

- **Real:** the outline of every hole, and the ground of sixteen, from open surveys. Each hole was moved, turned and raised as a whole, never stretched.
- **Shaped from photographs:** the 1st (Royal Melbourne) and 3rd (Banff), for which no fine survey is open.
- **Made up:** the coast, the mountains, the woods and paths between the holes, and which pads the forward tees use.
- **Landmarks** (`src/courses/fantasy-parkland.ts`): Winged Foot's clubhouse, Augusta's bridges, Kawana's lighthouse, Sunningdale's hut, the sea cliffs and the mountain.

### Pinehurst No. 2

Donald Ross's course in the North Carolina sandhills, as Coore and Crenshaw restored it: eighteen holes, the range, the Thistle Dhu putting course and three chipping greens. `tools/courses/pinehurst-2.md` has the sources and every guess.

- **Measured:** ground from the state's 2015 lidar; lawns, sand and trees from the USDA photograph of 2022; greens, bunkers and buildings from OpenStreetMap. Every hole measures within about 14 yards of the card.
- **`look.plants: 'wiregrass'`** gives the sandhills: tan native sand, clumps of wiregrass and pine cones (`src/render/wiregrass.ts`), pine straw under longleaf pines, and no rough.
- **Landmarks** (`src/courses/pinehurst-2.ts`): the clubhouse, the Walk of Fame, the Putter Boy and the learning centre's clock tower. Plans are traced and heights estimated.

### Bandon Dunes

The resort's first course, by David McLay Kidd (1999): eighteen holes, the resort's practice center and the beach below the bluff.

- **Measured:** ground, bluff and beach from Oregon's coastal lidar of 2008 (NOAA Digital Coast), with trees and the lodge's height from the same flight; greens, fairways, tees, bunkers, paths and buildings from OpenStreetMap; open sand and gorse from a USGS aerial photograph of 2024 (`tools/courses/bandon_dunes_shore.py`, `bandon_dunes_survey.py`).
- **From the published card:** pars, yardages and the men's stroke indexes. The map numbers no holes, so greens and tees were matched to the card by length. Every hole measures within 20 yards of it; the 16th is the furthest off (345 against 363).
- **`look.region: 'dunes'`** is a links in dry fescue, marram, gorse and pale sand. Its fairways have the same links roll as St Andrews, and no other course does.
- **Gorse** (`src/render/gorse.ts`; the St Andrews courses use it with a picture of their own, see there): solid mounds in a picture of massed shoots with sprays standing out of them, drawn by `tools/bake-gorse.py`. Each course's `shrubs` give the bushes the survey found, and more are planted wherever its long grass is over 0.8 m deep, which marks a thicket. They only change the picture; the ball still plays from the depth of the grass. `look.leaf` darkens the pines, as Oregon's shore pine and spruce are darker than the models.
- **The sea** is a penalty area. `look.surf` gives the line of the water's edge, and `src/render/sea.ts` rolls breakers in to it. The beach and the blowouts play as bare sand. A ball lost in the sea is dropped on top of the bluff.
- **Landmarks** (`src/courses/bandon-dunes.ts`): the lodge behind the 18th green, drawn from a photograph on its surveyed footprint, the driftwood bench at the 17th tee, and the sea stacks off the town.
- **Guessed:** the sea bed, how high the gorse has grown since 2008, tree species, the back of the lodge, the size of the sea stacks, seven or so tees the map lacks, the two short-game greens and range flags, lines of play, pins, bunker depth, green speed (10), the menus, how hard its tournament's field finds it, and the tournament's name.


The six additional courses at Bandon share a newer Oregon DOGAMI bare-earth and surface mosaic, mapped routing and official scorecard references. See [Bandon resort course notes](tools/courses/bandon-resort.md) for the sources and the limitations of the recreation.

### Pebble Beach Golf Links
All 18 holes and the range, from USGS 1 m elevation (California), 2017 to 2020 lidar for the trees, 2021 NAIP aerial photos and OpenStreetMap. It is the first course on an ocean.

- `tools/courses/pebble_beach_survey.py` keeps the surveyed land and invents the seabed, because lidar does not see under water. `tools/courses/pebble-beach-shore.json` outlines the beaches.
- The sea is a penalty area. Cliffs, ledges and reefs play as `rock`, with a random bounce, and a ball on them can be dropped back on grass for a stroke. The beaches play as desert sand.
- The sea wall along the 18th and the pier are built in `src/courses/pebble-beach.ts`, and the cypresses and pines by `tools/bake-cypress.py`.
- The survey smooths rock away, so `src/course/coast.ts` carves broken beds, reefs and stacks into the ground when the course loads: the ball, the surf and the picture all meet the same shape. `src/render/cliffs.ts` draws the rock finely over it, pushed out into buttresses, and lets the ordinary ground down out of sight behind. The brush on the cliffs is in `src/render/scrub.ts`.
- The rock was matched to photographs of the 6th to 9th and the 18th: dark ribbed shale at the foot, ochre soil above, scrub over the brow. Where each reef lies is invented.
- The fairways roll like any other course, not like St Andrews.
- Inferred: the depth of the sea, the height and stone of the wall, the boulders, the buildings' look, the pins and the green speed (10.5). The name of the tournament is made up.

### Augusta National

`tools/courses/augusta_survey.py` plants the trees from lidar (flown in November 2018), fits the azaleas under them, cuts the two creeks into level reaches and places the landmarks (`augusta_survey.py practice` replants only the practice ground); its answer is kept in `augusta-survey.json` and read by `augusta.py`. `src/courses/augusta.ts` draws the clubhouse, cabins, stone bridges, scoreboards and flower circle. Footprints, bridge positions and roof heights are surveyed or mapped. Estimated: windows, trim and colours, the bridges' arches, tree species, the azaleas along the 13th's creek and behind the 12th green, lines of play, pins, bunker depth and green speed. Names on the scoreboards are invented and the club's logo is not used.

### TPC Sawgrass

The Players Stadium Course. `tools/courses/tpc_sawgrass_survey.py` finds the water, the timber-walled banks, the woods, islands in bunkers and bridges; `src/render/bulkhead.ts` draws the timber and `src/courses/tpc-sawgrass.ts` the clubhouse.

- **Measured:** ground from the 1 m USGS survey of 2018 and trees and roofs from its laser points; greens, fairways, tees, bunkers, water, walls and paths from OpenStreetMap; pars, yardages and stroke indexes from the club's scorecard.
- **From photographs:** the timber at the 4th, 7th, 11th and 16th to 18th, the island green with its little tree island and flower beds, the palms, the moss on the oaks, the clubhouse's red tile roof and two towers, the yellow sticks.
- **Shorter than the card from the back tees:** by up to 6% on a few holes, the most at the 18th (437 yards against 462). Five back tees missing from the map were added by eye.
- **Guessed:** the property line (the Valley course is left out), tree species, the clubhouse's detail and menu, pins, bunker depth, green speed 12, wind, range flags, and which banks are walled where the map does not say.

### The Bad Little Nine

The nine par threes at Scottsdale National: 2020 USGS 1 m survey and lidar, a dated OpenStreetMap outline snapshot, and turf from the 2021 USGS aerial. Photographs and the club's descriptions check the mounds on Shotgun, the trenches on Stinger and the 999-square-foot Grey Dog green. Native saguaros are inferred from compact upright lidar returns, with the game’s native Sonoran meshes. Some tee-to-green lengths differ from the published scorecard, notably the eighth; the surveyed map takes precedence. References, differences and approximations are in [the course notes](tools/courses/bad-little-nine.md).

### Tapatio Springs

The Tripp Davis-renovated Texas Hill Country resort course: eighteen holes, surveyed oak/juniper canopies, the resort grounds, spring-fed hazards and the actual practice facilities. Bare-earth terrain and individual ground-height corrections are from USGS 3DEP Texas Hurricane B2 (2018–19), supplemented by public NAIP and OpenStreetMap. Routing and tees were checked against the June 2025 official card and the club's map. See [course notes](tools/courses/tapatio-springs.md) for measured versus estimated details.

### LaFortune and LaFortune Par 3

Two 18-hole courses in LaFortune Park, Tulsa, sharing one clubhouse, range and short game area. The par 3 is played at night, as it can be there from April to October.

- **Measured:** ground and trees from the USGS survey of the winter of 2016 to 2017; greens, tees, fairways, bunkers and water from OpenStreetMap, the main course's checked against an aerial photograph. The par 3's numbers come from the club's own drawing of its 2018 rebuild, and every hole measures within about 6 yards of its card.
- **Worked out:** the main 18's order of play, from its card. No numbered map was found, but the four of its holes that show on the par 3 drawing agree. The back tees on the map are 17 to 55 yards short of the card's Black yardage on the 3rd to 6th, 8th, 9th, 14th, 17th and 18th, and were left where the map has them.
- **Out of date:** the survey is older than the par 3's rebuild, so its newer greens have the older ground's slopes. The aerial photograph on the 2022 USGS map is older too. Trees that the club's drawing of the new course no longer has were taken out; any planted since are missing.
- **Cart bridges:** the club's drawing shows the par 3's two, over the pond by the 2nd and the stream between the 8th and 9th. The main course's is where the mapped path crosses the creek between the 4th and 8th greens.
- **Guesses:** where each floodlight pole stands and how high it is, from the club's night photographs; what the cart bridges are made of; the grill's menu and prices, range flags, pins, lines of play and tournament names.

### Paradise Hills

* Measured: USGS MRCOG 2018 one-metre bare-earth lidar and point cloud; the numbered routing, greens, fairway edges, bunkers, mapped tee pads, paths and buildings from OpenStreetMap. May 2024 USDA NAIP imagery traces watered ground, the filled pond and the xeric practice range and target areas.
* From the club's four-tee scorecard: par 72, Blue 7,040, White 6,580, Silver 5,885 and Red 5,310 yards. Tee markers are located by visible teeing grounds before yardage; some photographed placements are shorter than the printed card. They are not surveyed markers. Red Lawrence's Westside routing and the Sandia skyline are preserved.
* Inferred: range flags and short-game practice green outlines, clubhouse facade and doors, tee pad shapes absent from the map, species, green speed, sand and flag colours, menus and tournament name. Sources and reproducibility in the [course notes](tools/courses/paradise-hills.md).

### Ladera and Ladera Executive

- **Measured:** ground, trees and watered grass from the 2018 USGS survey; the 18's greens, fairways, ponds and most tees from OpenStreetMap. The Executive Nine is on no map: its greens were traced from the 2023 aerial photograph.
- **Worked out:** the 18's order of play, from its scorecard. Blue tees measure within about 20 yards of the card. A regular confirmed the nine's order, drew its par 3 fairways and says its bunkers are gone. The tree on its 4th can hide a back pin but never the green.
- **Guesses:** exact tee spots, the clubhouse's plan, the cantina's menu and prices, range flags and tournament names.

### Puerto del Sol

- **Measured:** ground, trees, the water tank's size and the range's light masts from the 2018 USGS survey; greens, fairways, bunkers and numbered tees from OpenStreetMap. The putting green, range tee, bare ground and cart paths were traced from the 2023 aerial photograph.
- **Off the card:** the 8th plays about 464 yards from the back, not 495, because the rest would lie outside the property. The 2nd's back tee was added to match the card. Yardages are GolfPass's; the city quotes slightly longer totals.
- **Guesses:** the direction of play on the range, the tank's paint, the lamps, the clubhouse menu, flags, pins and lines of play.

### Balloon Fiesta Park

The six-hole pitch and putt at the Golf Center at Balloon Fiesta Park, Albuquerque.

- **Measured:** ground and trees from the 2018 USGS survey, green shapes, bunkers, the stream, the lanes and the range from the 2020 aerial photograph. No map has them. The holes play 185, 145, 65, 85, 120 and 105 yards, as on the card.
- **Guesses:** which green each hole plays to, every tee, the stream's outline and depth, the light poles, the menu, the caddie and the tournament's name. The only clue to the layout is a review that says the last two holes have water.
- **Not real:** the golf center closes for the Fiesta. Here it is open.

`look=dict(balloons='ascent')` sets it a little after eight on a morning early in October, with the sun just over the Sandias (`lightOf` in `src/render/sun.ts`) and the mass ascension under way. `src/course/ascent.ts` works it all out from the clock, so friends see the same balloons: 142 places on the lawn, clear of the golf, each sending up three balloons in turn. A balloon is filled lying down, stood up, held, and let go. It drifts south on the low air, some of them right down over the greens, then climbs into the wind that carries it back north. `src/render/ascent.ts` draws all of them in three calls, their long shadows in one more, and `src/render/gallery.ts` draws the people about.

A ball that meets a balloon bursts it. The ball loses over half its speed and drops, the cloth rips and hangs loose, and the balloon comes down trailing it and falls over. The eye follows it down. It lies there for 40 seconds and does not fly again until its next turn. There is no penalty. On line, each game works out for itself which balloons the others' balls have met, so nothing more is sent. The other Albuquerque courses keep their distant balloons (`balloons=True`), which no shot can reach.

### Arroyo del Oso

- **Measured:** ground, trees, watered grass and the concrete storm channel from the 2018 USGS survey and 2023 aerial photograph; every hole and most tees from OpenStreetMap. From the Blue tees 17 holes measure within 4 yards of the scorecard. The 8th's mapped back tee is 29 yards short of it. The Dam 9 next door is a course of its own and is scenery here.
- **Guesses:** Gold tee spots, which bare trees are cottonwoods, the clubhouse's colours (from one photograph), its menu, range flags and the tournament's name. The brush is every dark spot on bare ground in the photograph (`tools/courses/arroyo_del_oso_brush.py`).

## International courses

Six additional 18-hole courses use measured elevation and mapped playing surfaces. The course-specific source notes distinguish surveyed terrain, actual course routing and landmarks from inferred details, approximate tee yardages and the game's fictional event and clubhouse menus.

- [Lofoten Links](tools/courses/lofoten-links.md): Norwegian coastal links and the surveyed mountain horizon.
- [Cape Kidnappers](tools/courses/cape-kidnappers.md): New Zealand's dramatic coastal ridges, ravines and bridges.
- [Kawana Fuji Course](tools/courses/kawana-fuji.md): Japanese coastal woodland, the lighthouse and terrain-derived Mount Fuji skyline.
- [Crans-sur-Sierre](tools/courses/crans-sur-sierre.md): the playable 2026 Ballesteros tournament layout and surveyed Alpine peaks.
- [Sunningdale Old](tools/courses/sunningdale-old.md): measured English heathland, pines, heather, clubhouse and the halfway hut.
- [Westman Islands](tools/courses/westman-islands.md): Iceland's basalt coastline, volcanic hills and the island's extraordinary golf setting.

All six keep the existing physics, course selection and renderer choice. New course landmarks use materials supported by both renderers. Remote links with no mapped town do not generate imaginary trees from an empty town list.

## Wichita municipal golf

The four city courses use surveyed terrain, aerial-checked outlines, official cards and mapped landscaping. Clubhouse menus and tournament names are fictional; course source notes distinguish survey geometry from approximation.

- [Auburn Hills](tools/courses/auburn-hills.md)
- [Arthur B. Sim](tools/courses/arthur-b-sim.md)
- [MacDonald Golf Course](tools/courses/macdonald.md)
- [Tex Consolver](tools/courses/tex-consolver.md)

### Royal Portrush

The Dunluce Links at Portrush, Northern Ireland, use the 2021 DAERA coastal lidar and 2010 OSNI lidar where the newer survey misses the first tee area. The club’s regular par-72 routing uses three tee sets, and is walked with a caddie. The White Rocks, the cliffs to Dunluce and the Skerries beyond it come from the same survey. See [the survey notes](tools/courses/royal-portrush.md) for the sources and post-survey changes.

**Royal Portrush, Valley Links**, beside it, uses the same survey and scenery. It has the par-71 routing of the years after the 2019 Open's changes, which is what the 2021 survey shows. The club has rearranged some holes since. The hole order was worked out from the card's yardages; [its notes](tools/courses/royal-portrush-valley.md) say how.

### Royal County Down

The Championship Links at Newcastle, Northern Ireland, below the Mountains of Mourne: eighteen holes, the range, a putting green and a chipping green. `tools/courses/royal-county-down.md` has the sources and every guess.

- **Planting:** gorse, heather, marram and fescue are told apart in a colour and infrared photograph of 2021. The heather is drawn by `src/courses/royal-county-down.ts` from `src/courses/planting/royal-county-down.json`.
- **Look:** `look.moor` gives the horizon green fields, dark woods, heather moor and screes. The game's own haze stays off it (`userData.painted`).
- **Landmarks:** the clubhouse, the starter's hut, the flags on the terrace, the Slieve Donard hotel and the striped posts that show the line of the blind drives.

### Greatest Hits: Links

Eighteen real seaside holes, from Machrihanish's 1st to Pebble Beach's 18th, on a headland that is invented. Each hole keeps the ground of its own survey, turned and moved but not stretched; what lies between them is made up. [Its notes](tools/courses/fantasy-links.md) list where each hole comes from and every guess.

- **Two turfs.** `look.lawns` marks the parkland on a links: the four holes from Pebble Beach and Cypress Point are striped and run as parkland does (`Course.parkland`). Areas under `soft` have bunkers with sloping banks where the rest are revetted.
- **A long coast.** On a course with more than 150 blocks of cliff, the far ones are drawn in groups from fewer corners (`src/render/cliffs.ts`).

## Credits

The Wynn's falling water follows the waterfall shader in [MistFall](https://github.com/uzairdeveloper223/MistFall) by Uzair Mughal (MIT; [notice](public/third-party.txt)).

Elevation and lidar: USGS 3DEP; for St Andrews, © Crown copyright Scottish Government and Fugro (2021), Open Government Licence v3.0; for Royal County Down, NI 3D Coastal Survey 2021 (DAERA) and OSNI lidar 2010, © Crown copyright and database right, Open Government Licence v3.0. For Greatest Hits: Parkland also Virtual Shizuoka and Geoscience Australia (CC BY 4.0), MDT02 CC-BY 4.0 scne.es, swisstopo, the Environment Agency (OGL v3.0) and Natural Resources Canada (Open Government Licence - Canada). Outlines and buildings: © OpenStreetMap contributors (ODbL), through Overture Maps Foundation. Horizon: Terrain Tiles on AWS. Tree shapes: EZ-Tree (MIT, see `public/assets/ez-tree-LICENSE.txt`). Golfer: MakeHuman (CC0). Sky, leaves, stone, sand and dry grass: Poly Haven (CC0). Audio: the project owner’s filmed club strikes plus recorded Foley and field recordings from Freesound (CC0 and CC BY), OpenRCT2 (CC BY 4.0), TDC FOOTSTEPS (CC0), public-domain U.S. wildlife audio, and other credited sources. Full attribution and adaptation notes: [audio recording sources and licenses](public/assets/sounds-CREDITS.txt). The earlier synthesized Wyzowl kit sounds are no longer used. Ball collectors: recordings by Gammelsmurfen778, qubodup, pickanothername, soundofsong, FartMuffin and Sadiquecat (all CC0; links in `tools/recordings/collector/SOURCES.md`). Cart crashes: golf bag by Aaron Port (Cornwallis89), and recordings by Pól, qubodup, egomassive, F3ather, unfa, loganzsound, craigsmith, Wigglesworth, Rvgerxini and rubberduck (all CC0; sources in `public/assets/sounds-CREDITS.txt`). Club strikes: recorded by the game's owner. Robin: National Park Service. Red-winged blackbird: U.S. Fish and Wildlife Service (both public domain). Font: Archivo (OFL).

## Career

From Career on the title screen, start an amateur Full Career by choosing
New Mexico or the Great Plains. Win at two distinct municipal golf facilities
to unlock qualifying school; a top-ten finish earns the developmental tour
card. Local wins persist across seasons; ranking points alone cannot bypass
the municipal ladder. Then qualify for the 24-event professional season. Or choose
a 12-event Tour Career, or a four-event Majors Career. All use the same seeded
tournament engine, with persistent independent rivals instead of a fresh field
matched to the selected golfer. The four majors retain their identities across
seasons; Augusta stays fixed and other venues rotate. U.S. Open and Open Championship events have heavy rough, more
penal lies and exceptionally quick greens (13.2–15.5 on the Stimpmeter), not
available in ordinary round setup. Choose one, two or all
rounds when creating a career. Play, simulate an event or the rest of a saved
round, skip weeks, or withdraw; a tournament cannot be replayed once recorded
in a season. Standalone play and tournament saves are unaffected.

The discretionary budget starts at $400 in Full Career or $800 in Tour/Majors.
It is replenished after completed tournaments: $60
amateur, $120 developmental and $200 professional. Better finishes earn more:
winner 3×, top three 2×, top ten 1.5×, top twenty 1.25×; the highest applicable
reward wins. Missed cuts, skips and withdrawals earn nothing. Municipal events
are free; entry is $50 for developmental qualifying and tour events, and $100
for professional qualifying and tour events. The fee is deducted once when an
event is entered or simulated; skipped events are free, and withdrawals and
missed cuts do not refund the fee. A player may enter on credit but cannot buy
upgrades or paid refreshments until the discretionary balance recovers. The balance rebuilds deterministically from saved results. Unspent funds
carry forward. Prize earnings, bonuses and
travel expenses are separate. Every played round includes a $12 essentials
allowance. Other orders, including cooler purchases and all alcohol, debit the
discretionary budget. Orders exceeding available funds are disabled. Fixed
fictional currency equivalents are used for overseas courses.

Between events, invest in driver, iron, wedge and putter fittings, or full-swing,
short-game and putting lessons. All have five increasingly expensive levels,
improve live career shot physics and simulated player cards, and are saved with
the career. Standard rounds and rival profiles are unchanged. Completed career rounds are private by default, with an explicit Post score
option at the end of each round. If posted, the leaderboard labels the score as Career mode
with an approximate upgrade-adjusted handicap. Event and upgrade metadata
are retained internally, including Grand Slam events. Simulated,
unfinished or blacked-out cards cannot be posted. Standalone rounds are unaffected.

The career save is local to the device, versioned separately from course-based
rounds and tournaments. Calendar, eligibility, season and world rankings,
earnings, travel costs, sponsor bonuses, major trophies and simulated opponents'
results carry across seasons. Rankings, payouts and qualification rules are
fictional and simplified for the game; no actual money changes hands.

A resting ball on the green inside one foot in a played golf hole offers a
Tap in action, which animates a short putt and counts one stroke. Practice and
mini golf retain their normal putting controls.
