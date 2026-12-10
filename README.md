# Michel Halbwachs, site hommage


Un site stable, sans dépendance, léger, conçu pour durer !



## Principe

Vanilla style : HTML, CSS and JS et c'est tout ;)

Il y a des formats "humains",  table et markdown, qui sont convertis en HTML et JSON à l'aide d'un script python. 

Les textes et les cartes des documents sont écrits directement dans `index.html` (entre les marqueurs
`<!-- BEGIN generated: ... -->` / `<!-- END generated: ... -->`), pour qu'ils soient lus
par les moteurs de recherche sans JavaScript. Ne pas modifier ces passages à la main.


Pour le markdown, le standard est accepté : `*italique*`, `**gras**`,
`[lien](https://...)`, `### Titre`, et `![](image.jpg)` seul sur sa ligne (légende tirée de
`meta-picture.json`).


## Structure du dépôt

```
index.html                 # textes et cartes des documents, générés par content/style.css
script.js                  # langue, onglets, tri / filtre / ouverture des cartes
content/
  all_text.md              # textes du site (sections "Header (EN|FR)", "Narrative (EN|FR)")
  meta-picture.json        # textes alternatifs (alt_fr / alt_en) et légendes des images
  produce_html_json.py     # script pour produire depuis la table xslx html et csss
  2026-12--manage-document-to-share.xlsx
```


## Mettre à jour le contenu

Après modification du tableau `.xlsx` ou de `content/all_text.md`, il faut lancer le script `produce_html_json.py`


* memo des options : 
```
python content/produce_html_json.py --only texts       # textes seulement
python content/produce_html_json.py --only documents   # documents seulement
```

## Mémo
- tout est dans le html, donc plus besoin de serveur python ;)
- pour tester en local `python -m http.server 8000` puis http://localhost:8000
