// Cosmetic skins. Every fighter has the standard look plus one unique Christmas skin.
// suit/sleeve: body + first-person sleeve colors. outfit: accessory set on the 3D character.
// weapon: skin key understood by weaponModels.js.

// Every fighter's own look: colors, hairstyle and clothing, so they're easy to tell apart.
// shirt/sleeves/pants/skin are colors; hair + gear are styles built in character.js.
export const LOOKS = {
  sword: {
    name: 'Ronin Coat', blurb: 'Silver spiky hair and a long teal duelist coat.',
    shirt: 0x0f8fa3, sleeves: 0x0f8fa3, pants: 0x1a1d29, skin: 0xf1c7a1, hair: 'spiky', hairColor: 0xe6ebf5, gear: 'coat', accent: 0x0a5866,
  },
  fists: {
    name: 'Street Brawler', blurb: 'Mohawk, red headband, orange tank top and taped fists.',
    shirt: 0xff7a1a, sleeves: 0x8d5a3b, pants: 0x283a7a, skin: 0x8d5a3b, hair: 'mohawk', hairColor: 0x1a1a1a, gear: 'tank', accent: 0xd6202c,
  },
  pistol: {
    name: 'Outlaw', blurb: 'Cowboy hat, red bandana and a mustard duster vest.',
    shirt: 0xf2e6c9, sleeves: 0xf2e6c9, pants: 0x4a3426, skin: 0xe0ac7e, hair: 'cowboy', hairColor: 0x5a3418, gear: 'vest', accent: 0xc9a227,
  },
  sniper: {
    name: 'Night Owl', blurb: 'Beanie, long ponytail and a dark purple cape.',
    shirt: 0x5b3fa0, sleeves: 0x5b3fa0, pants: 0x22203a, skin: 0xf5d3b8, hair: 'ponytail', hairColor: 0xb5462a, gear: 'cape', accent: 0x2b1d55,
  },
  hammer: {
    name: 'Warlord', blurb: 'Bald, braided red beard and heavy plate armor.',
    shirt: 0x8c1d26, sleeves: 0x8c1d26, pants: 0x2a2a2e, skin: 0xd99a6c, hair: 'beard', hairColor: 0xc4511c, gear: 'armor', accent: 0x9aa3b5,
  },
  shotgun: {
    name: 'Commando', blurb: 'Big afro, olive fatigues and a shell bandolier.',
    shirt: 0x5c6b2e, sleeves: 0x5c6b2e, pants: 0x3c4422, skin: 0x5e3a22, hair: 'afro', hairColor: 0x1d1410, gear: 'bandolier', accent: 0xd4a637,
  },
  laptop: {
    name: 'Night Shift', blurb: 'Gray hoodie, big green headphones and a terminal tan.',
    shirt: 0x5a5f6e, sleeves: 0x5a5f6e, pants: 0x23324d, skin: 0xc68c63, hair: 'headphones', hairColor: 0x3b2416, gear: 'hoodie', accent: 0x76ff03,
  },
  staff: {
    name: 'Grove Keeper', blurb: 'Leaf crown, long white hair and a mossy robe with a rope belt.',
    shirt: 0x3f6b3a, sleeves: 0x3f6b3a, pants: 0x2f4a2a, skin: 0xe8c4a0, hair: 'leafcrown', hairColor: 0xe8e8e0, gear: 'robe', accent: 0x8d6e3f,
  },
  spinner: {
    name: 'Ringmaster', blurb: 'Tall top hat, waxed mustache and a red tailcoat with gold buttons.',
    shirt: 0xb3202a, sleeves: 0xb3202a, pants: 0xf2ede0, skin: 0xe8b890, hair: 'tophat', hairColor: 0x2a1a12, gear: 'tailcoat', accent: 0xd4a637,
  },
  bat: {
    name: 'Varsity', blurb: 'Backwards cap, teal hair and a pink-and-white letter jacket.',
    shirt: 0xe8508e, sleeves: 0xf4f4f4, pants: 0x2b2f45, skin: 0xf0c2a0, hair: 'cap', hairColor: 0x2ad0c0, gear: 'varsity', accent: 0xffffff,
  },
};

export const DEFAULT_SKIN = {
  id: 'default', name: 'Standard Issue', icon: '⚙️',
  desc: 'The regulation arena suit.',
  suit: null, sleeve: 0x2b3a67, cuff: null, outfit: null, weapon: null,
};

export const XMAS_SKINS = {
  sword: {
    id: 'xmas', name: 'Candy Cane Elf', icon: '🍬',
    desc: 'Pointy hat, jingle bell, and a blade striped like a candy cane.',
    suit: 0x1f8a3c, sleeve: 0x1f8a3c, cuff: 0xd6202c, outfit: 'elf', weapon: 'candy',
  },
  fists: {
    id: 'xmas', name: 'Gingerbread Brawler', icon: '🍪',
    desc: 'Freshly baked, iced with care, gumdrop buttons. Punches like a rolling pin.',
    suit: 0xa0612e, sleeve: 0xa0612e, cuff: 0xffffff, outfit: 'gingerbread', weapon: 'gingerbread',
  },
  pistol: {
    id: 'xmas', name: 'Nutcracker', icon: '🪖',
    desc: 'Tall shako hat, gold braid and a lacquered red-and-gold sidearm.',
    suit: 0xb3202a, sleeve: 0xb3202a, cuff: 0xe0b040, outfit: 'nutcracker', weapon: 'nutcracker',
  },
  sniper: {
    id: 'xmas', name: 'Frosty', icon: '☃️',
    desc: 'A snowman with a top hat, a carrot nose and a rifle carved from ice.',
    suit: 0xf2f6ff, sleeve: 0xeaf2ff, cuff: 0x3a7bd5, outfit: 'snowman', weapon: 'frost',
  },
  hammer: {
    id: 'xmas', name: 'Santa Claus', icon: '🎅',
    desc: 'Red suit, white beard, and a mallet straight from the workshop.',
    suit: 0xc4161c, sleeve: 0xc4161c, cuff: 0xffffff, outfit: 'santa', weapon: 'santa',
  },
  shotgun: {
    id: 'xmas', name: 'Rudolph', icon: '🦌',
    desc: 'Antlers, a glowing red nose, and a shotgun gift-wrapped with a bow.',
    suit: 0x7a4a26, sleeve: 0x7a4a26, cuff: 0xd6202c, outfit: 'reindeer', weapon: 'present',
  },
  bat: {
    id: 'xmas', name: 'Tannenbaum', icon: '🎄',
    desc: 'A walking Christmas tree with baubles and a star, swinging a Yule-log bat.',
    suit: 0x1d6b34, sleeve: 0x1d6b34, cuff: 0xe0b040, outfit: 'tree', weapon: 'yule',
  },
  laptop: {
    id: 'xmas', name: 'Ugly Sweater Dev', icon: '🧶',
    desc: 'A gloriously ugly Christmas sweater, antler headband and a candy-red laptop with a Santa hat.',
    suit: 0xc4161c, sleeve: 0x1f8a3c, cuff: 0xffffff, outfit: 'sweater', weapon: 'festive',
  },
  staff: {
    id: 'xmas', name: 'Father Frost', icon: '❄️',
    desc: 'Icy-blue fur-trimmed robe, tall hat, beard down to his belt and a crystal staff.',
    suit: 0x2c5fb3, sleeve: 0x2c5fb3, cuff: 0xffffff, outfit: 'frostfather', weapon: 'ice',
  },
};

// Christmas head colors (people keep their skin tone)
XMAS_SKINS.fists.head = 0xa0612e;
XMAS_SKINS.sniper.head = 0xf8fbff;
XMAS_SKINS.shotgun.head = 0x7a4a26;
XMAS_SKINS.bat.head = 0x1d6b34;

const defaults = {};
/** The fighter's own default look as a skin (first-person sleeves match the outfit). */
function defaultSkinFor(weaponId) {
  const look = LOOKS[weaponId];
  if (!look) return DEFAULT_SKIN;
  return (defaults[weaponId] ||= {
    ...DEFAULT_SKIN, name: look.name, desc: look.blurb, icon: '👤',
    sleeve: look.sleeves ?? look.shirt, look: weaponId,
  });
}

/** Skins available for a fighter. */
export function skinsFor(weaponId) {
  return [defaultSkinFor(weaponId), XMAS_SKINS[weaponId]].filter(Boolean);
}

/** The skin object for a fighter + skin id. */
export function getSkin(weaponId, skinId) {
  const list = skinsFor(weaponId);
  return list.find((s) => s.id === skinId) || list[0];
}
