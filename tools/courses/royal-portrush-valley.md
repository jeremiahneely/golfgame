# Royal Portrush, Valley Links

The second course of Royal Portrush, in the low ground between the Dunluce Links and the dunes of the East Strand. It shares the survey, the frame, the planting rules and the scenery of the [Dunluce Links](royal-portrush.md), whose notes list every source and licence.

## Which Valley this is

The Valley gave two holes to the Dunluce for the 2019 Open, and has been changed again since. The game has the 18 holes that opened after the first change, because those are the ones the 2021 survey and photograph show whole. Names, pars, yards and stroke indexes are those of that card: [Wikipedia's table](https://en.wikipedia.org/wiki/Royal_Portrush_Golf_Club) and [GolfTraxx](https://golftraxx.com/scorecard?course_name=Royal+Portrush+Golf+Club-Valley&zipcode=BT56+8JQ&static=true), par 71, 6,346 yards from the Championship and 6,107 from the Medal tees.

[The club's present guide](https://www.royalportrushgolfclub.com/courses/the-valley/) lists a par 72 of up to 6,857 yards in another order. Several of its holes, such as its 3rd, 8th and 9th, do not fit any green and tee of 2021 together, and new shaping beside today's 7th green in the photograph shows work under way. To build it, a newer survey is needed.

## How the holes were matched

OpenStreetMap has every green, tee, bunker and fairway, but no hole numbers. The order was worked out from the lengths: from the mapped pads to the mapped greens 34 of the 36 tees come within 10 yards of the card, and the other two within 16. Then each green lies next to the following tee. It also agrees with descriptions: the 3rd seen from the practice ground, the 4th's green below the dune of Calamity Corner, the 7th in a dell by a hut, the 15th across the grain of the course, the 17th without a bunker, and the 18th from a tee over the beach.

- The fairway of the 2nd has gone from the present map but is in the 2021 photograph, so the older outline is used.
- Two tees are mapped as greens, by the 7th green (tee of the 8th) and behind the 1st green. They are tees here.
- The back of the 1st tee was moved since. Both markers stand on the raised tee of 2021, 16 and 13 yards short of the card.
- The spots of the markers on each tee, and all pins, are estimates.
- Greens and tees that belong to no hole of that card, among them the bunkered green by the 8th tee, are mown and otherwise unused. So are the greens of the pitch and putt.

## Around it

- **Practice ground:** the club's one range serves both courses. The putting green is the mapped one by the first tee. The chipping green is the small one by the last green, traced from the photograph.
- **Clubhouse:** the mapped building beside the first tee and the pitch and putt. That it is the Valley's clubhouse, and all of its looks, are guesses. The bar and the tournament are invented. The big clubhouse and the lodge of the Dunluce stand where they are.
- **Hut and wind-bent trees** behind the 7th green, and the **striped pole** behind the 8th, after [GolfPass's pictures](https://www.golfpass.com/travel-advisor/galleries/royal-portrush-golf-club-changes-enhance-the-valley-links-in-northern-ireland). None of the pictures is distributed. Heights of the trees are judged.
- South of the first and last holes the 2021 survey ends, and the 2010 lidar gives the ground.
- Walking only, with a caddie, as the club says of both courses.

Rebuild with `python3 tools/fetch_course.py royal-portrush-valley`, `python3 tools/roads.py royal-portrush-valley`, then `MENU_COURSES=royal-portrush-valley npm run assets:menu`. It has not been tried on a phone or a graphics card.
