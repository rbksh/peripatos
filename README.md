# Peripatos

> *From the Greek* peripatein, *"to walk about". Aristotle taught while walking.*

**A philosophy reading guide that asks before it answers.**

**Try it: [rbksh.github.io/peripatos](https://rbksh.github.io/peripatos/)**

Peripatos interviews you first, with dilemmas, unattributed quotations, the rooms you would think in, your music, your photographs and your own words. Then it draws a reading path from 95 works across 11 traditions. Every book comes with its strongest rival, every choice shows its working, and every pick is tested for how much it depends on any single answer.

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
  - [4. Confidence and division](#4-confidence-and-division)
  - [5. Scoring a book](#5-scoring-a-book)
  - [6. A worked example](#6-a-worked-example)
  - [7. From a ranking to a path](#7-from-a-ranking-to-a-path)
  - [8. Finding each book's rival](#8-finding-each-books-rival)
  - [9. Stability: how robust is each pick?](#9-stability-how-robust-is-each-pick)
  - [10. Learning from your marks](#10-learning-from-your-marks)
  - [11. Explaining the choices](#11-explaining-the-choices)
  - [12. The fairness audit](#12-the-fairness-audit)
  - [13. What the engine ignores, and its limits](#13-what-the-engine-ignores-and-its-limits)
  - [14. Cheat sheet](#14-cheat-sheet)
- [The interface](#the-interface)
- [Deployment](#deployment)
- [Notes](#notes)
- [License](#license)

---

## Features

- **No house philosophy.** Answers are placed on six neutral scales: certainty ↔ doubt, argument ↔ experience, inner ↔ common life, transcendent ↔ natural, understanding ↔ living, continuity ↔ rupture.
- **Every book meets its rival.** Each recommendation is paired with the strongest work that disagrees with it on the same question.
- **Eleven traditions.** Chinese, Indian, Japanese, Islamic, Jewish, African and Africana, Latin American and Indigenous thought sit beside Greek and European.
- **Shows its working.** Every book can expand its score into the five parts that made it.
- **Knows what it doesn't know.** Each scale shows how sure the engine is of you, and flags the scales you answered both ways.
- **Tests itself.** Every pick is re-run with each of your answers left out, and labelled robust or fragile.
- **Learns from you.** Mark books as *draws me*, *already read* or *not for me*, and the path is redrawn around your marks.
- **Bring your own evidence.** A Spotify data export, photographs, artists you love, something you wrote. All analysed on your own device.
- **Audited.** A script simulates thousands of readers and reports which traditions and books the engine actually recommends.
- **Private by design.** No accounts, no sign-ins, no tracking. Answers are kept only in your browser.
- **Three palettes.** Burgundy & ivory, cobalt & neon, sage & forest, each with a day and a night reading.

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

To run the fairness audit (Node.js 18 or later, no packages):

```bash
node tools/audit.js          # 2000 simulated readers
node tools/audit.js 10000    # more readers
```

## Project structure

```
peripatos/
├── index.html          # Page markup
├── css/
│   ├── themes.css      # The three palettes, light and dark
│   ├── style.css       # Layout and typography
│   └── fx.css          # Interactive components and motion
├── js/
│   ├── data.js         # The catalogue of 95 works, the questions, the music lexicon
│   ├── engine.js       # The scoring engine: every rule that decides what you read
│   ├── fx.js           # Interaction and motion, independent of the guide
│   └── app.js          # The guide's interface: state, rendering, events
├── tools/
│   └── audit.js        # The fairness audit
├── assets/
│   └── favicon.svg
└── LICENSE             # MIT
```

If you only want to know **how recommendations are made**, read [`js/engine.js`](js/engine.js). It has no HTML, no storage and no network code, and every constant in it is named and commented. The section below explains the same thing in maths.

> **Why JavaScript and not Rust, C++ or Python?** The engine has to run inside the page, offline, by double-clicking `index.html`. Python cannot run in a browser without a large download. Rust or C++ would need a compile step and a WebAssembly file that browsers refuse to load from a local file. The engine is a few hundred lines of arithmetic, so plain JavaScript keeps it readable, runnable anywhere, and the single source of truth for both the page and the audit.

---

## How the scoring engine works

This section starts from nothing and builds up to the full formulas. Every number below is the one used in [`js/engine.js`](js/engine.js).

### 0. The big picture

```
 your answers ──▶ 1. PROFILE ──▶ 2. SCORE every book ──▶ 3. BUILD a path of 6 ──▶ 4. FIND each rival
 + evidence       where you stand   five fits, weighted     roles, variety, order      the best case against
                  + how sure we are
                                          ▲                                   │
              your marks on books ────────┘           5. RE-TEST each pick ◀──┘
              (draws me / read / not for me)            without each answer
```

It is **deterministic**: the same answers always give the same path. There is no randomness, no popularity data and no hidden ranking.

The core idea: **you and every book are points in the same space.** Books near you fit; books far from you on the same question make good rivals.

### 1. The six axes

The space has six dimensions, each a scale from $-2$ to $+2$. **Neither end is better.** They are directions, not grades.

| $k$ | Axis | $-2$ end | $+2$ end |
|:---:|:---:|:---|:---|
| 1 | A | Certainty: some things can be known for sure | Doubt: every claim stays open |
| 2 | B | Argument: truth is reached by reasoning | Experience: truth is reached by living it |
| 3 | C | Inner life: the self, solitude, the mind | Common life: society, politics, other people |
| 4 | D | The transcendent: God, the sacred, the beyond | The natural world: only what is here |
| 5 | E | Understanding: philosophy as knowledge | Living: philosophy as a way of life |
| 6 | F | Continuity: tradition, inheritance | Rupture: breaking with the past |

A person, or a book, is a list of six numbers, a **vector**:

```math
\mathbf{r} = (r_1, r_2, r_3, r_4, r_5, r_6), \qquad -2 \le r_k \le 2
```

### 2. How a book is described

Each of the 95 works in [`js/data.js`](js/data.js) carries:

| Field | Meaning | Example: *Upanishads* |
|---|---|---|
| `ax` | position $\mathbf{b}$ on the six axes | $(0,\ 2,\ -2,\ -2,\ -1,\ 0)$ |
| `tp` | the set of topics $T_b$ it addresses | `self`, `religion`, `mind` |
| `d` | difficulty $d_b$, 1 (gentle) to 5 (hard) | 2 |
| `p` | approximate pages $p_b$ | 150 |
| `f` | format $f_b$ | dialogue |
| `fam` | tradition | Indian |

There are 22 topics: ethics, meaning, death, self, mind, knowledge, freedom, politics, justice, religion, nature, love, art, language, science, power, identity, time, happiness, suffering, society and technology.

### 3. Building your profile

#### 3.1 Every answer carries small effects

Each answer option has hand-set **effects**. Choosing the picture *"A monastery cell with one window"* means:

```js
{ ax: { B: +1, C: -2, D: -1 }, tp: ["religion", "self"] }
```

One step toward experience, two toward the inner life, one toward the transcendent, and a mark on *religion* and *self*. As a vector:

```math
\mathbf{e}_{\text{cell}} = (0,\ +1,\ -2,\ -1,\ 0,\ 0)
```

#### 3.2 Some answers count more than others

| Kind of answer | Weight $w_j$ | Why |
|---|:---:|---|
| Single choice or picture | $1$ | the baseline |
| *"Which questions do you ask yourself?"* | $2$ | the most direct signal of what you care about |
| One side of a *"this or that"* pair | $0.6$ | quick answers count for less |
| A written answer | $1.5$ | your own words, matched against topic keywords |
| Things you love, or something you wrote | $1$ | matched against topic keywords |
| Each music genre ticked | $0.5$ | music is a weaker clue than a direct answer |
| Pasted artists or songs | $0.3$ | weaker still |
| A Spotify or photo finding | its own $k$ | set per finding in `data.js` |

**Free text never moves the axes.** It only adds to topics, through keyword patterns ("death", "mortality" and "dying" all count toward *death*).

#### 3.3 Adding it up

Your raw position on axis $k$ is the weighted sum of every effect you collected, plus five-point scale answers $a \in \{0,\dots,4\}$ shifted to $-2 \ldots +2$:

```math
R_k = \sum_{j} w_j \, e_{j,k} \;+\; \sum_{\text{scales on } k} (a - 2)
\qquad\qquad
r_k = \operatorname{clamp}\!\left(\frac{R_k}{2.2},\; -2,\; 2\right)
```

where $\operatorname{clamp}(x, lo, hi) = \max(lo, \min(hi, x))$. The divisor $2.2$ brings a typical, fairly consistent reader to around $\pm 1$ to $\pm 2$ on their strongest axes.

#### 3.4 Topic weights, and why rare questions count more

Every answer touching topic $\tau$ adds its weight: $t(\tau) = \sum_{j : \tau \in T_j} w_j$.

But sharing a *common* topic says little. Most books touch ethics, so matching on it is weak evidence. Sharing a *rare* one (art, technology) is telling. So each topic gets a **rarity**, the classic *inverse document frequency* from search engines:

```math
\rho(\tau) = \frac{\ln(N / n_\tau)}{\text{mean over all topics of } \ln(N / n_\tau)}
```

where $N = 95$ works and $n_\tau$ is how many works carry $\tau$. Rarity averages $1$. In this catalogue *self* is $0.62$ and *ethics* $0.64$, while *art* and *technology* are $1.41$. Your **interest** in a topic is then

```math
u(\tau) = t(\tau) \cdot \rho(\tau)
```

#### 3.5 The rest of the profile

Wanted difficulty $d^\ast \in \{1,\dots,5\}$ (default 3), formats $F^\ast$ you said you enjoy, hours per week $h$, and your dilemma style (used only for the written portrait, never for scoring).

### 4. Confidence and division

Two readers can both sit at $r_k = 0$ for completely different reasons: one never said anything about the axis, the other answered it both ways. Version 2 of the engine tells them apart.

**Confidence.** Let $n_k$ be the total weight of answers that touched axis $k$ (a middle answer on a scale still counts: it told us you sit in the middle). Then

```math
c_k = \frac{n_k}{n_k + 2}
```

Two answers' worth gives $50\%$ confidence, six gives $75\%$. On the dossier, the shaded band around each diamond has half-width $(1 - c_k) \times 1.2$ axis units: the less we know, the wider the band.

**Division.** Let $P_k^{+}$ and $P_k^{-}$ be the total pull toward each end. The axis's *split* is

```math
s_k = \frac{2 \min(P_k^{+}, P_k^{-})}{P_k^{+} + P_k^{-}} \qquad (\text{when } P_k^{+} + P_k^{-} \ge 2, \text{ else } 0)
```

$s_k = 0$ means all your answers pulled one way; $s_k = 1$ means exactly balanced. When $s_k \ge 0.6$ the scale is marked **divided**, and the portrait says so: that is a live question for you, and the rivals will press there.

### 5. Scoring a book

Every book $b$ gets a score between 0 and 1, made from five **fits**, each between 0 and 1. The weights add to 1:

```math
\boxed{\;S(b) = 0.38\,F_{\text{temp}} + 0.30\,F_{\text{topic}} + 0.14\,F_{\text{diff}} + 0.10\,F_{\text{time}} + 0.08\,F_{\text{fmt}}\;}
```

In words: **temperament matters most, then your questions, then level, then whether you can finish it, then its form.**

#### 5.1 Temperament fit, weighted by confidence

The farthest two points can be is every axis $4$ apart: $D_{\max} = \sqrt{6 \times 4^2} \approx 9.8$. Distance is the 6-dimensional Pythagoras, but each axis counts by how sure we are of you on it:

```math
\omega_k = \frac{6\, c_k}{\sum_{j} c_j}
\qquad
D_\omega(\mathbf{r}, \mathbf{b}) = \sqrt{\sum_{k=1}^{6} \omega_k \,(r_k - b_k)^2}
\qquad
F_{\text{temp}} = 1 - \frac{D_\omega}{9.8}
```

The weights $\omega_k$ average $1$, so $D_\omega$ stays on the same $0$ to $9.8$ scale. An axis you said nothing about barely moves the result, so a book is not penalised for disagreeing with a guess.

#### 5.2 Topic fit, by rarity-weighted interest

Add up your interest in the topics the book covers, against the total of **your three strongest interests** $u_{(1)} + u_{(2)} + u_{(3)}$:

```math
F_{\text{topic}} = \min\!\left(1,\; \frac{\sum_{\tau \in T_b} u(\tau)}{u_{(1)} + u_{(2)} + u_{(3)}}\right)
```

#### 5.3 Difficulty fit

```math
F_{\text{diff}} = 1 - \frac{|d_b - d^\ast|}{4}
```

#### 5.4 Time fit: can you finish it in about a month?

At an estimated 22 pages an hour, a book takes $W_b = p_b \,/\, (22 h)$ weeks. A first read that drags on for months is usually abandoned, so:

```math
F_{\text{time}} =
\begin{cases}
1 & \text{if } W_b \le 4 \\[2pt]
\max\!\left(0,\; 1 - \dfrac{W_b - 4}{12}\right) & \text{otherwise}
\end{cases}
```

#### 5.5 Format fit

```math
F_{\text{fmt}} =
\begin{cases}
1 & \text{if } f_b \in F^\ast \\
0 & \text{if } f_b \notin F^\ast \\
0.5 & \text{if you stated no preference}
\end{cases}
```

### 6. A worked example

A reader with $\mathbf{r} = (0.5,\ 1.4,\ -1.2,\ -0.9,\ 0.2,\ 0)$, equal confidence on every axis (so every $\omega_k = 1$), topic weights *self* 3, *religion* 2, *meaning* 2, *death* 1, who likes dialogues and aphorisms, wants difficulty 2 and reads 3 hours a week.

**Interests** ($u = t \cdot \rho$): meaning $2 \times 1.08 = 2.16$, self $3 \times 0.62 = 1.86$, religion $2 \times 0.74 = 1.48$, death $0.92$. The top three sum to $5.50$.

**Book: the *Upanishads*,** $\mathbf{b} = (0,\ 2,\ -2,\ -2,\ -1,\ 0)$, topics {self, religion, mind}, difficulty 2, a dialogue, 150 pages.

1. **Temperament.** $\mathbf{r} - \mathbf{b} = (0.5,\ -0.6,\ 0.8,\ 1.1,\ 1.2,\ 0)$:

```math
D = \sqrt{0.25 + 0.36 + 0.64 + 1.21 + 1.44 + 0} = \sqrt{3.90} \approx 1.975
\qquad
F_{\text{temp}} = 1 - \tfrac{1.975}{9.8} \approx 0.798
```

2. **Topics.** It covers self ($1.86$) and religion ($1.48$), not meaning: $F_{\text{topic}} = 3.34 / 5.50 \approx 0.61$.
3. **Difficulty.** $F_{\text{diff}} = 1 - |2-2|/4 = 1$.
4. **Time.** $W = 150 / (22 \times 3) \approx 2.3$ weeks, under four, so $F_{\text{time}} = 1$.
5. **Format.** A dialogue, which they like: $F_{\text{fmt}} = 1$.

```math
S = 0.38(0.798) + 0.30(0.61) + 0.14(1) + 0.10(1) + 0.08(1) \approx 0.303 + 0.183 + 0.140 + 0.100 + 0.080 = \mathbf{0.806}
```

| Work | $D$ | $F_{\text{temp}}$ | $F_{\text{topic}}$ | $F_{\text{diff}}$ | $F_{\text{time}}$ | $F_{\text{fmt}}$ | **Score** |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Pascal, *Pensées* (300 pp.) | 1.581 | 0.839 | 1.000 | 1 | 0.955 | 1 | **0.934** |
| *Upanishads* (150 pp.) | 1.975 | 0.798 | 0.609 | 1 | 1 | 1 | **0.806** |
| Confucius, *Analects* | 4.743 | 0.516 | 0.000 | 1 | 1 | 1 | **0.516** |

*Pensées* fits best: close on the axes, and it covers meaning, self and religion, all three main interests. Its 300 pages take about 4.5 weeks, just over the comfortable month, so it loses a little time fit.

### 7. From a ranking to a path

A plain top six would often be six books saying one thing. So the path is built **role by role**:

| # | Role | Rule |
|:---:|---|---|
| I | **Threshold** | difficulty $\le 2$ and at most 250 pages: an easy way in |
| II to IV | **Core** ×3 | each from a tradition not yet on the path |
| V | **Stranger** | from an unused tradition, chosen by its own measure (below) |
| VI | **Summit** | difficulty $\ge 4$, for later |

At least **two of the six must come from outside the Western traditions** (Greek & Roman, European, Anglophone). When nothing passes a rule, it relaxes one step at a time, so a path is always found.

In the example, *Pensées* ranks first but runs to 300 pages, so it fails the threshold rule. The *Upanishads* becomes the threshold and *Pensées* the first core book.

#### 7.1 Variety: no two books saying the same thing

Within a role, candidates are not taken by score alone. A book that repeats one already chosen (close on the axes *and* sharing its topics) is penalised:

```math
\text{redundancy}(b) = \max_{p \,\in\, \text{path}} \left(1 - \frac{\lVert \mathbf{b} - \mathbf{p} \rVert}{9.8}\right) \cdot \frac{|T_b \cap T_p|}{|T_b \cup T_p|}
\qquad
\text{value}(b) = S(b) - 0.25 \cdot \text{redundancy}(b)
```

The second factor is the *Jaccard similarity* of the topic sets. A book far away, or about different questions, has almost no redundancy. This idea, trading relevance against novelty, is known as *maximal marginal relevance*.

#### 7.2 The stranger

The stranger should **ask your questions from somewhere you would not have looked**:

```math
V(b) = 0.65\,F_{\text{topic}}(b) + 0.35\,\frac{D_\omega(\mathbf{r}, \mathbf{b})}{9.8}
```

The distance term is *added*: books far from you score higher. It shares your questions (65%) but answers them from a different temperament (35%).

#### 7.3 Order, bridges and alternatives

- The three core books are **ordered gentlest first**, by difficulty.
- Each book names the **bridge** it carries from the one before: the shared topic you care most about, $\arg\max_{\tau \in T_{\text{prev}} \cap T_b} u(\tau)$. On the page: *"Carries forward the question of the self."*
- For every place, the runner-up is shown as **"close behind for this place"**, so you can see how narrow each choice was.

### 8. Finding each book's rival

Among works that share at least one topic with book $b$, are by a different author, and are not already used, the rival maximises

```math
\text{Rival}(c \mid b) = \lVert \mathbf{b} - \mathbf{c} \rVert + 0.4\,\lvert T_b \cap T_c \rvert
```

For example, the *Upanishads* $(0,2,-2,-2,-1,0)$ and Ambedkar's *Annihilation of Caste* $(0,-1,2,1,2,2)$ are $6.86$ apart and share *religion*: $6.86 + 0.4 = 7.26$, the largest, so Ambedkar is the rival. The rival is measured from the **book**, not from you: it is the best case against the book, whatever you think of it.

### 9. Stability: how robust is each pick?

A recommendation that would vanish if you had skipped one question is not much of a recommendation. So the engine runs the **leave-one-out test** statisticians use to check whether a result rests on a single data point.

For each answered question $q$ (and once for all your evidence together), it rebuilds your profile without that answer and builds the whole path again. If there are $M$ such re-runs:

```math
\sigma(b) = \frac{\#\{\text{re-runs whose path contains } b\}}{M}
```

On the page: $\sigma \ge 0.8$ is **robust**, $0.5$ to $0.8$ **fairly robust**, below $0.5$ **fragile** (the book rests on one or two of your answers, so treat it as a lead, not a verdict).

### 10. Learning from your marks

After seeing a path you can mark any book:

| Mark | Strength $\beta$ | Effect |
|---|:---:|---|
| ♥ *Draws me* | $+0.30$ | pulls you toward it, adds its topics, and keeps it in its place |
| *Already read* | $+0.15$ | pulls you a little toward it (you chose it once), and frees its place |
| *Not for me* | $-0.20$ | pushes you away from it, lowers its topics by $0.5$, and frees its place |

For each kind of mark $m$, with $\bar{\mathbf{b}}_m$ the average position of the books given that mark:

```math
\mathbf{r}' = \operatorname{clamp}\!\Big(\mathbf{r} + \sum_{m} \beta_m \big(\bar{\mathbf{b}}_m - \mathbf{r}\big),\ -2,\ 2\Big)
```

This is **Rocchio feedback**, the classic way search engines learn from what you click and skip. *Redraw my path* rebuilds everything from $\mathbf{r}'$.

### 11. Explaining the choices

The text beside each book comes from the same numbers:

- **"It meets your lean toward…"** names axes where $|r_k| \ge 0.6$ and the book is on the same side, $\operatorname{sign}(r_k) = \operatorname{sign}(b_k)$. At most the two strongest.
- **"…your questions about…"** names your two highest interests $u(\tau)$ that the book covers.
- **The rival's sentence** names the axis where the two books are farthest apart, $\arg\max_k |b_k - c_k|$, and a topic they share.
- **Your title** (*"The Experiential Seeker"*) takes an adjective from your strongest axis and a noun from your second. If no axis reaches $|r_k| \ge 0.5$, you are *"The Open Reader"*.
- **Tensions** report the axes marked divided ($s_k \ge 0.6$) and the axes the engine knows little about ($c_k < 0.5$).
- **Show the working** expands the score into its five parts, $\text{weight} \times \text{fit}$, so you can check the sum.

### 12. The fairness audit

[`tools/audit.js`](tools/audit.js) simulates 2,000 readers answering at random (skipping about one question in eight), runs the real engine for each, and reports what it recommends. Results for the current catalogue:

| | |
|---|---|
| Works recommended to at least one reader | **95 of 95** (100%) |
| Non-Western works per path | **3.36** of 6 (the rule requires 2) |
| Average distance between books on a path | **3.67** (max 9.8) |
| Re-runs that keep a pick | **78%** on average; **8%** of picks are fragile |

| Tradition | Works | Share of catalogue | Share of paths | Ratio |
|---|:---:|:---:|:---:|:---:|
| Greek & Roman | 13 | 13.7% | 9.0% | 0.65 |
| European | 27 | 28.4% | 20.7% | 0.73 |
| Anglophone | 18 | 18.9% | 14.3% | 0.75 |
| Chinese | 7 | 7.4% | 8.8% | 1.19 |
| Indian | 7 | 7.4% | 7.6% | 1.03 |
| Japanese | 4 | 4.2% | 9.7% | 2.30 |
| Islamic | 4 | 4.2% | 3.2% | 0.75 |
| Jewish | 2 | 2.1% | 2.9% | 1.37 |
| African & Africana | 7 | 7.4% | 9.1% | 1.24 |
| Latin American | 4 | 4.2% | 8.5% | 2.01 |
| Indigenous | 2 | 2.1% | 6.3% | 3.02 |

**What it shows.** The path rules work: Western traditions, which make up 61% of the catalogue, take 44% of the places. But the audit also shows a cost. Small traditions have so few works that the same ones are recommended over and over: *God Is Red* (Indigenous, 1 of 2 works) and *Philosophy of Liberation* (Latin American) each appear on about 28% of all paths. That is close to tokenism: a reader is pointed at *the* Indigenous book, not at Indigenous thought. The engine's weights could hide this, but only by making paths less personal. The honest fix is in the catalogue: more works in the small traditions. Re-run the audit after any change to `data.js` or `engine.js`.

### 13. What the engine ignores, and its limits

**Never used in scoring:** an author's fame, sales or popularity, the date, the tradition (except to *widen* the path), and anything about your identity. Photo analysis measures only light, colour, warmth, greenery and visual busyness, never people.

**Where bias can still live:**

1. **The coordinates are judgments.** Where each book sits on the axes, and each answer's effects, were set by hand. The maths is neutral; the map it runs on is not.
2. **The catalogue is finite.** 95 works cannot cover philosophy, and the audit shows what that does to small traditions.
3. **The weights are choices.** $0.38 / 0.30 / 0.14 / 0.10 / 0.08$, the divisor $2.2$, the variety penalty $0.25$ and the feedback strengths are design decisions, kept as named constants at the top of `engine.js` so anyone can question them, change them, and re-run the audit.

**With Claude.** When the page runs inside claude.ai, Claude can write the dossier instead, given the engine's top 16 candidates and the same rules. Its output is not deterministic and has no stability scores. Anywhere else, only the engine described here is used.

### 14. Cheat sheet

```math
\begin{aligned}
r_k &= \operatorname{clamp}\!\big(\tfrac{1}{2.2}\textstyle\sum_j w_j e_{j,k},\ -2,\ 2\big) && \text{your position} \\[3pt]
c_k &= n_k / (n_k + 2), \qquad s_k = 2\min(P^+_k, P^-_k) / (P^+_k + P^-_k) && \text{confidence, division} \\[3pt]
u(\tau) &= t(\tau) \cdot \ln(N/n_\tau) \,/\, \overline{\ln(N/n)} && \text{rarity-weighted interest} \\[3pt]
F_{\text{temp}} &= 1 - \sqrt{\textstyle\sum_k \omega_k (r_k - b_k)^2} \,/\, 9.8, \quad \omega_k = 6c_k / \textstyle\sum c && \text{closeness} \\[3pt]
F_{\text{topic}} &= \min\!\big(1,\ \textstyle\sum_{\tau \in T_b} u(\tau) \,/\, (u_{(1)}+u_{(2)}+u_{(3)})\big) && \text{shared questions} \\[3pt]
F_{\text{time}} &= 1 \text{ if } W_b \le 4, \text{ else } \max\!\big(0,\ 1 - (W_b - 4)/12\big), \quad W_b = p_b/(22h) && \text{finishable} \\[3pt]
S(b) &= 0.38F_{\text{temp}} + 0.30F_{\text{topic}} + 0.14F_{\text{diff}} + 0.10F_{\text{time}} + 0.08F_{\text{fmt}} && \text{the score} \\[3pt]
\text{value}(b) &= S(b) - 0.25 \max_{p} \big(1 - \lVert \mathbf{b}-\mathbf{p} \rVert/9.8\big)\, J(T_b, T_p) && \text{variety} \\[3pt]
V(b) &= 0.65F_{\text{topic}} + 0.35\,D_\omega / 9.8 && \text{the stranger} \\[3pt]
\text{Rival}(c \mid b) &= \lVert \mathbf{b}-\mathbf{c} \rVert + 0.4\,|T_b \cap T_c| && \text{the rival} \\[3pt]
\sigma(b) &= \#\{\text{re-runs containing } b\} \,/\, M && \text{stability} \\[3pt]
\mathbf{r}' &= \mathbf{r} + \textstyle\sum_m \beta_m (\bar{\mathbf{b}}_m - \mathbf{r}) && \text{your marks}
\end{aligned}
```

---

## The interface

Every effect lives in [`js/fx.js`](js/fx.js) and [`css/fx.css`](css/fx.css), switched on by a data attribute, and each one is there for a reason:

| Effect | Where | Why |
|---|---|---|
| **Flavour spin** | the headline: *asks · listens · doubts · wanders · argues* | the guide's manner, in one turning word |
| **Blueprint reveal** | the astrolabe and the dossier's map draw their construction lines first | a chart should look measured, not decorated |
| **Compass needle** | the astrolabe's rose swings and settles on load | finding a bearing is what the page is for |
| **Magnetic buttons** | *Begin*, *Continue*, *Redraw* | the next step leans toward you |
| **Velocity tilt** | the picture plates and the rival cards | cards with a little weight to them |
| **Squash toggle** | *Already read*, *Calm motion*, the offline switch | a switch that feels thrown |
| **Tap pill guide** | library filters, day / system / night | the highlight glides to your choice |
| **Origin-aware menus** | the palette menu and *Keep this path* | menus grow out of the point you tapped |
| **Search expand** | the header (press <kbd>/</kbd>) | search the whole catalogue from anywhere |
| **Spiral gallery + photo turn** | your photographs, on a golden-angle spiral | turn any photo over to see what was measured |
| **Button to progress** | finishing the inquiry, redrawing the path | the button shows the engine's real stages |
| **Skeleton handoff** | the dossier arrives through its own outline | loading hands over instead of jumping |
| **Page road** | a road winds through the six books as you scroll | a reading path, literally |
| **Exploded view** | *Show the working* separates the score into its five layers | the maths, made visible |
| **Liquid heart** | *Draws me* on any book | the mark that pulls the path toward you |
| **Particle scatter** | *Not for me*, and *Hold to start over* | the book, or the dossier, dissolves |
| **Hold to confirm** | *Start over* | nothing irreversible on a single click |
| **Jelly scroll** | the path leans gently with scroll speed | the page has a little give |

**Calm motion** in the palette menu (or your system's *reduce motion* setting) switches all of it off.

**Palettes** live in [`css/themes.css`](css/themes.css): *burgundy & ivory* (deep crimson burgundy on warm ivory cream), *cobalt & neon* (electric cobalt with vibrant neon yellow) and *sage & forest* (muted forest sage on pale sage ivory), each with a day and a night reading.

## Deployment

Peripatos is a plain static site. Upload the whole folder to any static host: GitHub Pages, Netlify, Cloudflare Pages or Vercel.

## Notes

- Fonts are loaded from Google Fonts. When offline, the page falls back to Garamond or Georgia and everything else still works.
- When opened as a claude.ai artifact, it can also use Claude for adaptive follow-up questions and book seminars. Everywhere else it runs on its built-in engine.

## License

Released under the [MIT License](LICENSE).
