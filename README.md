# Michel Halbwachs, site statique


Site sans dépendance de build : `index.html`, `style.css`, `script.js`.



## Structure du dépôt

```
index.html                 # textes et cartes des documents, générés par content/produce_html_json.py
style.css
script.js                  # langue, onglets, tri / filtre / ouverture des cartes
content/
  all_text.md              # textes du site (sections "Header (EN|FR)", "Narrative (EN|FR)")
  meta-picture.json        # textes alternatifs (alt_fr / alt_en) et légendes des images
  produce_html_json.py     # écrit les documents (.xlsx) et les textes (.md) dans index.html
  2026-12--manage-document-to-share.xlsx
document_to_share/         # PDF (non versionnés)
```


## Mettre à jour le contenu

Après modification du tableau `.xlsx` ou de `content/all_text.md` :

```
pip install pandas openpyxl markdown
python content/produce_html_json.py                    # documents et textes
python content/produce_html_json.py --only texts       # textes seulement
python content/produce_html_json.py --only documents   # documents seulement
```

Dans `all_text.md`, le markdown standard est accepté : `*italique*`, `**gras**`,
`[lien](https://...)`, `### Titre`, et `![](image.jpg)` seul sur sa ligne (légende tirée de
`meta-picture.json`).

Les textes et les cartes des documents sont écrits directement dans `index.html` (entre les marqueurs
`<!-- BEGIN generated: ... -->` / `<!-- END generated: ... -->`), pour qu'ils soient lus
par les moteurs de recherche sans JavaScript. Ne pas modifier ces passages à la main.


## Publier sur GitHub Pages

1. Créer un dépôt GitHub et y pousser tous les fichiers (PDF compris).
2. Settings > Pages > Source : "Deploy from a branch", branche `main`, dossier `/ (root)`.
3. Le site est en ligne à `https://<utilisateur>.github.io/<depot>/`.


## Mémo
-  pour tester en local `python -m http.server 8000` puis http://localhost:8000
- Dossier des données : constante `DATA_DIR` en tête de `script.js`.
