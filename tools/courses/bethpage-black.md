# Bethpage Black

A. W. Tillinghast and Joseph Burbeck laid out the Black in the state park at Farmingdale, New York, and it opened in 1936. Rees Jones restored it
before the U.S. Open of 2002. The build shows it as it is played today, from the back tees of its own card.

## Sources

- **Ground:** the USGS survey of Long Island of 2024 at 1 m (public domain), so the glacial hills under the 4th, 15th and 17th are measured.
- **Trees and roofs:** the 2014 lidar cloud of Long Island, also USGS. Trees that have come or gone in between are not there.
- **Sand and native grass:** the USDA's NAIP photograph, 60 cm in colour and infrared (public domain). `bethpage_black_survey.py` adds the sand it shows to
  the mapped bunkers and cuts the islands of grass out of them.
- **Greens, fairways, tees, paths, buildings:** OpenStreetMap contributors through Overture Maps. Two tee pads, on the 6th and 13th, and the
  practice green west of the clubhouse are drawn from the photograph.
- **Card:** the course's own yardages. Every hole measures within 8 yards from the Blue tees.
- **Weather and wind:** Republic Airport, beside the course, April to November (`tools/climate.py`): light northerly mornings, a sea breeze from the south after noon.
- **Look:** photographs of the holes and the sign by the 1st tee, compared by eye and not used in the game.

## What is worked out or guessed

- `plants='bluestem'` switches on stripes, paved paths and, where the native grass is tallest, russet bluestem. It stands on the islands and lips
  of the bunkers; how thick it is on each lip is chosen, because the photograph was taken before it turns.
- The White and Red markers of the 15th, and the forward ones of the 17th and 18th, stand up to 69 yards off the card: the pads the card means are
  not on the map or in the photograph.
- The clubhouse (`src/courses/bethpage-clubhouse.ts`) stands on its true plan, and the lidar gives its roofs, chimneys and flagpole. Its walls, windows and trim were drawn by eye
  from photographs, none of which is copied into the game: two of the terrace side at tigergolftraveler.com (Bethpage State Park Black, 2014), and the gallery of the Heritage Club at
  Bethpage, for the ballroom from the putting green and at night, the car court and the terrace. They show grey shakes over brick in the gables, black shutters with a white bird,
  the three-light window under a fan, louvred dormers over the bar, the awning, the glass room, the skylit ballroom railed with fretwork, and the entrance canopy.
- No photograph found shows the pro shop's court, the kitchen wing, or the car-court ends of the two gables. They repeat the brick, shutters and gables of the sides that are known.
- Tree kinds follow the shape of each crown: mostly oaks, with some elms and white pines.
- The menus, the hut by the 13th tee selling food, the caddie and the tournament are made up.

## What to look for

- The warning sign on the railing behind the 1st tee.
- The great cross bunker of the 4th, with a second one over its shoulder and the green hidden above both.
- The 15th green, up a bank taller than a house, and the ring of sand round the 17th.
- The climb from the 18th fairway to the clubhouse.

A fresh download cache needs `python3 tools/fetch_course.py bethpage-black` twice: the first run fetches the outlines that the tees are fitted to.
