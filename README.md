# Peripatos

> *From the Greek* peripatein, *"to walk about". Aristotle taught while walking.*

**A philosophy reading guide that asks before it answers.**

Peripatos interviews you first, with dilemmas, unattributed quotations, the rooms you would think in, your music, your photographs and your own words. Then it draws a reading path from 95 works across 11 traditions. Every book comes with its strongest rival, and every choice shows its reasoning.

---

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [How the scoring engine works](#how-the-scoring-engine-works)
  - [0. The big picture](#0-the-big-picture)
  - [1. The six axes](#1-the-six-axes)
  - [2. How a book is described](#2-how-a-book-is-described)
  - [3. Building your profile](#3-building-your-profile)
  - [4. Scoring a book](#4-scoring-a-book)
  - [5. A worked example](#5-a-worked-example)
  - [6. From a ranking to a path](#6-from-a-ranking-to-a-path)
  - [7. Finding each book's rival](#7-finding-each-books-rival)
  - [8. Explaining the choices](#8-explaining-the-choices)
  - [9. What the engine ignores, and its limits](#9-what-the-engine-ignores-and-its-limits)
  - [10. Cheat sheet](#10-cheat-sheet)
- [Deployment](#deployment)
- [Notes](#notes)
- [License](#license)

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
│   ├── data.js         # The catalogue of 95 works, the questions, the music lexicon
│   ├── engine.js       # The scoring engine: every rule that decides what you read
│   └── app.js          # The interface: state, rendering, events
├── assets/
│   └── favicon.svg
└── LICENSE             # MIT
```

If you only want to know **how recommendations are made**, read [`js/engine.js`](js/engine.js). It has no HTML, no storage and no network code, and every constant in it is named and commented. The section below explains the same thing in maths.

---

## How the scoring engine works

This section starts from nothing and builds up to the full formulas. Every number below is the one used in [`js/engine.js`](js/engine.js).

### 0. The big picture

The engine runs four steps, always in this order:

```
 your answers ──▶ 1. PROFILE ──▶ 2. SCORE every book ──▶ 3. BUILD a path of 6 ──▶ 4. FIND each book's rival
 + evidence        (who you are)    (how well it fits)      (with rules for range)     (the best case against it)
```

It is **deterministic**: the same answers always give the same path. There is no randomness, no popularity data and no hidden ranking.

The core idea is simple. **You and every book are placed as points in the same space.** Books near you are a good fit, and books far from you on the same question make good rivals.

### 1. The six axes

The space has six dimensions. Each one is a scale from $-2$ to $+2$ between two ways of doing philosophy. **Neither end is better.** They are directions, not grades.

| $k$ | Axis | $-2$ end | $+2$ end |
|:---:|:---:|:---|:---|
| 1 | A | Certainty: some things can be known for sure | Doubt: every claim stays open to question |
| 2 | B | Argument: truth is reached by reasoning | Experience: truth is reached by living and feeling it |
| 3 | C | Inner life: the self, solitude, the mind | Common life: society, politics, other people |
| 4 | D | The transcendent: God, the sacred, what lies beyond | The natural world: only what is here |
| 5 | E | Understanding: philosophy as knowledge | Living: philosophy as a way of life |
| 6 | F | Continuity: tradition, inheritance | Rupture: breaking with the past |

So a person, or a book, is a list of six numbers called a **vector**:

```math
\mathbf{r} = (r_1, r_2, r_3, r_4, r_5, r_6), \qquad -2 \le r_k \le 2
```

For example, $\mathbf{r} = (0.5,\ 1.4,\ -1.2,\ -0.9,\ 0.2,\ 0)$ describes someone who leans a little toward doubt, clearly toward experience, toward the inner life and the transcendent, and is neutral on the last two axes.

### 2. How a book is described

Each of the 95 works in [`js/data.js`](js/data.js) carries:

| Field | Meaning | Example: *Upanishads* |
|---|---|---|
| `ax` | position $\mathbf{b}$ on the six axes | $(0,\ 2,\ -2,\ -2,\ -1,\ 0)$ |
| `tp` | the set of topics $T_b$ it addresses | `self`, `religion`, `mind` |
| `d` | difficulty $d_b$, from 1 (gentle) to 5 (hard) | 2 |
| `p` | approximate pages | 150 |
| `f` | format | dialogue |
| `fam` | tradition | Indian |

There are 22 topics: ethics, meaning, death, self, mind, knowledge, freedom, politics, justice, religion, nature, love, art, language, science, power, identity, time, happiness, suffering, society and technology.

### 3. Building your profile

Your profile has the same shape as a book: a position $\mathbf{r}$ on the axes, plus topic weights, a wanted difficulty and a few preferences.

#### 3.1 Every answer carries small effects

Each answer option in `data.js` has hand-set **effects**. For example, choosing the picture *"A monastery cell with one window"* means:

```js
{ ax: { B: +1, C: -2, D: -1 }, tp: ["religion", "self"] }
```

In words: one step toward experience, two steps toward the inner life, one step toward the transcendent, and a mark on the topics *religion* and *self*. As a vector over the six axes:

```math
\mathbf{e}_{\text{cell}} = (0,\ +1,\ -2,\ -1,\ 0,\ 0)
```

#### 3.2 Some answers count more than others

Each answer $j$ has a weight $w_j$:

| Kind of answer | Weight $w_j$ | Why |
|---|:---:|---|
| Single choice or picture | $1$ | the baseline |
| *"Which questions do you ask yourself?"* | $2$ | the most direct signal of what you care about |
| One side of a *"this or that"* pair | $0.6$ | quick answers, so each counts for less |
| A written answer | $1.5$ | your own words, matched against topic keywords |
| Things you love, or something you wrote | $1$ | matched against topic keywords |
| Each music genre ticked | $0.5$ | music is a weaker clue than a direct answer |
| Pasted artists or songs | $0.3$ | weaker still |
| A Spotify or photo finding | its own $k$ | set per finding in `data.js` |

**Free text never moves the axes.** It only adds to topics, through keyword patterns: "death", "mortality" and "dying" all count toward the topic *death*.

#### 3.3 Adding it up

Your raw position on axis $k$ is the weighted sum of all the effects you collected:

```math
R_k = \sum_{j} w_j \, e_{j,k} \;+\; \sum_{\text{scales on axis } k} (a - 2)
```

The second sum covers five-point scale questions. Your answer $a \in \{0,1,2,3,4\}$ becomes $-2 \ldots +2$, so the middle answer adds nothing.

A dozen answers can push $R_k$ well past 2, so it is scaled down and capped:

```math
r_k = \operatorname{clamp}\!\left(\frac{R_k}{2.2},\; -2,\; 2\right)
\qquad\text{where}\qquad
\operatorname{clamp}(x, lo, hi) = \max\big(lo, \min(hi, x)\big)
```

The divisor $2.2$ was chosen so that a typical, fairly consistent reader lands around $\pm 1$ to $\pm 2$ on their strongest axes.

#### 3.4 Topic weights

Every time an answer touches a topic $\tau$, that topic gains the answer's weight:

```math
t(\tau) = \sum_{j \,:\, \tau \in T_j} w_j
```

For example, $t(\text{self}) = 3$ means *self* came up with a combined weight of 3.

#### 3.5 The rest of the profile

- **Wanted difficulty** $d^\ast \in \{1,\dots,5\}$, from the difficulty question. The default is 3.
- **Formats** $F^\ast$ you said you enjoy, such as dialogues, aphorisms or stories. It can be empty.
- **Hours per week** $h$ for reading.
- **Dilemma style**, used only for the written portrait, never for scoring.

### 4. Scoring a book

Every book $b$ gets a score between about 0 and 1, made from four **fits**. Each fit lies between 0 and 1:

```math
\boxed{\;S(b) = 0.42\,F_{\text{temp}} + 0.30\,F_{\text{topic}} + 0.18\,F_{\text{diff}} + 0.10\,F_{\text{fmt}} - \pi\;}
```

The weights add up to $1$, so a perfect book scores $1$. In words: **temperament matters most, then the questions you ask, then how hard the book is, then its form.**

#### 4.1 Temperament fit: how close is the book to you?

The distance between you and a book is ordinary straight-line distance, the 6-dimensional version of Pythagoras:

```math
\lVert \mathbf{r} - \mathbf{b} \rVert = \sqrt{(r_1 - b_1)^2 + (r_2 - b_2)^2 + \cdots + (r_6 - b_6)^2}
```

The farthest two points can be is when every axis differs by the full $4$ (from $-2$ to $+2$):

```math
D_{\max} = \sqrt{6 \times 4^2} = \sqrt{96} \approx 9.8
```

Dividing by that maximum turns distance into closeness, between 0 and 1:

```math
F_{\text{temp}} = 1 - \frac{\lVert \mathbf{r} - \mathbf{b} \rVert}{9.8}
```

A distance of $0$ gives a fit of $1$. Opposite corners of the space give $0$.

#### 4.2 Topic fit: does it ask your questions?

Add up your weights for the topics the book covers, then compare that with the total of **your three strongest topics**, $t_{(1)} + t_{(2)} + t_{(3)}$:

```math
F_{\text{topic}} = \min\!\left(1,\; \frac{\displaystyle\sum_{\tau \in T_b} t(\tau)}{t_{(1)} + t_{(2)} + t_{(3)}}\right)
```

A book that covers your three main questions scores $1$, and one that covers none of them scores $0$. The bar is your top three, not all your topics, so a book does not need to cover everything you mentioned to score well.

#### 4.3 Difficulty fit: is it the right level?

```math
F_{\text{diff}} = 1 - \frac{|d_b - d^\ast|}{4}
```

An exact match gives $1$. The worst mismatch, a 5 when you wanted a 1, gives $0$.

#### 4.4 Format fit: is it in a form you enjoy?

```math
F_{\text{fmt}} =
\begin{cases}
1 & \text{if } f_b \in F^\ast \\
0 & \text{if } f_b \notin F^\ast \\
0.5 & \text{if you stated no preference}
\end{cases}
```

#### 4.5 The time penalty

```math
\pi =
\begin{cases}
0.06 & \text{if } h \le 1 \text{ and the book has more than 300 pages} \\
0 & \text{otherwise}
\end{cases}
```

### 5. A worked example

Take a reader with:

- $\mathbf{r} = (0.5,\ 1.4,\ -1.2,\ -0.9,\ 0.2,\ 0)$
- topic weights: self $= 3$, religion $= 2$, meaning $= 2$, death $= 1$
- likes dialogues and aphorisms; wants difficulty $d^\ast = 2$; reads 3 hours a week

**Book: the *Upanishads*,** with $\mathbf{b} = (0,\ 2,\ -2,\ -2,\ -1,\ 0)$, topics {self, religion, mind}, difficulty 2, a dialogue.

1. **Temperament.** The differences $\mathbf{r} - \mathbf{b}$ are $(0.5,\ -0.6,\ 0.8,\ 1.1,\ 1.2,\ 0)$, so

```math
\lVert \mathbf{r} - \mathbf{b} \rVert = \sqrt{0.25 + 0.36 + 0.64 + 1.21 + 1.44 + 0} = \sqrt{3.90} \approx 1.975
\qquad
F_{\text{temp}} = 1 - \tfrac{1.975}{9.8} \approx 0.798
```

2. **Topics.** Your top three are $3 + 2 + 2 = 7$. The book covers self (3), religion (2) and mind (0), which totals 5.

```math
F_{\text{topic}} = \min\!\left(1, \tfrac{5}{7}\right) \approx 0.714
```

3. **Difficulty.** $F_{\text{diff}} = 1 - |2 - 2|/4 = 1$.

4. **Format.** A dialogue, which you like, so $F_{\text{fmt}} = 1$. No penalty applies.

```math
S = 0.42(0.798) + 0.30(0.714) + 0.18(1) + 0.10(1) \approx 0.335 + 0.214 + 0.180 + 0.100 = \mathbf{0.830}
```

The same reader's scores for two other works:

| Work | Distance | $F_{\text{temp}}$ | $F_{\text{topic}}$ | $F_{\text{diff}}$ | $F_{\text{fmt}}$ | **Score** |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Pascal, *Pensées* | 1.581 | 0.839 | 1.000 | 1 | 1 | **0.932** |
| *Upanishads* | 1.975 | 0.798 | 0.714 | 1 | 1 | **0.830** |
| Confucius, *Analects* | 4.743 | 0.516 | 0.000 | 1 | 1 | **0.497** |

*Pensées* fits best: it sits close on the axes and covers religion, meaning and self, all three of the reader's main topics. The *Analects* is far away and about ethics and society, which this reader never raised.

### 6. From a ranking to a path

If the engine simply handed you the top six, you would often get six books from one tradition saying one thing. So the path is built **role by role**. For each role the engine walks down the ranking and takes the best book that also passes the role's rule:

| # | Role | Rule |
|:---:|---|---|
| I | **Threshold** | difficulty $\le 2$ and at most 250 pages: an easy way in |
| II to IV | **Core** ×3 | each from a tradition not yet on the path |
| V | **Stranger** | from an unused tradition, chosen by its own measure (below) |
| VI | **Summit** | difficulty $\ge 4$, for later |

On top of that, **at least two of the six must come from outside the Western traditions** (Greek & Roman, European, Anglophone). The second and third core picks make room for this if the path does not yet have enough.

If nothing passes a rule, the rule relaxes one step at a time. For example, the threshold drops the page limit before it drops the difficulty limit, so a path is always found.

In the example above, *Pensées* ranks first but has about 300 pages, so it fails the threshold rule. The *Upanishads* becomes the threshold, and *Pensées* is taken as the first core book.

#### The stranger

The stranger is meant to **ask your questions from somewhere you would not have looked**. Instead of the normal score, it uses:

```math
V(b) = 0.65\,F_{\text{topic}}(b) + 0.35\,\frac{\lVert \mathbf{r} - \mathbf{b} \rVert}{9.8}
```

Notice the distance term is *added*, not subtracted: books that are **far** from you score higher. So the stranger shares your questions (65%) but answers them from a different temperament (35%).

### 7. Finding each book's rival

Every book on the path is paired with the work that disagrees with it most **on the same question**. Among works that

- share at least one topic with it (otherwise it is a different subject, not a disagreement),
- are by a different author, and
- are not already used,

the rival is the one that maximises

```math
\text{Rival}(c \mid b) = \lVert \mathbf{b} - \mathbf{c} \rVert + 0.4\,\lvert T_b \cap T_c \rvert
```

This is the distance between the two books, plus a small bonus for each topic they share. For example, the *Upanishads* $(0,2,-2,-2,-1,0)$ and Ambedkar's *Annihilation of Caste* $(0,-1,2,1,2,2)$ are $6.86$ apart and share the topic *religion*. That gives $6.86 + 0.4 = 7.26$, which is the largest value, so Ambedkar becomes the rival.

The rival is measured from the **book**, not from you. It is the best case against the book, whatever you think of it.

### 8. Explaining the choices

The text beside each book is generated from the same numbers:

- **"It meets your lean toward…"** lists the axes where $|r_k| \ge 0.6$ (a clear lean) and the book sits on the same side, $\operatorname{sign}(r_k) = \operatorname{sign}(b_k)$. At most the two strongest are named.
- **"…your questions about…"** lists your two heaviest topics that the book covers.
- **The rival's sentence** names the axis where the two books are farthest apart, $\arg\max_k |b_k - c_k|$, and a topic they share.
- **Your title**, such as *"The Experiential Seeker"*, takes an adjective from your strongest axis and a noun from your second strongest. If no axis passes $|r_k| \ge 0.5$, you are *"The Open Reader"*.
- **"You sit undecided between…"** lists your weaker axes where $|r_k| < 0.4$. Those are where the rivals will press hardest.

### 9. What the engine ignores, and its limits

**Never used in scoring:** an author's fame, sales or popularity, the date, the tradition (except to *widen* the path in step 6), and anything about your identity. The photo analysis measures only light, colour, warmth, greenery and visual busyness, never people.

**Where bias can still live.** Being honest about this is the point of showing the maths:

1. **The coordinates are judgments.** Where each book sits on the axes, and which effects each answer has, were set by hand. The maths is neutral, but the map it runs on is not.
2. **The catalogue is finite.** 95 works cannot cover philosophy, and the engine can only recommend what is in it.
3. **The weights are choices.** $0.42 / 0.30 / 0.18 / 0.10$, the divisor $2.2$, and the stranger's $0.65 / 0.35$ are design decisions, not laws. They are kept as named constants at the top of `engine.js` so anyone can question or change them.

**With Claude.** When the page runs inside claude.ai, Claude can write the dossier instead. It is given the engine's top 16 candidates and the same rules about roles, traditions and rivals, but its output is not deterministic. Opened anywhere else, only the engine described here is used.

### 10. Cheat sheet

```math
\begin{aligned}
r_k &= \operatorname{clamp}\!\Big(\tfrac{1}{2.2}\textstyle\sum_j w_j e_{j,k},\ -2,\ 2\Big) && \text{your position} \\[4pt]
F_{\text{temp}} &= 1 - \lVert \mathbf{r}-\mathbf{b} \rVert / 9.8 && \text{closeness} \\[4pt]
F_{\text{topic}} &= \min\!\big(1,\ \textstyle\sum_{\tau \in T_b} t(\tau) \,/\, (t_{(1)}+t_{(2)}+t_{(3)})\big) && \text{shared questions} \\[4pt]
F_{\text{diff}} &= 1 - |d_b - d^\ast| / 4 && \text{right level} \\[4pt]
S(b) &= 0.42F_{\text{temp}} + 0.30F_{\text{topic}} + 0.18F_{\text{diff}} + 0.10F_{\text{fmt}} - \pi && \text{the score} \\[4pt]
V(b) &= 0.65F_{\text{topic}} + 0.35\,\lVert \mathbf{r}-\mathbf{b} \rVert / 9.8 && \text{the stranger} \\[4pt]
\text{Rival}(c \mid b) &= \lVert \mathbf{b}-\mathbf{c} \rVert + 0.4\,|T_b \cap T_c| && \text{the rival}
\end{aligned}
```

---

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

Released under the [MIT License](LICENSE).
