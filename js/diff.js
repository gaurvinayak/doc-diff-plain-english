// diff.js — LCS-based diff engine (line-level + word-level)
// Pure functions, no DOM. Attaches to global App namespace.
(function (App) {

  /**
   * Tokenize a string into word-level tokens.
   * Keeps currency symbols, digits, punctuation as meaningful tokens.
   */
  function tokenizeWords(text) {
    if (!text) return [];
    // Split on whitespace, keep each token; also split on boundary between word chars and punct
    // We keep $, %, digits, decimal points together as single tokens
    var tokens = [];
    var re = /(\$[\d,]+(?:\.\d+)?|\d+(?:\.\d+)?%?|[A-Za-z]+(?:'[A-Za-z]+)*|[^\s\w]|\s+)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m[0].trim() !== '') {
        tokens.push(m[0]);
      }
    }
    return tokens;
  }

  /**
   * Split text into lines, preserving empty lines.
   */
  function splitLines(text) {
    return text.split(/\r?\n/);
  }

  /**
   * Compute LCS length table for two token arrays.
   * For performance, cap at MAX_SIZE tokens per side.
   */
  var MAX_LCS_SIZE = 800;

  function lcsTable(a, b) {
    var la = Math.min(a.length, MAX_LCS_SIZE);
    var lb = Math.min(b.length, MAX_LCS_SIZE);
    // Use flat Int32Array for speed
    var dp = new Int32Array((la + 1) * (lb + 1));
    for (var i = 1; i <= la; i++) {
      for (var j = 1; j <= lb; j++) {
        if (a[i - 1] === b[j - 1]) {
          dp[i * (lb + 1) + j] = dp[(i - 1) * (lb + 1) + (j - 1)] + 1;
        } else {
          var up = dp[(i - 1) * (lb + 1) + j];
          var left = dp[i * (lb + 1) + (j - 1)];
          dp[i * (lb + 1) + j] = up > left ? up : left;
        }
      }
    }
    return { dp: dp, la: la, lb: lb };
  }

  /**
   * Backtrack LCS table to produce edit script.
   * Returns array of {type: 'equal'|'insert'|'delete', tokens: [...]}
   */
  function backtrackLCS(a, b, dp, la, lb) {
    var ops = [];
    var i = la, j = lb;
    var lb1 = lb + 1;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
        ops.push({ type: 'equal', tokens: [a[i - 1]] });
        i--; j--;
      } else if (j > 0 && (i === 0 || dp[i * lb1 + (j - 1)] >= dp[(i - 1) * lb1 + j])) {
        ops.push({ type: 'insert', tokens: [b[j - 1]] });
        j--;
      } else {
        ops.push({ type: 'delete', tokens: [a[i - 1]] });
        i--;
      }
    }
    ops.reverse();
    return mergeOps(ops);
  }

  /**
   * Merge consecutive ops of the same type.
   */
  function mergeOps(ops) {
    var result = [];
    for (var k = 0; k < ops.length; k++) {
      var op = ops[k];
      if (result.length > 0 && result[result.length - 1].type === op.type) {
        result[result.length - 1].tokens = result[result.length - 1].tokens.concat(op.tokens);
      } else {
        result.push({ type: op.type, tokens: op.tokens.slice() });
      }
    }
    return result;
  }

  /**
   * Diff two token arrays (word level).
   * Returns array of {type, tokens}.
   */
  function diffTokens(a, b) {
    if (a.length === 0 && b.length === 0) return [];
    if (a.length === 0) return [{ type: 'insert', tokens: b }];
    if (b.length === 0) return [{ type: 'delete', tokens: a }];
    var t = lcsTable(a, b);
    return backtrackLCS(a, b, t.dp, t.la, t.lb);
  }

  /**
   * Compute Jaccard similarity between two token sets.
   */
  function jaccardSimilarity(a, b) {
    var setA = {}, setB = {};
    for (var i = 0; i < a.length; i++) setA[a[i]] = true;
    for (var j = 0; j < b.length; j++) setB[b[j]] = true;
    var intersection = 0, union = 0;
    for (var k in setA) {
      if (setB[k]) intersection++;
    }
    union = Object.keys(setA).length + Object.keys(setB).length - intersection;
    if (union === 0) return 1;
    return intersection / union;
  }

  /**
   * Diff two arrays of lines.
   * Returns array of line-level diff ops.
   * Each op: {type: 'equal'|'insert'|'delete'|'change', lineA, lineB, wordDiff}
   */
  function diffLines(linesA, linesB) {
    var la = Math.min(linesA.length, MAX_LCS_SIZE);
    var lb = Math.min(linesB.length, MAX_LCS_SIZE);
    var t = lcsTable(linesA, linesB);
    var dp = t.dp, la2 = t.la, lb2 = t.lb;
    var rawOps = backtrackLCS(linesA, linesB, dp, la2, lb2);

    // Now pair up deletes with inserts where similarity >= 0.4 → 'change'
    var result = [];
    var i = 0;
    while (i < rawOps.length) {
      var op = rawOps[i];
      if (op.type === 'delete' && i + 1 < rawOps.length && rawOps[i + 1].type === 'insert') {
        var delTokens = tokenizeWords(op.tokens.join('\n'));
        var insTokens = tokenizeWords(rawOps[i + 1].tokens.join('\n'));
        var sim = jaccardSimilarity(delTokens, insTokens);
        if (sim >= 0.35 && delTokens.length > 0 && insTokens.length > 0) {
          // Pair as a 'change'
          var wd = diffTokens(delTokens, insTokens);
          result.push({
            type: 'change',
            lineA: op.tokens.join('\n'),
            lineB: rawOps[i + 1].tokens.join('\n'),
            wordDiff: wd
          });
          i += 2;
          continue;
        }
      }
      if (op.type === 'equal') {
        for (var j = 0; j < op.tokens.length; j++) {
          result.push({ type: 'equal', lineA: op.tokens[j], lineB: op.tokens[j] });
        }
      } else if (op.type === 'delete') {
        for (var j = 0; j < op.tokens.length; j++) {
          result.push({ type: 'delete', lineA: op.tokens[j], lineB: null });
        }
      } else if (op.type === 'insert') {
        for (var j = 0; j < op.tokens.length; j++) {
          result.push({ type: 'insert', lineA: null, lineB: op.tokens[j] });
        }
      }
      i++;
    }
    return result;
  }

  // Export
  App.Diff = {
    tokenizeWords: tokenizeWords,
    splitLines: splitLines,
    diffTokens: diffTokens,
    diffLines: diffLines,
    jaccardSimilarity: jaccardSimilarity
  };

})(window.App = window.App || {});
