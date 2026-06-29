# Plain-English Document Diff — Implementation Plan

A zero-dependency, offline, single-page web app that compares two versions of a contract/policy/spec and explains—in plain English—what materially changed and why it matters.

---

## 1. Problem & Value

Reviewing two versions of a contract, policy, or spec via raw redlines is exhausting and error-prone. Track-changes and Git-style diffs show *every* character that moved, drowning the reader in trivial wording edits while burying the handful of changes that actually matter: a payment amount that went up, a deadline that shifted, an obligation that was deleted, a liability cap that was loosened.

**Value proposition:** Paste two versions, get an instant, structured answer to two questions:
1. **WHAT changed?** — grouped by section, deduplicated, readable.
2. **WHY does it matter?** — material changes (money, dates, %, obligations, deleted clauses) flagged and separated from cosmetic edits.

**Why this design works:**
- **Instant** — all computation is local JS; no network round-trip.
- **Private** — documents never leave the browser (critical for legal/contract text).
- **Zero-cost** — no paid API keys, no servers, no build pipeline.
- **Portable** — a single folder you can email, host on any static server, or open from disk.

---

## 2. Target User

- **Ops staff** reconciling vendor agreements or updated SOPs.
- **Legal-adjacent staff** (paralegals, contract admins) triaging which redlines need a lawyer's eyes.
- **Founders** reviewing a counter-marked-up term sheet or MSA without a lawyer on retainer.
- **PMs** comparing two versions of a spec/PRD/SLA to see what scope or commitments moved.

Shared trait: **not** full-time lawyers, **not** wanting to read a 40-page redline, but accountable for catching the change that costs money or creates obligation.

---

## 3. MVP Features (7)

1. **Dual paste input** — two large text areas (Version A / Version B) with labels, character counts, and a "Load Sample" button.
2. **LCS-based diff engine** — word-level and line-level longest-common-subsequence diff implemented in vanilla JS, producing an ordered list of equal / inserted / deleted / changed segments.
3. **Material-change classifier** — heuristics tag each change as **Material** (touches numbers, currency, dates, %, or risk keywords like *shall, must, terminate, fee, liability*) or **Trivial** (pure wording).
4. **Plain-English summary panel** — auto-generated bullet summary grouped by document section, material changes first, each phrased as a human sentence ("The late fee increased from $50 to $150.").
5. **Side-by-side highlighted view** — two synchronized columns with insertions/deletions/changes color-coded; material spans get a stronger highlight + a flag icon.
6. **Section grouping** — documents are split into sections by heading heuristics (numbered clauses, ALL-CAPS headers); the summary and side-by-side both respect these boundaries.
7. **localStorage persistence + LLM stub** — last-pasted A/B text and the active view are saved and restored on reload; a clearly-marked `generateLLMSummary()` stub shows where a real LLM API would plug in (with a fallback to the local heuristic summary).

*(Filters to toggle "Material only" vs "All changes" fold into feature 4/5 as a UI control, not a separate feature.)*

---

## 4. UX Flow — Screen by Screen

### Screen 0 — First load
- App opens with **sample data already loaded** in both text areas (see §7), and a diff already computed and rendered. The user sees a working result with zero input — proves the value in 2 seconds.
- A dismissible banner: "Showing sample contract v1 → v2. Paste your own text to compare."

### Screen 1 — Input
- Two stacked (mobile) or side-by-side (desktop) text areas: **Original (A)** and **Revised (B)**.
- Toolbar above: `Compare` (primary), `Load Sample`, `Clear`, `Swap A↔B`.
- Live character count + word count under each box.
- Pasting into either box does **not** auto-run (avoids jank on huge paste); user clicks **Compare**. (Sample auto-runs on load only.)

### Screen 2 — Results (default tab: Summary)
Layout: a results region appears below the inputs (inputs can be collapsed via a "Hide inputs" toggle to maximize space).

- **Summary tab (default):**
  - Header strip with counts: `X material changes · Y minor edits · Z sections affected`.
  - Toggle: `All changes` / `Material only`.
  - Bullets grouped under section headings. Material bullets carry a colored flag badge and a category tag (Money / Date / Obligation / Deleted / Added).
  - Each bullet is clickable → scrolls the side-by-side view to that change.

- **Side-by-side tab:**
  - Two columns (A | B), section headers repeated in both.
  - Color legend: green = added, red = deleted, amber = changed, bold outline = material.
  - "Material only" toggle dims/collapses trivial changes.
  - Synchronized vertical scroll.

- **Empty/clean state:** if no differences, show "No differences detected" with a check icon.

### Screen 3 — Persistence behavior
- On every successful Compare, A/B text + active tab + "material only" toggle are written to `localStorage`.
- On reload, the app restores the last session instead of the sample (sample only shows on a truly first visit / after Clear).

### Error / edge states
- Empty text area on Compare → inline message "Paste text into both versions to compare."
- Identical inputs → clean state (Screen 2 empty).
- Very large input (> ~200k chars) → non-blocking warning that diff may be slow; still runs.

---

## 5. File Structure

```
doc-diff-plain-english/
├── index.html        # App shell, layout, tab structure, text areas, results containers
├── styles.css        # All styling: layout, responsive grid, diff highlight colors, badges
├── js/
│   ├── app.js        # Entry point: wiring, event handlers, state, localStorage, render orchestration
│   ├── diff.js       # LCS diff engine (line + word level); tokenization; segment model
│   ├── classify.js   # Material vs trivial classification; change categorization; section splitting
│   ├── summary.js    # Plain-English bullet generation from classified diff; LLM stub
│   └── samples.js    # Preloaded sample contract v1 + v2 strings
└── PLAN.md           # This document
```

| File | Responsibility |
|------|----------------|
| `index.html` | Static DOM: header, input panel (2 textareas + toolbar), results panel with Summary/Side-by-side tabs, legend, banners. Loads CSS and JS modules (`<script type="module">` or plain ordered `<script>` tags — no bundler). |
| `styles.css` | CSS custom properties for theme tokens; responsive flex/grid (desktop side-by-side, mobile stacked); highlight classes (`.ins`, `.del`, `.chg`, `.material`); badge/flag styles; sticky toolbar. |
| `js/diff.js` | Pure functions: `tokenizeWords`, `splitLines`, `lcs(a,b)`, `diffTokens(a,b)` → array of `{type:'equal'|'insert'|'delete', tokens}`; `diffLines`. No DOM. Unit-testable in isolation. |
| `js/classify.js` | `splitSections(text)` → `[{heading, body, range}]`; `classifyChange(change)` → `{material:bool, category, detail}`; regex sets for numbers/currency/dates/percent/keywords. No DOM. |
| `js/summary.js` | `buildSummary(classifiedChanges, sections)` → grouped bullet objects; `phraseChange(change)` → English sentence; `generateLLMSummary(diff)` **stub** (returns a Promise; documented insertion point for real API; falls back to local summary). |
| `js/app.js` | Reads/writes `localStorage`; binds buttons; calls diff → classify → summary; renders Summary list and Side-by-side HTML; handles tabs, toggles, bullet→view scroll sync. Only file that touches the DOM heavily. |
| `js/samples.js` | Exports `SAMPLE_A` and `SAMPLE_B` template-literal strings (realistic services agreement, see §7). |

No `package.json`, no node_modules. Runs via `open index.html` or `python -m http.server`. (If `type="module"` is used, document that it needs the http.server, not raw `file://`, due to CORS — or fall back to ordered classic scripts attaching to a global namespace to support `file://` too. **Recommendation: classic scripts + a single global `App` namespace** so double-clicking `index.html` works with no server.)

---

## 6. Core Logic / Heuristics

### 6.1 Diff engine (`diff.js`)
1. **Section/line split first.** Split both documents into lines, then into sections (§6.2). Run the diff at line granularity within aligned sections to keep changes local and readable.
2. **LCS at line level** to align unchanged lines and detect inserted/deleted lines.
3. **Word-level LCS within changed line pairs.** When a line in A maps to a similar line in B (high token overlap), run word-level LCS to produce inline insert/delete/equal spans → this drives the highlighted side-by-side and "from X to Y" phrasing.
4. **Similarity threshold** to decide "changed line" vs "deleted+added": Jaccard/overlap of word sets ≥ ~0.4 ⇒ treat as a modification (pair them); else treat as separate delete + insert.

**LCS implementation:** classic dynamic-programming table over token arrays, then backtrack to emit the edit script. Tokenizer for words: split on whitespace while keeping punctuation attached or as separate tokens (configurable; keep `$`, `%`, digits, and decimal points intact as single tokens so currency/percent survive). Guard table size for very large inputs (cap or chunk by section).

### 6.2 Section splitting (`classify.js`)
Heading detection heuristics, first match wins per line:
- Numbered clause: `^\s*(\d+(\.\d+)*)[\.\)]\s+\S` (e.g. `3.`, `3.2)`).
- ALL-CAPS / Title headers: a short line (≤ ~8 words) that is mostly uppercase or ends without a period.
- Markdown-ish `#` headers (in case input is markdown).
- Fallback: if no headings found, treat whole doc as one "Document" section.
Each section keeps its line range so changes can be attributed to a heading.

### 6.3 Material-change classifier (`classify.js`)
For each change (the added/removed/modified token spans), test the **changed text** (union of removed + added tokens) against:

| Category | Trigger (regex/keyword) |
|----------|-------------------------|
| **Money** | currency symbols `$ € £`, or number followed by `USD/EUR/dollars`, or `fee/price/cost/payment` near a number |
| **Date / Deadline** | `\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b`, month names, `\bdays?\b`/`\bmonths?\b`/`\byears?\b` near a number, `deadline/term/expire/renew` |
| **Percent** | `\d+(\.\d+)?\s*%` or `percent` |
| **Number** | standalone digits not already caught (quantities, counts, caps, limits) |
| **Obligation / Risk** | keywords: `shall, must, may not, required, terminate, termination, fee, liability, indemnif*, warrant*, penalty, breach, confidential, governing law` |
| **Deleted clause** | a whole line/section present in A, absent in B |
| **Added clause** | a whole line/section in B, absent in A |

Classification rule: a change is **Material** if it matches ANY category above; otherwise **Trivial** (pure wording: synonyms, reordering, punctuation, casing). Deletions/additions of entire clauses are **always** material. Store the matched `category` (or list) on the change for badging and phrasing.

### 6.4 Plain-English summary (`summary.js`)
For each material change, generate a sentence from a small template library keyed by category:
- Money change, both numbers present: `"The {label} changed from {oldValue} to {newValue}."` (compute direction: increased/decreased if numeric).
- Date change: `"The {label} moved from {oldDate} to {newDate}."`
- Deleted clause: `"A clause was removed: \"{first ~12 words}…\""`
- Added clause: `"A new clause was added: \"{first ~12 words}…\""`
- Obligation keyword: `"Obligation language changed in {section}: \"{old}\" → \"{new}\"."`
- Generic modification fallback: `"In {section}, \"{old snippet}\" was changed to \"{new snippet}\"."`

`{label}` is inferred from the surrounding line (e.g. nearest preceding noun phrase like "late fee", "termination notice"). Trivial changes are summarized in aggregate: `"{N} minor wording edits (no material impact)."` and listed only under "All changes".

Group bullets by section; within a section, order **material first**, then trivial. Header counts computed by tallying categories.

### 6.5 LLM stub (`summary.js`)
```js
// STUB: real LLM summary. No network call in MVP.
async function generateLLMSummary(structuredDiff, { apiKey } = {}) {
  // To enable: POST structuredDiff to your LLM endpoint with a prompt like
  //   "Summarize these contract changes for a non-lawyer; flag material ones."
  // For MVP we return the local heuristic summary so the app is fully offline.
  return buildSummary(structuredDiff);   // deterministic, offline fallback
}
```
Documented clearly so a future integration swaps the body without touching callers.

---

## 7. Sample / Demo Data (`samples.js`)

Two versions of a realistic **Master Services Agreement (MSA)** excerpt (~10–14 numbered clauses each) chosen so the diff exercises every heuristic:

**Version A → Version B deltas to include:**
- **Money:** monthly fee `$2,500` → `$3,200`; late fee `$50` → `$150`.
- **Percent:** annual price increase cap `5%` → `8%`.
- **Date / term:** initial term `12 months` → `24 months`; termination notice `30 days` → `60 days`.
- **Obligation:** "Provider **shall** deliver…" → "Provider **may** deliver…" (weakened obligation — material).
- **Deleted clause:** remove a "Data Deletion on Termination" clause present in A.
- **Added clause:** add a "Limitation of Liability" cap clause in B.
- **Trivial edits:** a couple of pure wording/punctuation changes ("the parties agree" → "both parties agree") that should be classified **Trivial** to demonstrate the material/trivial split.

Both samples are plain text with numbered headings so section splitting and grouping are visible immediately. Stored as exported template-literal constants `SAMPLE_A` / `SAMPLE_B`.

---

## 8. Build Checklist (ordered)

1. **Scaffold** `index.html` with layout: header, two labeled textareas, toolbar buttons, results container with two tabs (Summary / Side-by-side), legend, banner. Link `styles.css` and JS files (classic ordered scripts under a global `App` namespace).
2. **Style shell** in `styles.css`: CSS variables, responsive grid (desktop 2-col / mobile stacked), button + textarea styling, tab styling. No diff colors yet.
3. **Samples** — write `samples.js` with `SAMPLE_A`/`SAMPLE_B` per §7. Wire "Load Sample" + auto-load on first visit.
4. **Diff engine** — `diff.js`: tokenizer, `lcs`, `diffLines`, `diffTokens`, line-pair similarity. Verify with a console test on the samples.
5. **Sections + classifier** — `classify.js`: `splitSections`, regex sets, `classifyChange`. Verify categories tag correctly on sample diff.
6. **Summary generation** — `summary.js`: `phraseChange`, `buildSummary`, grouping, counts, and the `generateLLMSummary` stub.
7. **Render Summary tab** — `app.js`: orchestrate diff→classify→summary, render grouped bullets with badges + counts + Material-only toggle.
8. **Render Side-by-side tab** — two-column highlighted HTML from the token-level diff; add highlight classes + material outline in `styles.css`; legend; synced scroll; bullet→view scroll sync.
9. **Persistence** — read/write `localStorage` (A/B text, active tab, toggle); restore on load; sample only on true first visit / after Clear.
10. **Edge states** — empty input message, identical-input clean state, large-input warning, Clear/Swap behavior.
11. **Polish + responsive pass** — mobile stacking, collapse-inputs toggle, dismissible banner, focus/keyboard accessibility, color-contrast check on highlights.
12. **Final verification** — open via `python -m http.server` AND via double-click `index.html` (file://) to confirm no-server operation; run through the full sample flow.

---

## 9. Stretch Ideas

- **Real LLM summary** behind the stub: paste-your-own-key field (stored only in localStorage), call a provider for richer "why it matters" narration, with the offline heuristic as fallback.
- **File upload** for `.txt` / `.md` / `.docx` (docx via a client-side parser) instead of paste.
- **Export** the summary + side-by-side to printable PDF or a shareable single-file HTML.
- **Risk scoring** — weight material categories (money/liability heavier) into an overall "change risk" score per section.
- **Three-way / version history** — compare against multiple prior versions; keep a local version log in localStorage.
- **Clause library matching** — flag when a standard clause (e.g. limitation of liability) was weakened relative to a saved "safe" template.
- **Word-level intra-sentence rename detection** to reduce noise (move/rename vs delete+add).
- **Shareable permalink** via URL hash (compressed) for small documents.
- **Accessibility / i18n** — screen-reader-friendly change list; support non-English contracts in the keyword sets.
