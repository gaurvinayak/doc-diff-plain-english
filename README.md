# DocDiff — Plain-English Document Diff

Compare two versions of a contract, policy, or spec and get a plain-English summary of what materially changed (numbers, dates, obligations) versus trivial edits, with a side-by-side highlighted view. Runs fully offline using an LCS diff and keyword classification — no paid API required. A clearly-marked LLM stub in `js/summary.js` is the upgrade path when you want AI-generated narration.

---

## Screenshot

![DocDiff screenshot](screenshot.png)

---

## Setup & Run

Option A — open `index.html` directly in your browser.

Option B (recommended) — from this folder run `python -m http.server 8000` then open http://localhost:8000 (or use `npx serve`).

All data stays in your browser via localStorage — no account, no backend.

---

## Problem

Reviewing two versions of a contract via raw redlines is exhausting and error-prone. Track-changes diffs show *every* character that moved, drowning you in trivial wording edits while burying the handful of changes that actually matter: a payment amount that went up, a deadline that shifted, an obligation that was deleted, a liability cap that was loosened.

**DocDiff answers two questions instantly:**
1. **WHAT changed?** — grouped by section, deduplicated, readable.
2. **WHY does it matter?** — material changes (money, dates, %, obligations, deleted/added clauses) flagged and separated from cosmetic edits.

---

## Features

- **LCS-based diff engine** — word-level and line-level Longest Common Subsequence diff, implemented in vanilla JS
- **Material-change classifier** — heuristics tag each change as Material (numbers, currency, dates, %, risk keywords) or Trivial (pure wording)
- **Plain-English summary** — auto-generated bullets grouped by document section, phrased as human sentences ("The late fee increased from $50 to $150.")
- **Side-by-side highlighted view** — two synchronized columns with insertions/deletions/changes color-coded; material spans get a stronger highlight + flag icon
- **Section grouping** — documents split into sections by numbered clauses and ALL-CAPS headers
- **Material-only toggle** — filter to see only the changes that matter
- **localStorage persistence** — last-pasted A/B text and active view restored on reload
- **LLM stub** — clearly marked insertion point in `js/summary.js` where a real LLM API call would plug in
- **Sample contract preloaded** — works on first open with zero input

---

## How to Run

See **[Setup & Run](#setup--run)** above.

---

## How It Works

### File structure
```
index.html      App shell, layout, tab structure
styles.css      All styling: layout, diff highlight colors, badges
js/
  app.js        Entry point: event handlers, state, localStorage, render
  diff.js       LCS diff engine (line + word level); tokenization
  classify.js   Material vs trivial classification; section splitting
  summary.js    Plain-English bullet generation; LLM stub
  samples.js    Preloaded sample MSA v1 + v2
```

### Diff algorithm
1. Split both documents into lines, then detect section boundaries.
2. Run LCS at **line granularity** to align unchanged lines and detect inserted/deleted lines.
3. For changed line pairs (Jaccard similarity ≥ 0.35), run **word-level LCS** to produce inline insert/delete/equal spans — this drives the highlighted side-by-side and "from X to Y" phrasing.

### Material-change classifier
Each change is tested against regex sets for:
- **Money** — `$`, `€`, `£`, or numbers near fee/price/cost/payment
- **Date/Deadline** — date patterns, month names, durations (N days/months/years)
- **Percent** — `%` or "percent"
- **Obligation/Risk** — shall, must, terminate, liability, indemnif*, warrant*, breach, confidential…
- **Deleted clause / Added clause** — whole lines present in one version only

Anything matching any category is **Material**; everything else is **Trivial**.

### LLM stub
`js/summary.js` contains a clearly-commented `generateLLMSummary()` async function. The MVP body falls back to the local heuristic summary. To enable real LLM narration, swap the function body to POST the structured diff to your LLM endpoint — no other files need changing.

---

## Limitations

- Diff is **line-based first** — very long single paragraphs with no newlines may produce coarser results.
- Section detection relies on numbered headings or ALL-CAPS lines; free-form prose documents may all fall into one "Document" section.
- LCS table is capped at 800 tokens/lines per side for performance; very large inputs are chunked by this limit.
- No file upload — paste only in the MVP.
- No real LLM narration — the stub always returns the local heuristic summary.

---

## Roadmap

- Real LLM summary behind the stub (paste-your-own API key, stored only in localStorage)
- File upload for `.txt` / `.md` / `.docx`
- Export summary + side-by-side to printable PDF or shareable single-file HTML
- Risk scoring — weight material categories into an overall "change risk" score per section
- Three-way / version history comparison
- Clause library matching — flag when a standard clause was weakened vs a saved template
- Shareable permalink via URL hash (compressed) for small documents

---

## License

MIT License. Free to use, modify, and distribute.

---

*Built with zero dependencies — vanilla HTML, CSS, and JavaScript.*
