// config/gamification.js — achievements and the avatar items KK members collect.
// Achievements are worked out from what members already do (check-ins, awards, feedback,
// suggestions); nothing extra is typed in. They never add points: the SK's award matrix
// (config/awardMatrix.js) stays the only source of points.

// test(s) gets the member's stats (utils/gamification.js); need/have show progress
const ACHIEVEMENTS = [
  { key: 'first_event',  title: 'First step',        icon: 'footprints', description: 'Attend your first SK event.',                 have: (s) => s.events,        need: 1 },
  { key: 'regular',      title: 'Regular',            icon: 'calendar',   description: 'Attend 5 SK events.',                         have: (s) => s.events,        need: 5 },
  { key: 'dedicated',    title: 'Dedicated',          icon: 'medal',      description: 'Attend 10 SK events.',                        have: (s) => s.events,        need: 10 },
  { key: 'assembly',     title: 'Voice of the youth', icon: 'megaphone',  description: 'Attend a KK Assembly.',                       have: (s) => s.assemblies,    need: 1 },
  { key: 'consultant',   title: 'Heard',              icon: 'messages',   description: 'Join a youth consultation.',                  have: (s) => s.consultations, need: 1 },
  { key: 'volunteer',    title: 'Volunteer',          icon: 'hand-heart', description: 'Join a clean-up, outreach or community service.', have: (s) => s.volunteer, need: 1 },
  { key: 'helping_hand', title: 'Helping hand',       icon: 'heart',      description: 'Volunteer 5 times.',                          have: (s) => s.volunteer,     need: 5 },
  { key: 'streak_3',     title: 'On a roll',          icon: 'flame',      description: 'Attend 3 SK events in a row.',                have: (s) => s.bestStreak,    need: 3 },
  { key: 'streak_5',     title: 'Unstoppable',        icon: 'zap',        description: 'Attend 5 SK events in a row.',                have: (s) => s.bestStreak,    need: 5 },
  { key: 'leader',       title: 'Leader',             icon: 'crown',      description: 'Receive a Leadership and Initiative award.',  have: (s) => s.leadership,    need: 1 },
  { key: 'idea_maker',   title: 'Idea maker',         icon: 'lightbulb',  description: 'Send the SK a suggestion.',                   have: (s) => s.suggestions,   need: 1 },
  { key: 'feedback',     title: 'Feedback giver',     icon: 'message',    description: 'Give feedback on an event you attended.',    have: (s) => s.feedback,      need: 1 },
  { key: 'silver',       title: 'Silver member',      icon: 'award',      description: 'Reach Silver this year (50 points).',         have: (s) => s.yearTotal,     need: 50 },
  { key: 'gold',         title: 'Gold member',        icon: 'trophy',     description: 'Reach Gold this year (75 points).',           have: (s) => s.yearTotal,     need: 75 },
  { key: 'platinum',     title: 'Platinum member',    icon: 'gem',        description: 'Reach Platinum this year (100 points).',      have: (s) => s.yearTotal,     need: 100 },
]

// Character avatar parts — the "Avataaars" illustrations by Pablo Stanley (free for personal and
// commercial use), drawn in the app with DiceBear (frontend/src/components/gamify/Character.jsx).
// A part is free (cost 0, no unlock), bought with points (cost > 0, spent like rewards), or
// unlocked by an achievement (unlock). Colours are free. The SK can change a price or take a part
// out (AvatarItem in the database). Religious and cultural wear (hijab, turban) is always free.
const part = (kind, prefix) => (value, name, cost = 0, unlock = '') => ({ key: `${prefix}-${value}`, kind, name, style: value, cost, unlock })
const hair = part('hair', 'hair'), eyes = part('eyes', 'eyes'), brows = part('eyebrows', 'brows'), mouth = part('mouth', 'mouth')
const top = part('top', 'top'), graphic = part('graphic', 'graphic'), acc = part('accessory', 'acc'), beard = part('facialHair', 'beard')
const STARTER_ITEMS = [
  // Hair and head wear
  hair('shortFlat', 'Short flat'), hair('shortRound', 'Short round'), hair('shortWaved', 'Short waves'), hair('theCaesar', 'Caesar'),
  hair('straight01', 'Straight'), hair('straight02', 'Straight long'), hair('bob', 'Bob'), hair('bun', 'Bun'),
  hair('longButNotTooLong', 'Shoulder length'), hair('curly', 'Curly'), hair('hijab', 'Hijab'), hair('turban', 'Turban'),
  hair('shortCurly', 'Short curls', 10), hair('sides', 'Sides', 10), hair('theCaesarAndSidePart', 'Side part', 10),
  hair('curvy', 'Curvy', 10), hair('bigHair', 'Big hair', 10), hair('frizzle', 'Frizzle', 10), hair('fro', 'Afro', 10),
  hair('shaggy', 'Shaggy', 15), hair('shaggyMullet', 'Mullet', 15), hair('dreads', 'Dreads', 15), hair('dreads01', 'Short dreads', 15),
  hair('dreads02', 'Long dreads', 15), hair('froBand', 'Afro with band', 15), hair('straightAndStrand', 'Strand', 15), hair('miaWallace', 'Sleek bob', 15),
  hair('hat', 'Hat', 15), hair('winterHat1', 'Beanie', 20), hair('winterHat02', 'Bobble hat', 20), hair('winterHat03', 'Earflap hat', 20), hair('winterHat04', 'Cat hat', 25),
  hair('shavedSides', 'Shaved sides', 0, 'streak_3'), hair('frida', 'Flower crown', 0, 'volunteer'),
  // Eyes
  eyes('default', 'Normal'), eyes('happy', 'Happy'), eyes('wink', 'Wink'), eyes('squint', 'Squint'),
  eyes('side', 'Side glance', 10), eyes('winkWacky', 'Silly wink', 10), eyes('hearts', 'Heart eyes', 0, 'first_event'),
  // Eyebrows
  brows('defaultNatural', 'Natural'), brows('default', 'Normal'), brows('raisedExcited', 'Excited'), brows('raisedExcitedNatural', 'Excited natural'),
  brows('flatNatural', 'Flat'), brows('upDown', 'Curious', 5),
  // Mouth
  mouth('smile', 'Smile'), mouth('default', 'Calm'), mouth('twinkle', 'Grin'), mouth('serious', 'Serious'), mouth('tongue', 'Tongue out', 5),
  // Clothes
  top('shirtCrewNeck', 'T-shirt'), top('shirtScoopNeck', 'Scoop neck'), top('shirtVNeck', 'V-neck'), top('collarAndSweater', 'Sweater'),
  top('graphicShirt', 'Graphic shirt', 10), top('hoodie', 'Hoodie', 15), top('overall', 'Overalls', 15),
  top('blazerAndShirt', 'Blazer', 0, 'assembly'), top('blazerAndSweater', 'Blazer and sweater', 0, 'dedicated'),
  // Shirt print (for the graphic shirt)
  graphic('bear', 'Bear'), graphic('pizza', 'Pizza'), graphic('deer', 'Deer', 5), graphic('bat', 'Bat', 5), graphic('diamond', 'Diamond', 0, 'gold'),
  // Glasses
  acc('prescription01', 'Glasses', 10), acc('prescription02', 'Thin glasses', 10), acc('round', 'Round glasses', 10),
  acc('wayfarers', 'Wayfarers', 15), acc('sunglasses', 'Sunglasses', 0, 'gold'), acc('kurt', 'Star shades', 0, 'platinum'),
  // Beard and moustache
  beard('beardLight', 'Light beard', 10), beard('moustacheFancy', 'Fancy moustache', 10), beard('beardMedium', 'Beard', 15),
  beard('moustacheMagnum', 'Moustache', 15), beard('beardMajestic', 'Big beard', 0, 'leader'),
]
const KINDS = ['hair', 'eyes', 'eyebrows', 'mouth', 'top', 'graphic', 'accessory', 'facialHair']

// Free colours (from the Avataaars palettes; no #)
const CLOTHES = ['262e33', '65c9ff', '5199e4', '25557c', 'e6e6e6', '929598', '3c4f5c', 'b1e2ff', 'a7ffc4', 'ffafb9', 'ffffb1', 'ff488e', 'ff5c5c', 'ffffff']
const COLORS = {
  skin: ['ffdbb4', 'edb98a', 'd08b5b', 'ae5d29', '614335'],
  hairColor: ['2c1b18', '4a312c', '724133', 'a55728', 'b58143', 'd6b370', 'c93305', 'f59797', 'ecdcbf', 'e8e1e1'],
  topColor: CLOTHES,
  hatColor: CLOTHES,
  bg: ['dbeafe', 'fef3c7', 'dcfce7', 'fce7f3', 'ede9fe', 'e0f2fe', 'ffe4e6', 'f1f5f9'],
}
// The look a member starts with
const DEFAULT_LOOK = {
  skin: 'edb98a', hair: 'hair-shortFlat', hairColor: '2c1b18', eyes: 'eyes-happy', eyebrows: 'brows-defaultNatural', mouth: 'mouth-smile',
  top: 'top-shirtCrewNeck', topColor: '5199e4', graphic: 'graphic-bear', accessory: '', facialHair: '', hatColor: '25557c', bg: 'dbeafe',
}
// Parts a member may leave empty
const OPTIONAL = ['accessory', 'facialHair']

module.exports = { ACHIEVEMENTS, STARTER_ITEMS, KINDS, COLORS, DEFAULT_LOOK, OPTIONAL }
