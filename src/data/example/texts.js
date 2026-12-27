'use strict';
// Textes de la partie d'exemple, dans les deux langues de l'interface.
module.exports = {
  fr: {
    name: 'Le Donjon bleu', scene: 'Le Donjon bleu', author: 'Bleu Donjon', guide: 'Mira', folder: 'Donjon bleu',
    statue: { name: 'Statue sans tête', stateLabel: 'Fendue', description: 'Un chevalier de pierre. Sur le socle, on lit : « L’eau garde, la toile prend. »', secretNotes: 'L’eau : le bassin et ses squelettes. La toile : l’araignée, derrière la porte verrouillée.' },
    chest: { name: 'Coffre du garde', stateLabel: 'Verrouillé', description: 'Un petit coffre cerclé de fer. La serrure est simple.', revealedDoc: 'Un parchemin : « Elle dort au sud-est. Le feu la fait reculer. »', secretNotes: 'S’ouvre en crochetant la serrure. Contient aussi 15 pièces d’or.' },
    scenario: {
      title: 'Scénario du MJ', folder: 'Donjon bleu',
      body: 'Cette page n’est lue que par vous.\n\nLe but\nRapporter la lanterne bleue, volée par une araignée géante.\n\nLes salles\n1. L’entrée, à l’ouest. Les héros y retrouvent Mira, qui les guide.\n2. Le bassin, au centre. Deux squelettes attendent près de l’eau.\n3. La réserve, au sud. Un coffre à crocheter contient un indice.\n4. Le repaire, au sud-est. L’araignée géante garde la lanterne. Sa porte ouest est verrouillée ; celle du nord ne l’est pas.\n5. Le poste de garde, au nord-est. Trois gobelins jouent aux dés. On peut leur parler, ou les éviter.\n\nLes pièges\nUne fosse est cachée à la sortie est du bassin.\n\nLa fin\nQuand l’araignée tombe, tirez sur la table « Butin du donjon ».'
    },
    rumour: { title: 'La rumeur', folder: 'Donjon bleu', body: 'La lanterne bleue éclairait le port depuis cent ans. Elle a disparu il y a trois nuits.\n\nMira, la gardienne, a suivi des fils de soie jusqu’à un vieux donjon. Elle vous attend à l’entrée et promet 50 pièces d’or à qui rapportera la lanterne.' },
    tables: [
      { name: 'Butin du donjon', source: '1-2 : 2d6 pièces d’argent\n3 : une potion de soins\n4 : une dague gravée d’une vague\n5 : la carte d’un autre donjon\n6 : une perle bleue qui luit dans le noir' },
      { name: 'Bruits dans le noir', source: '1 : de l’eau goutte, puis s’arrête net\n2 : un rire de gobelin, loin au nord\n3 : quelque chose gratte derrière le mur\n4 : rien du tout, et c’est pire' }
    ]
  },
  en: {
    name: 'The Blue Dungeon', scene: 'The Blue Dungeon', author: 'Bleu Donjon', guide: 'Mira', folder: 'Blue Dungeon',
    statue: { name: 'Headless statue', stateLabel: 'Cracked', description: 'A stone knight. The plinth reads: “The water guards, the web takes.”', secretNotes: 'The water: the pool and its skeletons. The web: the spider, behind the locked door.' },
    chest: { name: 'Guard’s chest', stateLabel: 'Locked', description: 'A small iron-bound chest. The lock is simple.', revealedDoc: 'A scroll: “She sleeps to the south-east. Fire drives her back.”', secretNotes: 'Opens by picking the lock. Also holds 15 gold pieces.' },
    scenario: {
      title: 'GM’s scenario', folder: 'Blue Dungeon',
      body: 'Only you can read this page.\n\nThe goal\nBring back the blue lantern, stolen by a giant spider.\n\nThe rooms\n1. The entrance, to the west. The heroes meet Mira, their guide.\n2. The pool, in the centre. Two skeletons wait near the water.\n3. The storeroom, to the south. A chest to pick holds a clue.\n4. The lair, to the south-east. The giant spider guards the lantern. Its west door is locked; its north door is not.\n5. The guard post, to the north-east. Three goblins are playing dice. The heroes can talk to them, or avoid them.\n\nTraps\nA pit is hidden at the pool’s east exit.\n\nThe end\nWhen the spider falls, roll on the “Dungeon loot” table.'
    },
    rumour: { title: 'The rumour', folder: 'Blue Dungeon', body: 'The blue lantern had lit the harbour for a hundred years. It vanished three nights ago.\n\nMira, its keeper, followed threads of silk to an old dungeon. She is waiting at the entrance and promises 50 gold pieces to whoever brings the lantern back.' },
    tables: [
      { name: 'Dungeon loot', source: '1-2: 2d6 silver pieces\n3: a potion of healing\n4: a dagger engraved with a wave\n5: the map of another dungeon\n6: a blue pearl that glows in the dark' },
      { name: 'Noises in the dark', source: '1: water drips, then stops dead\n2: a goblin laughs, far to the north\n3: something scratches behind the wall\n4: nothing at all, which is worse' }
    ]
  }
};
