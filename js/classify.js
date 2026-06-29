// classify.js — Section splitter + material-change classifier
// Pure functions, no DOM. Attaches to global App namespace.
(function (App) {

  // ── Regex sets for material-change detection ──────────────────────────────

  var RX_MONEY = /(\$[\d,]+(?:\.\d+)?|€[\d,]+(?:\.\d+)?|£[\d,]+(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:USD|EUR|GBP|dollars?|euros?)\b)/i;
  var RX_MONEY_CONTEXT = /\b(fee|price|cost|payment|salary|wage|compensation|invoice|charge|rate|amount)\b/i;
  var RX_DATE = /(\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b)/i;
  var RX_DATE_CONTEXT = /\b(deadline|term|expire|expir|renew|effective|commence|terminat)\b/i;
  var RX_DAYS_MONTHS = /\b(\d+)\s+(days?|months?|years?|weeks?)\b/i;
  var RX_PERCENT = /\d+(?:\.\d+)?\s*%|\bpercent\b/i;
  var RX_NUMBER = /\b\d+(?:[,\.]\d+)?\b/;
  var RX_OBLIGATION = /\b(shall|must|may not|required|terminate|termination|fee|liability|indemnif|warrant|penalty|breach|confidential|governing\s+law|obligation|restrict|prohibit|mandatory)\b/i;

  /**
   * Detect heading lines using plan heuristics.
   * Returns the heading text or null.
   */
  function detectHeading(line) {
    var trimmed = line.trim();
    if (!trimmed) return null;
    // Markdown headings
    if (/^#{1,3}\s+\S/.test(trimmed)) return trimmed.replace(/^#+\s*/, '');
    // Numbered clause: 1. or 1.2. or 3)
    if (/^\d+(\.\d+)*[\.\)]\s+\S/.test(trimmed)) return trimmed;
    // ALL-CAPS short line (≤ 8 words, mostly uppercase, no sentence-ending period in middle)
    var words = trimmed.split(/\s+/);
    if (words.length <= 8) {
      var upCount = words.filter(function (w) { return w === w.toUpperCase() && /[A-Z]/.test(w); }).length;
      if (upCount >= Math.ceil(words.length * 0.6) && upCount >= 2) return trimmed;
    }
    return null;
  }

  /**
   * Split text into sections [{heading, body, startLine, endLine}].
   * Fallback: one section "Document".
   */
  function splitSections(text) {
    var lines = text.split(/\r?\n/);
    var sections = [];
    var currentHeading = null;
    var currentBody = [];
    var currentStart = 0;

    for (var i = 0; i < lines.length; i++) {
      var h = detectHeading(lines[i]);
      if (h !== null && lines[i].trim() !== '') {
        if (currentHeading !== null || currentBody.some(function (l) { return l.trim(); })) {
          sections.push({
            heading: currentHeading || 'Preamble',
            body: currentBody.join('\n'),
            startLine: currentStart,
            endLine: i - 1
          });
        }
        currentHeading = h;
        currentBody = [];
        currentStart = i;
      } else {
        currentBody.push(lines[i]);
      }
    }
    // Last section
    sections.push({
      heading: currentHeading || (sections.length === 0 ? 'Document' : 'Remainder'),
      body: currentBody.join('\n'),
      startLine: currentStart,
      endLine: lines.length - 1
    });

    if (sections.length === 0) {
      sections.push({ heading: 'Document', body: text, startLine: 0, endLine: lines.length - 1 });
    }
    return sections;
  }

  /**
   * Extract a representative text snippet (first N words).
   */
  function snippet(text, maxWords) {
    if (!text) return '';
    maxWords = maxWords || 12;
    var words = text.trim().split(/\s+/);
    var s = words.slice(0, maxWords).join(' ');
    if (words.length > maxWords) s += '…';
    return s;
  }

  /**
   * Classify a single line-diff op.
   * Returns {material: bool, categories: [...], oldText, newText, oldSnippet, newSnippet}
   */
  function classifyChange(op) {
    var oldText = (op.lineA || '').trim();
    var newText = (op.lineB || '').trim();
    var combined = oldText + ' ' + newText;
    var categories = [];
    var material = false;

    // Whole clause deleted
    if (op.type === 'delete' && oldText.length > 20) {
      categories.push('Deleted');
      material = true;
    }
    // Whole clause added
    if (op.type === 'insert' && newText.length > 20) {
      categories.push('Added');
      material = true;
    }

    if (op.type === 'change' || op.type === 'delete' || op.type === 'insert') {
      // Money
      if (RX_MONEY.test(combined) || (RX_NUMBER.test(combined) && RX_MONEY_CONTEXT.test(combined))) {
        categories.push('Money');
        material = true;
      }
      // Date / deadline
      if (RX_DATE.test(combined) || RX_DATE_CONTEXT.test(combined)) {
        categories.push('Date');
        material = true;
      }
      // Days/months/years duration
      if (RX_DAYS_MONTHS.test(combined)) {
        categories.push('Date');
        if (categories.indexOf('Date') < categories.length - 1) {
          // already added
        }
        material = true;
      }
      // Percent
      if (RX_PERCENT.test(combined)) {
        categories.push('Percent');
        material = true;
      }
      // Obligation/risk keywords
      if (RX_OBLIGATION.test(combined)) {
        categories.push('Obligation');
        material = true;
      }
      // Standalone number changes (if not already caught)
      if (!material && RX_NUMBER.test(combined)) {
        // Only flag if the number actually changed between old and new
        var oldNums = (oldText.match(/\d+(?:[,\.]\d+)?/g) || []).join(',');
        var newNums = (newText.match(/\d+(?:[,\.]\d+)?/g) || []).join(',');
        if (oldNums !== newNums) {
          categories.push('Number');
          material = true;
        }
      }
    }

    // De-duplicate categories
    var seen = {};
    categories = categories.filter(function (c) {
      if (seen[c]) return false;
      seen[c] = true;
      return true;
    });

    return {
      material: material,
      categories: categories,
      oldText: oldText,
      newText: newText,
      oldSnippet: snippet(oldText),
      newSnippet: snippet(newText)
    };
  }

  /**
   * Find which section a line index belongs to.
   */
  function findSection(lineIndex, sections) {
    for (var i = sections.length - 1; i >= 0; i--) {
      if (lineIndex >= sections[i].startLine) return sections[i];
    }
    return sections[0] || { heading: 'Document' };
  }

  /**
   * Main entry: given line-level diff ops and both texts,
   * return classified diff [{op, classification, section, lineIndex}].
   */
  function classifyDiff(lineDiff, textA, textB) {
    var sectionsA = splitSections(textA);
    var sectionsB = splitSections(textB);
    var classified = [];
    var lineIndexA = 0, lineIndexB = 0;

    for (var i = 0; i < lineDiff.length; i++) {
      var op = lineDiff[i];
      var classification = classifyChange(op);
      var section;
      if (op.type === 'delete') {
        section = findSection(lineIndexA, sectionsA);
        lineIndexA++;
      } else if (op.type === 'insert') {
        section = findSection(lineIndexB, sectionsB);
        lineIndexB++;
      } else {
        // equal or change — use A for section attribution
        section = findSection(lineIndexA, sectionsA);
        lineIndexA++;
        lineIndexB++;
      }

      if (op.type !== 'equal' || true) { // include equal for side-by-side
        classified.push({
          op: op,
          classification: classification,
          section: section,
          lineIndexA: lineIndexA - (op.type !== 'insert' ? 1 : 0),
          lineIndexB: lineIndexB - (op.type !== 'delete' ? 1 : 0)
        });
      }
    }
    return classified;
  }

  // Export
  App.Classify = {
    splitSections: splitSections,
    classifyChange: classifyChange,
    classifyDiff: classifyDiff,
    detectHeading: detectHeading
  };

})(window.App = window.App || {});
