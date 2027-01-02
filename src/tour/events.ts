/** How big an occasion a tournament is. Everything about its crowd, its broadcast and its field follows from this. */
export type Tier = 'major' | 'tour' | 'regional' | 'local';
/** A tournament. All but the Masters are made up, and so is everybody who plays in them. */
export interface TourEvent {
  name: string; tier: Tier;
  /** Who shows it, and in what colours: the panels, the writing on them and what stands out. */
  channel: string; main: string; ink: string; mark: string;
  /** Lettering of its own, in place of the game's: an old-style serif, with the event's name in italics. */
  classic?: true;
  /** Rounds when it is played in full, and how many golfers enter besides the player. */
  rounds: 1 | 2 | 4; field: number;
  /** The two Open championships in a career have their own severe course preparation. */
  setup?: 'open';
  /** Strokes a hole this course costs over what its yardage says, measured with the game's own golfers. */
  hard: number;
  /** Where the golfers come from: countries for a big event, towns for a small one. */
  from: readonly string[];
}

const WORLD = ['USA', 'ENG', 'ESP', 'JPN', 'RSA', 'AUS', 'IRL', 'SWE', 'KOR', 'CAN', 'MEX', 'SCO', 'NOR', 'ARG', 'THA', 'FRA', 'GER', 'USA', 'USA', 'NZL'];
const STATES = ['Kansas', 'Texas', 'Oklahoma', 'Missouri', 'Arizona', 'California', 'Florida', 'Georgia', 'Iowa', 'Colorado', 'Nebraska', 'Ontario', 'Ohio', 'Illinois'];
const TOWNS = ['Albuquerque', 'Rio Rancho', 'Santa Fe', 'Corrales', 'Los Lunas', 'Belen', 'Taos', 'Las Cruces', 'Socorro', 'Placitas', 'Bernalillo', 'Farmington'];
const TULSA = ['Tulsa', 'Jenks', 'Broken Arrow', 'Bixby', 'Sand Springs', 'Owasso', 'Sapulpa', 'Claremore', 'Glenpool', 'Bartlesville', 'Muskogee'];

export const EVENTS: Record<string, TourEvent> = {
  'auburn-hills': { name: 'The Auburn Hills Open', tier: 'regional', channel: 'Wichita Golf TV', main: '#284938', ink: '#faf6e9', mark: '#dfc474', rounds: 2, field: 25, hard: 0.04, from: ['Wichita', 'Derby', 'Andover', 'Maize', 'Goddard', 'Hutchinson', 'Newton', 'El Dorado', 'Winfield', 'Salina'] },
  'arthur-b-sim': { name: 'The Sim Park Open', tier: 'regional', channel: 'Wichita Golf TV', main: '#284938', ink: '#faf6e9', mark: '#dfc474', rounds: 2, field: 25, hard: 0, from: ['Wichita', 'Derby', 'Andover', 'Maize', 'Goddard', 'Hutchinson', 'Newton', 'El Dorado', 'Winfield', 'Salina'] },
  'macdonald': { name: 'The MacDonald Open', tier: 'regional', channel: 'Wichita Golf TV', main: '#284938', ink: '#faf6e9', mark: '#dfc474', rounds: 2, field: 25, hard: 0, from: ['Wichita', 'Derby', 'Andover', 'Maize', 'Goddard', 'Hutchinson', 'Newton', 'El Dorado', 'Winfield', 'Salina'] },
  'tex-consolver': { name: 'The Tex Turmoil Open', tier: 'regional', channel: 'Wichita Golf TV', main: '#284938', ink: '#faf6e9', mark: '#dfc474', rounds: 2, field: 25, hard: 0.02, from: ['Wichita', 'Derby', 'Andover', 'Maize', 'Goddard', 'Hutchinson', 'Newton', 'El Dorado', 'Winfield', 'Salina'] },
  'crans-sur-sierre': { name: 'The Alpine European Championship', tier: 'tour', channel: 'Realm Sports', main: '#8d263b', ink: '#fbf5ee', mark: '#cba05a', rounds: 4, field: 35, hard: 0.12, from: ['SUI', 'FRA', 'GER', 'ITA', 'ESP', 'ENG', 'SCO', 'SWE', 'NOR', 'AUT', 'IRL', 'USA', 'AUS', 'RSA', 'JPN'] },
  'lofoten-links': { name: 'The Midnight Sun Open', tier: 'tour', channel: 'Realm Sports', main: '#12344a', ink: '#f3f1e8', mark: '#facb67', rounds: 4, field: 35, hard: 0.12, from: WORLD },
  'westman-islands': { name: 'The Vestmannaeyjar Open', tier: 'regional', channel: 'Iceland Golf TV', main: '#25485d', ink: '#f7f7f1', mark: '#b9dbe7', rounds: 2, field: 25, hard: .02, from: ['Vestmannaeyjar', 'Reykjavík', 'Kópavogur', 'Akureyri', 'Hafnarfjörður', 'Selfoss', 'Akranes', 'Reykjanesbær'] },
  'sunningdale-old': { name: 'The Berkshire Heathland Championship', tier: 'tour', channel: 'Realm Sports', main: '#35452e', ink: '#f5f0df', mark: '#bf9bb4', rounds: 4, field: 35, hard: 0.12, from: WORLD },
  'fantasy-parkland': { name: 'The Realm Invitational', tier: 'major', channel: 'Realm Sports', main: '#1d3f34', ink: '#f8f4e6', mark: '#e2b84a', rounds: 4, field: 39, hard: 0.26, from: WORLD },
  'kawana-fuji': { name: 'The Sagami Bay Classic', tier: 'tour', channel: 'Realm Sports', main: '#174453', ink: '#f8f6ec', mark: '#eab45f', rounds: 4, field: 35, hard: 0.2, from: ['Itō', 'Tokyo', 'Yokohama', 'Shizuoka', 'Hamamatsu', 'Atami', 'Nagoya', 'Osaka'] },
  'fantasy-links': { name: 'The Realm Championship', tier: 'major', channel: 'Realm Sports', main: '#1f3b4d', ink: '#f6f2e6', mark: '#e0b85c', rounds: 4, field: 39, hard: 0.3, from: WORLD },
  'cape-kidnappers': { name: 'The Hawke’s Bay Open', tier: 'tour', channel: 'Realm Sports', main: '#294548', ink: '#f6f2e6', mark: '#e4ca8c', rounds: 4, field: 35, hard: 0.2, from: ['Napier', 'Hastings', 'Havelock North', 'Wellington', 'Auckland', 'Taupō', 'Gisborne', 'Rotorua', 'Palmerston North', 'Christchurch'] },
  augusta: { name: 'The Masters', classic: true, tier: 'major', channel: 'Realm Sports', main: '#0d4a2f', ink: '#f7f4e6', mark: '#f2c94c', rounds: 4, field: 39, hard: 0.22, from: WORLD },
  'tpc-sawgrass': { name: 'The Stadium Championship', tier: 'major', channel: 'Realm Sports', main: '#0b2a55', ink: '#f7f4e8', mark: '#f0c53a', rounds: 4, field: 39, hard: 0.15, from: WORLD },
  'st-andrews': { name: 'The Auld Links Championship', tier: 'major', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 4, field: 39, hard: 0.1, from: WORLD },
  shinnecock: { name: 'The Peconic Bay Open', tier: 'major', channel: 'Realm Sports', main: '#1d2b45', ink: '#f5f2e8', mark: '#e8c45a', rounds: 4, field: 39, hard: 0.2, from: WORLD },
  'pebble-beach': { name: 'The Carmel Bay Championship', tier: 'major', channel: 'Realm Sports', main: '#10384a', ink: '#f4f1e8', mark: '#ffc857', rounds: 4, field: 39, hard: 0.18, from: WORLD },
  'southern-hills': { name: 'The Pink Hill Championship', tier: 'major', channel: 'Realm Sports', main: '#1d2b52', ink: '#fbf1ea', mark: '#f0b7a4', rounds: 4, field: 39, hard: 0.15, from: WORLD },
  'winged-foot-west': { name: 'The Sound Shore Championship', tier: 'major', channel: 'Realm Sports', main: '#10241c', ink: '#f5f1e4', mark: '#c9a54a', rounds: 4, field: 39, hard: 0.3, from: WORLD },
  oakmont: { name: 'The Steel City Championship', tier: 'major', channel: 'Realm Sports', main: '#17392d', ink: '#f5f2e6', mark: '#d8b04a', rounds: 4, field: 39, hard: 0.3, from: WORLD },
  'royal-portrush': { name: 'The Causeway Coast Championship', tier: 'major', channel: 'Realm Sports', main: '#25413c', ink: '#f6f2e6', mark: '#d5b67f', rounds: 4, field: 39, hard: 0.25, from: WORLD },
  'royal-portrush-valley': { name: 'The East Strand Open', tier: 'regional', channel: 'Realm Sports', main: '#25413c', ink: '#f6f2e6', mark: '#d5b67f', rounds: 2, field: 23, hard: 0.1, from: WORLD },
  'royal-county-down': { name: 'The Mourne Championship', tier: 'major', channel: 'Realm Sports', main: '#24344f', ink: '#f6f2e6', mark: '#d9b24c', rounds: 4, field: 39, hard: 0.25, from: WORLD },
  'bethpage-black': { name: 'The Empire State Championship', tier: 'major', channel: 'Realm Sports', main: '#16181c', ink: '#f7f5ee', mark: '#d23a3f', rounds: 4, field: 39, hard: 0.25, from: WORLD },
  'pinehurst-2': { name: 'The Sandhills National Championship', tier: 'major', channel: 'Realm Sports', main: '#1c4a3a', ink: '#f8f3e4', mark: '#e3b45c', rounds: 4, field: 39, hard: 0.2, from: WORLD },
  'lost-marsh': { name: 'The George Lake Open', tier: 'regional', channel: 'Region Golf TV', main: '#1f4a34', ink: '#f6f1df', mark: '#e8c832', rounds: 2, field: 25, hard: -0.02, from: ['Hammond', 'Whiting', 'East Chicago', 'Gary', 'Munster', 'Chicago', 'Calumet City', 'Crown Point'] },
  'tobacco-road': { name: 'The Lost Quarry Invitational', tier: 'tour', channel: 'Realm Sports', main: '#5a2018', ink: '#fbf3e2', mark: '#f2b233', rounds: 4, field: 35, hard: 0.15, from: STATES },
  'st-andrews-new': { name: 'The New Links Classic', tier: 'tour', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 4, field: 35, hard: 0.1, from: WORLD },
  'st-andrews-jubilee': { name: 'The Jubilee Links Championship', tier: 'tour', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 4, field: 35, hard: 0.1, from: WORLD },
  'st-andrews-eden': { name: 'The Eden Estuary Open', tier: 'regional', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 2, field: 23, hard: 0.1, from: WORLD },
  'st-andrews-strathtyrum': { name: 'The Strathtyrum Classic', tier: 'regional', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 2, field: 23, hard: 0.1, from: WORLD },
  'st-andrews-balgove': { name: 'The Balgove Short Course Cup', tier: 'local', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 1, field: 11, hard: 0.1, from: WORLD },
  'st-andrews-castle': { name: 'The Castle Links Championship', tier: 'tour', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 4, field: 35, hard: 0.1, from: WORLD },
  'st-andrews-craigtoun': { name: 'The Craigtoun Heathland Open', tier: 'tour', channel: 'Realm Sports', main: '#14284b', ink: '#f6f3ea', mark: '#ffd34d', rounds: 4, field: 35, hard: 0.1, from: WORLD },
  'bandon-dunes': { name: 'The Oregon Coast Championship', tier: 'tour', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 4, field: 35, hard: 0.15, from: STATES },
  'pacific-dunes': { name: 'The Pacific Dunes Open', tier: 'tour', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 4, field: 35, hard: 0.15, from: STATES },
  'bandon-trails': { name: 'The Bandon Trails Classic', tier: 'tour', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 4, field: 35, hard: 0.15, from: STATES },
  'old-macdonald': { name: 'The Old Macdonald Championship', tier: 'tour', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 4, field: 35, hard: 0.15, from: STATES },
  'sheep-ranch': { name: 'The Sheep Ranch Coast Open', tier: 'tour', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 4, field: 35, hard: 0.15, from: STATES },
  'bandon-preserve': { name: 'The Preserve Par 3 Challenge', tier: 'local', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 1, field: 11, hard: 0.15, from: STATES },
  'shortys': { name: 'Shorty’s Dunes Challenge', tier: 'local', channel: 'Realm Sports', main: '#1f3d3a', ink: '#f6f2e6', mark: '#ffc94a', rounds: 1, field: 11, hard: 0.15, from: STATES },
  'prairie-dunes': { name: 'The Prairie Wind Classic', tier: 'tour', channel: 'Realm Sports', main: '#5a2f16', ink: '#fbf3e2', mark: '#ffb84d', rounds: 4, field: 35, hard: 0.2, from: STATES },
  'shadow-creek': { name: 'The Desert Pines Invitational', tier: 'tour', channel: 'Realm Sports', main: '#0f3d2c', ink: '#f7f4e8', mark: '#f2d22e', rounds: 4, field: 35, hard: 0, from: STATES },
  'shadow-creek-night': { name: 'The After Dark Showdown', tier: 'tour', channel: 'Realm Sports', main: '#10162b', ink: '#f6f7ff', mark: '#ff8ac2', rounds: 1, field: 11, hard: 0, from: STATES },
  'wynn': { name: 'The Neon Desert Classic', tier: 'tour', channel: 'Realm Sports', main: '#2a0f38', ink: '#fdf4e3', mark: '#f2c14e', rounds: 4, field: 35, hard: 0.1, from: STATES },
  'tpc-scottsdale': { name: 'The Saguaro Open', tier: 'tour', channel: 'Realm Sports', main: '#3b1f4d', ink: '#fbf5ff', mark: '#ffb03a', rounds: 4, field: 35, hard: -0.1, from: STATES },
  sandia: { name: 'The Watermelon Mountain Open', tier: 'regional', channel: 'Mesa Sports Net', main: '#7a2036', ink: '#fff4ee', mark: '#8fe0a8', rounds: 2, field: 27, hard: -0.12, from: ['Albuquerque', 'Santa Fe', 'El Paso', 'Phoenix', 'Tucson', 'Denver', 'Amarillo', 'Lubbock', 'Durango', 'Las Cruces', 'Flagstaff', 'Scottsdale'] },
  'unm-championship': { name: 'The Cherry and Silver Open', tier: 'regional', channel: 'Mesa Sports Net', main: '#8c1f33', ink: '#fff6f2', mark: '#c9ced6', rounds: 2, field: 27, hard: 0, from: ['Albuquerque', 'Santa Fe', 'El Paso', 'Las Cruces', 'Tucson', 'Lubbock', 'Phoenix', 'Durango'] },
  cochiti: { name: 'The Tent Rocks Open', tier: 'regional', channel: 'Mesa Sports Net', main: '#6b3a1c', ink: '#fff5e6', mark: '#6fd3e0', rounds: 2, field: 25, hard: 0.02, from: ['Santa Fe', 'Albuquerque', 'Taos', 'Los Alamos', 'Española', 'Pagosa Springs', 'Durango', 'El Paso', 'Rio Rancho', 'Gallup'] },
  'bailey-ranch': { name: 'The Owasso Open', tier: 'regional', channel: 'Tulsa Golf TV', main: '#27452f', ink: '#f7f3e6', mark: '#e9b44c', rounds: 2, field: 25, hard: -0.03, from: ['Owasso', 'Tulsa', 'Collinsville', 'Claremore', 'Broken Arrow', 'Bartlesville', 'Skiatook', 'Catoosa', 'Bixby', 'Jenks', 'Stillwater'] },
  'carroll-national': { name: 'The Carroll National Open', tier: 'regional', channel: 'Iowa Golf TV', main: '#5a1c22', ink: '#f5f0e1', mark: '#e8b93f', rounds: 2, field: 25, hard: -0.04, from: ['Carroll', 'Denison', 'Jefferson', 'Atlantic', 'Fort Dodge', 'Ames', 'Sac City', 'Storm Lake', 'Glidden', 'Des Moines'] },
  'south-lakes': { name: 'The South Lakes Open', tier: 'regional', channel: 'Tulsa Golf TV', main: '#1f4256', ink: '#f4f1e4', mark: '#f2c14e', rounds: 2, field: 25, hard: -0.05, from: ['Jenks', 'Tulsa', 'Broken Arrow', 'Bixby', 'Sapulpa', 'Glenpool', 'Sand Springs', 'Owasso', 'Bartlesville', 'Muskogee'] },
  'blackjack-ridge': { name: 'The Green Country Open', tier: 'regional', channel: 'Tulsa Golf TV', main: '#1f3f2b', ink: '#f4f1e4', mark: '#ff9d4d', rounds: 2, field: 25, hard: 0.05, from: ['Sand Springs', 'Tulsa', 'Broken Arrow', 'Bartlesville', 'Stillwater', 'Muskogee', 'Edmond', 'Norman', 'Joplin', 'Owasso'] },
  lafortune: { name: 'The LaFortune Park Open', tier: 'regional', channel: 'Tulsa Golf TV', main: '#1d3a5c', ink: '#f5f3ea', mark: '#ffc845', rounds: 2, field: 25, hard: 0.02, from: TULSA },
  'lafortune-par3': { name: 'The Under the Lights Par 3', tier: 'local', channel: 'Tulsa Golf TV', main: '#0d1526', ink: '#fffaf0', mark: '#ffd84a', rounds: 1, field: 11, hard: 0.03, from: TULSA },
  'paako-ridge': { name: 'The Turquoise Trail Open', tier: 'regional', channel: 'Mesa Sports Net', main: '#0f5c63', ink: '#f2fbf8', mark: '#ffb45c', rounds: 2, field: 27, hard: -0.02, from: ['Albuquerque', 'Santa Fe', 'Sandia Park', 'Tijeras', 'Madrid', 'Cerrillos', 'Edgewood', 'Los Alamos', 'Durango', 'Pagosa Springs', 'Amarillo', 'El Paso'] },
  'canyon-springs': { name: 'The Stone Oak Open', tier: 'regional', channel: 'Hill Country Golf TV', main: '#3b2a1c', ink: '#f8f1df', mark: '#e0a458', rounds: 2, field: 25, hard: 0.04, from: ['San Antonio', 'Boerne', 'New Braunfels', 'Bulverde', 'Helotes', 'Schertz', 'Austin', 'San Marcos', 'Kerrville', 'Seguin', 'Laredo'] },
  'tapatio-springs': { name: 'The Hill Country Open', tier: 'regional', channel: 'Hill Country Golf TV', main: '#194c60', ink: '#fbf4e3', mark: '#eac16a', rounds: 2, field: 25, hard: 0.02, from: ['Boerne', 'San Antonio', 'Kerrville', 'Fredericksburg', 'Austin', 'New Braunfels', 'San Marcos', 'Bandera', 'Comfort', 'Houston'] },
  'paradise-hills': { name: 'The Paradise Mesa Invitational', tier: 'regional', channel: 'Mesa Sports Net', main: '#3d5839', ink: '#fff4e2', mark: '#e3c64a', rounds: 2, field: 25, hard: 0.01, from: ['Albuquerque', 'Rio Rancho', 'Bernalillo', 'Santa Fe', 'Los Lunas', 'Belen', 'Las Cruces', 'Farmington'] },
  'arroyo-del-oso': { name: 'The Bear Arroyo Open', tier: 'regional', channel: 'Mesa Sports Net', main: '#3d2b1f', ink: '#fdf6ea', mark: '#ffae42', rounds: 2, field: 27, hard: -0.08, from: ['Albuquerque', 'Santa Fe', 'Rio Rancho', 'Los Lunas', 'Belen', 'Bernalillo', 'Las Cruces', 'El Paso', 'Durango', 'Gallup'] },
  dam9: { name: 'The Dam 9 Shootout', tier: 'local', channel: 'Dam 9 Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 11, hard: -0.22, from: TOWNS },
  ladera: { name: 'The West Mesa Open', tier: 'regional', channel: 'Mesa Sports Net', main: '#7d3b32', ink: '#fff4ea', mark: '#f2b36b', rounds: 2, field: 25, hard: -0.05, from: ['Albuquerque', 'Rio Rancho', 'Santa Fe', 'Los Lunas', 'Belen', 'Grants', 'Gallup', 'Farmington', 'Socorro', 'Las Cruces', 'El Paso', 'Durango'] },
  'ladera-executive': { name: 'The Executive Nine Shootout', tier: 'local', channel: 'Ladera Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 9, hard: -0.08, from: TOWNS },
  'unm-north': { name: 'The North Nine Open', tier: 'local', channel: 'North Nine Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 9, hard: -0.12, from: TOWNS },
  'puerto-del-sol': { name: 'The Girard Street Scramble', tier: 'local', channel: 'Puerto Nine Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 11, hard: -0.19, from: TOWNS },
  'los-altos': { name: 'The Duke City Amateur', tier: 'local', channel: 'Duke City Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 15, hard: -0.15, from: TOWNS },
  'los-altos-short': { name: 'The Copper Avenue Cup', tier: 'local', channel: 'Copper Avenue Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 9, hard: 0, from: TOWNS },
  'bad-little-nine': { name: 'The Bad Little Nine Challenge', tier: 'local', channel: 'Sonoran Golf Live', main: '#302820', ink: '#fff5df', mark: '#c3d96d', rounds: 1, field: 9, hard: 0.3, from: ['Scottsdale', 'Phoenix', 'Carefree', 'Cave Creek', 'Fountain Hills', 'Mesa', 'Tempe', 'Glendale', 'Chandler'] },
  'balloon-fiesta-park': { name: 'The Launch Field Six', tier: 'local', channel: 'Launch Field Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 9, hard: -0.15, from: TOWNS },
  'little-miami': { name: 'The Riverside Par 3 Showdown', tier: 'local', channel: 'Par 3 Live', main: '#141414', ink: '#ffffff', mark: '#ff5a5f', rounds: 1, field: 9, hard: 0.02, from: ['Cincinnati', 'Milford', 'Loveland', 'Mason', 'Newtown', 'Batavia', 'Anderson', 'Covington', 'Dayton', 'Lebanon'] },
};
/** The serif, for signs that are painted on a canvas. */
export const CLASSIC = "'Libre Baskerville Variable', Baskerville, Georgia, serif";
export const eventOf = (course: string): TourEvent => EVENTS[course];
/** What sort of day out it is, in a few words. */
export const TIERS: Record<Tier, string> = { major: 'Championship', tour: 'Tour event', regional: 'Regional open', local: 'Local event' };
