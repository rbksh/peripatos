/* =============================================================================
   Peripatos: the recommendation engine
   =============================================================================

   This file holds every rule that decides what you are told to read. It has no
   HTML, no storage and no network: the same answers always produce the same
   reading path. For a walk-through with the maths, see README.md.

   The engine runs in four stages:

     1. buildProfile()   answers + evidence  ->  a reader profile
     2. scoreWork()      profile + one book  ->  a match score
     3. buildPath()      ranked books        ->  six books in reading order
     4. rivalFor()       each chosen book    ->  the book that most disagrees

   followed by the plain-English explanations (explainPick, explainRival,
   writeDossier), so that every recommendation shows its reasoning.

   It reads the catalogue and questions from js/data.js:
     LIB    the 95 works. Each has:
              ax  position on the six axes, each from -2 to +2
              tp  topics it addresses (e.g. "self", "death", "ethics")
              d   difficulty, 1 (gentle) to 5 (hard)
              p   approximate pages
              f   format ("dialogue", "aphorism", "treatise", ...)
              fam tradition ("Chinese", "European", "Islamic", ...)
    AX     names of the two ends of each axis
    WEST   the traditions counted as Western
    KW     keyword patterns that map free text to topics
============================================================================= */

const Engine = (() => {

  /* ---------------------------------------------------------------------------
     The six axes. A reader and every book get a position on each, from -2 to +2.
     None of the ends is better than the other; they are directions, not grades.

       index  letter   -2 end             +2 end
       0      A        certainty          doubt
       1      B        argument           experience
       2      C        inner life         common life
       3      D        the transcendent   the natural world
       4      E        understanding      living
       5      F        continuity         rupture
  --------------------------------------------------------------------------- */
  const AXIS_LETTERS = "ABCDEF";
  const AXIS_COUNT = 6;

  // Raw answer totals are divided by this to bring a typical reader back into
  // the -2..+2 range (about a dozen answers each nudge an axis by 0.5 to 1).
  const PROFILE_SCALE = 2.2;

  // The largest possible distance between two points in the six-axis space:
  // every axis 4 apart, so sqrt(6 * 4^2) = 9.80. Used to turn distance into 0..1.
  const MAX_DISTANCE = 9.8;

  // How much each kind of answer counts. 1 is a normal multiple-choice answer.
  const WEIGHT = {
    choice: 1,           // a single-choice or picture question
    asks: 2,             // "which questions do you ask yourself?": the most direct signal of topic
    pairs: 0.6,          // each "this or that" pair is quick, so it counts for less
    writtenAnswer: 1.5,  // free-text answers, matched against topic keywords
    aiAnswer: 1,         // answers to Claude's follow-up questions, matched the same way
    genre: 0.5,          // each music genre the reader ticked
    musicText: 0.3,      // artists or songs they pasted
    loved: 1,            // books, films and things they love
    writing: 1,          // something they wrote
    imageText: 0.5,      // Claude's description of their photos, when available
  };

  // The final match score is a weighted sum of four fits (see scoreWork).
  const SCORE_WEIGHT = {
    temperament: 0.42,   // closeness on the six axes
    topics: 0.30,        // overlap with the questions the reader cares about
    difficulty: 0.18,    // closeness to the difficulty they asked for
    format: 0.10,        // whether it comes in a form they said they like
  };

  // Readers with about an hour a week get a small penalty on long books.
  const LONG_BOOK_PAGES = 300;
  const LONG_BOOK_PENALTY = 0.06;

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  /** Straight-line (Euclidean) distance between two six-axis positions. */
  function distance(a, b) {
    return Math.hypot(...a.map((value, i) => value - b[i]));
  }


  /* ===========================================================================
     Stage 1: build the reader's profile
     ===========================================================================

     Every answer option in data.js carries small hand-set effects, for example:

       { l: "A monastery cell with one window", ax: { C: -1, D: -0.5 }, tp: ["self"] }

     meaning "this choice moves you one step toward the inner life, half a step
     toward the transcendent, and marks the self as one of your topics".

     The profile adds up all those effects:
       axes        six numbers, -2..+2, where you lean
       topics      { topic: weight }, what you keep asking about
       formats     forms you said you like reading
       difficulty  1..5, how hard you want to start
       hours       hours a week you have for reading
       style       how you reasoned in the moral dilemma

     input = {
       questions      the question list as asked (core + follow-ups)
       answers        { questionId: answer }
       describe       function(question, answer) -> answer as text
       genres         the music genre entries the reader ticked
       musicText      pasted artists or songs
       evidenceNotes  findings from Spotify, photos and pasted music, each
                      with its own effects and weight k
       loved, writing, imageText   free text
     }
  =========================================================================== */
  function buildProfile(input) {
    const axes = new Array(AXIS_COUNT).fill(0);
    const topics = {};
    const formats = {};
    let difficulty = 3;
    let hours = 4;
    let style = null;

    // Apply one answer option's effects, scaled by `weight`.
    function apply(option, weight = 1) {
      if (!option) return;
      for (const [letter, amount] of Object.entries(option.ax || {})) {
        axes[AXIS_LETTERS.indexOf(letter)] += amount * weight;
      }
      for (const topic of option.tp || []) topics[topic] = (topics[topic] || 0) + weight;
      for (const format of option.f || []) formats[format] = 1;
      if (option.h) hours = option.h;
      if (option.st) style = option.st;
    }

    // Free text has no hand-set effects, so match it against topic keywords
    // ("death", "god", "justice", ...) instead. Text never moves the axes.
    function applyText(text, weight = 1) {
      if (!text) return;
      for (const [pattern, matchedTopics] of KW) {
        if (pattern.test(text)) {
          for (const topic of matchedTopics) topics[topic] = (topics[topic] || 0) + weight;
        }
      }
    }

    for (const q of input.questions) {
      const answer = input.answers[q.id];
      if (answer == null || q.type === "evidence") continue;

      if (q.ai) {
        applyText(input.describe(q, answer), WEIGHT.aiAnswer);
      } else if (q.type === "choice" || q.type === "plates") {
        apply(q.opts[answer], WEIGHT.choice);
      } else if (q.type === "multi" || q.type === "quotes") {
        const weight = q.id === "asks" ? WEIGHT.asks : WEIGHT.choice;
        answer.forEach(i => apply(q.opts[i], weight));
      } else if (q.type === "pairs") {
        // answer[i] is 0 or 1 (which side of pair i was chosen), or null if skipped
        answer.forEach((side, i) => { if (side != null) apply(q.opts[i][side], WEIGHT.pairs); });
      } else if (q.type === "scale") {
        // Five-point scale, stored as 0..4. The difficulty question sets the
        // difficulty; any other scale moves its axis by -2..+2.
        if (q.diff) difficulty = answer + 1;
        else axes[AXIS_LETTERS.indexOf(q.axis)] += answer - 2;
      } else if (q.type === "text") {
        applyText(answer, WEIGHT.writtenAnswer);
      }
    }

    // Evidence the reader chose to bring.
    input.genres.forEach(genre => apply(genre, WEIGHT.genre));
    applyText(input.musicText, WEIGHT.musicText);
    input.evidenceNotes.forEach(note => apply(note, note.k || 1));
    applyText(input.loved, WEIGHT.loved);
    applyText(input.writing, WEIGHT.writing);
    applyText(input.imageText, WEIGHT.imageText);

    return {
      ax: axes.map(total => clamp(total / PROFILE_SCALE, -2, 2)),
      tp: topics,
      fmt: formats,
      diff: difficulty,
      hours,
      style,
    };
  }


  /* ===========================================================================
     Stage 2: score one work against the profile
     ===========================================================================

       score =  0.42 * temperament fit   (1 - distance on the axes / 9.8)
              + 0.30 * topic fit         (shared topics, relative to your top three)
              + 0.18 * difficulty fit    (1 - |book difficulty - wanted| / 4)
              + 0.10 * format fit        (1 if a form you like, 0 if not, 0.5 if no preference)
              - 0.06 if you have about an hour a week and the book runs past 300 pages

     Every fit is between 0 and 1, so the score is too, give or take the penalty.
     Nothing in it depends on the author, their fame or their tradition: those
     only come in at Stage 3, and only to widen the path.
  =========================================================================== */
  function scoreWork(work, profile) {
    const dist = distance(work.ax, profile.ax);
    const temperamentFit = 1 - dist / MAX_DISTANCE;

    // Your three strongest topic weights set the bar for a perfect topic match.
    const topThree = Object.values(profile.tp).sort((a, b) => b - a).slice(0, 3);
    const bar = topThree.reduce((sum, v) => sum + v, 0) || 1;
    const overlap = work.tp.reduce((sum, topic) => sum + (profile.tp[topic] || 0), 0);
    const topicFit = Math.min(1, overlap / bar);

    const hasFormatPreference = Object.keys(profile.fmt).length > 0;
    const formatFit = hasFormatPreference ? (profile.fmt[work.f] ? 1 : 0) : 0.5;

    const difficultyFit = 1 - Math.abs(work.d - profile.diff) / 4;

    const penalty = profile.hours <= 1 && work.p > LONG_BOOK_PAGES ? LONG_BOOK_PENALTY : 0;

    const score =
        SCORE_WEIGHT.temperament * temperamentFit
      + SCORE_WEIGHT.topics * topicFit
      + SCORE_WEIGHT.format * formatFit
      + SCORE_WEIGHT.difficulty * difficultyFit
      - penalty;

    // `d` (distance) and `tf` (topic fit) are returned too: Stage 3 reuses them.
    return { s: score, d: dist, tf: topicFit };
  }

  /** Every work in the catalogue, best match first. */
  function rank(profile) {
    return LIB.map(w => ({ w, ...scoreWork(w, profile) })).sort((a, b) => b.s - a.s);
  }


  /* ===========================================================================
     Stage 3: build the path
     ===========================================================================

     A plain top six would often be six books from one tradition saying one
     thing. So the path is built role by role, walking down the ranking and
     taking the best work that also passes the role's rule:

       threshold  difficulty <= 2 and at most 250 pages: an easy way in
       core x3    each from a tradition not yet on the path
       stranger   from an unused tradition; scored on shared topics (65%)
                  and on distance from you (35%), so it asks your questions
                  from somewhere you would not have looked
       summit     difficulty 4 or more, for later

     Across the path, at least two works must come from outside the Western
     traditions. When a rule cannot be met, it relaxes one step at a time
     (the later conditions in each take() call), so a path is always found.
  =========================================================================== */
  function buildPath(profile) {
    const ranked = rank(profile);
    const used = new Set();        // work ids already on the path (or used as rivals)
    const traditions = new Set();  // traditions already on the path
    const path = [];

    const isWestern = work => WEST.has(work.fam);
    const nonWesternCount = () => path.filter(p => !isWestern(p.w)).length;
    const newTradition = r => !traditions.has(r.w.fam);

    function add(role, work) {
      used.add(work.id);
      traditions.add(work.fam);
      path.push({ role, w: work });
    }

    // Take the best-ranked unused work passing the first rule that anything passes.
    function take(role, ...rules) {
      for (const rule of rules) {
        const hit = ranked.find(r => !used.has(r.w.id) && rule(r));
        if (hit) { add(role, hit.w); return; }
      }
    }

    take("threshold", r => r.w.d <= 2 && r.w.p <= 250, r => r.w.d <= 2);

    take("core", newTradition);
    // The 2nd and 3rd core picks make room for non-Western works if none are on the path yet.
    take("core",
      r => newTradition(r) && (nonWesternCount() > 0 || !isWestern(r.w)),
      newTradition);
    take("core",
      r => newTradition(r) && (nonWesternCount() > 1 || !isWestern(r.w)),
      newTradition,
      () => true);

    // The stranger is not taken from the ranking; it gets its own measure.
    const needNonWestern = nonWesternCount() < 2;
    const stranger = LIB
      .filter(w => !used.has(w.id) && !traditions.has(w.fam) && (!needNonWestern || !isWestern(w)))
      .map(w => {
        const s = scoreWork(w, profile);
        return { w, value: s.tf * 0.65 + (s.d / MAX_DISTANCE) * 0.35 };
      })
      .sort((a, b) => b.value - a.value)[0];
    if (stranger) add("stranger", stranger.w);

    take("summit", r => r.w.d >= 4 && r.w.d >= Math.min(5, profile.diff), r => r.w.d >= 4);

    // Stage 4: every work on the path gets its rival.
    path.forEach(p => { p.c = rivalFor(p.w, used); });
    return path;
  }


  /* ===========================================================================
     Stage 4: find each work's rival
     ===========================================================================

     The rival is the work that disagrees most on the same question:
       - it shares at least one topic (otherwise it is not an argument, just a
         different subject),
       - it is by a different author,
       - among those, it is the farthest away on the six axes, with a small
         bonus (0.4) for each extra topic shared.

     Note that the rival is chosen by distance from the BOOK, not from you, so
     it is the same whatever you answered. Each rival is used only once.
  =========================================================================== */
  function rivalFor(work, used) {
    const best = LIB
      .filter(x => !used.has(x.id) && x.a !== work.a && x.tp.some(t => work.tp.includes(t)))
      .map(x => {
        const sharedTopics = x.tp.filter(t => work.tp.includes(t)).length;
        return { x, value: distance(x.ax, work.ax) + 0.4 * sharedTopics };
      })
      .sort((a, b) => b.value - a.value)[0];
    if (!best) return null;
    used.add(best.x.id);
    return best.x;
  }


  /* ===========================================================================
     Explanations: the reasoning shown next to every book
  =========================================================================== */

  // How an author is named in a sentence ("the Upanishads", not "Various").
  const nameOf = w => /^(Various|The Pali canon)$/.test(w.a) ? "the " + w.t : w.a.replace(/^attributed to /, "");

  /** Why a work is on your path: the axes and topics you share with it. */
  function explainPick(work, profile, role) {
    // Your clear leanings (at least 0.6 from the middle) that the book shares,
    // strongest first, at most two.
    const sharedLeanings = [0, 1, 2, 3, 4, 5]
      .filter(i => Math.abs(profile.ax[i]) >= 0.6 && work.ax[i] !== 0
                && Math.sign(profile.ax[i]) === Math.sign(work.ax[i]))
      .sort((i, j) => Math.abs(profile.ax[j]) - Math.abs(profile.ax[i]))
      .slice(0, 2)
      .map(i => AX[i][profile.ax[i] > 0 ? 1 : 0].toLowerCase());

    // Your two heaviest topics that the book addresses.
    const sharedTopics = work.tp
      .filter(t => profile.tp[t])
      .sort((a, b) => profile.tp[b] - profile.tp[a])
      .slice(0, 2)
      .map(t => TOP[t].toLowerCase());

    let text = work.w + " ";
    if (sharedLeanings.length) text += `It meets your lean toward ${sharedLeanings.join(" and ")}`;
    if (sharedTopics.length) text += (sharedLeanings.length ? ", and " : "It speaks to ") + `your questions about ${sharedTopics.join(" and ")}`;
    if (sharedLeanings.length || sharedTopics.length) text += ".";
    if (role === "stranger") text += " It comes from a tradition your answers did not point to directly; kinship across that distance is often where reading gets interesting.";
    if (role === "summit") text += " Keep it for later in the path.";
    return text;
  }

  /** Why the rival disagrees: the axis where the two works are farthest apart. */
  function explainRival(work, rival) {
    let widest = 0, gap = -1;
    work.ax.forEach((value, k) => {
      const g = Math.abs(value - rival.ax[k]);
      if (g > gap) { gap = g; widest = k; }
    });
    const sharedTopic = rival.tp.find(t => work.tp.includes(t));
    const workEnd = AX[widest][work.ax[widest] > rival.ax[widest] ? 1 : 0].toLowerCase();
    const rivalEnd = AX[widest][rival.ax[widest] > work.ax[widest] ? 1 : 0].toLowerCase();
    return `Where ${nameOf(work)} leans toward ${workEnd}, ${nameOf(rival)} pulls toward ${rivalEnd}`
      + (sharedTopic ? `, on the same question of ${TOP[sharedTopic].toLowerCase()}` : "")
      + ". Read it to test whether your agreement survives the best case against it.";
  }

  const DILEMMA_STYLE = {
    outcomes: "In the dilemma you reasoned from outcomes, the consequentialist instinct.",
    duty: "In the dilemma you held to a rule, the instinct behind duty ethics.",
    character: "In the dilemma you asked what the act would make of you, the instinct behind virtue ethics.",
    system: "In the dilemma you questioned the setup itself, the instinct of critical theory.",
  };

  /**
   * The complete offline dossier: a title and portrait built from your two
   * strongest axes, the path with its reasons, and questions to carry.
   */
  function writeDossier(profile) {
    const byStrength = [0, 1, 2, 3, 4, 5].sort((i, j) => Math.abs(profile.ax[j]) - Math.abs(profile.ax[i]));
    const [first, second] = byStrength;
    const end = k => profile.ax[k] > 0 ? 1 : 0;

    // e.g. "The Experiential Seeker": adjective from your strongest axis, noun from the next.
    const title = Math.abs(profile.ax[first]) < 0.5
      ? "The Open Reader"
      : `The ${ADJ[first][end(first)]} ${NOUN[second][end(second)]}`;

    const topTopics = Object.entries(profile.tp).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);

    let text = byStrength.slice(0, 3).filter(k => Math.abs(profile.ax[k]) >= 0.5).map(k => POLE[k][end(k)]).join(" ");
    if (!text) text = "Your answers did not pull hard in any direction. That is useful information: you are not yet committed, so the path below spreads widely.";
    if (topTopics.length) {
      text += ` The questions you return to are ${topTopics.map(t => TOP[t].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1")}.`;
    }

    const tensions = [];
    if (profile.style) tensions.push(DILEMMA_STYLE[profile.style]);
    const undecided = byStrength.slice(3)
      .filter(k => Math.abs(profile.ax[k]) < 0.4)
      .map(k => `${AX[k][0].toLowerCase()} and ${AX[k][1].toLowerCase()}`);
    if (undecided.length) {
      tensions.push(`You sit undecided between ${undecided.join("; and between ")}. Those are the places the rival readings will press hardest.`);
    }

    const path = buildPath(profile).map(p => ({
      id: p.w.id,
      role: p.role,
      why: explainPick(p.w, profile, p.role),
      start: p.w.s,
      counter: p.c ? { id: p.c.id, why: explainRival(p.w, p.c) } : null,
    }));

    const carry = (topTopics.length ? topTopics : ["meaning", "knowledge", "ethics"]).map(t => CARRY[t]);

    return {
      src: "local",
      axes: profile.ax,
      title,
      text: text + " A temperament is a starting point, not a verdict, which is why every book below comes with its rival.",
      tens: tensions,
      path,
      carry,
      disc: "",
    };
  }

  return { buildProfile, scoreWork, rank, buildPath, rivalFor, explainPick, explainRival, writeDossier, distance };
})();
