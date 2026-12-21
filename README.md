# Peripatos

> *From the Greek* peripatein, *"to walk about". Aristotle taught while walking.*

**A philosophy reading guide that asks before it answers.**

Peripatos interviews you first, with dilemmas, unattributed quotations, the rooms you would think in, your music, your photographs and your own words. Then it draws a reading path from 95 works across 11 traditions. Every book comes with its strongest rival, and every choice shows its reasoning.

---

## Features

- **No house philosophy.** Answers are placed on six neutral scales:
  - certainty ↔ doubt
  - argument ↔ experience
  - inner ↔ common life
  - transcendent ↔ natural
  - understanding ↔ living
  - continuity ↔ rupture
- **Every book meets its rival.** Each recommendation is paired with the strongest work that disagrees with it.
- **Eleven traditions.** Chinese, Indian, Japanese, Islamic, Jewish, African and Africana, Latin American and Indigenous thought sit beside Greek and European.
- **Reasoning on the table.** Every question says why it is asked, and every book says which answers put it there.
- **Bring your own evidence.** You can add a Spotify data export, photographs, artists you love or something you wrote. All of it is analysed on your own device.
- **Private by design.** No accounts, no sign-ins, no tracking. Answers are kept only in your browser's local storage.

## Getting started

No build step and no dependencies. Either:

1. Clone the repo and open `index.html` in a browser, or
2. Serve the folder with any static server:

```bash
git clone https://github.com/rbksh/peripatos.git
cd peripatos
python -m http.server 8000
# then open http://localhost:8000
```

## Project structure

```
peripatos/
├── index.html          # Page markup
├── css/
│   └── style.css       # All styling (light and dark themes)
├── js/
│   ├── data.js         # Catalogue of works, questions, music lexicon, helpers
│   └── app.js          # State, scoring, rendering and events
└── assets/
    └── favicon.svg
```

## Deployment

Peripatos is a plain static site. Upload the whole folder to any static host:

- GitHub Pages
- Netlify
- Cloudflare Pages
- Vercel

## Notes

- Fonts are loaded from Google Fonts. When offline, the page falls back to Garamond or Georgia and everything else still works.
- When opened as a claude.ai artifact, it can also use Claude for adaptive follow-up questions and book seminars. Everywhere else it runs on its built-in engine.

## License

To be decided.
