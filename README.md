# SmartFlow

> Des feux qui pensent. Pour une ville qui respire.

Site vitrine du projet **SmartFlow** : un logiciel libre qui règle les feux de signalisation sur le trafic réel. Moins d'arrêts inutiles, moins de CO₂, plus de fluidité en ville.

Lauréat de la **Bourse Jeune 2025** (meilleur projet environnemental parmi plus de 200 candidatures).

**Site en ligne :** [smartflowprojet.com](https://smartflowprojet.com)

## Pages

| Fichier | Adresse | Contenu |
|---------|---------|---------|
| `index.html` | `/` | Accueil : un carrefour simulé en direct, à basculer entre cycle fixe et SmartFlow |
| `solution.html` | `/solution` | Les cinq étapes, le déploiement, nos objectifs et les résultats publiés ailleurs (avec sources) |
| `projet.html` | `/projet` | Mission, valeurs, distinction, équipe |
| `demo.html` | `/demo` | Le même carrefour et le même trafic, deux pilotages côte à côte |
| `contact.html` | `/contact` | Formulaire de contact (Formspree) |
| `mentions-legales.html`, `politique-confidentialite.html` | | Pages légales |
| `404.html` | | Page d'erreur |

## Organisation

```
assets/
  site.css   toute la mise en forme, commune aux pages
  site.js    menu mobile et formulaire de contact
  sim.js     moteur de simulation du carrefour et ses trois vues
  home.js    simulation de l'accueil
  demo.js    simulation de la page Démo
_headers     en-têtes HTTP (sécurité, cache)
```

- HTML, CSS et JavaScript sans framework ni dépendance, sans étape de build.
- Aucun style ni script en ligne dans les pages : la politique de sécurité (`Content-Security-Policy` dans `_headers`) les interdit.
- Zéro cookie, zéro mesure d'audience. Seules ressources externes : les polices (Google Fonts) et l'envoi du formulaire (Formspree).

## Modifier le site

Les liens internes n'ont pas d'extension (`solution`, pas `solution.html`), comme en production. Pour tester en local, il faut donc un petit serveur qui sait les résoudre :

```bash
npx serve
```

Après une modification d'un fichier de `assets/`, augmenter le numéro de version dans les pages (`?v=3` devient `?v=4`) pour que les visiteurs reçoivent la nouvelle version sans attendre l'expiration du cache.

## Hébergement

Le site est servi par Cloudflare (fichiers statiques). Chaque commit sur `main` est mis en ligne automatiquement.

## La simulation

Modèle pédagogique : un carrefour, une voie par sens, les mêmes arrivées de véhicules pour les deux pilotages. Les hypothèses (durées de cycle, règles d'adaptation, 0,5 g de CO₂ par seconde à l'arrêt) sont détaillées en bas de la page Démo et en tête de `assets/sim.js`.

## Équipe

- **Philippine Carpentier**, cofondatrice
- **Gabriel Ponthieu**, cofondateur

## Licence

[MIT](LICENSE)
