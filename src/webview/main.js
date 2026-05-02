// @ts-nocheck
/**
 * ContextLens Sidebar Webview Script
 *
 * Listens for pipelineResult messages from the extension host and renders
 * four UI panels: Context Sources, Token Breakdown, Optimization Results,
 * and Final Context Preview.
 *
 * Uses plain HTML/CSS/JS — no framework.
 */

(function () {
  // Acquire the VS Code API for messaging
  // eslint-disable-next-line no-undef
  const vscode = acquireVsCodeApi();

  /** Source label icons */
  const SOURCE_ICONS = {
    selection: "✂️",
    active_file: "📄",
    open_file: "📂",
  };

  /** Source label display names */
  const SOURCE_LABELS = {
    selection: "Selection",
    active_file: "Active File",
    open_file: "Open File",
  };

  /**
   * Escapes HTML special characters to prevent XSS.
   * @param {string} text
   * @returns {string}
   */
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Renders the Context Sources panel.
   * @param {Array} sources
   * @param {Array} chunks
   */
  function renderContextSources(sources, chunks) {
    const container = document.getElementById("sources-list");
    if (!container) return;

    // Compute token count per source by summing chunk tokens
    const tokensBySource = {};
    for (const chunk of chunks) {
      const key = chunk.sourceLabel + ":" + chunk.filePath;
      tokensBySource[key] = (tokensBySource[key] || 0) + chunk.tokenCount;
    }

    let html = "";
    for (const source of sources) {
      const key = source.label + ":" + source.filePath;
      const tokens = tokensBySource[key] || 0;
      const icon = SOURCE_ICONS[source.label] || "📄";
      const labelClass = source.label;
      const labelText = SOURCE_LABELS[source.label] || source.label;
      const fileName = source.filePath.split("/").pop() || source.filePath;

      html += '<div class="source-item">'
        + '<span class="source-icon">' + icon + "</span>"
        + '<span class="source-label ' + labelClass + '">' + escapeHtml(labelText) + "</span>"
        + '<span class="source-path" title="' + escapeHtml(source.filePath) + '">' + escapeHtml(fileName) + "</span>"
        + '<span class="source-tokens">' + tokens + " tokens</span>"
        + "</div>";
    }

    container.innerHTML = html;
  }

  /**
   * Renders the Token Breakdown panel.
   * @param {Array} sources
   * @param {Array} chunks
   */
  function renderTokenBreakdown(sources, chunks) {
    const totalEl = document.getElementById("token-total");
    const barsEl = document.getElementById("token-bars");
    if (!totalEl || !barsEl) return;

    // Compute total tokens
    let totalTokens = 0;
    for (const chunk of chunks) {
      totalTokens += chunk.tokenCount;
    }

    totalEl.innerHTML = '<div class="token-total">'
      + totalTokens + " <span>total tokens</span></div>";

    // Compute per-source tokens
    const sourceTokens = [];
    for (const source of sources) {
      let tokens = 0;
      for (const chunk of chunks) {
        if (chunk.sourceLabel === source.label && chunk.filePath === source.filePath) {
          tokens += chunk.tokenCount;
        }
      }
      sourceTokens.push({
        label: SOURCE_LABELS[source.label] || source.label,
        filePath: source.filePath,
        tokens: tokens,
        percentage: totalTokens > 0 ? ((tokens / totalTokens) * 100) : 0,
      });
    }

    let html = "";
    for (const item of sourceTokens) {
      const fileName = item.filePath.split("/").pop() || item.filePath;
      html += '<div class="token-bar-row">'
        + '<span class="token-bar-label" title="' + escapeHtml(item.filePath) + '">' + escapeHtml(fileName) + "</span>"
        + '<div class="token-bar-track"><div class="token-bar-fill" style="width:' + item.percentage.toFixed(1) + '%"></div></div>'
        + '<span class="token-bar-value">' + item.tokens + " (" + item.percentage.toFixed(1) + "%)</span>"
        + "</div>";
    }

    barsEl.innerHTML = html;
  }

  /**
   * Renders the Optimization Results panel.
   * @param {Array} chunks
   */
  function renderOptimizationResults(chunks) {
    const summaryEl = document.getElementById("optimization-summary");
    const listEl = document.getElementById("chunks-list");
    if (!summaryEl || !listEl) return;

    // Count per classification
    let keepCount = 0;
    let compressCount = 0;
    let dropCount = 0;
    for (const chunk of chunks) {
      if (chunk.classification === "keep") keepCount++;
      else if (chunk.classification === "compress") compressCount++;
      else if (chunk.classification === "drop") dropCount++;
    }

    summaryEl.innerHTML = '<div class="optimization-summary">'
      + '<span class="summary-badge"><span class="dot keep"></span> Keep: ' + keepCount + "</span>"
      + '<span class="summary-badge"><span class="dot compress"></span> Compress: ' + compressCount + "</span>"
      + '<span class="summary-badge"><span class="dot drop"></span> Drop: ' + dropCount + "</span>"
      + "</div>";

    let html = "";
    for (const chunk of chunks) {
      const cls = chunk.classification || "unknown";
      const score = (chunk.relevanceScore != null) ? chunk.relevanceScore.toFixed(2) : "—";
      html += '<div class="chunk-item">'
        + '<span class="classification-badge ' + cls + '">' + cls + "</span>"
        + '<span class="chunk-id" title="' + escapeHtml(chunk.id) + '">' + escapeHtml(chunk.id) + "</span>"
        + '<span class="chunk-score">' + score + "</span>"
        + "</div>";
    }

    listEl.innerHTML = html;
  }

  /**
   * Renders the Final Context Preview panel.
   * @param {object} optimizedContext
   */
  function renderFinalPreview(optimizedContext) {
    const statsEl = document.getElementById("preview-stats");
    const textEl = document.getElementById("preview-text");
    if (!statsEl || !textEl) return;

    const oc = optimizedContext;
    const reduction = (oc.reductionPercentage != null) ? oc.reductionPercentage.toFixed(1) : "0.0";

    statsEl.innerHTML = '<div class="preview-stats">'
      + '<div class="stat-item"><span class="stat-value">' + oc.totalTokens + '</span><span class="stat-label">Optimized Tokens</span></div>'
      + '<div class="stat-item"><span class="stat-value">' + reduction + '%</span><span class="stat-label">Reduction</span></div>'
      + "</div>"
      + '<div class="before-after">'
      + '<span>' + oc.originalTotalTokens + " tokens</span>"
      + '<span class="arrow">→</span>'
      + "<span>" + oc.totalTokens + " tokens</span>"
      + "</div>";

    // Build the full optimized context text
    let contextText = "";

    // Memory block at the beginning
    if (oc.memoryBlock) {
      contextText += "=== Memory Block ===\n";
      contextText += "Task: " + (oc.memoryBlock.task || "(none)") + "\n";
      contextText += "Stack: " + (oc.memoryBlock.stack || "(none)") + "\n";
      if (oc.memoryBlock.constraints && oc.memoryBlock.constraints.length > 0) {
        contextText += "Constraints:\n";
        for (const c of oc.memoryBlock.constraints) {
          contextText += "  - " + c + "\n";
        }
      }
      if (oc.memoryBlock.known_issues && oc.memoryBlock.known_issues.length > 0) {
        contextText += "Known Issues:\n";
        for (const issue of oc.memoryBlock.known_issues) {
          contextText += "  - " + issue + "\n";
        }
      }
      contextText += "\n";
    }

    // Compressed snippets (high-signal lines from compressed chunks)
    if (oc.compressedSnippets && oc.compressedSnippets.length > 0) {
      for (const snippet of oc.compressedSnippets) {
        const fileName = snippet.filePath.split("/").pop() || snippet.filePath;
        contextText += "--- " + fileName + " (compressed snippet) ---\n";
        for (const line of snippet.lines) {
          contextText += line + "\n";
        }
        contextText += "\n";
      }
    }

    // Kept chunks (full content)
    if (oc.keptChunks && oc.keptChunks.length > 0) {
      for (const chunk of oc.keptChunks) {
        contextText += "--- " + chunk.filePath + " (" + chunk.startLine + "-" + chunk.endLine + ") ---\n";
        contextText += chunk.content + "\n\n";
      }
    }

    textEl.textContent = contextText || "(No optimized context available)";
  }

  /**
   * Main render function — called when a pipelineResult message is received.
   * @param {object} result - PipelineResult
   */
  function renderAll(result) {
    // Hide empty state, show results
    const emptyState = document.getElementById("empty-state");
    const resultsEl = document.getElementById("results");
    if (emptyState) emptyState.style.display = "none";
    if (resultsEl) resultsEl.style.display = "block";

    renderContextSources(result.sources, result.chunks);
    renderTokenBreakdown(result.sources, result.chunks);
    renderOptimizationResults(result.chunks);
    renderFinalPreview(result.optimizedContext);
  }

  // Listen for messages from the extension host
  window.addEventListener("message", function (event) {
    var message = event.data;
    if (message && message.type === "pipelineResult" && message.payload) {
      renderAll(message.payload);
    }
  });
})();
