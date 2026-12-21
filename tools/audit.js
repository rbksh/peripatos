/* =============================================================================
   Peripatos fairness audit
   =============================================================================

   Simulates thousands of readers answering the questionnaire at random, runs
   the real engine (js/engine.js) for each, and reports what it recommends:

     - how often each tradition appears, against its share of the catalogue
     - which works are never recommended to anyone
     - which works are recommended most
     - how stable the picks are when single answers are left out
     - how far apart the books on one path are (variety)

   A guide that claims to be unbiased should be able to show this. If one
   tradition is always recommended, or a third of the catalogue never is, the
   positions in data.js or the weights in engine.js need another look.

   Usage (Node.js 18 or later, no packages needed):

     node tools/audit.js            2000 simulated readers
     node tools/audit.js 10000      as many as you like
     node tools/audit.js 2000 --json   machine-readable output

   The random answers come from a fixed seed, so every run gives the same report.
============================================================================= */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const READERS = Math.max(10, parseInt(process.argv[2], 10) || 2000);
const AS_JSON = process.argv.includes("--json");

// data.js and engine.js are plain browser scripts. Run them in one shared
// context so the engine sees the catalogue, exactly as in the page.
const context = vm.createContext({ console, Math });
for (const file of ["js/data.js", "js/engine.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
}
const { LIB, CORE, EXTRA, GENRES, FAMS, WEST, Engine } = vm.runInContext(
  "({ LIB, CORE, EXTRA, GENRES, FAMS, WEST, Engine })", context);

// A small, seeded random number generator (mulberry32), for repeatable runs.
let seed = 20261222;
function random() {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = n => Math.floor(random() * n);

const SAMPLE_TEXT = [
  "", "", "I think about death a lot and whether anything means anything",
  "justice, power and who gets to decide", "god, faith and doubt",
  "how the mind works and what consciousness is", "love and friendship",
  "freedom and how to live well", "technology and what it is doing to us",
];

/** One simulated reader: answers most questions, skips some, like people do. */
function randomReader() {
  const extra = EXTRA.slice(0, 3);
  const questions = CORE.concat(extra);
  const answers = {};
  for (const q of questions) {
    if (random() < 0.12) continue;   // skipped
    if (q.type === "choice" || q.type === "plates") answers[q.id] = pick(q.opts.length);
    else if (q.type === "multi" || q.type === "quotes") {
      const k = 1 + pick(Math.min(q.max || 3, q.opts.length));
      answers[q.id] = [...new Set(Array.from({ length: k }, () => pick(q.opts.length)))];
    } else if (q.type === "pairs") answers[q.id] = q.opts.map(() => (random() < 0.15 ? null : pick(2)));
    else if (q.type === "scale") answers[q.id] = pick(5);
    else if (q.type === "text") answers[q.id] = SAMPLE_TEXT[pick(SAMPLE_TEXT.length)];
  }
  return {
    questions, answers, describe: (q, a) => String(a),
    genres: Array.from({ length: pick(3) }, () => GENRES[pick(GENRES.length)]),
    musicText: "", evidenceNotes: [],
    loved: SAMPLE_TEXT[pick(SAMPLE_TEXT.length)], writing: "", imageText: "",
  };
}

const picked = {};          // work id -> times on a path
const famPicks = {};        // tradition -> times on a path
const roleFam = {};         // role -> tradition -> count
let nonWesternTotal = 0;
let spreadTotal = 0;
let stabilitySum = 0, stabilityN = 0, fragile = 0;
const STABILITY_SAMPLE = Math.min(READERS, 300);   // stability is slower; sample it

for (let r = 0; r < READERS; r++) {
  const input = randomReader();
  const profile = Engine.buildProfile(input);
  const pathItems = Engine.buildPath(profile);

  for (const p of pathItems) {
    picked[p.w.id] = (picked[p.w.id] || 0) + 1;
    famPicks[p.w.fam] = (famPicks[p.w.fam] || 0) + 1;
    (roleFam[p.role] = roleFam[p.role] || {})[p.w.fam] = (roleFam[p.role][p.w.fam] || 0) + 1;
    if (!WEST.has(p.w.fam)) nonWesternTotal++;
  }
  // Variety: average distance between every pair of books on the path.
  let pairs = 0, dist = 0;
  for (let i = 0; i < pathItems.length; i++) for (let j = i + 1; j < pathItems.length; j++) {
    dist += Engine.distance(pathItems[i].w.ax, pathItems[j].w.ax); pairs++;
  }
  spreadTotal += pairs ? dist / pairs : 0;

  if (r < STABILITY_SAMPLE) {
    const st = Engine.stability(input);
    for (const p of pathItems) {
      const s = st.runs ? (st.counts[p.w.id] || 0) / st.runs : 1;
      stabilitySum += s; stabilityN++;
      if (s < 0.5) fragile++;
    }
  }
}

const totalPicks = READERS * 6;
const traditions = FAMS.map(f => {
  const inCatalogue = LIB.filter(w => w.fam === f).length;
  const share = (famPicks[f] || 0) / totalPicks;
  const catalogueShare = inCatalogue / LIB.length;
  return { tradition: f, works: inCatalogue, catalogueShare, pathShare: share, ratio: share / catalogueShare };
});
const never = LIB.filter(w => !picked[w.id]).map(w => `${w.t} (${w.a})`);
const top = Object.entries(picked).sort((a, b) => b[1] - a[1]).slice(0, 10)
  .map(([id, n]) => ({ work: LIB.find(w => w.id === id).t, share: n / READERS }));

const report = {
  readers: READERS,
  coverage: (LIB.length - never.length) / LIB.length,
  neverRecommended: never,
  mostRecommended: top,
  traditions,
  nonWesternPerPath: nonWesternTotal / READERS,
  averageSpreadOnPath: spreadTotal / READERS,
  stability: { sampled: STABILITY_SAMPLE, mean: stabilitySum / stabilityN, fragileShare: fragile / stabilityN },
};

if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const pct = x => (100 * x).toFixed(1).padStart(5) + "%";
  console.log(`\nPeripatos fairness audit: ${READERS} simulated readers\n`);
  console.log(`Catalogue coverage   ${pct(report.coverage)} of ${LIB.length} works recommended to someone`);
  console.log(`Non-Western per path ${report.nonWesternPerPath.toFixed(2)} of 6 (rule: at least 2)`);
  console.log(`Spread on a path     ${report.averageSpreadOnPath.toFixed(2)} average distance between its books (max 9.8)`);
  console.log(`Stability            ${pct(report.stability.mean)} of re-runs keep a pick; ${pct(report.stability.fragileShare)} of picks are fragile (<50%)\n`);
  console.log("Tradition              works  catalogue   paths   paths / catalogue");
  for (const t of traditions) {
    console.log(`${t.tradition.padEnd(22)} ${String(t.works).padStart(5)}  ${pct(t.catalogueShare)}   ${pct(t.pathShare)}   ${t.ratio.toFixed(2)}`);
  }
  console.log("\nMost recommended (share of readers)");
  for (const t of top) console.log(`  ${pct(t.share)}  ${t.work}`);
  console.log(`\nNever recommended (${never.length})`);
  for (const n of never) console.log("  " + n);
  console.log("");
}
