'use strict';
// « La Cloche du gué » : une enquête dans une auberge, presque sans combat.
const TEXTS = {
  fr: {
    name: 'La Cloche du gué', scene: 'L’auberge du Gué', author: 'Bleu Donjon', folder: 'La Cloche du gué',
    people: { host: 'Odile', merchant: 'Basile', ferryman: 'Perrin' },
    trunk: { name: 'Malle du marchand', stateLabel: 'Verrouillée', description: 'Une malle neuve, trop légère pour un marchand de drap.', revealedDoc: 'Un brouillon de billet : « Gardez la cloche cachée jusqu’à demain soir. L’inspecteur du péage ne doit pas traverser. Vous serez nourris et payés. »', secretNotes: 'Preuve contre Basile : c’est son écriture, la même que sur ses factures.' },
    ledger: { name: 'Registre de l’auberge', stateLabel: 'Ouvert', description: 'Odile y note chaque repas servi. Trois clients dorment ici.', revealedDoc: 'Depuis deux jours, cinq assiettes partent chaque soir de la cuisine.', secretNotes: 'Deux assiettes de trop : celles des bandits. Odile l’a remarqué et accuse les rats.' },
    straw: { name: 'Paille écrasée', stateLabel: 'Traînée', description: 'Quelque chose de lourd et de rond a été traîné ici, il y a peu.', revealedDoc: 'La trace ne sort pas de l’écurie par le quai. Elle va vers la cuisine.', secretNotes: 'La cloche est passée par la cuisine, puis par le cellier.' },
    barrels: { name: 'Tonneaux vides', stateLabel: 'Déplaçables', description: 'Ils sonnent creux. Derrière, une porte basse que personne n’a mentionnée.', secretNotes: 'La porte donne sur l’ancienne cave des contrebandiers. Elle est verrouillée : serrure facile, ou clé dans la poche de Basile.' },
    bell: { name: 'Cloche du passeur', stateLabel: 'Muette', description: 'Une cloche de bronze, haute comme un enfant. Son battant est emballé dans du drap.', secretNotes: 'Le drap vient du stock de Basile. Il faut deux personnes pour la porter.' },
    whisper: { name: 'Voix dans la cave', text: 'Des voix étouffées, tout près : « Encore une nuit, et il nous paie. » Deux hommes se lèvent, la main à la ceinture.' },
    scenario: {
      title: 'Scénario du MJ', folder: 'La Cloche du gué',
      body: 'Cette page n’est lue que par vous.\n\nLe but\nRetrouver la cloche du passeur avant la nuit. Sans elle, Perrin refuse de traverser dans la brume.\n\nLa vérité\nBasile, le marchand, a volé la cloche. L’inspecteur du péage arrive demain par l’autre rive et découvrirait ses fraudes. Deux bandits gardent la cloche dans une cave oubliée.\n\nLes indices\n1. L’écurie, au nord : la paille écrasée montre que la cloche est restée dans l’auberge.\n2. Le bureau d’Odile, au sud-ouest : le registre compte deux assiettes de trop.\n3. La chambre du marchand, au nord-ouest : la malle contient un billet compromettant.\n4. Le cellier, au sud-est : derrière les tonneaux, une porte basse mène à la cave.\n\nMontrer un indice\nCliquez sur l’objet et révélez son document. Vous pouvez aussi l’envoyer sur le tableau d’enquête.\n\nLa cave\nDeux bandits y sont cachés. Ils apparaissent quand un héros entre dans le couloir. Ils se rendent si Basile est démasqué.\n\nLa fin\nQuand la cloche sonne, Perrin traverse. Basile peut fuir, avouer, ou acheter le silence du groupe.'
    },
    suspects: { title: 'Ce que savent les suspects', folder: 'La Cloche du gué', body: 'Cette page n’est lue que par vous.\n\nOdile, l’aubergiste\nElle est inquiète pour ses clients. Elle parle volontiers des repas qui disparaissent, mais cache qu’elle doit de l’argent à Basile.\n\nBasile, le marchand\nIl est poli et pressé. Il jure avoir dormi toute la nuit. Il ment : ses bottes sont pleines de paille.\n\nPerrin, le passeur\nIl est en colère. Il a entendu un bruit sourd vers minuit, du côté de l’écurie. Il soupçonne tout le monde.' },
    arrival: { title: 'L’arrivée', folder: 'La Cloche du gué', body: 'La pluie tombe depuis trois jours et la rivière a pris le pont. Il ne reste que le bac de Perrin.\n\nMais cette nuit, quelqu’un a volé la cloche qui guide le passeur dans la brume. Sans elle, personne ne traverse.\n\nOdile, l’aubergiste, offre le gîte et 30 pièces d’or à qui la retrouvera avant la nuit.' },
    board: {
      bell: { title: 'La cloche volée', content: 'Disparue vers minuit. Trop lourde pour une seule personne.' },
      host: { title: 'Odile', content: 'L’aubergiste. Elle a donné l’alerte à l’aube.' },
      merchant: { title: 'Basile', content: 'Marchand de drap. Arrivé il y a deux jours.' },
      ferryman: { title: 'Perrin', content: 'Le passeur. Il a entendu un bruit dans la nuit.' },
      links: { host: 'a donné l’alerte', merchant: 'dit avoir dormi', ferryman: 'a entendu un bruit' }
    },
    tables: [
      { name: 'Rumeurs de l’auberge', source: '1 : « Le marchand n’a pas vendu un seul drap. »\n2 : « Les rats mangent dans des assiettes, maintenant ? »\n3 : « Mon grand-père passait du sel par une cave, sous l’auberge. »\n4 : « L’inspecteur du péage arrive demain. »\n5 : « Perrin boit trop pour entendre quoi que ce soit. » C’est faux.\n6 : « La cloche est maudite. » C’est faux aussi.' },
      { name: 'Fouille d’une pièce', source: '1-2 : rien, sauf de la poussière\n3 : 1d6 pièces de cuivre\n4 : un bouton de manteau de voyage\n5 : un bout de drap neuf\n6 : une empreinte de botte pleine de paille' }
    ]
  },
  en: {
    name: 'The Ferry Bell', scene: 'The Ford Inn', author: 'Bleu Donjon', folder: 'The Ferry Bell',
    people: { host: 'Odile', merchant: 'Basile', ferryman: 'Perrin' },
    trunk: { name: 'Merchant’s trunk', stateLabel: 'Locked', description: 'A new trunk, too light for a cloth merchant.', revealedDoc: 'A draft note: “Keep the bell hidden until tomorrow night. The toll inspector must not cross. You will be fed and paid.”', secretNotes: 'Proof against Basile: it is his handwriting, the same as on his bills.' },
    ledger: { name: 'Inn ledger', stateLabel: 'Open', description: 'Odile writes down every meal served. Three guests sleep here.', revealedDoc: 'For two days, five plates have left the kitchen each evening.', secretNotes: 'Two plates too many: the bandits’. Odile has noticed and blames the rats.' },
    straw: { name: 'Crushed straw', stateLabel: 'Dragged', description: 'Something heavy and round was dragged through here not long ago.', revealedDoc: 'The trail does not leave the stable by the quay. It leads to the kitchen.', secretNotes: 'The bell went through the kitchen, then the cellar store.' },
    barrels: { name: 'Empty barrels', stateLabel: 'Movable', description: 'They sound hollow. Behind them is a low door nobody mentioned.', secretNotes: 'The door leads to the smugglers’ old cellar. It is locked: an easy lock, or the key in Basile’s pocket.' },
    bell: { name: 'Ferry bell', stateLabel: 'Silent', description: 'A bronze bell as tall as a child. Its clapper is wrapped in cloth.', secretNotes: 'The cloth comes from Basile’s stock. It takes two people to carry the bell.' },
    whisper: { name: 'Voices in the cellar', text: 'Muffled voices, very close: “One more night, and he pays us.” Two men stand up, hands on their belts.' },
    scenario: {
      title: 'GM’s scenario', folder: 'The Ferry Bell',
      body: 'Only you can read this page.\n\nThe goal\nFind the ferry bell before nightfall. Without it, Perrin refuses to cross in the fog.\n\nThe truth\nBasile, the merchant, stole the bell. The toll inspector arrives tomorrow from the far bank and would uncover his fraud. Two bandits guard the bell in a forgotten cellar.\n\nThe clues\n1. The stable, to the north: the crushed straw shows the bell never left the inn.\n2. Odile’s office, to the south-west: the ledger counts two plates too many.\n3. The merchant’s room, to the north-west: the trunk holds a damning note.\n4. The store, to the south-east: behind the barrels, a low door leads to the cellar.\n\nShowing a clue\nClick the object and reveal its document. You can also send it to the investigation board.\n\nThe cellar\nTwo bandits are hidden there. They appear when a hero enters the passage. They surrender if Basile is exposed.\n\nThe end\nWhen the bell rings, Perrin crosses. Basile can flee, confess, or try to buy the group’s silence.'
    },
    suspects: { title: 'What the suspects know', folder: 'The Ferry Bell', body: 'Only you can read this page.\n\nOdile, the innkeeper\nShe worries about her guests. She gladly talks about the missing meals, but hides that she owes Basile money.\n\nBasile, the merchant\nHe is polite and in a hurry. He swears he slept all night. He is lying: his boots are full of straw.\n\nPerrin, the ferryman\nHe is angry. He heard a dull thud around midnight, from the stable. He suspects everyone.' },
    arrival: { title: 'The arrival', folder: 'The Ferry Bell', body: 'It has rained for three days and the river has taken the bridge. Only Perrin’s ferry is left.\n\nBut last night, someone stole the bell that guides the ferryman through the fog. Without it, nobody crosses.\n\nOdile, the innkeeper, offers a bed and 30 gold pieces to whoever finds it before nightfall.' },
    board: {
      bell: { title: 'The stolen bell', content: 'Gone around midnight. Too heavy for one person.' },
      host: { title: 'Odile', content: 'The innkeeper. She raised the alarm at dawn.' },
      merchant: { title: 'Basile', content: 'A cloth merchant. He arrived two days ago.' },
      ferryman: { title: 'Perrin', content: 'The ferryman. He heard a noise in the night.' },
      links: { host: 'raised the alarm', merchant: 'says he slept', ferryman: 'heard a noise' }
    },
    tables: [
      { name: 'Inn rumours', source: '1: “The merchant hasn’t sold a single cloth.”\n2: “Do rats eat off plates these days?”\n3: “My grandfather moved salt through a cellar under this inn.”\n4: “The toll inspector arrives tomorrow.”\n5: “Perrin drinks too much to hear anything.” It is false.\n6: “The bell is cursed.” That is false too.' },
      { name: 'Searching a room', source: '1-2: nothing but dust\n3: 1d6 copper pieces\n4: a button from a travelling coat\n5: a scrap of new cloth\n6: a boot print full of straw' }
    ]
  }
};

async function fill(table, text) {
  const { cell } = table;
  await table.scene('inn', text.scene, { x: 900, y: 650, zoom: 0.8 });
  for (const line of [[600, 400, 600, 450], [600, 500, 600, 550], [600, 750, 600, 800], [850, 400, 900, 400], [1200, 500, 1200, 550], [1350, 650, 1400, 650], [900, 900, 950, 900]]) table.door(line);
  const hidden = table.door([1550, 750, 1550, 800], 'simple');
  const lock = { level: 'easy', locked: true, reveal: true };
  const trunk = table.prop({ ...cell(8, 5), icon: 'chest', ...text.trunk, lock });
  table.prop({ ...cell(7, 14), icon: 'scroll', ...text.ledger });
  table.prop({ ...cell(18, 5), icon: 'secret', ...text.straw });
  table.prop({ ...cell(30, 16), icon: '[■]', ...text.barrels, linkedDoorId: hidden.id });
  table.prop({ ...cell(36, 17), icon: 'sound', size: 60, ...text.bell });
  const guide = table.person(text.people.host, '#2c6e49', 19, 13);
  table.person(text.people.merchant, '#7a3e8e', 16, 13);
  table.person(text.people.ferryman, '#1f5f8b', 20, 21);
  const bandits = [await table.creature('bandit', 35, 14, true), await table.creature('bandit', 35, 19, true)];
  table.ambush({ name: text.whisper.name, x: 1550, y: 750, w: 100, h: 50 }, text.whisper.text, bandits);
  const cards = { bell: [420, 60], host: [120, 300], merchant: [420, 330], ferryman: [720, 300] };
  table.board(cards, text.board, 'bell');
  const scenario = table.page(text.scenario);
  table.page(text.suspects);
  table.page(text.arrival, true);
  return { guide, scenario, points: { search: { x: trunk.x, y: trunk.y } } };
}
module.exports = { texts: TEXTS, fill };
