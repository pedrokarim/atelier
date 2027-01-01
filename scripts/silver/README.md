# Images de Silver Palace

Atelier lit le dossier `silver` dans le répertoire des invocations. Sous Windows,
le chemin habituel est `%APPDATA%\atelier\modules\games\pulls\silver`.
En mode portable, le même chemin commence par `data\modules`.

## Mettre à jour le catalogue

Depuis la racine du dépôt, lancez cette commande PowerShell avec Python et
FFmpeg installés. Remplacez les deux chemins source par ceux de votre export.

```powershell
python scripts/silver/build_catalog.py "D:\export\images" "D:\export\json" "$env:APPDATA\atelier\modules\games\pulls\silver"
```

Le script lit les fiches `personnages.json` et `objets.json`. Il associe les
images aux identifiants du jeu et signale les icônes manquantes. Redémarrez
Atelier après une mise à jour pour vider le cache de la vue.

## Ajouter une fiche à la main

Ajoutez un objet au tableau de `catalog.json`. Conservez un identifiant
numérique unique sous forme de chaîne. Les alias permettent de reconnaître
un tirage importé dans une autre langue.

```json
{"id":"1501","name":"Cendrillon","aliases":["Cinderella"],"kind":"character","rank":5}
```

Utilisez `character` pour un personnage et `motive` pour un mobile.
Déposez l’icône dans `icon/1501.webp` et l’illustration dans
`splash/1501.webp`. Atelier utilise l’icône si l’illustration manque.
La prochaine génération remplace le catalogue. Pour garder une fiche ajoutée
à la main, reportez-la aussi dans les sources.

Pour transférer les images, copiez le dossier `silver` entier. Les historiques
et les clés de connexion ne font pas partie du catalogue.
