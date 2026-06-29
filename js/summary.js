// summary.js — Plain-English bullet generation + LLM stub
// Attaches to global App namespace.
(function (App) {

  /**
   * Extract a numeric value from text for direction comparison.
   */
  function extractNumber(text) {
    if (!text) return null;
    // Currency first: $1,234.56
    var m = text.match(/\$?([\d,]+(?:\.\d+)?)/);
    if (m) return parseFloat(m[1].replace(/,/g, ''));
    return null;
  }

  /**
   * Determine change direction for numeric values.
   */
  function numericDirection(oldVal, newVal) {
    if (oldVal === null || newVal === null) return 'changed';
    if (newVal > oldVal) return 'increased';
    if (newVal < oldVal) return 'decreased';
    return 'changed';
  }

  /**
   * Infer a label for the changed item from surrounding text (nearest noun phrase).
   * Falls back to "The value" if nothing found.
   */
  function inferLabel(text) {
    if (!text) return 'The value';
    // Look for common contract nouns
    var nouns = [
      'late fee', 'monthly fee', 'annual fee', 'fee', 'payment', 'cost', 'price',
      'initial term', 'term', 'notice period', 'termination notice', 'notice',
      'price increase', 'cap', 'rate', 'liability', 'penalty', 'deposit',
      'threshold', 'limit', 'amount'
    ];
    var lower = text.toLowerCase();
    for (var i = 0; i < nouns.length; i++) {
      if (lower.indexOf(nouns[i]) !== -1) {
        return 'The ' + nouns[i];
      }
    }
    return 'The value';
  }

  /**
   * Generate a plain-English sentence for a classified change.
   */
  function phraseChange(item) {
    var cls = item.classification;
    var section = item.section ? item.section.heading : 'the document';
    var oldT = cls.oldText;
    var newT = cls.newText;
    var cats = cls.categories;

    // Deleted clause
    if (item.op.type === 'delete' && cats.indexOf('Deleted') !== -1) {
      return 'A clause was removed: "' + (cls.oldSnippet || oldT.slice(0, 80)) + '"';
    }
    // Added clause
    if (item.op.type === 'insert' && cats.indexOf('Added') !== -1) {
      return 'A new clause was added: "' + (cls.newSnippet || newT.slice(0, 80)) + '"';
    }

    // Money change
    if (cats.indexOf('Money') !== -1 && item.op.type === 'change') {
      var oldMoney = oldT.match(/\$[\d,]+(?:\.\d+)?/);
      var newMoney = newT.match(/\$[\d,]+(?:\.\d+)?/);
      if (oldMoney && newMoney) {
        var label = inferLabel(oldT);
        var oldN = extractNumber(oldMoney[0]);
        var newN = extractNumber(newMoney[0]);
        var dir = numericDirection(oldN, newN);
        return label + ' ' + dir + ' from ' + oldMoney[0] + ' to ' + newMoney[0] + '.';
      }
    }

    // Percent change
    if (cats.indexOf('Percent') !== -1 && item.op.type === 'change') {
      var oldPct = oldT.match(/\d+(?:\.\d+)?\s*%/);
      var newPct = newT.match(/\d+(?:\.\d+)?\s*%/);
      if (oldPct && newPct) {
        var label = inferLabel(oldT);
        var oldN = parseFloat(oldPct[0]);
        var newN = parseFloat(newPct[0]);
        var dir = numericDirection(oldN, newN);
        return label + ' ' + dir + ' from ' + oldPct[0] + ' to ' + newPct[0] + '.';
      }
    }

    // Date / duration change
    if (cats.indexOf('Date') !== -1 && item.op.type === 'change') {
      // Duration (e.g. 12 months → 24 months)
      var oldDur = oldT.match(/\b(\d+)\s+(days?|months?|years?|weeks?)\b/i);
      var newDur = newT.match(/\b(\d+)\s+(days?|months?|years?|weeks?)\b/i);
      if (oldDur && newDur) {
        var label = inferLabel(oldT);
        var oldN = parseInt(oldDur[1]);
        var newN = parseInt(newDur[1]);
        var dir = numericDirection(oldN, newN);
        return label + ' ' + dir + ' from ' + oldDur[0] + ' to ' + newDur[0] + '.';
      }
      // Calendar date
      var oldDate = oldT.match(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/);
      var newDate = newT.match(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/);
      if (oldDate && newDate) {
        return 'The date changed from ' + oldDate[0] + ' to ' + newDate[0] + '.';
      }
    }

    // Obligation/risk language change
    if (cats.indexOf('Obligation') !== -1 && item.op.type === 'change') {
      return 'Obligation language changed in ' + section + ': "' +
        (cls.oldSnippet || oldT.slice(0, 60)) + '" → "' +
        (cls.newSnippet || newT.slice(0, 60)) + '"';
    }

    // Generic modification fallback
    if (item.op.type === 'change') {
      return 'In ' + section + ', "' + (cls.oldSnippet || oldT.slice(0, 50)) +
        '" was changed to "' + (cls.newSnippet || newT.slice(0, 50)) + '".';
    }

    // Fallback for inserts/deletes not already handled
    if (item.op.type === 'insert') {
      return 'New text added in ' + section + ': "' + (cls.newSnippet || newT.slice(0, 80)) + '"';
    }
    if (item.op.type === 'delete') {
      return 'Text removed from ' + section + ': "' + (cls.oldSnippet || oldT.slice(0, 80)) + '"';
    }

    return 'A change was made in ' + section + '.';
  }

  /**
   * Build grouped summary from classified diff.
   * Returns {groups: [{section, material: [...], trivial: [...]}], counts: {material, minor, sections}}
   */
  function buildSummary(classifiedDiff) {
    var sectionMap = {};
    var sectionOrder = [];
    var materialCount = 0;
    var trivialCount = 0;

    for (var i = 0; i < classifiedDiff.length; i++) {
      var item = classifiedDiff[i];
      if (item.op.type === 'equal') continue;

      var sHeading = item.section ? item.section.heading : 'Document';
      if (!sectionMap[sHeading]) {
        sectionMap[sHeading] = { section: sHeading, material: [], trivial: [] };
        sectionOrder.push(sHeading);
      }

      var cls = item.classification;
      var sentence = phraseChange(item);

      var bullet = {
        sentence: sentence,
        categories: cls.categories,
        material: cls.material,
        item: item,
        id: 'chg-' + i
      };

      if (cls.material) {
        sectionMap[sHeading].material.push(bullet);
        materialCount++;
      } else {
        sectionMap[sHeading].trivial.push(bullet);
        trivialCount++;
      }
    }

    var groups = sectionOrder.map(function (h) { return sectionMap[h]; })
      .filter(function (g) { return g.material.length > 0 || g.trivial.length > 0; });

    var sectionsAffected = groups.length;

    return {
      groups: groups,
      counts: {
        material: materialCount,
        minor: trivialCount,
        sections: sectionsAffected
      }
    };
  }

  // ── LLM STUB ──────────────────────────────────────────────────────────────
  // STUB: Real LLM summary. No network call in MVP.
  // To enable: POST structuredDiff to your LLM endpoint with a prompt like:
  //   "Summarize these contract changes for a non-lawyer; flag material ones."
  // The function signature and return shape are stable — swap the body only.
  // For MVP, falls back to local heuristic summary so the app is fully offline.
  async function generateLLMSummary(classifiedDiff, options) {
    // options = { apiKey: '...', model: 'claude-3-haiku', endpoint: '...' }
    // FUTURE: if (options && options.apiKey) {
    //   const payload = { diff: classifiedDiff, prompt: '...' };
    //   const resp = await fetch(options.endpoint, { method:'POST', body: JSON.stringify(payload), ... });
    //   return await resp.json();
    // }
    // Offline fallback:
    return buildSummary(classifiedDiff);
  }
  // ── END LLM STUB ──────────────────────────────────────────────────────────

  // Export
  App.Summary = {
    buildSummary: buildSummary,
    phraseChange: phraseChange,
    generateLLMSummary: generateLLMSummary
  };

})(window.App = window.App || {});
