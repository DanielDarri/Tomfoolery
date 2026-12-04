// Cosmetic skins. Every fighter has the standard look plus one unique Christmas skin.
// suit/sleeve: body + first-person sleeve colors. outfit: accessory set on the 3D character.
// weapon: skin key understood by weaponModels.js.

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
};

/** Skins available for a fighter. */
export function skinsFor(weaponId) {
  return [DEFAULT_SKIN, XMAS_SKINS[weaponId]].filter(Boolean);
}

/** The skin object for a fighter + skin id. */
export function getSkin(weaponId, skinId) {
  return skinsFor(weaponId).find((s) => s.id === skinId) || DEFAULT_SKIN;
}
