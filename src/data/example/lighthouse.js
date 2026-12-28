'use strict';
// « Le Phare des brumes » : une île puis l'intérieur du phare, avec embuscades, escaliers et changement de scène.
const TEXTS = {
  fr: {
    name: 'Le Phare des brumes', scene: 'L’île', tower: 'Le phare', author: 'Bleu Donjon', folder: 'Phare des brumes',
    people: { pilot: 'Nolwenn', keeper: 'Anselme' },
    wreck: { name: 'Coffre de l’épave', stateLabel: 'Verrouillé', description: 'Un coffre de marin, coincé sous un mât brisé.', revealedDoc: 'Un pot de cire et une note : « Elle chante avant de frapper. Bouchez-vous les oreilles. »', secretNotes: 'Cire : avantage aux sauvegardes contre le chant de la harpie. Le coffre contient aussi 20 pièces d’argent.' },
    log: { name: 'Journal du gardien', stateLabel: 'Taché', description: 'La dernière page est écrite d’une main tremblante.', revealedDoc: '« Troisième nuit sans lumière. Elle a fait son nid contre la lampe. Le feu lui fait peur, mais l’huile est en bas. »', secretNotes: 'L’huile est au rez-de-chaussée, près des tonneaux.' },
    oil: { name: 'Bidon d’huile', stateLabel: 'Plein', description: 'De l’huile à lampe, assez pour une nuit.', secretNotes: 'Il faut une action pour remplir la lampe, une autre pour l’allumer.' },
    lamp: { name: 'Lampe du phare', stateLabel: 'Éteinte', description: 'Une grande lampe de cuivre, au milieu d’un nid de branches et d’os.', secretNotes: 'Quand les héros la rallument, activez la lumière « Lampe du phare » de la scène.' },
    beam: 'Lampe du phare', brazier: 'Brasero',
    crabs: { name: 'Crabes dans le sable', text: 'Le sable se soulève. Deux crabes grands comme des chiens sortent de la plage.' },
    stirges: { name: 'Bruit d’ailes', text: 'Un battement d’ailes sec, au plafond. Quelque chose a senti votre sang.' },
    song: { name: 'Le chant', text: 'Une voix magnifique descend de la lampe. Vos pieds veulent avancer tout seuls.' },
    door: 'Porte du phare', exit: 'Sortie vers l’île', up: 'Escalier montant', down: 'Escalier descendant',
    scenario: {
      title: 'Scénario du MJ', folder: 'Phare des brumes',
      body: 'Cette page n’est lue que par vous.\n\nLe but\nRallumer le phare avant que le prochain navire ne s’échoue.\n\nL’île\n1. Le ponton, au sud. Les héros débarquent avec Nolwenn, la pilote.\n2. La plage. Deux crabes géants, cachés, sortent du sable quand un héros quitte le ponton.\n3. L’épave, à l’ouest. Le coffre contient de la cire contre le chant.\n4. La porte du phare, au nord. Le premier héros qui la franchit emmène tout le groupe dans la scène « Le phare ».\n\nLe phare\nLes trois étages sont dessinés côte à côte. Chaque héros prend les escaliers de son côté.\n1. À gauche, le rez-de-chaussée. Deux striges dorment au plafond. L’huile est près des tonneaux.\n2. Au centre, la chambre. Anselme, le gardien, s’y est enfermé : la serrure est facile, mais il ouvre si on lui parle.\n3. À droite, la lanterne. Une harpie y a fait son nid.\n\nLa harpie\nSon chant attire les héros vers elle. Le détail est sur sa fiche. Le feu la fait fuir.\n\nLa fin\nQuand la lampe brûle, activez sa lumière sur la carte. Au large, une corne de brume répond.'
    },
    call: { title: 'L’appel du port', folder: 'Phare des brumes', body: 'Le phare de l’île est éteint depuis trois nuits. Deux navires se sont déjà brisés sur les rochers.\n\nLe gardien, Anselme, ne répond plus. Les marins parlent d’une voix qui chante dans la brume.\n\nLe port offre 60 pièces d’or à qui rallumera la lampe. Nolwenn connaît les récifs : elle vous y conduit.' },
    tables: [
      { name: 'Rejeté par la mer', source: '1-2 : 2d6 pièces d’argent rouillées par le sel\n3 : une gourde encore pleine\n4 : une longue-vue fendue\n5 : une potion de soins\n6 : une bague gravée du nom d’un navire disparu' },
      { name: 'Dans la brume', source: '1 : une cloche sonne, sans navire\n2 : la brume se lève un instant, puis retombe\n3 : une plume grise, longue comme un bras\n4 : quelqu’un appelle votre nom, depuis le large' }
    ]
  },
  en: {
    name: 'The Lighthouse in the Mist', scene: 'The island', tower: 'The lighthouse', author: 'Bleu Donjon', folder: 'Lighthouse',
    people: { pilot: 'Nolwenn', keeper: 'Anselme' },
    wreck: { name: 'Wreck’s chest', stateLabel: 'Locked', description: 'A sailor’s chest, stuck under a broken mast.', revealedDoc: 'A pot of wax and a note: “She sings before she strikes. Plug your ears.”', secretNotes: 'Wax: advantage on saves against the harpy’s song. The chest also holds 20 silver pieces.' },
    log: { name: 'Keeper’s log', stateLabel: 'Stained', description: 'The last page was written by a shaking hand.', revealedDoc: '“Third night without light. She has nested against the lamp. Fire scares her, but the oil is downstairs.”', secretNotes: 'The oil is on the ground floor, near the barrels.' },
    oil: { name: 'Oil can', stateLabel: 'Full', description: 'Lamp oil, enough for one night.', secretNotes: 'It takes one action to fill the lamp and another to light it.' },
    lamp: { name: 'Lighthouse lamp', stateLabel: 'Out', description: 'A great copper lamp in a nest of branches and bones.', secretNotes: 'When the heroes light it again, turn on the scene’s “Lighthouse lamp” light.' },
    beam: 'Lighthouse lamp', brazier: 'Brazier',
    crabs: { name: 'Crabs in the sand', text: 'The sand heaves. Two crabs the size of dogs climb out of the beach.' },
    stirges: { name: 'Beating wings', text: 'A dry beating of wings on the ceiling. Something has smelled your blood.' },
    song: { name: 'The song', text: 'A beautiful voice drifts down from the lamp. Your feet want to walk on their own.' },
    door: 'Lighthouse door', exit: 'Way out to the island', up: 'Stairs up', down: 'Stairs down',
    scenario: {
      title: 'GM’s scenario', folder: 'Lighthouse',
      body: 'Only you can read this page.\n\nThe goal\nLight the lamp again before the next ship runs aground.\n\nThe island\n1. The jetty, to the south. The heroes land with Nolwenn, the pilot.\n2. The beach. Two hidden giant crabs climb out of the sand when a hero leaves the jetty.\n3. The wreck, to the west. The chest holds wax against the song.\n4. The lighthouse door, to the north. The first hero through it takes the whole group to the scene “The lighthouse”.\n\nThe lighthouse\nThe three floors are drawn side by side. Each hero takes the stairs separately.\n1. On the left, the ground floor. Two stirges sleep on the ceiling. The oil is near the barrels.\n2. In the centre, the bedroom. Anselme, the keeper, has locked himself in: the lock is easy, but he opens if someone talks to him.\n3. On the right, the lamp room. A harpy has nested there.\n\nThe harpy\nHer song draws the heroes to her. See her sheet for details. Fire drives her away.\n\nThe end\nWhen the lamp burns, turn on its light on the map. Out at sea, a foghorn answers.'
    },
    call: { title: 'The harbour’s call', folder: 'Lighthouse', body: 'The island’s lighthouse has been dark for three nights. Two ships have already broken on the rocks.\n\nAnselme, the keeper, no longer answers. Sailors speak of a voice singing in the mist.\n\nThe harbour offers 60 gold pieces to whoever lights the lamp again. Nolwenn knows the reefs: she will take you there.' },
    tables: [
      { name: 'Washed ashore', source: '1-2: 2d6 silver pieces crusted with salt\n3: a flask, still full\n4: a cracked spyglass\n5: a potion of healing\n6: a ring engraved with the name of a lost ship' },
      { name: 'In the mist', source: '1: a bell rings, with no ship in sight\n2: the mist lifts for a moment, then falls again\n3: a grey feather as long as an arm\n4: someone calls your name from the open sea' }
    ]
  }
};

async function fill(table, text) {
  const { cell } = table;
  const island = await table.scene('island', text.scene, { x: 1000, y: 1150, zoom: 0.8 }, { weather: { kind: 'mist', strength: 2 } });
  const lock = { level: 'easy', locked: true, reveal: true };
  table.door([950, 400, 1050, 400]);
  table.prop({ ...cell(9, 22), icon: 'chest', ...text.wreck, lock });
  const guide = table.person(text.people.pilot, '#2c6e49', 19, 27);
  const crabs = [await table.creature('giant-crab', 16, 22, true), await table.creature('giant-crab', 24, 22, true)];
  const beach = table.ambush({ name: text.crabs.name, x: 600, y: 1000, w: 800, h: 250 }, text.crabs.text, crabs);

  const tower = await table.scene('tower', text.tower, { x: 425, y: 750, zoom: 0.9 }, { lightingMode: 'night' });
  for (const [column, row] of [[6, 9], [19, 9], [23, 19], [31, 19]]) table.light({ ...cell(column, row), radius: 350, label: text.brazier });
  table.light({ x: 1725, y: 725, radius: 900, label: text.beam, enabled: false });
  table.door([1050, 750, 1100, 750], 'easy');
  table.prop({ ...cell(7, 18), icon: 'fire', ...text.oil });
  table.prop({ ...cell(23, 18), icon: 'scroll', ...text.log });
  table.prop({ x: 1725, y: 725, icon: 'sun', size: 60, ...text.lamp });
  table.person(text.people.keeper, '#7a5c1e', 21, 18);
  const stirges = [await table.creature('stirge', 6, 12, true), await table.creature('stirge', 11, 15, true)];
  await table.creature('harpy', 34, 17);
  table.ambush({ name: text.stirges.name, x: 200, y: 500, w: 450, h: 350 }, text.stirges.text, stirges);
  table.ambush({ name: text.song.name, x: 1500, y: 700, w: 450, h: 300 }, text.song.text);
  // Escaliers : on arrive à côté de la marche, jamais dessus, pour ne pas repartir aussitôt.
  for (const floor of [0, 1]) {
    const offset = floor * 13;
    table.stairs({ name: text.up, x: (10 + offset) * 50, y: 550, w: 100, h: 50 }, cell(19 + offset, 13));
    table.stairs({ name: text.down, x: (18 + offset) * 50, y: 550, w: 100, h: 50 }, cell(11 + offset, 13));
  }
  table.portal({ name: text.exit, type: 'stairs_down', ...cell(8, 21), r: 25 }, island, { x: 975, y: 475 });
  table.show(island);
  table.portal({ name: text.door, type: 'stairs_up', x: 1000, y: 375, r: 35 }, tower, cell(8, 18));

  const scenario = table.page(text.scenario);
  table.page(text.call, true);
  return { guide, scenario, points: { ambush: { x: beach.x + beach.w / 2, y: beach.y + beach.h / 2 }, portal: { x: 1000, y: 425 } } };
}
module.exports = { texts: TEXTS, fill };
