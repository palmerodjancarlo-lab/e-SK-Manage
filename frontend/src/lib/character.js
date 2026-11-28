// lib/character.js — the character avatar's colours, defaults and how a look becomes the
// "Avataaars" options (art by Pablo Stanley, drawn with DiceBear). Same lists as
// backend/config/gamification.js.
const CLOTHES = ['262e33', '65c9ff', '5199e4', '25557c', 'e6e6e6', '929598', '3c4f5c', 'b1e2ff', 'a7ffc4', 'ffafb9', 'ffffb1', 'ff488e', 'ff5c5c', 'ffffff'];
export const COLORS = {
  skin: ['ffdbb4', 'edb98a', 'd08b5b', 'ae5d29', '614335'],
  hairColor: ['2c1b18', '4a312c', '724133', 'a55728', 'b58143', 'd6b370', 'c93305', 'f59797', 'ecdcbf', 'e8e1e1'],
  topColor: CLOTHES,
  hatColor: CLOTHES,
  bg: ['dbeafe', 'fef3c7', 'dcfce7', 'fce7f3', 'ede9fe', 'e0f2fe', 'ffe4e6', 'f1f5f9'],
};

export const DEFAULT_LOOK = {
  skin: 'edb98a', hair: 'hair-shortFlat', hairColor: '2c1b18', eyes: 'eyes-happy', eyebrows: 'brows-defaultNatural', mouth: 'mouth-smile',
  top: 'top-shirtCrewNeck', topColor: '5199e4', graphic: 'graphic-bear', accessory: '', facialHair: '', hatColor: '25557c', bg: 'dbeafe',
};

// 'hair-bun' → 'bun'
export const partStyle = (key) => (key ? String(key).replace(/^(hair|eyes|brows|mouth|top|graphic|acc|beard)-/, '') : '');

const HEX = /^[0-9a-f]{6}$/i;
// A look → Avataaars options. Anything unknown (e.g. from an older design) keeps the default.
// zoom: closer on the face (small previews of hair, eyes, glasses …)
export function toOptions(look, { closedEyes = false, zoom = false } = {}) {
  const l = { ...DEFAULT_LOOK };
  for (const [k, v] of Object.entries(look || {})) {
    if (typeof v !== 'string') continue;
    if (k in COLORS) { if (HEX.test(v)) l[k] = v.toLowerCase(); } else if (v || k === 'accessory' || k === 'facialHair') l[k] = v;
  }
  const one = (key) => [partStyle(key)];
  return {
    seed: 'esk',
    ...(zoom ? { scale: 165, translateY: 14 } : {}),
    backgroundColor: [l.bg],
    skinColor: [l.skin],
    top: one(l.hair), hairColor: [l.hairColor], hatColor: [l.hatColor], topProbability: 100,
    eyes: closedEyes ? ['closed'] : one(l.eyes),
    eyebrows: one(l.eyebrows),
    mouth: one(l.mouth),
    clothing: one(l.top), clothesColor: [l.topColor], clothingGraphic: one(l.graphic),
    accessories: l.accessory ? one(l.accessory) : ['round'], accessoriesProbability: l.accessory ? 100 : 0, accessoriesColor: ['262e33'],
    facialHair: l.facialHair ? one(l.facialHair) : ['beardLight'], facialHairProbability: l.facialHair ? 100 : 0, facialHairColor: [l.hairColor],
  };
}
