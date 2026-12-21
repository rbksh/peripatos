/* =============================================================================
   Peripatos: the recommendation engine (version 2)
   =============================================================================

   This file holds every rule that decides what you are told to read. It has no
   HTML, no storage and no network: the same answers always produce the same
   reading path. For a walk-through with the maths, see README.md.

   The engine runs in stages:

     1. buildProfile()   answers + evidence      ->  where you stand, how sure we are
     2. applyFeedback()  your marks on books     ->  the profile, nudged
     3. scoreWork()      profile + one book      ->  a match score, in five parts
     4. buildPath()      ranked books            ->  six books in reading order
     5. rivalFor()       each chosen book        ->  the book that most disagrees
     6. stability()      re-run without each answer -> how robust each pick is

   followed by the plain-English explanations (explainPick, explainRival,
   writeDossier), so that every recommendation shows its reasoning.

   What is new in version 2, and why:

     confidence   An axis you said little about should not decide much. Each
                  axis gets a confidence from how many answers touched it, and
                  distance is weighted by it.
     split        Answering both ways on an axis is different from not caring.
                  The engine measures how divided your answers were, and says so.
     rarity       Sharing a rare question (technology, love) says more about a
                  match than sharing a common one (ethics). Topics are weighted
                  by how rare they are in the catalogue (inverse document frequency).
     time         A 700-page book for someone with an hour a week is a bad first
                  date. Fit now includes the weeks a book would take you.
     variety      Three core books that agree with each other waste two places.
                  Each pick is penalised for repeating one already chosen.
     sequence     Core books are ordered gentlest first, and each step names the
                  question it carries forward from the book before.
     stability    Every pick is re-tested with each of your answers left out in
                  turn. A pick that survives most re-runs is robust; one that
                  depends on a single answer is flagged.
     feedback     Mark a book as drawing you in, already read, or not for you,
                  and the path is redrawn around your marks.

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
  const AXES = [0, 1, 2, 3, 4, 5];

  // Raw answer totals are divided by this to bring a typical reader back into
  // the -2..+2 range (about a dozen answers each nudge an axis by 0.5 to 1).
  const PROFILE_SCALE = 2.2;

  // The largest possible distance between two points in the six-axis space:
  // every axis 4 apart, so sqrt(6 * 4^2) = 9.80. Used to turn distance into 0..1.
  const MAX_DISTANCE = 9.8;

  // Confidence on an axis is n / (n + CONFIDENCE_HALF), where n is the weight
  // of answers that touched it: with 2 answers' worth you are 50% confident.
  const CONFIDENCE_HALF = 2;

  // An axis counts as "split" when at least this share of the pull went each way
  // (0 = all one way, 1 = exactly balanced), given enough total pull to judge.
  const SPLIT_THRESHOLD = 0.6;
  const SPLIT_MIN_PULL = 2;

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

  // The final match score is a weighted sum of five fits (see scoreWork).
  const SCORE_WEIGHT = {
    temperament: 0.38,   // closeness on the six axes, weighted by confidence
    topics: 0.30,        // overlap with your questions, rare questions counting more
    difficulty: 0.14,    // closeness to the difficulty you asked for
    time: 0.10,          // whether you can finish it in about a month
    format: 0.08,        // whether it comes in a form you said you like
  };

  // Reading speed used for time estimates, and the comfortable length of a first read.
  const PAGES_PER_HOUR = 22;
  const COMFORT_WEEKS = 4;
  const TIME_FALLOFF_WEEKS = 12;   // fit falls to 0 at COMFORT + FALLOFF weeks

  // Variety: how strongly a pick is penalised for repeating one already chosen.
  const VARIETY_PENALTY = 0.25;

  // Feedback: how far one marked book pulls (or pushes) your position.
  const FEEDBACK = { love: 0.3, read: 0.15, no: -0.2 };

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const sum = list => list.reduce((s, v) => s + v, 0);

  /** Straight-line (Euclidean) distance between two six-axis positions. */
  function distance(a, b) {
    return Math.hypot(...a.map((value, i) => value - b[i]));
  }

  /**
   * Distance where each axis counts in proportion to how sure we are of you on
   * it. The weights average 1, so the result stays on the same 0..9.8 scale.
   */
  function weightedDistance(a, b, weights) {
    return Math.sqrt(sum(AXES.map(i => weights[i] * (a[i] - b[i]) ** 2)));
  }


  /* ---------------------------------------------------------------------------
     Topic rarity. A topic carried by few works is more telling when matched.

       rarity(topic) = ln(N / works with the topic), rescaled to average 1

     With 95 works: "self" and "ethics" (in many works) end up near 0.6, while
     rare ones like "art" and "technology" end up near 1.4.
  --------------------------------------------------------------------------- */
  const RARITY = (() => {
    const count = {};
    for (const w of LIB) for (const t of w.tp) count[t] = (count[t] || 0) + 1;
    const raw = {};
    for (const t of Object.keys(TOP)) raw[t] = Math.log(LIB.length / (count[t] || 1));
    const mean = sum(Object.values(raw)) / Object.keys(raw).length;
    const out = {};
    for (const t of Object.keys(raw)) out[t] = raw[t] / mean;
    return out;
  })();


  /* ===========================================================================
     Stage 1: build the reader's profile
     ===========================================================================

     Every answer option in data.js carries small hand-set effects, for example:

       { l: "A monastery cell with one window", ax: { C: -2, D: -1, B: 1 }, tp: ["religion", "self"] }

     meaning "this choice moves you two steps toward the inner life, one toward
     the transcendent and one toward experience, and marks religion and the self
     as your topics".

     The profile adds up all those effects:
       ax          six numbers, -2..+2, where you lean
       conf        six numbers, 0..1, how much your answers said about each axis
       split       six numbers, 0..1, how divided your answers were on each axis
       tp          { topic: weight }, what you keep asking about
       fmt         forms you said you like reading
       diff        1..5, how hard you want to start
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
    const touched = new Array(AXIS_COUNT).fill(0);   // weight of answers that spoke to each axis
    const pullUp = new Array(AXIS_COUNT).fill(0);    // total pull toward the +2 end
    const pullDown = new Array(AXIS_COUNT).fill(0);  // total pull toward the -2 end
    const topics = {};
    const formats = {};
    let difficulty = 3;
    let hours = 4;
    let style = null;

    function move(k, amount, weight) {
      axes[k] += amount;
      touched[k] += weight;
      if (amount > 0) pullUp[k] += amount; else pullDown[k] -= amount;
    }

    // Apply one answer option's effects, scaled by `weight`.
    function apply(option, weight = 1) {
      if (!option) return;
      for (const [letter, amount] of Object.entries(option.ax || {})) {
        move(AXIS_LETTERS.indexOf(letter), amount * weight, weight);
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
        // difficulty; any other scale moves its axis by -2..+2. A middle answer
        // still counts as evidence: you told us you sit in the middle.
        if (q.diff) difficulty = answer + 1;
        else move(AXIS_LETTERS.indexOf(q.axis), answer - 2, 1);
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
      conf: touched.map(n => n / (n + CONFIDENCE_HALF)),
      split: AXES.map(k => {
        const total = pullUp[k] + pullDown[k];
        return total < SPLIT_MIN_PULL ? 0 : 2 * Math.min(pullUp[k], pullDown[k]) / total;
      }),
      tp: topics,
      fmt: formats,
      diff: difficulty,
      hours,
      style,
    };
  }


  /* ===========================================================================
     Stage 2: let your marks on books adjust the profile
     ===========================================================================

     After seeing a path you can mark any book:
       love  "this draws me"      pulls you 30% of the way toward it, adds its topics
       read  "already read it"    pulls 15% (you chose it once), and removes it from the path
       no    "not for me"         pushes you 20% away from it, and removes it

     For each kind of mark, the pull is toward the average of the marked books:

       r'  =  r  +  sum over kinds of  strength * (average marked position - r)

     This is Rocchio feedback, the classic way search engines learn from clicks.
     marks = { workId: "love" | "read" | "no" }
  =========================================================================== */
  function applyFeedback(profile, marks = {}) {
    const entries = Object.entries(marks).filter(([id]) => BY[id]);
    if (!entries.length) return profile;
    const ax = profile.ax.slice();
    const tp = { ...profile.tp };
    for (const kind of Object.keys(FEEDBACK)) {
      const works = entries.filter(([, m]) => m === kind).map(([id]) => BY[id]);
      if (!works.length) continue;
      AXES.forEach(k => {
        const mean = sum(works.map(w => w.ax[k])) / works.length;
        ax[k] += FEEDBACK[kind] * (mean - profile.ax[k]);
      });
      for (const w of works) for (const t of w.tp) {
        if (kind === "love") tp[t] = (tp[t] || 0) + 1;
        if (kind === "no" && tp[t]) tp[t] = Math.max(0, tp[t] - 0.5);
      }
    }
    return { ...profile, ax: ax.map(v => clamp(v, -2, 2)), tp };
  }


  /* ===========================================================================
     Stage 3: score one work against the profile
     ===========================================================================

       score =  0.38 * temperament fit   (1 - confidence-weighted distance / 9.8)
              + 0.30 * topic fit         (shared topics, rare ones counting more)
              + 0.14 * difficulty fit    (1 - |book difficulty - wanted| / 4)
              + 0.10 * time fit          (1 if done within 4 weeks, falling to 0 at 16)
              + 0.08 * format fit        (1 if a form you like, 0 if not, 0.5 if no preference)

     Every fit is between 0 and 1, and the weights add to 1, so the score is too.
     Nothing in it depends on the author, their fame or their tradition: those
     only come in at Stage 4, and only to widen the path.
  =========================================================================== */

  /** Axis weights from confidence, rescaled so they average 1. */
  function axisWeights(profile) {
    const conf = profile.conf || new Array(AXIS_COUNT).fill(1);
    const total = sum(conf);
    return total > 0 ? conf.map(c => c * AXIS_COUNT / total) : new Array(AXIS_COUNT).fill(1);
  }

  /** Your topic weights multiplied by rarity. */
  function topicInterest(profile) {
    const out = {};
    for (const [t, v] of Object.entries(profile.tp)) if (v > 0) out[t] = v * (RARITY[t] ?? 1);
    return out;
  }

  /** Weeks a book would take at your weekly hours. */
  function weeksFor(work, profile) {
    return work.p ? work.p / (PAGES_PER_HOUR * profile.hours) : 0;
  }

  function scoreWork(work, profile, cache) {
    const weights = cache?.weights || axisWeights(profile);
    const interest = cache?.interest || topicInterest(profile);

    const dist = weightedDistance(work.ax, profile.ax, weights);
    const temperament = 1 - dist / MAX_DISTANCE;

    // Your three strongest (rarity-weighted) interests set the bar for a perfect match.
    const topThree = Object.values(interest).sort((a, b) => b - a).slice(0, 3);
    const bar = sum(topThree) || 1;
    const overlap = sum(work.tp.map(t => interest[t] || 0));
    const topics = Math.min(1, overlap / bar);

    const difficulty = 1 - Math.abs(work.d - profile.diff) / 4;

    const weeks = weeksFor(work, profile);
    const time = weeks <= COMFORT_WEEKS ? 1 : Math.max(0, 1 - (weeks - COMFORT_WEEKS) / TIME_FALLOFF_WEEKS);

    const hasFormatPreference = Object.keys(profile.fmt).length > 0;
    const format = hasFormatPreference ? (profile.fmt[work.f] ? 1 : 0) : 0.5;

    const fits = { temperament, topics, difficulty, time, format };
    const parts = {};
    for (const key of Object.keys(SCORE_WEIGHT)) parts[key] = SCORE_WEIGHT[key] * fits[key];

    // `d` (distance) and `tf` (topic fit) are returned too: Stage 4 reuses them.
    return { s: sum(Object.values(parts)), d: dist, tf: topics, fits, parts, weeks };
  }

  /** Every work in the catalogue, best match first. */
  function rank(profile) {
    const cache = { weights: axisWeights(profile), interest: topicInterest(profile) };
    return LIB.map(w => ({ w, ...scoreWork(w, profile, cache) })).sort((a, b) => b.s - a.s);
  }


  /* ===========================================================================
     Stage 4: build the path
     ===========================================================================

     A plain top six would often be six books from one tradition saying one
     thing. So the path is built role by role. For each role, every unused work
     that passes the role's rule is considered, and the best by

       value = score - 0.25 * redundancy

     is taken, where redundancy is how much it repeats a book already chosen:

       redundancy = max over chosen books of
                    (1 - distance between them / 9.8) * (share of topics in common)

     The roles:
       threshold  difficulty <= 2 and at most 250 pages: an easy way in
       core x3    each from a tradition not yet on the path
       stranger   from an unused tradition; scored on shared topics (65%)
                  and on distance from you (35%), so it asks your questions
                  from somewhere you would not have looked
       summit     difficulty 4 or more, for later

     Across the path, at least two works must come from outside the Western
     traditions. When a rule cannot be met, it relaxes one step at a time
     (the later rules in each take() call), so a path is always found.

     options = {
       exclude   Set of work ids never to use (read, or not for you)
       pinned    [{ id, role }] works you marked, kept in their place
     }
  =========================================================================== */
  function topicOverlap(a, b) {
    const shared = a.tp.filter(t => b.tp.includes(t)).length;
    return shared / new Set([...a.tp, ...b.tp]).size;
  }

  function buildPath(profile, options = {}) {
    const ranked = rank(profile);
    const exclude = options.exclude || new Set();
    const pinned = (options.pinned || []).filter(p => BY[p.id] && !exclude.has(p.id));
    const used = new Set(exclude);   // work ids already on the path, used as rivals, or excluded
    const traditions = new Set();    // traditions already on the path
    const path = [];

    const isWestern = work => WEST.has(work.fam);
    const nonWesternCount = () => path.filter(p => !isWestern(p.w)).length;
    const newTradition = r => !traditions.has(r.w.fam);

    const redundancy = work => Math.max(0, ...path.map(p =>
      (1 - distance(work.ax, p.w.ax) / MAX_DISTANCE) * topicOverlap(work, p.w)));

    function add(role, work, alt = null, pin = false) {
      used.add(work.id);
      traditions.add(work.fam);
      path.push({ role, w: work, alt, pinned: pin });
    }

    // A work you marked for this role takes the place first.
    function takePinned(role) {
      const p = pinned.find(p => p.role === role && !used.has(p.id));
      if (p) { add(role, BY[p.id], null, true); return true; }
      return false;
    }

    // Take the best unused work passing the first rule that anything passes.
    // The runner-up is kept as an alternative to show the reader.
    function take(role, ...rules) {
      if (takePinned(role)) return;
      for (const rule of rules) {
        const options = ranked
          .filter(r => !used.has(r.w.id) && rule(r))
          .map(r => ({ w: r.w, value: r.s - VARIETY_PENALTY * redundancy(r.w) }))
          .sort((a, b) => b.value - a.value);
        if (options.length) { add(role, options[0].w, options[1]?.w || null); return; }
      }
    }

    take("threshold", r => r.w.d <= 2 && r.w.p <= 250, r => r.w.d <= 2, () => true);

    take("core", newTradition, () => true);
    // The 2nd and 3rd core picks make room for non-Western works if none are on the path yet.
    take("core",
      r => newTradition(r) && (nonWesternCount() > 0 || !isWestern(r.w)),
      newTradition,
      () => true);
    take("core",
      r => newTradition(r) && (nonWesternCount() > 1 || !isWestern(r.w)),
      newTradition,
      () => true);

    // The stranger is not taken from the ranking; it gets its own measure.
    if (!takePinned("stranger")) {
      const needNonWestern = nonWesternCount() < 2;
      const cache = { weights: axisWeights(profile), interest: topicInterest(profile) };
      const strangers = LIB
        .filter(w => !used.has(w.id) && !traditions.has(w.fam) && (!needNonWestern || !isWestern(w)))
        .map(w => {
          const s = scoreWork(w, profile, cache);
          return { w, value: s.tf * 0.65 + (s.d / MAX_DISTANCE) * 0.35 };
        })
        .sort((a, b) => b.value - a.value);
      if (strangers.length) add("stranger", strangers[0].w, strangers[1]?.w || null);
    }

    take("summit", r => r.w.d >= 4 && r.w.d >= Math.min(5, profile.diff), r => r.w.d >= 4, () => true);

    // Sequence: the three core books go gentlest first (ties keep their rank order).
    const core = path.filter(p => p.role === "core").sort((a, b) => a.w.d - b.w.d);
    let c = 0;
    const ordered = path.map(p => (p.role === "core" ? core[c++] : p));

    // Each step names the question it carries over from the book before:
    // the shared topic you care most about.
    const interest = topicInterest(profile);
    ordered.forEach((p, i) => {
      if (!i) { p.bridge = null; return; }
      const shared = p.w.tp.filter(t => ordered[i - 1].w.tp.includes(t));
      p.bridge = shared.sort((a, b) => (interest[b] || 0) - (interest[a] || 0))[0] || null;
    });

    // Stage 5: every work on the path gets its rival.
    ordered.forEach(p => { p.c = rivalFor(p.w, used); });
    return ordered;
  }


  /* ===========================================================================
     Stage 5: find each work's rival
     ===========================================================================

     The rival is the work that disagrees most on the same question:
       - it shares at least one topic (otherwise it is not an argument, just a
         different subject),
       - it is by a different author,
       - among those, it is the farthest away on the six axes, with a small
         bonus (0.4) for each topic shared.

     The rival is chosen by distance from the BOOK, not from you, so it is the
     same whatever you answered. Each rival is used only once.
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
     Stage 6: stability
     ===========================================================================

     How much does each pick depend on any single answer? The path is rebuilt
     once for every answered question with that one answer left out (and once
     with all the evidence you brought left out). A pick's stability is the
     share of those re-runs in which it still appears:

       stability(book) = re-runs containing the book / number of re-runs

     This is the "leave-one-out" test statisticians use to check whether a
     result rests on one data point.
  =========================================================================== */
  function stability(input, options = {}) {
    const units = input.questions
      .filter(q => q.type !== "evidence" && input.answers[q.id] != null)
      .map(q => ({ drop: q.id }));
    const hasEvidence = input.genres.length || input.musicText || input.evidenceNotes.length
      || input.loved || input.writing || input.imageText;
    if (hasEvidence) units.push({ dropEvidence: true });

    const counts = {};
    for (const unit of units) {
      const answers = { ...input.answers };
      if (unit.drop) delete answers[unit.drop];
      const variant = unit.dropEvidence
        ? { ...input, answers, genres: [], musicText: "", evidenceNotes: [], loved: "", writing: "", imageText: "" }
        : { ...input, answers };
      const profile = applyFeedback(buildProfile(variant), options.marks);
      for (const p of buildPath(profile, options)) counts[p.w.id] = (counts[p.w.id] || 0) + 1;
    }
    return { runs: units.length, counts };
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
    const sharedLeanings = AXES
      .filter(i => Math.abs(profile.ax[i]) >= 0.6 && work.ax[i] !== 0
                && Math.sign(profile.ax[i]) === Math.sign(work.ax[i]))
      .sort((i, j) => Math.abs(profile.ax[j]) - Math.abs(profile.ax[i]))
      .slice(0, 2)
      .map(i => AX[i][profile.ax[i] > 0 ? 1 : 0].toLowerCase());

    // Your two strongest interests that the book addresses.
    const interest = topicInterest(profile);
    const sharedTopics = work.tp
      .filter(t => interest[t])
      .sort((a, b) => interest[b] - interest[a])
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

  const pair = k => `${AX[k][0].toLowerCase()} and ${AX[k][1].toLowerCase()}`;
  const joinAnd = list => list.join(", ").replace(/, ([^,]*)$/, " and $1");

  /**
   * The complete offline dossier: a title and portrait built from your two
   * strongest axes, the path with its reasons, and questions to carry.
   * options: as for buildPath.
   */
  function writeDossier(profile, options = {}) {
    const byStrength = AXES.slice().sort((i, j) => Math.abs(profile.ax[j]) - Math.abs(profile.ax[i]));
    const [first, second] = byStrength;
    const end = k => profile.ax[k] > 0 ? 1 : 0;

    // e.g. "The Experiential Seeker": adjective from your strongest axis, noun from the next.
    const title = Math.abs(profile.ax[first]) < 0.5
      ? "The Open Reader"
      : `The ${ADJ[first][end(first)]} ${NOUN[second][end(second)]}`;

    const interest = topicInterest(profile);
    const topTopics = Object.entries(interest).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);

    let text = byStrength.slice(0, 3).filter(k => Math.abs(profile.ax[k]) >= 0.5).map(k => POLE[k][end(k)]).join(" ");
    if (!text) text = "Your answers did not pull hard in any direction. That is useful information: you are not yet committed, so the path below spreads widely.";
    if (topTopics.length) text += ` The questions you return to are ${joinAnd(topTopics.map(t => TOP[t].toLowerCase()))}.`;

    // Tensions: how you reasoned, where you are divided, and where we know little.
    const tensions = [];
    if (profile.style) tensions.push(DILEMMA_STYLE[profile.style]);
    const split = profile.split ? AXES.filter(k => profile.split[k] >= SPLIT_THRESHOLD) : [];
    if (split.length) {
      tensions.push(`On ${split.map(pair).join("; and on ")}, you answered both ways. That is a live question for you, and the rival readings will press there.`);
    }
    const quiet = profile.conf ? AXES.filter(k => profile.conf[k] < 0.5 && !split.includes(k)) : [];
    if (quiet.length) {
      tensions.push(`Your answers said little about ${quiet.map(pair).join(", or ")}, so the path gives ${quiet.length > 1 ? "them" : "it"} less weight.`);
    }

    const path = buildPath(profile, options).map(p => {
      const s = scoreWork(p.w, profile);
      return {
        id: p.w.id,
        role: p.role,
        why: explainPick(p.w, profile, p.role),
        start: p.w.s,
        alt: p.alt ? p.alt.id : null,
        bridge: p.bridge,
        pinned: p.pinned,
        score: { total: s.s, fits: s.fits, parts: s.parts, weeks: s.weeks },
        counter: p.c ? { id: p.c.id, why: explainRival(p.w, p.c) } : null,
      };
    });

    const carry = (topTopics.length ? topTopics : ["meaning", "knowledge", "ethics"]).map(t => CARRY[t]);

    return {
      src: "local",
      axes: profile.ax,
      conf: profile.conf,
      split: profile.split,
      title,
      text: text + " A temperament is a starting point, not a verdict, which is why every book below comes with its rival.",
      tens: tensions,
      path,
      carry,
      disc: "",
    };
  }

  /**
   * Everything at once: profile, your marks, the dossier and its stability.
   * marks = { workId: "love" | "read" | "no" }, pinned = [{ id, role }]
   */
  function run(input, marks = {}, pinned = []) {
    const exclude = new Set(Object.entries(marks).filter(([, m]) => m !== "love").map(([id]) => id));
    const options = { exclude, pinned, marks };
    const profile = applyFeedback(buildProfile(input), marks);
    const dossier = writeDossier(profile, options);
    const st = stability(input, options);
    dossier.stability = st.runs;
    dossier.path.forEach(p => { p.stable = st.runs ? (st.counts[p.id] || 0) / st.runs : 1; });
    return dossier;
  }

  return {
    buildProfile, applyFeedback, scoreWork, rank, buildPath, rivalFor, stability,
    explainPick, explainRival, writeDossier, run, distance,
    constants: { SCORE_WEIGHT, WEIGHT, FEEDBACK, VARIETY_PENALTY, RARITY, PAGES_PER_HOUR, COMFORT_WEEKS },
  };
})();
