const fs = require('fs/promises');
const { dropOrphans } = require('../rules/lastingSpells');
const path = require('path');
const crypto = require('node:crypto');
const { CampaignStore } = require('../persistence/CampaignStore');
const { tableOptionMethods, resolveDamage } = require('./tableOptions');
const { journalMethods } = require('./journal');
const { sheetMethods, startingCore, sheetsOf } = require('./sheets');
const { progressMethods } = require('./progress');
const { shopMethods } = require('./shops');
const SheetRules = require('../../public/js/shared/sheet-rules');
const { isMemberId } = require('../rules/members');
const { turnMethods } = require('./turns');
const { normalizeFog, paint } = require('../rules/fog');
const { DEFAULT_BACKGROUND, DEFAULT_GRID, normalizeScene, readMood, sceneSummary } = require('../rules/scene');
const { bagOf } = require('../rules/spoils');
const { COINS } = require('../../public/js/shared/shop');
const { MAX_HEROES, heroAt, heroOfToken, nextSlot, repairSlots, stableIds } = require('../rules/party');
const HeroTraits = require('../../public/js/shared/hero-traits');
const { sceneMethods, buildWall, buildLight, landing } = require('./sceneSetup');
const { settingsOf } = require('../rules/settings');
const { readLock } = require('../rules/locks');
const { readDevice } = require('../rules/devices');
const { readRequests } = require('../rules/requests');
const { spellMethods } = require('./spells');
const { formMethods } = require('./forms');
const { bossMethods } = require('./bosses');
const { monsterMethods } = require('./monsterAttacks');
const { roomsMethods } = require('./rooms');
const { absorb, follow } = require('../rules/forms');
const coinTypes = new Set(COINS.map(({ type }) => type));
const MAX_ITEMS = 200, MAX_COUNT = 9999; // objets d'un sac, exemplaires d'un même objet

const ROOMS_FILE_PATH = path.join(__dirname, '../../data/rooms.json');
const DEFAULT_DEBOUNCE_DELAY_MS = 1000;

// Nombre de couleurs proposées à la création (HERO_COLORS, côté navigateur).
const SHARED_COLORS_FROM = 7;

/**
 * Catalogue des 13 altérations d'état et bénédictions tactiques
 */
const RPG_CONDITIONS = {
  blinded: { id: 'blinded', name: 'Aveuglé', icon: '[x_x]', color: '#64748b', desc: 'Vision réduite à 0 case. Obscurité totale.' },
  prone: { id: 'prone', name: 'À terre', icon: '[v]', color: '#78716c', desc: 'Vitesse de déplacement divisée par deux.' },
  restrained: { id: 'restrained', name: 'Entravé', icon: '[#]', color: '#a8a29e', desc: 'Vitesse de déplacement bloquée (0).' },
  invisible: { id: 'invisible', name: 'Invisible', icon: '[?]', color: '#38bdf8', desc: 'Invisible même avec ligne de vue directe.' },
  burning: { id: 'burning', name: 'Brûlé', icon: '[♨]', color: '#f97316', desc: 'Flammes ardentes périodiques.' },
  poisoned: { id: 'poisoned', name: 'Empoisonné', icon: '[☣]', color: '#22c55e', desc: 'Vapeurs et toxines affaiblissantes.' },
  cursed: { id: 'cursed', name: 'Maudit', icon: '[☠]', color: '#a855f7', desc: 'Affliction et runes nécrotiques.' },
  blessed: { id: 'blessed', name: 'Béni', icon: '[✦]', color: '#eab308', desc: 'Grâce et éclat divin protecteur.' },
  asleep: { id: 'asleep', name: 'Endormi', icon: '[Zz]', color: '#6366f1', desc: 'Sommeil magique profond. Incapable d\'agir.' },
  charmed: { id: 'charmed', name: 'Amoureux', icon: '[<3]', color: '#ec4899', desc: 'Envoûté et pacifié par le charme.' },
  confused: { id: 'confused', name: 'Confus', icon: '[~?]', color: '#e11d48', desc: 'Vertige et désorientation mentale.' },
  frightened: { id: 'frightened', name: 'Effrayé', icon: '[!]', color: '#7c3aed', desc: 'N’ose plus approcher ce qui l’effraie.' },
  paralyzed: { id: 'paralyzed', name: 'Paralysé', icon: '[=]', color: '#0f766e', desc: 'Ne peut ni agir ni bouger.' }
};

class RoomManager {
  constructor(filePath = ROOMS_FILE_PATH, debounceDelay = DEFAULT_DEBOUNCE_DELAY_MS) {
    this.filePath = filePath;
    this.debounceDelay = debounceDelay;
    this.rooms = new Map();
    this.debounceTimer = null;
    this.isInitialized = false;
    this.repository = new CampaignStore(path.dirname(filePath));
    this.unsaved = new Set(); // campagnes à écrire à la prochaine sauvegarde automatique
    this.lastPersistenceError = null;
    this.onPersistenceError = () => {};
  }

  /**
   * Modèle de carte tactique par défaut
   */
  createDefaultMap(name = 'Scène Principale', backgroundUrl = null) {
    return {
      name,
      backgroundUrl,
      grid: { ...DEFAULT_GRID },
      background: { ...DEFAULT_BACKGROUND },
      start: null,
      showWalls: true,
      fogEnabled: true,
      lightingMode: 'day', // 'day' ou 'night'
      lights: [],          // Sources de lumière fixes [{ id, x, y, radius, color, type, label, enabled }]
      tokens: [],
      fog: { tiles: {} },
      walls: [],
      zones: [],          // Terrains difficiles et zones de danger [{ id, name, type, subType, shape, x, y, w, h, r, color, effect }]
      traps: [],          // Pièges et découvertes dissimulées [{ id, name, type, subType, x, y, r, dc, damage, condition, revealed, triggered, disarmed }]
      teleporters: [],    // Téléporteurs et transitions [{ id, name, type, x, y, r, targetSceneId, targetX, targetY, active }]
      drawings: [],       // Dessins permanents à la craie [{ id, author, color, width, points: [{x, y}], createdAt }]
      props: [],          // Objets et éléments interactifs Bac à Sable [{ id, name, icon, imageUrl, x, y, size, description, secretNotes, revealedDoc, isDocRevealed, linkedDoorId, stateLabel, interactionRadius }]
      currentTurn: null,
      turnSystem: {
        round: 1,
        turnOrder: [],
        currentIndex: 0,
        active: false
      }
    };
  }

  /**
   * Modèle de salle par défaut : au départ, aucun personnage tant que des joueurs n'ont pas rejoint
   */
  createDefaultRoom(roomId) {
    const defaultSceneId = `scene_${Date.now()}_1`;
    const defaultScene = {
      id: defaultSceneId,
      ...this.createDefaultMap('Rez-de-chaussée')
    };

    return {
      id: roomId,
      password: null, // Mot de passe optionnel
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      characters: [],
      activeSceneId: defaultSceneId,
      scenes: [defaultScene],
      map: defaultScene, // Pointeur direct vers la scène active
      investigation: {
        clues: [],
        links: []
      },
      isSaved: false
    };
  }

  /** Retire une campagne de la table et déplace ses fichiers dans la corbeille. */
  async deleteRoom(roomId) {
    if (!this.rooms.has(roomId)) return;
    await this.persist(roomId);
    await this.repository.remove(roomId);
    this.rooms.delete(roomId);
    this.unsaved.delete(roomId);
  }

  async restoreRoom(key) {
    const { id, room } = await this.repository.restoreTrash(key);
    return this.adopt(id, room);
  }

  /**
   * Marque une salle comme sauvegardée définitivement
   */
  async saveRoom(roomId) {
    const room = this.getRoom(roomId);
    if (room) {
      room.isSaved = true;
      room.updatedAt = new Date().toISOString();
      await this.persist(room.id);
      console.log(`[RoomManager] 💾 Salle "${roomId}" sauvegardée avec succès.`);
      return room;
    }
    return null;
  }

  /**
   * Charge les données depuis le fichier JSON au démarrage
   */
  async init() {
    if (this.isInitialized) return;

    for (const [id, room] of Object.entries(await this.repository.load())) {
      this.adopt(id, room);
      this.repository.baseline(id, this._durable(room));
    }
    this.isInitialized = true;
  }

  /** Complète une campagne lue sur le disque et la rend jouable. */
  adopt(id, room) {
    room.id = id;
    if (!room.characters || !Array.isArray(room.characters)) {
      room.characters = [];
    }
    repairSlots(room.characters.filter(Boolean)).forEach(stableIds);
    if (room.requests !== undefined) room.requests = readRequests(room.requests);
    if (!room.map || typeof room.map !== 'object') {
      room.map = this.createDefaultMap();
    } else {
      if (!Array.isArray(room.map.tokens)) room.map.tokens = [];
      if (!Array.isArray(room.map.walls)) room.map.walls = [];
      if (!Array.isArray(room.map.zones)) room.map.zones = [];
      if (!Array.isArray(room.map.traps)) room.map.traps = [];
      if (!Array.isArray(room.map.teleporters)) room.map.teleporters = [];
      if (!Array.isArray(room.map.drawings)) room.map.drawings = [];
      if (!Array.isArray(room.map.props)) room.map.props = [];
    }

    if (!room.scenes || !Array.isArray(room.scenes) || room.scenes.length === 0) {
      const defaultSceneId = 'scene_default';
      const scene = {
        id: defaultSceneId,
        name: 'Rez-de-chaussée',
        ...(room.map || this.createDefaultMap())
      };
      normalizeScene(scene);
      if (!Array.isArray(scene.teleporters)) scene.teleporters = [];
      if (!Array.isArray(scene.drawings)) scene.drawings = [];
      if (!Array.isArray(scene.props)) scene.props = [];
      room.scenes = [scene];
      room.activeSceneId = defaultSceneId;
      room.map = scene;
    } else {
      room.scenes.forEach((sc, idx) => {
        if (!sc.id) sc.id = `scene_${idx + 1}`;
        if (!sc.name) sc.name = `Scène ${idx + 1}`;
        if (!Array.isArray(sc.tokens)) sc.tokens = [];
        normalizeScene(sc);
        if (!Array.isArray(sc.walls)) sc.walls = [];
        if (!Array.isArray(sc.lights)) sc.lights = [];
        if (!Array.isArray(sc.zones)) sc.zones = [];
        if (!Array.isArray(sc.traps)) sc.traps = [];
        if (!Array.isArray(sc.teleporters)) sc.teleporters = [];
        if (!Array.isArray(sc.drawings)) sc.drawings = [];
        if (!Array.isArray(sc.props)) sc.props = [];
        if (typeof sc.fogEnabled !== 'boolean') sc.fogEnabled = true;
        if (!sc.lightingMode) sc.lightingMode = 'day';
      });
      if (!room.activeSceneId || !room.scenes.some((s) => s.id === room.activeSceneId)) {
        room.activeSceneId = room.scenes[0].id;
      }
      room.map = room.scenes.find((s) => s.id === room.activeSceneId);
    }

    room.isSaved = true;
    room.epoch ||= crypto.randomUUID();
    room.characters.forEach(c => { c.id ||= crypto.randomUUID(); c.socketId = null; });
    this.rooms.set(id, room);
    return room;
  }

  /**
   * Récupère une salle en mémoire ou l'initialise
   */
  createRoom(roomId) {
    if (this.rooms.has(roomId)) throw new Error('Cette campagne existe déjà.');
    const room = this.createDefaultRoom(roomId);
    room.epoch = crypto.randomUUID();
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId) {
    const cleanId = String(roomId || '').trim();
    if (!this.rooms.has(cleanId)) throw new Error('Campagne introuvable.');
    const room = this.rooms.get(cleanId);
    if (!room.scenes || !Array.isArray(room.scenes) || room.scenes.length === 0) {
      const defaultSceneId = 'scene_default';
      const scene = {
        id: defaultSceneId,
        name: 'Rez-de-chaussée',
        ...(room.map || this.createDefaultMap())
      };
      if (!Array.isArray(scene.teleporters)) scene.teleporters = [];
      room.scenes = [scene];
      room.activeSceneId = defaultSceneId;
      room.map = scene;
    } else {
      const activeScene = room.scenes.find((s) => s.id === room.activeSceneId) || room.scenes[0];
      room.activeSceneId = activeScene.id;
      room.map = activeScene;
      if (!Array.isArray(activeScene.teleporters)) activeScene.teleporters = [];
    }
    if (!room.map.fog || room.map.revealedAreas) normalizeFog(room.map);
    return room;
  }

  /**
   * Récupère la liste des personnages d'une salle
   */
  getCharacters(roomId = 'table-ronde') {
    const room = this.getRoom(roomId);
    return room.characters;
  }

  /**
   * Crée ou met à jour le personnage d'un joueur suite à sa personnalisation (char:create)
   * @param {string} roomId 
   * @param {string} socketId 
   * @param {Object} characterData { name, raceId, classId, title, attributes, color }
   */
  createOrUpdatePlayerCharacter(roomId, socketId, { name, raceId, classId, title, attributes, color, ownerId, templateId, fresh = false }) {
    const { calculateCharacterStats } = require('../data/rpgRules');
    const room = this.getRoom(roomId);
    if (!room.characters) room.characters = [];

    const custom = templateId && templateId !== SheetRules.CLASSIC;
    const template = custom && SheetRules.templateOf(sheetsOf(room).templates, templateId);
    if (custom && !template) throw new Error('Modèle de fiche introuvable.');
    // Hors du modèle d'origine, ni race ni classe imposées : la fiche dit tout.
    const stats = custom ? { race: '', raceId: null, raceIcon: null, class: '', classId: null, classIcon: null, role: '', passive: null, ...startingCore(template) } : calculateCharacterStats(raceId, classId);
    const cleanName = (name || '').trim();
    if (!cleanName) {
      throw new Error('Le nom du héros ne peut pas être vide.');
    }

    const defaultAttributes = { force: 8, dexterite: 8, intelligence: 8, charisme: 8 };
    const charAttributes = attributes && typeof attributes === 'object' ? {
      force: Number(attributes.force) || 8,
      dexterite: Number(attributes.dexterite) || 8,
      intelligence: Number(attributes.intelligence) || 8,
      charisme: Number(attributes.charisme) || 8
    } : defaultAttributes;

    const charTitle = title ? String(title).trim() : '';

    // Nettoyage et sécurisation de la couleur :
    // Le Jaune (#eab308, #f59e0b, #facc15, #fbbf24, etc.) est strictement réservé au Maître du Jeu 👑.
    let charColor = color && typeof color === 'string' ? color.trim().toLowerCase() : '#ef4444';
    const FORBIDDEN_PLAYER_COLORS = ['#eab308', '#facc15', '#f59e0b', '#fbbf24', '#d97706', 'yellow', 'gold'];
    if (FORBIDDEN_PLAYER_COLORS.includes(charColor) || charColor.startsWith('#fa') || charColor.startsWith('#ea')) {
      charColor = '#ef4444'; // Repli sur Cramoisi si tentative de choisir jaune
    }

    // Une fiche confiée mais jamais remplie est complétée ; sinon c'est un héros de plus. `fresh` : toujours un héros de plus.
    let existingChar = fresh ? null : ownerId ? room.characters.find(c => c.ownerId === ownerId && !c.created) : room.characters.find(c => c.socketId === socketId);

    // Sécurité couleur unique : vérifier si un autre héros de la salle utilise déjà cette couleur
    const colorTakenByOther = room.characters.some(c => 
      c.color && 
      c.color.toLowerCase() === charColor.toLowerCase() && 
      c !== existingChar
    );
    // À grande table, la palette s'épuise : au-delà, deux héros peuvent partager une couleur.
    if (colorTakenByOther && room.characters.length < SHARED_COLORS_FROM) {
      throw new Error(`Cette couleur est déjà portée par un autre compagnon de table. Veuillez en choisir une autre.`);
    }

    const sheet = {
      socketId, name: cleanName, title: charTitle, color: charColor, attributes: custom ? stats.attributes : charAttributes,
      race: stats.race, raceId: stats.raceId, raceIcon: stats.raceIcon, class: stats.class, classId: stats.classId, classIcon: stats.classIcon, role: stats.role,
      hp: custom ? stats.hp : stats.maxHp, maxHp: stats.maxHp, energy: custom ? stats.energy : stats.maxEnergy, maxEnergy: stats.maxEnergy, passive: stats.passive,
      ...(custom && { templateId, values: {} }), created: true, sheetOpen: Boolean(custom)
    };
    if (existingChar) Object.assign(existingChar, sheet);
    else {
      if (room.characters.length >= MAX_HEROES) throw new Error(`La campagne compte déjà ${MAX_HEROES} héros.`);
      existingChar = { slot: nextSlot(room), ...sheet, inventory: [] };
      room.characters.push(existingChar);
    }

    room.updatedAt = new Date().toISOString();
    this.syncPlayerTokens(roomId);
    this.triggerAutoSave(roomId);
    return existingChar;
  }

  /** Retire un héros de la campagne, avec ses pions dans toutes les scènes. */
  removeCharacter(roomId, slot) {
    const room = this.getRoom(roomId);
    const hero = heroAt(room, slot);
    if (!hero) throw new Error('Héros introuvable.');
    this._dropFromInitiative(room, `player:${hero.slot}`);
    room.characters = room.characters.filter(c => c !== hero);
    for (const scene of room.scenes) {
      scene.tokens = (scene.tokens || []).filter(t => !(t.type === 'player' && t.slot === hero.slot));
      const system = scene !== room.map && scene.turnSystem;
      if (system?.turnOrder?.some(e => e.slot === hero.slot)) {
        // Combat resté ouvert ailleurs : le numéro sera peut-être repris par un autre héros.
        system.turnOrder = system.turnOrder.filter(e => e.slot !== hero.slot);
        if (scene.currentTurn?.slot === hero.slot || !system.turnOrder.length) { scene.currentTurn = null; Object.assign(system, { round: 1, turnOrder: [], currentIndex: 0, active: false }); }
        else system.currentIndex = Math.max(0, system.turnOrder.findIndex(e => (e.id ?? e.slot) === (scene.currentTurn?.id ?? scene.currentTurn?.slot)));
      }
    }
    this._touch(room);
    return hero;
  }

  /**
   * Met à jour les PV et/ou l'Énergie d'un slot de personnage
   * @param {string} roomId Identifiant de la salle
   * @param {number|string} slot Index du personnage (0 à 3)
   * @param {Object} delta { hpChange: number, energyChange: number }
   * @returns {Object} Le personnage mis à jour
   */
  updateCharacterVitals(roomId, slot, { hpChange = 0, energyChange = 0 } = {}) {
    const room = this.getRoom(roomId);
    const char = heroAt(room, slot);
    if (!char) throw new Error('Héros introuvable.');

    // Variation des PV (borné entre 0 et maxHp)
    if (typeof hpChange === 'number' && !isNaN(hpChange)) {
      const change = hpChange < 0 ? -absorb(char, -hpChange) : hpChange;
      char.hp = Math.max(0, Math.min(char.maxHp, char.hp + change));
      this.syncPlayerTokens(roomId);
    }

    // Variation de l'Énergie (borné entre 0 et maxEnergy)
    if (typeof energyChange === 'number' && !isNaN(energyChange)) {
      char.energy = Math.max(0, Math.min(char.maxEnergy, char.energy + energyChange));
    }

    room.updatedAt = new Date().toISOString();

    // Déclenche la sauvegarde différée (debounce)
    this.triggerAutoSave(roomId);

    return char;
  }

  /**
   * Édition complète du personnage (réservée au MJ : nom, classe, PV max/actuels, Énergie max/actuelle)
   * @param {string} roomId
   * @param {number|string} slot
   * @param {Object} fields
   */
  updateCharacterFull(roomId, slot, fields = {}) {
    const room = this.getRoom(roomId);
    const char = heroAt(room, slot);
    if (!char) throw new Error('Héros introuvable.');

    if (typeof fields.name === 'string' && fields.name.trim()) {
      char.name = fields.name.trim();
    }
    if (typeof fields.class === 'string' && fields.class.trim()) {
      char.class = fields.class.trim();
      // Un nom inventé garde les effets de la classe d'origine ; celui d'une autre classe les remplace.
      char.classId = HeroTraits.classNamed(char.class) || HeroTraits.classIdOf(char) || char.classId;
    }

    // PV max et ajustement des PV actuels
    if (typeof fields.maxHp === 'number' && !isNaN(fields.maxHp) && fields.maxHp > 0) {
      char.maxHp = fields.maxHp;
    }
    if (typeof fields.hp === 'number' && !isNaN(fields.hp)) {
      char.hp = Math.max(0, Math.min(char.maxHp, fields.hp));
    } else {
      char.hp = Math.min(char.hp, char.maxHp);
    }

    // Énergie max et ajustement de l'énergie actuelle
    if (typeof fields.maxEnergy === 'number' && !isNaN(fields.maxEnergy) && fields.maxEnergy >= 0) {
      char.maxEnergy = fields.maxEnergy;
    }
    if (typeof fields.energy === 'number' && !isNaN(fields.energy)) {
      char.energy = Math.max(0, Math.min(char.maxEnergy, fields.energy));
    } else {
      char.energy = Math.min(char.energy, char.maxEnergy);
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return char;
  }

  /** Quantité d'un objet, tenue dans des bornes raisonnables. */
  itemCount(value) { return Math.max(1, Math.min(MAX_COUNT, parseInt(value, 10) || 1)); }
  /** Objet venu d'un navigateur : seuls ces champs sont gardés, et leur longueur est bornée. */
  readItem(item) {
    const short = (value, max) => String(value ?? '').trim().slice(0, max);
    return { name: short(item.name, 120) || 'Objet Sans Nom', desc: short(item.desc, 2000), qty: this.itemCount(item.qty), imgUrl: item.imgUrl ? short(item.imgUrl, 500) : null, type: /^[a-z_-]{1,20}$/.test(item.type) ? item.type : 'item', icon: short(item.icon, 16) || '📦' };
  }
  checkBag({ inventory }) { if (inventory.length > MAX_ITEMS) throw new Error(`Un sac contient ${MAX_ITEMS} objets au plus.`); }
  /** Range un objet trouvé : il rejoint les mêmes déjà dans le sac, sinon il prend une ligne. */
  stowItem(roomId, slot, item) {
    const char = heroAt(this.getRoom(roomId), slot), ready = this.readItem(item);
    const same = (char?.inventory || []).find(other => (coinTypes.has(ready.type) ? other.type === ready.type : other.name === ready.name && other.desc === ready.desc && other.type === ready.type) && this.itemCount(other.qty) + ready.qty <= MAX_COUNT);
    if (!same) return this.addItemToInventory(roomId, slot, ready);
    same.qty = this.itemCount(same.qty) + ready.qty;
    this._touch(this.getRoom(roomId));
    return { character: char, item: same };
  }
  /**
   * Ajoute un objet à l'inventaire d'un personnage
   * @param {string} roomId
   * @param {number|string} slot
   * @param {Object} item { name, desc, qty, imgUrl }
   * @returns {{ character: Object, item: Object }}
   */
  addItemToInventory(roomId, slot, item = {}) {
    const room = this.getRoom(roomId);
    const char = heroAt(room, slot);
    if (!char) throw new Error('Héros introuvable.');
    if (!Array.isArray(char.inventory)) {
      char.inventory = [];
    }

    if (char.inventory.length >= MAX_ITEMS) throw new Error(`Un sac contient ${MAX_ITEMS} objets au plus.`);
    const newItem = { id: `item_${crypto.randomUUID()}`, ...this.readItem(item), createdAt: new Date().toISOString() };

    char.inventory.push(newItem);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return { character: char, item: newItem };
  }

  /**
   * Supprime un objet de l'inventaire d'un personnage
   * @param {string} roomId
   * @param {number|string} slot
   * @param {string} itemId
   * @returns {{ character: Object, removedItemId: string }}
   */
  removeItemFromInventory(roomId, slot, itemId) {
    const room = this.getRoom(roomId);
    const char = heroAt(room, slot);
    if (!char) throw new Error('Héros introuvable.');
    if (!Array.isArray(char.inventory)) {
      char.inventory = [];
    }

    char.inventory = char.inventory.filter((i) => String(i.id) !== String(itemId));
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return { character: char, removedItemId: itemId };
  }

  /**
   * Modifie la quantité d'un objet (incrément / décrément)
   * Supprime l'objet si la quantité tombe à 0 ou moins.
   * @param {string} roomId
   * @param {number|string} slot
   * @param {string} itemId
   * @param {number} delta (ex: +1 ou -1)
   * @returns {{ character: Object, item: Object|null, removed: boolean }}
   */
  updateItemQuantity(roomId, slot, itemId, delta = 0) {
    const room = this.getRoom(roomId);
    const char = heroAt(room, slot);
    if (!char) throw new Error('Héros introuvable.');
    if (!Array.isArray(char.inventory)) {
      char.inventory = [];
    }

    const itemIndex = char.inventory.findIndex((i) => String(i.id) === String(itemId));
    if (itemIndex === -1) {
      throw new Error(`Objet introuvable dans l'inventaire : ${itemId}`);
    }

    const item = char.inventory[itemIndex];
    const newQty = (parseInt(item.qty, 10) || 1) + parseInt(delta, 10);

    let removed = false;
    if (newQty <= 0) {
      char.inventory.splice(itemIndex, 1);
      removed = true;
    } else {
      item.qty = this.itemCount(newQty);
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return { character: char, item: removed ? null : item, removed };
  }

  /**
   * Synchronise les pions des joueurs avec les personnages enregistrés
   * @param {string} roomId 
   */
  syncPlayerTokens(roomId) {
    const room = this.getRoom(roomId);
    if (!room) return [];
    if (!room.map) room.map = this.createDefaultMap();

    const currentChars = (room.characters || []).filter(c => c && c.created);
    const existingTokens = room.map.tokens || [];

    // Conserver les monstres
    const monsterTokens = existingTokens.filter(t => t.type === 'monster');
    const playerTokens = [];

    existingTokens.filter(t => t.type === 'player').forEach((token) => {
      const char = heroOfToken({ characters: currentChars }, token);
      if (char) {
        token.slot = char.slot;
        token.hp = char.hp;
        token.maxHp = char.maxHp;
        // En métamorphose, l'apparence tenue à jour est celle qui attend son retour.
        follow(room.map, token, char);
        const own = token.before || token;
        own.name = char.name;
        own.color = char.color || own.color;
        own.icon = char.classIcon || char.raceIcon || own.icon;
        if (token.form) token.name = `${token.form.name} (${char.name})`;
        playerTokens.push(token);
      } else {
        playerTokens.push(token);
      }
    });

    room.map.tokens = [...playerTokens, ...monsterTokens];
    this._labelTurns(room);
    return room.map.tokens;
  }

  /**
   * Récupère l'état complet de la carte pour une salle
   * @param {string} roomId 
   */
  getMapState(roomId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    this.syncPlayerTokens(roomId);

    const mapState = { ...room.map };
    mapState.activeSceneId = room.activeSceneId;
    if (!Array.isArray(mapState.teleporters)) mapState.teleporters = [];
    mapState.scenes = (room.scenes || []).map(sceneSummary);
    return mapState;
  }

  /** Une nouvelle image reprend le placement par défaut : l'ancien calage ne la concerne pas. */
  _setBackground(scene, url) {
    if (scene.backgroundUrl !== url) scene.background = { ...DEFAULT_BACKGROUND };
    scene.backgroundUrl = url;
  }

  /**
   * Met à jour l'image de fond de la carte
   * @param {string} roomId 
   * @param {string|null} backgroundUrl 
   */
  updateMapBackground(roomId, backgroundUrl) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    this._setBackground(room.map, backgroundUrl);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return room.map.backgroundUrl;
  }

  /**
   * Déplace un pion sur la carte
   * @param {string} roomId 
   * @param {string} tokenId 
   * @param {number} x 
   * @param {number} y 
   */
  moveToken(roomId, tokenId, x, y) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    const token = room.map.tokens.find(t => t.id === tokenId);
    if (!token) {
      throw new Error(`Pion introuvable sur la carte (ID: ${tokenId})`);
    }
    token.x = Number(x);
    token.y = Number(y);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return token;
  }

  /**
   * Ajoute un pion (Monstre ou PNJ) sur la carte
   * @param {string} roomId 
   * @param {Object} tokenData 
   */
  addToken(roomId, tokenData) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    const newToken = this.makeToken(tokenData);
    Object.assign(newToken, landing(room.map, newToken.x, newToken.y, newToken.size));
    room.map.tokens.push(newToken);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newToken;
  }
  /** Pion de créature, sans le poser. */
  makeToken(tokenData) {
    return {
      id: `token_monster_${crypto.randomUUID()}`,
      type: 'monster',
      name: tokenData.name || 'Monstre',
      imageUrl: typeof tokenData.imageUrl === 'string' ? tokenData.imageUrl : null,
      icon: tokenData.icon || '👹',
      color: tokenData.color || '#dc2626',
      x: Number(tokenData.x) || 200,
      y: Number(tokenData.y) || 200,
      size: Math.max(20, Math.min(400, Number(tokenData.size) || 40)),
      initiativeMod: Math.max(-20, Math.min(20, Math.trunc(Number(tokenData.initiativeMod)) || 0)),
      hp: tokenData.hp != null && tokenData.hp !== '' && Number.isFinite(Number(tokenData.hp)) ? Number(tokenData.hp) : 10,
      maxHp: tokenData.maxHp != null && tokenData.maxHp !== '' && Number.isFinite(Number(tokenData.maxHp)) ? Number(tokenData.maxHp) : 10,
      conditions: Array.isArray(tokenData.conditions) ? tokenData.conditions : []
    };
  }

  /**
   * Modifie un pion existant (MJ). Le nom et les PV d'un héros viennent de sa fiche.
   * @param {string} roomId 
   * @param {string} tokenId 
   * @param {Object} fields { name, hp, maxHp, size, color, icon, imageUrl, initiativeMod }
   */
  updateToken(roomId, tokenId, fields = {}) {
    const room = this.getRoom(roomId);
    const token = room.map.tokens.find((t) => t.id === tokenId);
    if (!token) throw new Error('Pion introuvable.');
    const has = (key) => fields[key] !== undefined;
    const integer = (key, min, max, label) => {
      const value = Number(fields[key]);
      if (fields[key] === null || fields[key] === '' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${label} : entier entre ${min} et ${max} attendu.`);
      return value;
    };
    // Tout est validé avant la première modification.
    const next = {};
    if (has('locked')) next.locked = fields.locked === true;
    // null : tout le monde ; liste vide : le MJ seul.
    if (has('visibleTo')) {
      if (fields.visibleTo !== null && (!Array.isArray(fields.visibleTo) || fields.visibleTo.length > 40 || !fields.visibleTo.every(isMemberId))) throw new Error('Joueurs invalides.');
      next.visibleTo = fields.visibleTo && [...new Set(fields.visibleTo)];
    }
    if (has('size')) next.size = integer('size', 20, 400, 'Taille');
    if (has('imageUrl')) {
      if (fields.imageUrl !== null && (typeof fields.imageUrl !== 'string' || !/^\/api\/assets\/[0-9a-f-]{36}\?roomId=[^\s"'<>]+$/.test(fields.imageUrl))) throw new Error('Image de pion invalide.');
      next.imageUrl = fields.imageUrl;
    }
    if (token.type === 'player') {
      if (['name', 'hp', 'maxHp', 'color', 'icon', 'initiativeMod'].some(has)) throw new Error('Ces champs se modifient depuis la fiche du héros.');
    } else {
      if (has('name')) {
        if (typeof fields.name !== 'string' || !fields.name.trim() || fields.name.length > 80) throw new Error('Nom de pion invalide (80 caractères maximum).');
        next.name = fields.name.trim();
      }
      if (has('icon')) {
        if (typeof fields.icon !== 'string' || !fields.icon.trim() || fields.icon.length > 16) throw new Error('Icône invalide.');
        next.icon = fields.icon.trim();
      }
      if (has('color')) {
        if (!/^#[0-9a-f]{6}$/i.test(fields.color)) throw new Error('Couleur invalide.');
        next.color = fields.color;
      }
      if (has('initiativeMod')) next.initiativeMod = integer('initiativeMod', -20, 20, 'Modificateur');
      if (has('maxHp')) next.maxHp = integer('maxHp', 0, 99999, 'PV maximum');
      if (has('hp')) next.hp = integer('hp', 0, 99999, 'PV');
      const maxHp = next.maxHp ?? token.maxHp;
      if ((next.hp ?? token.hp) > maxHp) next.hp = maxHp;
    }
    Object.assign(token, next);
    const entry = room.map.turnSystem?.turnOrder?.find((e) => e.id === tokenId);
    if (entry) Object.assign(entry, { name: token.name, icon: token.icon, color: token.color, modifier: token.initiativeMod || 0 });
    this._syncTurn(room);
    return token;
  }

  /**
   * Supprime un pion de la carte
   * @param {string} roomId 
   * @param {string} tokenId 
   */
  removeToken(roomId, tokenId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    const index = room.map.tokens.findIndex(t => t.id === tokenId);
    if (index !== -1) {
      const [removed] = room.map.tokens.splice(index, 1);
      dropOrphans(room.map);
      // Son butin reste au sol, dans un sac, là où il est tombé.
      const bag = bagOf(removed);
      if (bag) this.addProp(roomId, bag).loot = removed.spoils.loot;
      if (removed.type === 'monster') this._dropFromInitiative(room, tokenId);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
      return removed;
    }
    return null;
  }

  /**
   * Retourne le catalogue des altérations d'état disponibles
   */
  getConditionsList(roomId) {
    return [...Object.values(RPG_CONDITIONS), ...(roomId ? this.getRoom(roomId).customConditions || [] : [])];
  }

  /**
   * Applique ou actualise une altération d'état sur un pion (durée par défaut : 3 tours)
   * @param {string} roomId 
   * @param {string} tokenId 
   * @param {string} conditionId 
   * @param {number} duration 
   */
  setTokenCondition(roomId, tokenId, conditionId, duration = 3) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (!Array.isArray(room.map.tokens)) room.map.tokens = [];
    const token = room.map.tokens.find((t) => t.id === tokenId);
    if (!token) throw new Error(`Pion introuvable sur la carte (ID: ${tokenId})`);

    if (!Array.isArray(token.conditions)) token.conditions = [];
    const def = RPG_CONDITIONS[conditionId] || this._condition(room, conditionId) || { id: conditionId, name: conditionId, icon: '[?]', color: '#f59e0b', desc: '' };

    const condObj = {
      id: def.id,
      name: def.name,
      icon: def.icon,
      color: def.color,
      desc: def.desc || '',
      // null : sans limite de durée, retiré à la main.
      duration: duration === null || duration === 0 ? null : Math.max(1, Number(duration) || 3)
    };

    const existingIdx = token.conditions.findIndex((c) => c.id === conditionId);
    if (existingIdx !== -1) {
      token.conditions[existingIdx] = condObj;
    } else {
      token.conditions.push(condObj);
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return { token, condition: condObj };
  }

  /**
   * Supprime une altération d'état d'un pion
   * @param {string} roomId 
   * @param {string} tokenId 
   * @param {string} conditionId 
   */
  removeTokenCondition(roomId, tokenId, conditionId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.tokens)) throw new Error('Pions introuvables.');
    const token = room.map.tokens.find((t) => t.id === tokenId);
    if (!token) throw new Error(`Pion introuvable sur la carte (ID: ${tokenId})`);

    if (!Array.isArray(token.conditions)) token.conditions = [];
    const idx = token.conditions.findIndex((c) => c.id === conditionId);
    let removed = null;
    if (idx !== -1) {
      [removed] = token.conditions.splice(idx, 1);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
    }
    return { token, removed };
  }

  /**
   * Supprime toutes les altérations d'état d'un pion (Purification / Guérison complète)
   * @param {string} roomId 
   * @param {string} tokenId 
   */
  clearTokenConditions(roomId, tokenId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.tokens)) throw new Error('Pions introuvables.');
    const token = room.map.tokens.find((t) => t.id === tokenId);
    if (!token) throw new Error(`Pion introuvable sur la carte (ID: ${tokenId})`);

    const count = (token.conditions || []).length;
    token.conditions = [];
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return { token, clearedCount: count };
  }

  /**
   * Décrémente la durée des états d'un pion. Si la durée tombe à 0, l'état expire (guéri automatiquement après 3 tours).
   * @param {string} roomId 
   * @param {string} tokenId 
   */
  decrementTokenConditions(roomId, tokenId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.tokens)) return { token: null, expired: [] };
    const token = room.map.tokens.find((t) => t.id === tokenId);
    if (!token || !Array.isArray(token.conditions) || token.conditions.length === 0) {
      return { token, expired: [] };
    }

    const expired = [];
    const remaining = [];

    token.conditions.forEach((c) => {
      if (c.duration === null) { remaining.push(c); return; }
      const dur = (c.duration || 3) - 1;
      if (dur <= 0) {
        expired.push({ ...c, tokenName: token.name, tokenId: token.id });
      } else {
        remaining.push({ ...c, duration: dur });
      }
    });

    token.conditions = remaining;
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return { token, expired };
  }

  /**
   * Révèle ou recouvre une zone du brouillard de la scène active
   * @param {string} roomId
   * @param {Object} area { type: 'rect'|'circle'|'polygon', x, y, w, h, r, points }
   * @param {boolean} reveal false pour masquer à nouveau
   * @returns {boolean} true si le brouillard a changé
   */
  paintFog(roomId, area, reveal = true) {
    const room = this.getRoom(roomId);
    const changed = paint(room.map.fog.tiles, area, reveal);
    if (changed) {
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
    }
    return changed;
  }

  /**
   * Réinitialise le brouillard de guerre (tout redevient obscur)
   * @param {string} roomId
   */
  resetFog(roomId) {
    const room = this.getRoom(roomId);
    room.map.fog = { tiles: {} };
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Ajoute un segment de mur rectiligne sur la carte (Réservé au MJ)
   * @param {string} roomId 
   * @param {Object} wallData { x1, y1, x2, y2, blocksMovement, blocksLight }
   */
  addWall(roomId, wallData) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (!Array.isArray(room.map.walls)) room.map.walls = [];

    const newWall = buildWall(wallData);
    room.map.walls.push(newWall);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newWall;
  }

  /**
   * Bascule l'état ouvert/fermé d'une porte
   * @param {string} roomId 
   * @param {string} doorId 
   * @param {string} [role] 
   * @param {number} [playerSlot] 
   * @param {string} [playerName] 
   */
  toggleDoor(roomId, doorId, role, playerSlot, playerName) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.walls)) {
      throw new Error('Carte ou murs introuvables.');
    }

    const door = room.map.walls.find((w) => w.id === doorId && w.wallType === 'door');
    if (!door) {
      throw new Error('Porte introuvable.');
    }

    const isMJ = role === 'mj' || role === 'gm';

    if (!isMJ) {
      // 1. Vérification de la distance du pion joueur à la porte
      const tokens = room.map.tokens || [];
      const pToken = tokens.find((t) => t.type === 'player' && (
        (typeof playerSlot === 'number' && t.slot === playerSlot) ||
        (playerName && t.name && t.name.toLowerCase() === playerName.toLowerCase())
      ));

      if (!pToken) {
        throw new Error('Pion joueur introuvable pour manipuler cette porte.');
      }

      {
        const dx = door.x2 - door.x1;
        const dy = door.y2 - door.y1;
        const l2 = dx * dx + dy * dy;
        let dist = 9999;
        if (l2 === 0) {
          dist = Math.hypot(pToken.x - door.x1, pToken.y - door.y1);
        } else {
          let t = ((pToken.x - door.x1) * dx + (pToken.y - door.y1) * dy) / l2;
          t = Math.max(0, Math.min(1, t));
          dist = Math.hypot(pToken.x - (door.x1 + t * dx), pToken.y - (door.y1 + t * dy));
        }

        // Portée maximale de manipulation : 120 pixels (~2.4 mètres)
        if (dist > 120) {
          throw new Error('Vous êtes trop éloigné pour manipuler cette porte. Rapprochez-vous.');
        }
      }

      // 2. Vérification du verrouillage à clé
      if (door.isLocked) {
        return {
          success: false,
          locked: true,
          door,
          message: 'Cette porte est verrouillée à clé !'
        };
      }
    }

    // Bascule de l'état ouvert/fermé
    door.isOpen = !door.isOpen;
    door.blocksMovement = !door.isOpen;
    door.blocksLight = !door.isOpen;

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      success: true,
      door,
      action: door.isOpen ? 'opened' : 'closed'
    };
  }

  /**
   * Verrouille ou déverrouille une porte à clé (Réservé au MJ)
   * @param {string} roomId 
   * @param {string} doorId 
   */
  toggleDoorLock(roomId, doorId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.walls)) {
      throw new Error('Carte ou murs introuvables.');
    }

    const door = room.map.walls.find((w) => w.id === doorId && w.wallType === 'door');
    if (!door) {
      throw new Error('Porte introuvable.');
    }

    door.isLocked = !door.isLocked;
    // Si la porte est verrouillée à clé, elle se referme immédiatement
    if (door.isLocked) {
      door.isOpen = false;
      door.blocksMovement = true;
      door.blocksLight = true;
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      success: true,
      door,
      isLocked: door.isLocked
    };
  }

  /**
   * Définit le mode d'éclairage ambiant de la carte ('day' ou 'night')
   * @param {string} roomId 
   * @param {'day'|'night'} mode 
   */
  setLightingMode(roomId, mode) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    room.map.lightingMode = mode === 'night' ? 'night' : 'day';
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return room.map.lightingMode;
  }

  /**
   * Ajoute une source de lumière fixe sur la carte (brasero, chandelier, etc.)
   * @param {string} roomId 
   * @param {Object} lightData 
   */
  addLight(roomId, lightData) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (!Array.isArray(room.map.lights)) room.map.lights = [];

    const newLight = buildLight(lightData);
    room.map.lights.push(newLight);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newLight;
  }

  /**
   * Supprime une source de lumière fixe
   * @param {string} roomId 
   * @param {string} lightId 
   */
  removeLight(roomId, lightId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.lights)) return null;

    const idx = room.map.lights.findIndex((l) => l.id === lightId);
    if (idx !== -1) {
      const [removed] = room.map.lights.splice(idx, 1);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
      return removed;
    }
    return null;
  }

  /**
   * Efface toutes les sources de lumière fixes
   * @param {string} roomId 
   */
  clearLights(roomId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    room.map.lights = [];
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Allume ou éteint la torche portée par un pion
   * @param {string} roomId 
   * @param {string} tokenId 
   */
  toggleTokenTorch(roomId, tokenId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.tokens)) {
      throw new Error('Pions introuvables.');
    }

    const token = room.map.tokens.find((t) => t.id === tokenId);
    if (!token) {
      throw new Error('Pion introuvable.');
    }

    token.hasTorch = !token.hasTorch;
    token.torchRadius = token.hasTorch ? 400 : 0; // 12 mètres

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      token,
      hasTorch: token.hasTorch
    };
  }

  /**
   * Supprime un mur de la carte
   * @param {string} roomId 
   * @param {string} wallId 
   */
  removeWall(roomId, wallId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (!Array.isArray(room.map.walls)) room.map.walls = [];

    const index = room.map.walls.findIndex((w) => w.id === wallId);
    if (index !== -1) {
      const [removed] = room.map.walls.splice(index, 1);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
      return removed;
    }
    return null;
  }

  /**
   * Efface tous les murs de la carte
   * @param {string} roomId 
   */
  clearWalls(roomId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    room.map.walls = [];
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Ajoute une surface ralentissante ou zone de danger permanent (Réservé au MJ)
   * @param {string} roomId 
   * @param {Object} zoneData 
   */
  addZone(roomId, zoneData) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (!Array.isArray(room.map.zones)) room.map.zones = [];

    const id = `zone_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const subType = zoneData.subType || 'swamp';
    const type = subType === 'trigger' ? 'trigger' : (['fire', 'poison', 'acid'].includes(subType)) ? 'hazard' : 'difficult';

    // Propriétés par défaut selon le type
    const defaultLabels = {
      swamp: 'Marais Boueux',
      water: 'Eau Profonde',
      rubble: 'Gravats & Pierres',
      web: 'Toiles d\'Araignée',
      fire: 'Nappe de Flammes',
      poison: 'Nappe de Poison',
      acid: 'Flaque d\'Acide',
      trigger: 'Déclencheur'
    };

    const defaultColors = {
      swamp: '#4d7c0f',
      water: '#0284c7',
      rubble: '#78716c',
      web: '#e2e8f0',
      fire: '#ea580c',
      poison: '#16a34a',
      acid: '#84cc16',
      trigger: '#e3b021'
    };

    const defaultEffects = {
      swamp: { slowPct: 50 },
      water: { slowPct: 50 },
      rubble: { slowPct: 50 },
      web: { slowPct: 50 },
      fire: { damage: 4, condition: 'burning', dc: 12 },
      poison: { damage: 3, condition: 'poisoned', dc: 13 },
      acid: { damage: 5, dc: 12 },
      trigger: {}
    };

    const newZone = {
      id,
      name: zoneData.label || zoneData.name || defaultLabels[subType] || 'Zone Spéciale',
      label: zoneData.label || zoneData.name || defaultLabels[subType] || 'Zone Spéciale',
      type,
      subType,
      shape: zoneData.shape === 'circle' ? 'circle' : 'rect',
      x: Math.round(Number(zoneData.x || 0)),
      y: Math.round(Number(zoneData.y || 0)),
      w: Math.round(Number(zoneData.w || 100)),
      h: Math.round(Number(zoneData.h || 100)),
      r: Math.round(Number(zoneData.r || 50)),
      color: zoneData.color || defaultColors[subType] || '#f59e0b',
      effect: zoneData.effect || defaultEffects[subType] || { slowPct: 50 },
      ...(type === 'trigger' && { trigger: { enabled: true, once: true, who: 'heroes', actions: [] } })
    };

    room.map.zones.push(newZone);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newZone;
  }

  /**
   * Supprime une zone d'effet ou terrain difficile
   * @param {string} roomId 
   * @param {string} zoneId 
   */
  removeZone(roomId, zoneId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.zones)) return null;

    const idx = room.map.zones.findIndex((z) => z.id === zoneId);
    if (idx !== -1) {
      const [removed] = room.map.zones.splice(idx, 1);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
      return removed;
    }
    return null;
  }

  /**
   * Efface toutes les zones d'effet et terrains de la carte
   * @param {string} roomId 
   */
  clearZones(roomId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    room.map.zones = [];
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Ajoute un piège ou passage secret dissimulé sur la carte (Réservé au MJ)
   * @param {string} roomId 
   * @param {Object} trapData 
   */
  addTrap(roomId, trapData) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (!Array.isArray(room.map.traps)) room.map.traps = [];

    const id = `trap_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const subType = trapData.subType || 'pit';

    const defaultConfigs = {
      pit: { name: 'Fosse Dissimulée', dc: 12, damage: 5, condition: 'prone' },
      snare: { name: 'Piège à Mâchoires', dc: 13, damage: 6, condition: 'restrained' },
      poison_dart: { name: 'Fléchettes Empoisonnées', dc: 14, damage: 4, condition: 'poisoned' },
      secret_passage: { name: 'Passage Secret', dc: 13, damage: 0, condition: null }
    };

    const cfg = defaultConfigs[subType] || defaultConfigs.pit;

    const newTrap = {
      id,
      name: trapData.label || trapData.name || cfg.name,
      label: trapData.label || trapData.name || cfg.name,
      subType,
      type: subType === 'secret_passage' ? 'secret_passage' : 'trap',
      x: Math.round(Number(trapData.x || 0)),
      y: Math.round(Number(trapData.y || 0)),
      r: Math.round(Number(trapData.r || 25)), // rayon de détection/déclenchement (1 case)
      dc: Number(trapData.dc) || cfg.dc,      // Seuil de Perception Passive (DD)
      damage: typeof trapData.damage === 'number' ? trapData.damage : cfg.damage,
      condition: trapData.condition !== undefined ? trapData.condition : cfg.condition,
      revealed: Boolean(trapData.revealed),
      triggered: Boolean(trapData.triggered),
      disarmed: Boolean(trapData.disarmed)
    };

    room.map.traps.push(newTrap);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newTrap;
  }

  /**
   * Supprime un piège ou passage secret
   * @param {string} roomId 
   * @param {string} trapId 
   */
  removeTrap(roomId, trapId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.traps)) return null;

    const idx = room.map.traps.findIndex((t) => t.id === trapId);
    if (idx !== -1) {
      const [removed] = room.map.traps.splice(idx, 1);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
      return removed;
    }
    return null;
  }

  /**
   * Efface tous les pièges de la carte
   * @param {string} roomId 
   */
  clearTraps(roomId) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    room.map.traps = [];
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Déclenche un piège lorsqu'un pion marche sur sa case (Arrêt forcé et dégâts/conditions)
   * @param {string} roomId 
   * @param {string} trapId 
   * @param {string} tokenId 
   */
  triggerTrap(roomId, trapId, tokenId, { effects = true } = {}) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.traps)) throw new Error('Pièges introuvables.');

    const trap = room.map.traps.find((t) => t.id === trapId);
    if (!trap) throw new Error('Piège introuvable.');

    trap.triggered = true;
    trap.revealed = true;

    let affectedToken = null;
    let appliedCondition = null;
    const damage = effects ? resolveDamage(trap.damage) : 0;

    if (tokenId && Array.isArray(room.map.tokens)) {
      affectedToken = room.map.tokens.find((tok) => tok.id === tokenId);
      if (affectedToken) {
        // Application des dégâts
        if (damage > 0) this.hurtToken(roomId, affectedToken, damage, 10);

        // Application de l'altération d'état
        if (effects && trap.condition) {
          const res = this.setTokenCondition(roomId, affectedToken.id, trap.condition, 3);
          appliedCondition = res.condition;
        }
      }
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      trap,
      token: affectedToken,
      damage,
      condition: appliedCondition
    };
  }

  /**
   * Révèle un piège grâce au score de Perception Passive suffisant d'un aventurier
   * @param {string} roomId 
   * @param {string} trapId 
   * @param {string} characterName 
   * @param {number} score 
   * @param {number} dc 
   */
  revealTrap(roomId, trapId, characterName, score, dc) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.traps)) throw new Error('Pièges introuvables.');

    const trap = room.map.traps.find((t) => t.id === trapId);
    if (!trap) throw new Error('Piège introuvable.');

    trap.revealed = true;
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      trap,
      characterName: characterName || 'Un aventurier vigilant',
      score: score || trap.dc,
      dc: dc || trap.dc
    };
  }

  /**
   * Désamorce ou réarme un piège
   * @param {string} roomId 
   * @param {string} trapId 
   * @param {boolean} isDisarmed 
   */
  disarmTrap(roomId, trapId, isDisarmed = true) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.traps)) throw new Error('Pièges introuvables.');

    const trap = room.map.traps.find((t) => t.id === trapId);
    if (!trap) throw new Error('Piège introuvable.');

    trap.disarmed = Boolean(isDisarmed);
    trap.revealed = true;
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return { trap };
  }

  /**
   * Déclenche les dégâts et altérations d'une zone de danger permanent lorsqu'un pion s'y arrête
   * @param {string} roomId 
   * @param {string} zoneId 
   * @param {string} tokenId 
   */
  applyHazardZone(roomId, zoneId, tokenId) {
    const room = this.getRoom(roomId);
    if (!room.map || !Array.isArray(room.map.zones)) throw new Error('Zones introuvables.');

    const zone = room.map.zones.find((z) => z.id === zoneId);
    if (!zone) throw new Error('Zone introuvable.');

    const token = (room.map.tokens || []).find((t) => t.id === tokenId);
    if (!token) throw new Error('Pion introuvable.');

    const dmg = resolveDamage(zone.effect?.damage);
    const condId = zone.effect?.condition || null;

    if (dmg > 0) this.hurtToken(roomId, token, dmg, 10);

    let appliedCondition = null;
    if (condId) {
      const res = this.setTokenCondition(roomId, token.id, condId, 3);
      appliedCondition = res.condition;
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      zone,
      token,
      damage: dmg,
      condition: appliedCondition
    };
  }

  /**
   * Récupère la liste des scènes et l'identifiant de la scène active
   * @param {string} roomId 
   */
  getScenes(roomId) {
    const room = this.getRoom(roomId);
    return {
      activeSceneId: room.activeSceneId,
      scenes: (room.scenes || []).map(sceneSummary)
    };
  }

  /**
   * Crée une nouvelle scène pour la campagne / donjon multi-niveaux (MJ)
   * @param {string} roomId 
   * @param {Object} sceneData 
   */
  createScene(roomId, { name, backgroundUrl = null, lightingMode = 'day', fogEnabled = true } = {}) {
    const room = this.getRoom(roomId);
    const sceneId = `scene_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const newScene = {
      id: sceneId,
      ...this.createDefaultMap(name || `Scène #${(room.scenes || []).length + 1}`, backgroundUrl),
      lightingMode: lightingMode || 'day',
      fogEnabled: fogEnabled !== false
    };

    if (!Array.isArray(room.scenes)) room.scenes = [];
    room.scenes.push(newScene);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newScene;
  }

  /**
   * Bascule la salle vers une autre scène avec transport optionnel et précis des joueurs
   * @param {string} roomId 
   * @param {string} targetSceneId 
   * @param {boolean} transportPlayers 
   * @param {number|null} targetX 
   * @param {number|null} targetY 
   */
  switchScene(roomId, targetSceneId, transportPlayers = true, targetX = null, targetY = null) {
    const room = this.getRoom(roomId);
    const targetScene = (room.scenes || []).find((s) => s.id === targetSceneId);
    if (!targetScene) {
      throw new Error(`Scène introuvable : ${targetSceneId}`);
    }

    const currentScene = (room.scenes || []).find((s) => s.id === room.activeSceneId);
    const transportedTokens = [];

    // Déplacement automatique de tout le groupe d'aventuriers
    if (transportPlayers && currentScene && currentScene.id !== targetScene.id) {
      const playerTokens = (currentScene.tokens || []).filter((t) => t.type === 'player');

      // Retirer les tokens joueurs de l'ancienne scène
      currentScene.tokens = (currentScene.tokens || []).filter((t) => t.type !== 'player');
      dropOrphans(currentScene);

      // Si des coordonnées d'arrivée sont spécifiées, les disposer avec précision
      const baseX = typeof targetX === 'number' ? Math.round(targetX) : targetScene.start?.x ?? 400;
      const baseY = typeof targetY === 'number' ? Math.round(targetY) : targetScene.start?.y ?? 400;

      playerTokens.forEach((pToken, idx) => {
        // Décalage harmonieux pour ne pas empiler les pions les uns sur les autres
        const offsetX = (idx % 2) * 50;
        const offsetY = Math.floor(idx / 2) * 50;
        Object.assign(pToken, landing(targetScene, baseX + offsetX, baseY + offsetY, pToken.size));
        transportedTokens.push(pToken);
      });

      // Les ajouter à la nouvelle scène
      if (!Array.isArray(targetScene.tokens)) targetScene.tokens = [];
      targetScene.tokens = targetScene.tokens.filter((t) => !playerTokens.some((pt) => pt.id === t.id));
      targetScene.tokens.push(...playerTokens);
    }

    const arriving = room.activeSceneId !== targetScene.id;
    room.activeSceneId = targetScene.id;
    room.map = targetScene;
    if (arriving) this.enterScene(room);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      activeSceneId: targetScene.id,
      scene: targetScene,
      transportedTokens
    };
  }

  /** Lumière et musique prévues pour la scène en cours. `asked` : le MJ les demande, même si l'automatisme est coupé. */
  enterScene(room, asked = false) {
    if (!asked && !settingsOf(room).sceneAmbience) return;
    const { music, light } = readMood('ambience', room.map.ambience);
    if (light !== 'keep') room.map.lightingMode = light;
    this.onSceneEntered?.(room, music);
  }
  /** Une liste de lecture supprimée ne reste prévue dans aucune scène. */
  forgetPlaylist(room, id) {
    for (const scene of room.scenes || []) if (scene.ambience?.music === id) scene.ambience.music = 'keep';
  }

  /**
   * Met à jour les propriétés d'une scène (nom, fond, éclairage, brouillard)
   * @param {string} roomId 
   * @param {string} sceneId 
   * @param {Object} updates 
   */
  updateScene(roomId, sceneId, updates = {}) {
    const room = this.getRoom(roomId);
    const scene = (room.scenes || []).find((s) => s.id === sceneId);
    if (!scene) throw new Error(`Scène introuvable : ${sceneId}`);

    if (updates.name && typeof updates.name === 'string') scene.name = updates.name.trim();
    if (updates.backgroundUrl !== undefined) this._setBackground(scene, updates.backgroundUrl);
    if (updates.lightingMode) scene.lightingMode = updates.lightingMode;
    if (typeof updates.fogEnabled === 'boolean') scene.fogEnabled = updates.fogEnabled;

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return scene;
  }

  /**
   * Supprime une scène
   * @param {string} roomId 
   * @param {string} sceneId 
   */
  deleteScene(roomId, sceneId) {
    const room = this.getRoom(roomId);
    if (!Array.isArray(room.scenes) || room.scenes.length <= 1) {
      throw new Error('Impossible de supprimer la seule scène existante.');
    }

    const idx = room.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) throw new Error(`Scène introuvable : ${sceneId}`);

    const [deleted] = room.scenes.splice(idx, 1);

    let newActiveScene = null;
    if (room.activeSceneId === sceneId) {
      newActiveScene = room.scenes[0];
      room.activeSceneId = newActiveScene.id;
      room.map = newActiveScene;
      this.enterScene(room);
    }

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);

    return {
      deletedSceneId: sceneId,
      newActiveScene
    };
  }

  /**
   * Ajoute un téléporteur / point de passage vers une autre scène (MJ)
   * @param {string} roomId 
   * @param {Object} teleporterData 
   */
  addTeleporter(roomId, teleporterData) {
    const room = this.getRoom(roomId);
    const scene = room.map;
    if (!Array.isArray(scene.teleporters)) scene.teleporters = [];

    const id = `teleport_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const type = teleporterData.type || 'stairs_down'; // 'stairs_down' | 'stairs_up' | 'portal' | 'ladder'
    const defaultLabels = {
      stairs_down: 'Escalier Descendant',
      stairs_up: 'Escalier Montant',
      portal: 'Portail Arcanique',
      ladder: 'Échelle / Trappe'
    };

    const newTeleporter = {
      id,
      name: teleporterData.name || defaultLabels[type] || 'Point de Transition',
      type,
      x: Math.round(Number(teleporterData.x || 0)),
      y: Math.round(Number(teleporterData.y || 0)),
      r: Math.round(Number(teleporterData.r || 35)),
      targetSceneId: teleporterData.targetSceneId || null,
      targetX: typeof teleporterData.targetX === 'number' ? Math.round(teleporterData.targetX) : 400,
      targetY: typeof teleporterData.targetY === 'number' ? Math.round(teleporterData.targetY) : 400,
      active: teleporterData.active !== false
    };

    scene.teleporters.push(newTeleporter);
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return newTeleporter;
  }

  /**
   * Supprime un téléporteur de la scène active
   * @param {string} roomId 
   * @param {string} teleporterId 
   */
  removeTeleporter(roomId, teleporterId) {
    const room = this.getRoom(roomId);
    const scene = room.map;
    if (!Array.isArray(scene.teleporters)) return null;

    const idx = scene.teleporters.findIndex((tp) => tp.id === teleporterId);
    if (idx !== -1) {
      const [removed] = scene.teleporters.splice(idx, 1);
      room.updatedAt = new Date().toISOString();
      this.triggerAutoSave(roomId);
      return removed;
    }
    return null;
  }

  /**
   * Déclenche un téléporteur lorsqu'un pion marche dessus :
   * Téléporte automatiquement tout le groupe d'aventuriers vers la scène liée à l'emplacement précis
   * @param {string} roomId 
   * @param {string} teleporterId 
   * @param {string} tokenId 
   */
  triggerTeleporter(roomId, teleporterId, tokenId) {
    const room = this.getRoom(roomId);
    const scene = room.map;
    if (!Array.isArray(scene.teleporters)) throw new Error('Téléporteurs introuvables.');

    const teleporter = scene.teleporters.find((tp) => tp.id === teleporterId);
    if (!teleporter) throw new Error('Téléporteur introuvable.');

    if (!teleporter.active) {
      return { triggered: false, reason: 'inactive' };
    }

    if (!teleporter.targetSceneId) {
      return { triggered: false, reason: 'no_destination' };
    }

    // Basculer toute la salle vers la scène cible avec repositionnement précis
    const switchRes = this.switchScene(roomId, teleporter.targetSceneId, true, teleporter.targetX, teleporter.targetY);

    return {
      triggered: true,
      teleporter,
      ...switchRes
    };
  }

  /**
   * Met à jour les réglages de la carte (grille, aimantation, activation du brouillard)
   * @param {string} roomId 
   * @param {Object} settings 
   */
  updateMapSettings(roomId, settings = {}) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    if (typeof settings.fogEnabled === 'boolean') room.map.fogEnabled = settings.fogEnabled;
    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return room.map;
  }

  /**
   * Fait spawn ou repositionne le jeton d'un joueur par le MJ
   * @param {string} roomId 
   * @param {number|string} slot 
   * @param {number} x 
   * @param {number} y 
   */
  spawnPlayerToken(roomId, slot, x = 200, y = 200) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    const slotNum = Number(slot);
    const char = (room.characters || []).find((c) => c && c.slot === slotNum);
    if (!char) {
      throw new Error(`Aucun personnage trouvé au slot #${slotNum}`);
    }

    const tokenId = `token_player_${char.slot}`;
    let token = room.map.tokens.find((t) => t.id === tokenId || (t.type === 'player' && t.slot === char.slot));

    if (token) {
      if (!Array.isArray(token.conditions)) token.conditions = [];
    } else {
      token = {
        id: tokenId,
        type: 'player',
        slot: char.slot,
        name: char.name,
        color: char.color || '#ef4444',
        icon: char.classIcon || char.raceIcon || '[P]',
        size: 40,
        hp: char.hp,
        maxHp: char.maxHp,
        conditions: []
      };
      room.map.tokens.push(token);
    }
    this.syncPlayerTokens(roomId);
    Object.assign(token, landing(room.map, Number(x), Number(y), token.size));

    room.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return token;
  }

  /**
   * Invoque tous les héros connectés/forgés sur la carte
   * @param {string} roomId 
   * @param {number} startX 
   * @param {number} startY 
   */
  spawnAllPlayerTokens(roomId, startX = 200, startY = 200) {
    const room = this.getRoom(roomId);
    if (!room.map) room.map = this.createDefaultMap();
    const createdChars = (room.characters || []).filter((c) => c && c.created);
    const spawned = [];

    createdChars.forEach((char, idx) => {
      const x = Number(startX) + idx * 60;
      const y = Number(startY);
      const token = this.spawnPlayerToken(roomId, char.slot, x, y);
      spawned.push(token);
    });

    return spawned;
  }

  // ------------------------------------------------------------
  // GESTION DU CARNET D'ENQUÊTE & TABLEAUX DE LIENS PARTAGÉS
  // ------------------------------------------------------------

  /**
   * Récupère ou initialise l'état du carnet d'enquête d'une salle
   * @param {string} roomId 
   */
  getInvestigation(roomId) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    if (!room.investigation) {
      room.investigation = {
        clues: [],
        links: []
      };
    }
    if (!Array.isArray(room.investigation.clues)) room.investigation.clues = [];
    if (!Array.isArray(room.investigation.links)) room.investigation.links = [];
    return room.investigation;
  }

  /**
   * Ajoute un indice, note, portrait ou document sur le tableau d'enquête
   */
  addClue(roomId, clueData = {}) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return null;

    const clue = {
      id: `clue_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      type: clueData.type || 'clue', // 'clue', 'npc', 'document', 'sealed'
      title: (clueData.title || 'Indice sans titre').trim(),
      content: (clueData.content || '').trim(),
      author: clueData.author || 'Aventurier',
      authorRole: clueData.authorRole || 'joueur',
      color: clueData.color || '#fef3c7',
      x: typeof clueData.x === 'number' ? clueData.x : 100 + Math.floor(Math.random() * 450),
      y: typeof clueData.y === 'number' ? clueData.y : 100 + Math.floor(Math.random() * 320),
      image: clueData.image || null,
      status: clueData.status || 'neutral', // 'neutral', 'suspect', 'ally', 'dead', 'missing', 'evidence'
      isSealed: Boolean(clueData.isSealed),
      sealedBy: clueData.sealedBy || null,
      unsealedBy: null,
      unsealedAt: null,
      deductions: [], // [{ id, text, author, authorRole, createdAt }]
      createdAt: new Date().toISOString()
    };

    inv.clues.push(clue);
    this.triggerAutoSave(roomId);
    return clue;
  }

  /**
   * Met à jour les propriétés d'un indice
   */
  updateClue(roomId, clueId, updates = {}) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return null;

    const clue = inv.clues.find((c) => c.id === clueId);
    if (!clue) return null;

    const allowed = ['title', 'content', 'status', 'color', 'image'];
    allowed.forEach((field) => {
      if (updates[field] !== undefined) clue[field] = updates[field];
    });

    clue.updatedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return clue;
  }

  /**
   * Déplace les coordonnées d'un indice sur le panneau
   */
  moveClue(roomId, clueId, x, y) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return null;

    const clue = inv.clues.find((c) => c.id === clueId);
    if (!clue) return null;

    clue.x = Math.round(x);
    clue.y = Math.round(y);
    this.triggerAutoSave(roomId);
    return clue;
  }

  /**
   * Supprime un indice ainsi que tous les liens qui y sont rattachés
   */
  deleteClue(roomId, clueId) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return false;

    inv.clues = inv.clues.filter((c) => c.id !== clueId);
    inv.links = inv.links.filter((l) => l.fromId !== clueId && l.toId !== clueId);
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Ouvre une lettre scellée et brise le cachet de cire
   */
  unsealClue(roomId, clueId, unsealedBy = 'Aventurier') {
    const inv = this.getInvestigation(roomId);
    if (!inv) return null;

    const clue = inv.clues.find((c) => c.id === clueId);
    if (!clue) return null;

    clue.isSealed = false;
    clue.unsealedBy = unsealedBy;
    clue.unsealedAt = new Date().toISOString();
    this.triggerAutoSave(roomId);
    return clue;
  }

  /**
   * Ajoute une hypothèse / déduction collective sur un indice
   */
  addClueDeduction(roomId, clueId, deductionData = {}) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return null;

    const clue = inv.clues.find((c) => c.id === clueId);
    if (!clue) return null;

    if (!Array.isArray(clue.deductions)) clue.deductions = [];

    const deduction = {
      id: `ded_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      text: (deductionData.text || '').trim(),
      author: deductionData.author || 'Inconnu',
      authorRole: deductionData.authorRole || 'joueur',
      createdAt: new Date().toISOString()
    };

    clue.deductions.push(deduction);
    this.triggerAutoSave(roomId);
    return { clue, deduction };
  }

  /**
   * Crée une ficelle / lien reliant deux indices
   */
  addInvestigationLink(roomId, linkData = {}) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return null;

    const { fromId, toId, label, color } = linkData;
    if (!fromId || !toId || fromId === toId) return null;

    // Vérifier si les deux indices existent
    const c1 = inv.clues.some((c) => c.id === fromId);
    const c2 = inv.clues.some((c) => c.id === toId);
    if (!c1 || !c2) return null;

    // Éviter les doublons
    const exists = inv.links.some(
      (l) => (l.fromId === fromId && l.toId === toId) ||
             (l.fromId === toId && l.toId === fromId)
    );
    if (exists) return null;

    const link = {
      id: `link_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      fromId,
      toId,
      label: (label || '').trim(),
      color: color || '#ef4444', // Rouge fil de détective
      createdAt: new Date().toISOString()
    };

    inv.links.push(link);
    this.triggerAutoSave(roomId);
    return link;
  }

  /**
   * Supprime / coupe un lien de ficelle
   */
  deleteInvestigationLink(roomId, linkId) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return false;

    inv.links = inv.links.filter((l) => l.id !== linkId);
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Nettoie l'intégralité du tableau d'enquête (MJ)
   */
  clearInvestigation(roomId) {
    const inv = this.getInvestigation(roomId);
    if (!inv) return false;

    inv.clues = [];
    inv.links = [];
    this.triggerAutoSave(roomId);
    return true;
  }

  /**
   * Ajoute un trace de craie permanent a la scene active
   */
  addDrawing(roomId, strokeData, ownerId = null) {
    const room = this.getRoom(roomId);
    if (!room) return null;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene) return null;

    if (!Array.isArray(scene.drawings)) {
      scene.drawings = [];
    }

    const drawing = {
      id: strokeData.id || `draw_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      author: strokeData.author || 'Anonyme',
      ownerId,
      color: strokeData.color || '#f8fafc',
      width: Number(strokeData.width) || 6,
      points: Array.isArray(strokeData.points) ? strokeData.points.slice(0, 500) : [],
      createdAt: strokeData.createdAt || Date.now()
    };

    if (scene.drawings.some((d) => d.id === drawing.id)) return null;
    scene.drawings.push(drawing);
    // Limite de 800 traces permanents par scene pour preserver la memoire
    if (scene.drawings.length > 800) {
      scene.drawings = scene.drawings.slice(-800);
    }

    this.triggerAutoSave(roomId);
    return drawing;
  }

  /**
   * Supprime un trace de craie permanent specifique
   * (ownerId fourni : uniquement si le trace appartient a cette identite)
   */
  deleteDrawing(roomId, drawingId, ownerId = null) {
    const room = this.getRoom(roomId);
    if (!room) return false;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene || !Array.isArray(scene.drawings)) return false;

    const initialLen = scene.drawings.length;
    scene.drawings = scene.drawings.filter((d) => d.id !== drawingId || (ownerId && d.ownerId !== ownerId));

    if (scene.drawings.length !== initialLen) {
      this.triggerAutoSave(roomId);
      return true;
    }
    return false;
  }

  /**
   * Efface les traces de craie permanents (d'une identite ou tous)
   */
  clearDrawings(roomId, { ownerId, all = false }) {
    const room = this.getRoom(roomId);
    if (!room) return false;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene || !Array.isArray(scene.drawings)) return false;

    if (all) {
      scene.drawings = [];
    } else if (ownerId) {
      scene.drawings = scene.drawings.filter((d) => d.ownerId !== ownerId);
    } else {
      return false;
    }

    this.triggerAutoSave(roomId);
    return true;
  }

  // ============================================================
  // OBJETS & ELEMENTS INTERACTIFS BAC A SABLE (FEATURE 3)
  // ============================================================

  /**
   * Recupere les objets interactifs de la scene active
   */
  getProps(roomId) {
    const room = this.getRoom(roomId);
    if (!room) return [];
    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    return Array.isArray(scene?.props) ? scene.props : [];
  }

  /**
   * Ajoute un objet interactif personnalisable a la scene active
   */
  addProp(roomId, propData = {}) {
    const room = this.getRoom(roomId);
    if (!room) return null;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene) return null;

    if (!Array.isArray(scene.props)) {
      scene.props = [];
    }

    const prop = {
      id: propData.id || `prop_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: (propData.name || 'Objet Interactif').trim(),
      icon: propData.icon || '[■]',
      imageUrl: propData.imageUrl || null,
      x: Math.round(Number(propData.x) || 200),
      y: Math.round(Number(propData.y) || 200),
      size: Math.max(20, Math.min(200, Number(propData.size) || 44)),
      description: (propData.description || '').trim(),
      secretNotes: (propData.secretNotes || '').trim(),
      revealedDoc: (propData.revealedDoc || '').trim(),
      isDocRevealed: Boolean(propData.isDocRevealed),
      linkedDoorId: propData.linkedDoorId || null,
      lock: readLock(propData.lock),
      ...(propData.device && { device: readDevice(propData.device) }),
      stateLabel: (propData.stateLabel || 'Intact').trim(),
      interactionRadius: Math.max(40, Number(propData.interactionRadius) || 120), // Rayon d'interaction ~2m
      createdAt: propData.createdAt || Date.now()
    };

    scene.props.push(prop);
    this.triggerAutoSave(roomId);
    return prop;
  }

  /**
   * Met a jour les parametres d'un objet interactif
   */
  updateProp(roomId, propId, updates = {}) {
    const room = this.getRoom(roomId);
    if (!room) return null;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene || !Array.isArray(scene.props)) return null;

    const prop = scene.props.find((p) => p.id === propId);
    if (!prop) return null;

    const allowed = [
      'name', 'icon', 'imageUrl', 'x', 'y', 'size',
      'description', 'secretNotes', 'revealedDoc',
      'isDocRevealed', 'linkedDoorId', 'stateLabel',
      'interactionRadius', 'lock', 'device'
    ];

    const device = updates.device === undefined ? undefined : readDevice(updates.device); // une erreur ne laisse rien à moitié changé
    allowed.forEach((field) => {
      if (updates[field] !== undefined) {
        if (field === 'device') {
          prop.device = device;
        } else if (field === 'x' || field === 'y') {
          prop[field] = Math.round(Number(updates[field]));
        } else if (field === 'size' || field === 'interactionRadius') {
          prop[field] = Number(updates[field]);
        } else if (field === 'lock') {
          prop.lock = readLock(updates.lock);
        } else if (field === 'isDocRevealed') {
          prop[field] = Boolean(updates[field]);
        } else {
          prop[field] = updates[field];
        }
      }
    });

    prop.updatedAt = Date.now();
    this.triggerAutoSave(roomId);
    return prop;
  }

  /**
   * Supprime un objet interactif
   */
  removeProp(roomId, propId) {
    const room = this.getRoom(roomId);
    if (!room) return false;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene || !Array.isArray(scene.props)) return false;

    const initialLen = scene.props.length;
    scene.props = scene.props.filter((p) => p.id !== propId);

    if (scene.props.length !== initialLen) {
      this.triggerAutoSave(roomId);
      return true;
    }
    return false;
  }

  /**
   * Exporte automatiquement la description ou le document revele d'un objet vers le carnet d'enquete
   */
  exportPropToInvestigation(roomId, propId, authorName = 'Aventurier') {
    const room = this.getRoom(roomId);
    if (!room) return null;

    const scene = room.map || room.scenes?.find((s) => s.id === room.activeSceneId);
    if (!scene || !Array.isArray(scene.props)) return null;

    const prop = scene.props.find((p) => p.id === propId);
    if (!prop) return null;

    const title = prop.name || 'Indice decouvert';
    const revealedDoc = prop.isDocRevealed && prop.revealedDoc;
    const content = revealedDoc
      ? `${prop.description ? prop.description + '\n\n---\n\n' : ''}${revealedDoc}`
      : (prop.description || 'Element examine sur le terrain.');

    const clueData = {
      title: `[Objet] ${title}`,
      content,
      type: revealedDoc ? 'document' : 'note',
      image: prop.imageUrl || null,
      author: authorName,
      status: 'evidence',
      color: '#fef3c7'
    };

    return this.addClue(roomId, clueData);
  }

  /** Sauvegarde différée de cette campagne, ou de toutes si aucune n'est précisée. */
  triggerAutoSave(roomId) {
    for (const id of roomId === undefined ? this.rooms.keys() : [String(roomId).trim()]) this.unsaved.add(id);
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      for (const id of this.unsaved) this.persist(id).catch(error => this.onPersistenceError(error, id));
    }, this.debounceDelay);
    this.debounceTimer.unref?.();
  }

  _durable({ map, _restoring, ...durable }) { return durable; }

  /** Une campagne en échec n'empêche pas d'écrire les autres. */
  async persist(roomId) {
    const ids = roomId === undefined ? [...this.rooms.keys()] : [roomId];
    const results = await Promise.allSettled(ids.map(id => {
      this.unsaved.delete(id);
      const room = this.rooms.get(id);
      if (!room?.isSaved) return null;
      return this.repository.save(id, this._durable(room));
    }));
    const failed = results.find(result => result.status === 'rejected');
    this.lastPersistenceError = failed?.reason || null;
    if (failed) throw failed.reason;
  }

  /**
   * Forcer la sauvegarde immédiate (utile à l'arrêt du serveur)
   */
  async flush() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    await this.persist();
    await this.repository.flush();
  }
}

Object.assign(RoomManager.prototype, turnMethods, tableOptionMethods, sceneMethods, journalMethods, sheetMethods, spellMethods, formMethods, bossMethods, monsterMethods, roomsMethods, progressMethods, shopMethods);

const instance = new RoomManager();
module.exports = instance;
module.exports.RoomManager = RoomManager;
module.exports.RPG_CONDITIONS = RPG_CONDITIONS;
