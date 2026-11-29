# Michel Halbwachs, site statique


Site sans dépendance de build : `index.html`, `style.css`, `script.js`.



## Structure du dépôt

```
index.html
style.css
script.js
portrait.jpg
document_to_share/
  metadata.json
  2014-Halbwachs--....pdf
```




## Publier sur GitHub Pages

1. Créer un dépôt GitHub et y pousser tous les fichiers (PDF compris).
2. Settings > Pages > Source : "Deploy from a branch", branche `main`, dossier `/ (root)`.
3. Le site est en ligne à `https://<utilisateur>.github.io/<depot>/`.


## Mémo
-  pour tester en local `python -m http.server 8000` puis http://localhost:8000
- Dossier des données : constante `DATA_DIR` en tête de `script.js`.
