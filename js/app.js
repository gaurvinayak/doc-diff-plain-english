// app.js — Entry point: wiring, event handlers, state, localStorage, render orchestration
// Attaches to global App namespace. Must load after diff.js, classify.js, summary.js, samples.js.
(function (App) {
  'use strict';

  // ── State ──────────────────────────────────────────────────────────────────
  var state = {
    textA: '',
    textB: '',
    activeTab: 'summary',    // 'summary' | 'sidebyside'
    materialOnly: false,
    lastDiff: null,
    lastSummary: null,
    isSample: false
  };

  var LS_KEY = 'docDiff_v1';

  // ── DOM refs ───────────────────────────────────────────────────────────────
  var elTextA, elTextB, elCountA, elCountB;
  var elBtnCompare, elBtnSample, elBtnClear, elBtnSwap;
  var elBanner, elBannerDismiss;
  var elResults, elTabSummary, elTabSideBySide;
  var elSummaryPanel, elSideBySidePanel;
  var elToggleMaterial, elToggleInputs;
  var elCountsMaterial, elCountsMinor, elCountsSections;
  var elSummaryList, elSideBySideA, elSideBySideB;
  var elEmptyState, elLoadingBar;

  // ── Helpers ────────────────────────────────────────────────────────────────

  function wordCount(text) {
    if (!text.trim()) return 0;
    return text.trim().split(/\s+/).length;
  }

  function updateCount(el, text) {
    var wc = wordCount(text);
    var cc = text.length;
    el.textContent = cc.toLocaleString() + ' chars · ' + wc.toLocaleString() + ' words';
  }

  function saveState() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        textA: state.textA,
        textB: state.textB,
        activeTab: state.activeTab,
        materialOnly: state.materialOnly
      }));
    } catch (e) { /* quota exceeded — silently skip */ }
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        return saved;
      }
    } catch (e) {}
    return null;
  }

  function clearState() {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ── Tab switching ──────────────────────────────────────────────────────────

  function switchTab(tab) {
    state.activeTab = tab;
    elTabSummary.classList.toggle('active', tab === 'summary');
    elTabSideBySide.classList.toggle('active', tab === 'sidebyside');
    elSummaryPanel.style.display = tab === 'summary' ? '' : 'none';
    elSideBySidePanel.style.display = tab === 'sidebyside' ? '' : 'none';
    saveState();
  }

  // ── Rendering: Summary ─────────────────────────────────────────────────────

  function categoryBadge(cats) {
    if (!cats || cats.length === 0) return '';
    return cats.map(function (c) {
      return '<span class="badge badge-' + c.toLowerCase() + '">' + c + '</span>';
    }).join('');
  }

  function renderSummary(summary) {
    var counts = summary.counts;
    elCountsMaterial.textContent = counts.material + ' material change' + (counts.material !== 1 ? 's' : '');
    elCountsMinor.textContent = counts.minor + ' minor edit' + (counts.minor !== 1 ? 's' : '');
    elCountsSections.textContent = counts.sections + ' section' + (counts.sections !== 1 ? 's' : '') + ' affected';

    var groups = summary.groups;
    if (!groups || groups.length === 0) {
      elSummaryList.innerHTML = '';
      elEmptyState.style.display = '';
      return;
    }
    elEmptyState.style.display = 'none';

    var html = '';
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var hasMaterial = g.material.length > 0;
      var hasTrivial = g.trivial.length > 0 && !state.materialOnly;

      if (!hasMaterial && !hasTrivial) continue;

      html += '<div class="summary-section">';
      html += '<div class="summary-section-heading">' + escapeHtml(g.section) + '</div>';
      html += '<ul class="summary-bullets">';

      // Material first
      for (var j = 0; j < g.material.length; j++) {
        var b = g.material[j];
        html += '<li class="bullet material" id="' + b.id + '" data-id="' + b.id + '">';
        html += '<span class="bullet-flag">⚑</span>';
        html += '<span class="bullet-text">' + escapeHtml(b.sentence) + '</span>';
        html += categoryBadge(b.categories);
        html += '</li>';
      }

      // Trivial (if not filtered)
      if (!state.materialOnly) {
        if (g.trivial.length > 0) {
          if (g.material.length > 0) {
            html += '<li class="bullet trivial-header">Minor edits (' + g.trivial.length + '):</li>';
          }
          for (var k = 0; k < g.trivial.length; k++) {
            var b = g.trivial[k];
            html += '<li class="bullet trivial" id="' + b.id + '" data-id="' + b.id + '">';
            html += '<span class="bullet-text">' + escapeHtml(b.sentence) + '</span>';
            html += '</li>';
          }
        }
      }

      html += '</ul></div>';
    }

    if (html === '') {
      elEmptyState.style.display = '';
      elSummaryList.innerHTML = '';
    } else {
      elSummaryList.innerHTML = html;
      // Bullet click → scroll to side-by-side
      elSummaryList.querySelectorAll('.bullet[data-id]').forEach(function (el) {
        el.addEventListener('click', function () {
          var id = this.getAttribute('data-id');
          switchTab('sidebyside');
          setTimeout(function () {
            var target = document.getElementById('sbs-' + id);
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 50);
        });
      });
    }
  }

  // ── Rendering: Side-by-side ────────────────────────────────────────────────

  function wordDiffHtml(wordDiff, side) {
    // side: 'a' shows deletions+equals, 'b' shows insertions+equals
    var html = '';
    for (var i = 0; i < wordDiff.length; i++) {
      var op = wordDiff[i];
      var text = op.tokens.join(' ');
      if (op.type === 'equal') {
        html += escapeHtml(text);
      } else if (op.type === 'delete' && side === 'a') {
        html += '<mark class="del">' + escapeHtml(text) + '</mark>';
      } else if (op.type === 'insert' && side === 'b') {
        html += '<mark class="ins">' + escapeHtml(text) + '</mark>';
      }
      // skip the opposite-side tokens
    }
    return html || '&nbsp;';
  }

  function renderSideBySide(classifiedDiff, summary) {
    // Build a lookup from change id to bullet id for linking
    var idLookup = {};
    if (summary && summary.groups) {
      summary.groups.forEach(function (g) {
        g.material.concat(g.trivial).forEach(function (b) {
          idLookup[b.id] = b;
        });
      });
    }

    var htmlA = '';
    var htmlB = '';
    var currentSectionA = '';
    var currentSectionB = '';
    var changeIndex = 0;

    for (var i = 0; i < classifiedDiff.length; i++) {
      var item = classifiedDiff[i];
      var op = item.op;
      var cls = item.classification;
      var sHeading = item.section ? item.section.heading : '';

      // Section header
      if (sHeading && sHeading !== currentSectionA && op.type !== 'equal') {
        htmlA += '<div class="sbs-section-heading">' + escapeHtml(sHeading) + '</div>';
        htmlB += '<div class="sbs-section-heading">' + escapeHtml(sHeading) + '</div>';
        currentSectionA = sHeading;
        currentSectionB = sHeading;
      }

      if (op.type === 'equal') {
        var lineText = escapeHtml(op.lineA || '');
        if (App.Classify.detectHeading(op.lineA || '')) {
          htmlA += '<div class="sbs-line sbs-heading">' + lineText + '</div>';
          htmlB += '<div class="sbs-line sbs-heading">' + lineText + '</div>';
        } else {
          htmlA += '<div class="sbs-line">' + (lineText || '&nbsp;') + '</div>';
          htmlB += '<div class="sbs-line">' + (lineText || '&nbsp;') + '</div>';
        }
      } else if (op.type === 'delete') {
        var matClass = cls.material ? ' material' : '';
        var bulletId = 'chg-' + i;
        var dimClass = (state.materialOnly && !cls.material) ? ' dimmed' : '';
        htmlA += '<div class="sbs-line del' + matClass + dimClass + '" id="sbs-' + bulletId + '">';
        if (cls.material) htmlA += '<span class="sbs-flag">⚑</span>';
        htmlA += escapeHtml(op.lineA || '') + '</div>';
        htmlB += '<div class="sbs-line del-placeholder' + dimClass + '">&nbsp;</div>';
      } else if (op.type === 'insert') {
        var matClass = cls.material ? ' material' : '';
        var bulletId = 'chg-' + i;
        var dimClass = (state.materialOnly && !cls.material) ? ' dimmed' : '';
        htmlA += '<div class="sbs-line ins-placeholder' + dimClass + '">&nbsp;</div>';
        htmlB += '<div class="sbs-line ins' + matClass + dimClass + '" id="sbs-' + bulletId + '">';
        if (cls.material) htmlB += '<span class="sbs-flag">⚑</span>';
        htmlB += escapeHtml(op.lineB || '') + '</div>';
      } else if (op.type === 'change') {
        var matClass = cls.material ? ' material' : '';
        var bulletId = 'chg-' + i;
        var dimClass = (state.materialOnly && !cls.material) ? ' dimmed' : '';
        var wd = op.wordDiff || [];
        htmlA += '<div class="sbs-line chg' + matClass + dimClass + '" id="sbs-' + bulletId + '">';
        if (cls.material) htmlA += '<span class="sbs-flag">⚑</span>';
        htmlA += wordDiffHtml(wd, 'a') + '</div>';

        htmlB += '<div class="sbs-line chg' + matClass + dimClass + '">';
        if (cls.material) htmlB += '<span class="sbs-flag">⚑</span>';
        htmlB += wordDiffHtml(wd, 'b') + '</div>';
      }
    }

    elSideBySideA.innerHTML = htmlA || '<div class="sbs-empty">No content</div>';
    elSideBySideB.innerHTML = htmlB || '<div class="sbs-empty">No content</div>';

    // Synchronize scroll
    var syncing = false;
    function syncScroll(from, to) {
      if (syncing) return;
      syncing = true;
      to.scrollTop = from.scrollTop;
      syncing = false;
    }
    elSideBySideA.addEventListener('scroll', function () { syncScroll(elSideBySideA, elSideBySideB); });
    elSideBySideB.addEventListener('scroll', function () { syncScroll(elSideBySideB, elSideBySideA); });
  }

  // ── Core compare ──────────────────────────────────────────────────────────

  function runCompare() {
    var textA = elTextA.value;
    var textB = elTextB.value;

    if (!textA.trim() || !textB.trim()) {
      showError('Paste text into both versions to compare.');
      return;
    }

    if (textA.length + textB.length > 400000) {
      showWarning('Large input detected — diff may be slow. Processing…');
    }

    state.textA = textA;
    state.textB = textB;

    elLoadingBar.style.display = '';
    elResults.style.display = 'none';

    // Defer to allow the loading indicator to paint
    setTimeout(function () {
      try {
        var linesA = App.Diff.splitLines(textA);
        var linesB = App.Diff.splitLines(textB);
        var lineDiff = App.Diff.diffLines(linesA, linesB);
        var classified = App.Classify.classifyDiff(lineDiff, textA, textB);
        var summary = App.Summary.buildSummary(classified);

        state.lastDiff = classified;
        state.lastSummary = summary;

        renderSummary(summary);
        renderSideBySide(classified, summary);

        elResults.style.display = 'block';
        elLoadingBar.style.display = 'none';

        // Show empty state if no differences
        var anyChange = classified.some(function (c) { return c.op.type !== 'equal'; });
        if (!anyChange) {
          elEmptyState.style.display = '';
        }

        switchTab(state.activeTab);
        saveState();
      } catch (e) {
        elLoadingBar.style.display = 'none';
        showError('An error occurred during diff: ' + e.message);
        console.error(e);
      }
    }, 30);
  }

  // ── Error / warning display ────────────────────────────────────────────────

  function showError(msg) {
    var el = document.getElementById('error-msg');
    if (el) {
      el.textContent = msg;
      el.style.display = '';
      setTimeout(function () { el.style.display = 'none'; }, 6000);
    }
  }

  function showWarning(msg) {
    var el = document.getElementById('warning-msg');
    if (el) {
      el.textContent = msg;
      el.style.display = '';
      setTimeout(function () { el.style.display = 'none'; }, 8000);
    }
  }

  // ── Load sample ───────────────────────────────────────────────────────────

  function loadSample() {
    elTextA.value = App.SAMPLE_A;
    elTextB.value = App.SAMPLE_B;
    state.isSample = true;
    updateCount(elCountA, App.SAMPLE_A);
    updateCount(elCountB, App.SAMPLE_B);
    elBanner.style.display = '';
    runCompare();
  }

  // ── Event wiring ──────────────────────────────────────────────────────────

  function init() {
    elTextA = document.getElementById('text-a');
    elTextB = document.getElementById('text-b');
    elCountA = document.getElementById('count-a');
    elCountB = document.getElementById('count-b');
    elBtnCompare = document.getElementById('btn-compare');
    elBtnSample = document.getElementById('btn-sample');
    elBtnClear = document.getElementById('btn-clear');
    elBtnSwap = document.getElementById('btn-swap');
    elBanner = document.getElementById('sample-banner');
    elBannerDismiss = document.getElementById('banner-dismiss');
    elResults = document.getElementById('results');
    elTabSummary = document.getElementById('tab-summary');
    elTabSideBySide = document.getElementById('tab-sidebyside');
    elSummaryPanel = document.getElementById('panel-summary');
    elSideBySidePanel = document.getElementById('panel-sidebyside');
    elToggleMaterial = document.getElementById('toggle-material');
    elToggleInputs = document.getElementById('toggle-inputs');
    elCountsMaterial = document.getElementById('counts-material');
    elCountsMinor = document.getElementById('counts-minor');
    elCountsSections = document.getElementById('counts-sections');
    elSummaryList = document.getElementById('summary-list');
    elSideBySideA = document.getElementById('sbs-col-a');
    elSideBySideB = document.getElementById('sbs-col-b');
    elEmptyState = document.getElementById('empty-state');
    elLoadingBar = document.getElementById('loading-bar');

    // Live word counts
    elTextA.addEventListener('input', function () { updateCount(elCountA, elTextA.value); });
    elTextB.addEventListener('input', function () { updateCount(elCountB, elTextB.value); });

    // Buttons
    elBtnCompare.addEventListener('click', function () {
      state.isSample = false;
      elBanner.style.display = 'none';
      runCompare();
    });

    elBtnSample.addEventListener('click', loadSample);

    elBtnClear.addEventListener('click', function () {
      elTextA.value = '';
      elTextB.value = '';
      state.textA = '';
      state.textB = '';
      updateCount(elCountA, '');
      updateCount(elCountB, '');
      elResults.style.display = 'none';
      elBanner.style.display = 'none';
      clearState();
    });

    elBtnSwap.addEventListener('click', function () {
      var tmp = elTextA.value;
      elTextA.value = elTextB.value;
      elTextB.value = tmp;
      updateCount(elCountA, elTextA.value);
      updateCount(elCountB, elTextB.value);
    });

    elBannerDismiss.addEventListener('click', function () {
      elBanner.style.display = 'none';
    });

    // Tabs
    elTabSummary.addEventListener('click', function () { switchTab('summary'); });
    elTabSideBySide.addEventListener('click', function () { switchTab('sidebyside'); });

    // Material toggle
    elToggleMaterial.addEventListener('change', function () {
      state.materialOnly = elToggleMaterial.checked;
      if (state.lastDiff && state.lastSummary) {
        renderSummary(state.lastSummary);
        renderSideBySide(state.lastDiff, state.lastSummary);
      }
      saveState();
    });

    // Collapse inputs toggle
    if (elToggleInputs) {
      elToggleInputs.addEventListener('click', function () {
        var inputPanel = document.getElementById('input-panel');
        var collapsed = inputPanel.classList.toggle('collapsed');
        elToggleInputs.textContent = collapsed ? '▼ Show inputs' : '▲ Hide inputs';
      });
    }

    // ── Restore or load sample on first visit ──────────────────────────────
    var saved = loadState();
    if (saved && (saved.textA || saved.textB)) {
      elTextA.value = saved.textA || '';
      elTextB.value = saved.textB || '';
      state.activeTab = saved.activeTab || 'summary';
      state.materialOnly = !!saved.materialOnly;
      elToggleMaterial.checked = state.materialOnly;
      updateCount(elCountA, elTextA.value);
      updateCount(elCountB, elTextB.value);
      // Auto-run restored session
      if (saved.textA && saved.textB) runCompare();
    } else {
      // First visit — load sample
      loadSample();
    }
  }

  // Start on DOMContentLoaded
  document.addEventListener('DOMContentLoaded', init);

  App.runCompare = runCompare;
  App.loadSample = loadSample;

})(window.App = window.App || {});
