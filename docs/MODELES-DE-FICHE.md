# Format des modèles de fiche

Campagne, Modèles de fiche, permet de composer un modèle sans lire cette page. Elle sert à écrire ou relire un fichier exporté.

## Exemple

```json
{
  "format": "bleu-donjon-fiche",
  "version": 1,
  "template": {
    "name": "Poignée de dés",
    "sections": [
      {
        "name": "Traits",
        "fields": [
          { "key": "muscle", "label": "Muscle", "type": "number", "default": 2, "min": 0, "max": 6, "roll": "[@muscle]d6" },
          { "key": "souffle", "label": "Souffle", "type": "counter", "default": 4, "bind": "hp" },
          { "key": "elan", "label": "Élan", "type": "calc", "formula": "@muscle*2", "bind": "initiative" }
        ]
      }
    ]
  }
}
```

L'import crée toujours un nouveau modèle. Une propriété inconnue est ignorée ; une valeur incorrecte refuse le fichier en nommant le champ.

## Champ

| Propriété | Rôle |
|---|---|
| `key` | Identifiant unique dans le modèle : minuscules sans accent, chiffres et `_`, 40 caractères au plus, lettre en premier. Quelques noms sont réservés, dont `notes`, `owner` et `history`. |
| `label` | Nom affiché, 60 caractères au plus. |
| `type` | Voir ci-dessous. |
| `gm` | `true` : seul le MJ modifie le champ. |
| `access` | `free` : le joueur change le champ librement. `ask` : il demande l'accord du MJ. Sans `access`, les textes et portraits sont libres, un compteur baisse librement, et le reste se demande. Sans effet si `gm` vaut `true`. |
| `secret` | `true` : jamais envoyé aux joueurs. |
| `bind` | Relie le champ au reste du jeu. |
| `roll` | Jet associé, pour `number`, `counter`, `check` et `choice`. |

## Types

| `type` | Valeur | Propriétés |
|---|---|---|
| `text` | Texte | `multiline` |
| `number` | Nombre entier | `default`, `min`, `max` |
| `counter` | Valeur et maximum | `default`, `defaultMax` |
| `check` | Case | |
| `choice` | Un choix parmi plusieurs | `options`, de 1 à 60 textes |
| `list` | Lignes avec nom et note | `rolls` : chaque ligne a aussi son jet. `armor` : chaque ligne a un type, une valeur et une case « Porté » |
| `calc` | Nombre calculé | `formula` |
| `roll` | Bouton de jet | `formula` |
| `portrait` | Image, une par modèle | |

## Liens

| `bind` | Type | Effet |
|---|---|---|
| `hp` | `counter` | Points de vie du héros et de son pion |
| `energy` | `counter` | Énergie |
| `initiative` | `number`, `calc` | Modificateur d'initiative |
| `perception` | `number`, `calc` | Perception passive, pour les pièges |
| `force`, `dexterite`, `intelligence`, `charisme` | `number` | Attributs des héros Bleu Donjon |

Sans lien `initiative`, le modificateur vient de la Dextérité.

## Calculs et jets

- `@muscle` vaut la valeur du champ ; `@souffle.max`, le maximum d'un compteur. Une case cochée vaut 1, sinon 0. Un choix ne compte que s'il est un nombre entier.
- `calc` accepte nombres entiers, champs, `+ - * /` et parenthèses. La division arrondit à l'inférieur.
- Un jet suit la syntaxe des dés du chat (`1d20+3`, `2d20kh1`). Un calcul s'y met entre crochets : `1d20+[(@force-10)/2]`, `[@muscle]d6`.
- Un champ visible ne peut pas utiliser un champ caché : son résultat le trahirait.

## Champs reconnus de la fiche 5E

Un modèle copié du « 5E minimal » garde ces automatismes tant qu'il garde ces identifiants, sans les cacher ni les réserver au MJ :

- `protections` (liste `armor`), `ca` et `mod_dex` : la classe d'armure suit ce qui est porté.
- `lanceur`, `niveau` et `empl_1` à `empl_9` : les emplacements suivent le type de lanceur et le niveau.

## Limites

20 rubriques et 150 champs par modèle, 80 lignes par liste, 10 000 caractères par texte long.
