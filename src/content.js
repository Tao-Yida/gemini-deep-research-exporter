/*
 * Gemini Deep Research Exporter (Markdown) - patched build 0.2.1
 *
 * Changes vs. the Chrome Web Store build 0.2.0:
 *  1. Deep Research detection now also understands the new (Dec 2026) Gemini
 *     "islands" React UI, where the report lives in
 *     <aside> ... [data-testid="side-panel-deep-research-content"] ... instead of
 *     <deep-research-immersive-panel> / .attachment-container.deep-research.
 *     This is why the green button stayed hidden until text was selected.
 *  2. Export without a selection now extracts the new report DOM: title,
 *     body sections, tables, math and a clean references list built from
 *     a[data-testid^="source-card-"] (one bullet per source instead of a run-on
 *     blob of 160+ concatenated links).
 *  3. If the current selection fully covers the new report panel (e.g. Ctrl+A),
 *     the structured report extraction is used instead of the raw selection,
 *     so "select all -> export" also produces the clean layout.
 *  4. Legacy UI support (<deep-research-immersive-panel>, .attachment-container.deep-research,
 *     sources-carousel-inline, deep-research-source-lists, ...) is kept intact.
 */
(function () {
  "use strict";

  const TOAST_ID = "gemini-exporter-toast";
  // Distinct from the store build's "gemini-exporter-wrapper" so the two builds can
  // coexist (the store build stays hidden unless text is selected, ours sits 60px higher
  // while the old wrapper exists) if the user forgets to disable the old extension.
  const WRAPPER_ID = "gemini-exporter-wrapper-v2";

  // Containers that tell us a Deep Research report is open on the page.
  const DEEP_RESEARCH_SELECTOR = [
    ".attachment-container.deep-research", // legacy UI
    "deep-research-immersive-panel", // legacy UI
    '[data-testid="side-panel-deep-research-content"]', // islands React UI (Dec 2026+)
    '[data-testid="deep-research-toolbar"]', // islands React UI (Dec 2026+)
  ].join(", ");

  const NEW_PANEL_SELECTOR = '[data-testid="side-panel-deep-research-content"]';
  const REPORT_TITLE_SELECTOR = '[data-testid="deep-research-report-title"]';
  const SOURCE_CARD_SELECTOR = 'a[data-testid^="source-card-"]';

  const state = {
    // This patched build keeps "Include References" on by default
    // (the original 0.2.0 defaulted to off); it can still be toggled in the menu
    // and the value is persisted in chrome.storage.local.
    includeSources: true,
  };

  function i18n(key) {
    return chrome.i18n.getMessage(key) || key;
  }

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ------------------------------------------------------------------ */
  /* Floating UI                                                         */
  /* ------------------------------------------------------------------ */

  function createUI() {
    if (document.getElementById(WRAPPER_ID)) {
      updateVisibility();
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.id = WRAPPER_ID;
    wrapper.className = "gemini-exporter-wrapper";
    wrapper.style.display = "none";

    const menu = document.createElement("div");
    menu.className = "gemini-exporter-menu";

    // "Include References" checkbox item
    const includeItem = document.createElement("button");
    includeItem.className = "gemini-exporter-menu-item checkbox-item" + (state.includeSources ? " checked" : "");
    includeItem.innerHTML = `\n      <div class="checkbox-box"></div>\n      <span>${i18n("menuIncludeSources")}</span>\n    `;
    includeItem.addEventListener("click", (event) => {
      event.stopPropagation();
      state.includeSources = !state.includeSources;
      includeItem.classList.toggle("checked", state.includeSources);
      chrome.storage.local.set({ includeSources: state.includeSources });
    });
    menu.appendChild(includeItem);

    const menuSeparator = document.createElement("div");
    menuSeparator.style.height = "1px";
    menuSeparator.style.background = "rgba(255,255,255,0.15)";
    menuSeparator.style.margin = "4px 0";
    menu.appendChild(menuSeparator);

    // "Copy Markdown" menu item
    const copyItem = document.createElement("button");
    copyItem.className = "gemini-exporter-menu-item";
    copyItem.innerHTML = `\n      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>\n        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>\n      </svg>\n      <span>${i18n("menuCopyMarkdown")}</span>\n    `;
    copyItem.addEventListener("click", (event) => {
      event.stopPropagation();
      runExport(true);
      wrapper.classList.remove("expanded");
    });
    menu.appendChild(copyItem);

    // Main download button
    const downloadBtn = document.createElement("button");
    downloadBtn.className = "gemini-exporter-main-btn";
    downloadBtn.title = i18n("menuDownloadMarkdown");
    downloadBtn.innerHTML = `\n      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>\n        <polyline points="7 10 12 15 17 10"></polyline>\n        <line x1="12" y1="15" x2="12" y2="3"></line>\n      </svg>\n      <span>${i18n("menuDownloadMarkdown")}</span>\n    `;
    downloadBtn.addEventListener("click", () => runExport(false));

    const separator = document.createElement("div");
    separator.className = "gemini-exporter-separator";

    // Chevron / more options button
    const triggerBtn = document.createElement("button");
    triggerBtn.className = "gemini-exporter-trigger-btn";
    triggerBtn.title = i18n("menuMoreOptions");
    triggerBtn.innerHTML = '\n      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n        <polyline points="18 15 12 9 6 15"></polyline>\n      </svg>\n    ';
    triggerBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      wrapper.classList.toggle("expanded");
    });

    document.addEventListener("click", (event) => {
      if (!wrapper.contains(event.target)) wrapper.classList.remove("expanded");
    });

    wrapper.appendChild(menu);
    wrapper.appendChild(downloadBtn);
    wrapper.appendChild(separator);
    wrapper.appendChild(triggerBtn);
    document.documentElement.appendChild(wrapper);
    updateVisibility();
  }

  function updateVisibility() {
    const wrapper = document.getElementById(WRAPPER_ID);
    if (!wrapper) return;
    const selection = window.getSelection();
    const hasSelection = selection && !selection.isCollapsed;
    // FIX: DEEP_RESEARCH_SELECTOR now includes the new React side-panel markers.
    const hasReport = !!document.querySelector(DEEP_RESEARCH_SELECTOR);
    wrapper.style.display = hasSelection || hasReport ? "flex" : "none";
  }

  /* ------------------------------------------------------------------ */
  /* Inline buttons next to the legacy share/copy toolbar (unchanged)    */
  /* ------------------------------------------------------------------ */

  function injectInlineButtons() {
    document
      .querySelectorAll('share-button, copy-button, [aria-label="Copy"], [aria-label="复制"], [data-test-id="copy-button"]')
      .forEach((shareOrCopy) => {
        const toolbar = shareOrCopy.closest('[role="toolbar"], .footer, .bottom-row, .actions-container');
        if (!toolbar) return;
        if (toolbar.querySelector(".gemini-exporter-inline-group")) return;

        const group = document.createElement("div");
        group.className = "gemini-exporter-inline-group";
        group.style.display = "inline-flex";
        group.style.gap = "4px";
        group.style.marginLeft = "8px";

        const makeButton = (title, svg, isCopy) => {
          const button = document.createElement("button");
          button.className = "gemini-exporter-inline-btn";
          button.title = title;
          button.innerHTML = svg;
          button.style.cssText =
            "background:transparent;border:none;cursor:pointer;color:inherit;opacity:0.6;padding:4px;display:inline-flex;align-items:center;";
          button.onmouseenter = () => (button.style.opacity = "1");
          button.onmouseleave = () => (button.style.opacity = "0.6");
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            let container = toolbar.closest('article, .model-response, [role="article"]');
            if (!container && toolbar.parentElement) container = toolbar.parentElement;
            if (!container) {
              showToast(i18n("toastNoLocate"), "error");
              return;
            }
            const clone = container.cloneNode(true);
            const bar = clone.querySelector('[role="toolbar"], .footer, .bottom-row, .actions-container');
            if (bar) bar.remove();
            clone.querySelectorAll("button").forEach((el) => el.remove());
            const markdown = htmlToMarkdown(clone.innerHTML);
            if (isCopy) {
              copyText(markdown);
              showToast(i18n("toastCopied"), "success");
            } else {
              const filename = buildFilename();
              downloadMarkdown(markdown, filename);
              showToast(i18n("toastExported") + filename, "success");
            }
          });
          return button;
        };

        group.appendChild(
          makeButton(
            i18n("menuDownloadMarkdown"),
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>',
            false,
          ),
        );
        group.appendChild(
          makeButton(
            i18n("menuCopyMarkdown"),
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
            true,
          ),
        );
        toolbar.appendChild(group);
      });
  }

  /* ------------------------------------------------------------------ */
  /* Toast / clipboard / download (unchanged)                            */
  /* ------------------------------------------------------------------ */

  function showToast(message, type = "info", duration = 2500) {
    try {
      document.getElementById(TOAST_ID)?.remove();
    } catch (_) {}
    const toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.className = `gemini-exporter-toast ${type}`;
    toast.textContent = message;
    document.documentElement.appendChild(toast);
    setTimeout(() => toast.classList.add("fade-out"), duration - 500);
    setTimeout(() => toast.remove(), duration);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
  }

  function buildFilename() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");

    let title = (function () {
      // FIX: include the report title of the new React side panel.
      const reportHeading = document.querySelector(
        `${REPORT_TITLE_SELECTOR}, deep-research-immersive-panel h1, .attachment-container.deep-research h1`,
      );
      if (reportHeading && reportHeading.textContent.trim()) return reportHeading.textContent.trim();

      const headings = Array.from(document.querySelectorAll("main h1, main h2"));
      for (const heading of headings) {
        const text = heading.textContent.trim();
        if (text && !text.includes("Gemini") && !text.match(/conversation/i) && text.length > 2 && text.length < 100) {
          return text;
        }
      }

      let docTitle = document.title || "";
      docTitle = docTitle.replace(/ - Google Gemini$/, "").replace(/^Gemini - /, "");
      return docTitle.trim() !== "Gemini" && docTitle.trim() !== "Google Gemini" && docTitle.trim()
        ? docTitle
        : "Gemini_Chat";
    })();

    title = title
      .replace(/[\\/:*?"<>|]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .substring(0, 50);
    return `gemini-${title}-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.md`;
  }

  function downloadMarkdown(markdown, filename) {
    const sourceUrl = window.location.href;
    const model = (function () {
      const modelEl = document.querySelector('.model-name, [data-test-id="model-name"], .bard-mode-switcher');
      return modelEl
        ? modelEl.textContent.trim()
        : document.body.textContent.includes("Gemini Advanced")
          ? "Gemini Advanced"
          : "Gemini";
    })();
    const content = `--- \ntitle: ${document.title}\ndate: ${new Date().toLocaleString()}\nsource: ${sourceUrl}\nmodel: ${model}\n---\n\n${markdown}`;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  /* ------------------------------------------------------------------ */
  /* Deep Research extraction                                            */
  /* ------------------------------------------------------------------ */

  function getNewPanel() {
    return document.querySelector(NEW_PANEL_SELECTOR);
  }

  function getLegacyPanel() {
    const panels = Array.from(
      document.querySelectorAll(".attachment-container.deep-research, deep-research-immersive-panel"),
    );
    return panels.length ? panels[panels.length - 1] : null;
  }

  function getSourceCards(panel) {
    return Array.from(panel.querySelectorAll(SOURCE_CARD_SELECTOR));
  }

  function selectionCoversNode(selection, node) {
    try {
      if (!selection || selection.isCollapsed || !selection.rangeCount) return false;
      const range = selection.getRangeAt(0);
      const nodeRange = document.createRange();
      nodeRange.selectNodeContents(node);
      // Selection contains the whole report content (e.g. Ctrl+A / select all).
      // Do NOT use selection.containsNode(node, false): Chrome returns false for
      // select-all ranges in this DOM layout.
      return (
        range.compareBoundaryPoints(Range.START_TO_START, nodeRange) <= 0 &&
        range.compareBoundaryPoints(Range.END_TO_END, nodeRange) >= 0
      );
    } catch (_) {
      return false;
    }
  }

  /**
   * New React ("islands") side panel: one clean bullet per source card.
   * Card DOM (see SidePanelDeepResearchContent in Gemini's bundle):
   *   <a data-testid="source-card-N" href="...">
   *     <div> <span>domain</span> <span>[N]</span> </div>
   *     <span>title</span>
   *     <span>snippet</span>   (optional)
   *   </a>
   */
  function formatSourceCard(card) {
    const url = card.getAttribute("href") || card.href || "";
    if (!url) return "";

    const childTexts = Array.from(card.children)
      .map((child) => normalizeText(child.textContent))
      .filter(Boolean);

    let label = "";
    if (childTexts.length >= 2) {
      // Row 1: "domain [N]", Row 2: title, Row 3: snippet (intentionally omitted).
      const head = childTexts[0].replace(/(\[[0-9]+\])$/, " $1");
      label = `**${head}** ${childTexts[1]}`;
    } else {
      const lines = (card.innerText || card.textContent || url)
        .replace(/Opens in a new window/gi, "")
        .trim()
        .split(/[\n\r]+/)
        .map(normalizeText)
        .filter(Boolean);
      if (lines.length > 1) label = `**${lines[0]}** ${lines.slice(1).join(" ")}`;
      else label = lines[0] || url;
    }

    return `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></li>`;
  }

  function buildNewSourcesHtml(panel) {
    const cards = getSourceCards(panel);
    if (!cards.length) return "";
    const items = cards.map(formatSourceCard).filter(Boolean).join("");
    if (!items) return "";
    return `\n<h2>${escapeHtml(i18n("mdSourcesHeading"))}</h2>\n<ul>${items}</ul>`;
  }

  function extractNewPanelHtml(panel) {
    const clone = panel.cloneNode(true);

    // 1. Remove UI chrome that is not part of the report body.
    clone
      .querySelectorAll(
        [
          "button",
          "svg",
          "menu",
          "nav",
          '[role="menu"]',
          '[data-testid="thought-accordion"]', // "Searching / Thinking" disclosure
          '[data-testid="deep-research-in-progress-banner"]',
          '[data-testid="deep-research-thinking-skeleton"]',
          '[data-testid="deep-research-toc-trigger"]',
          '[data-testid="ask-code-header"]', // code block header (language + copy)
          '[data-testid="ask-table-toolbar"]', // table pan/copy buttons
          '[data-testid="ask-table-pan-controls"]',
          '[data-testid="table-more-options-button"]',
        ].join(", "),
      )
      .forEach((el) => el.remove());

    // 2. Remove the auto-generated "Sources (N)" card grid. It is rebuilt as a clean
    //    "参考来源" bullet list by buildNewSourcesHtml() (only when Include References is on).
    clone.querySelectorAll(SOURCE_CARD_SELECTOR).forEach((card) => {
      const section = card.closest('[id$="-sources"]');
      if (section) section.remove();
      else card.remove();
    });

    // 3. The UI skips the first body heading when it repeats the report title; mirror that.
    const titleEl = clone.querySelector(REPORT_TITLE_SELECTOR);
    if (titleEl) {
      const titleText = normalizeText(titleEl.textContent);
      const headings = Array.from(clone.querySelectorAll("h1, h2, h3"));
      const titleIndex = headings.indexOf(titleEl);
      const duplicate = headings.find(
        (heading, index) => index > titleIndex && heading !== titleEl && normalizeText(heading.textContent) === titleText,
      );
      if (duplicate) duplicate.remove();
    }

    return clone.innerHTML;
  }

  function buildNewPanelHtml(panel) {
    const html = extractNewPanelHtml(panel);
    if (!html) return "";
    return html + (state.includeSources ? buildNewSourcesHtml(panel) : "");
  }

  /**
   * Legacy Angular UI extraction (same behaviour as 0.2.0).
   */
  function extractLegacyPanelHtml(root) {
    const semanticSelectors = [
      "article",
      "section",
      '[role="article"]',
      ".markdown",
      ".prose",
      "pre",
      "p",
      "ul",
      "ol",
      "table",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "blockquote",
    ];
    const scopedSelector = semanticSelectors.map((selector) => `:scope ${selector}`).join(", ");
    let nodes = [];
    try {
      nodes = Array.from(root.querySelectorAll(scopedSelector));
    } catch (_) {
      nodes = Array.from(root.querySelectorAll(semanticSelectors.join(", ")));
    }

    let html = nodes
      .filter((node) => !nodes.some((other) => other !== node && other.contains(node)))
      .map((node) => node.outerHTML)
      .join("\n");

    if (!state.includeSources) return html || root.innerHTML || "";

    const sourceList = root.querySelector("deep-research-source-lists, .source-list");
    if (sourceList) {
      const links = Array.from(sourceList.querySelectorAll("a"));
      if (links.length) {
        html +=
          `\n<h2>${i18n("mdSourcesHeading")}</h2>\n<ul>` +
          links
            .map((link) => {
              const href = link.getAttribute("href");
              if (!href) return "";
              const lines = (link.innerText || link.textContent || href)
                .replace(/Opens in a new window/gi, "")
                .trim()
                .split(/[\n\r]+/)
                .map((line) => line.trim())
                .filter((line) => line);
              const label = lines.length > 1 ? `**${lines.shift()}** ${lines.join(" ")}` : lines.length === 1 ? lines[0] : href;
              return `<li><a href="${href}">${label}</a></li>`;
            })
            .join("") +
          "</ul>";
      }
      return html;
    }

    // Fallback source detection from the original extension.
    const sourceHeading = Array.from(root.querySelectorAll("h2, h3, div")).find(
      (el) =>
        el.textContent.includes("Sources") ||
        el.textContent.includes("参考文献") ||
        el.textContent.includes(i18n("mdSourcesHeading")),
    );
    const sourcesContainer = root.querySelector('.sources-container, [aria-label*="Sources"], .sources-list');
    if (sourcesContainer) {
      html += `\n<h2>${i18n("mdSourcesHeading")}</h2>\n` + sourcesContainer.innerHTML;
    } else if (sourceHeading) {
      html += `\n<h2>${i18n("mdSourcesHeading")}</h2>\n`;
      let sibling = sourceHeading.nextElementSibling;
      while (sibling) {
        html += sibling.outerHTML;
        sibling = sibling.nextElementSibling;
      }
    } else {
      const sourceLinks = Array.from(root.querySelectorAll('a[href^="http"]')).filter((link) =>
        link.closest('.sources, .citations, [class*="source"]'),
      );
      if (sourceLinks.length) {
        html +=
          `\n<h2>${i18n("mdSourcesHeading")}</h2>\n<ul>` +
          sourceLinks.map((link) => `<li><a href="${link.href}">${link.textContent || link.href}</a></li>`).join("") +
          "</ul>";
      }
    }

    return html || root.innerHTML || "";
  }

  function extractNoSelectionHtml() {
    // 1. New React side panel.
    const newPanel = getNewPanel();
    if (newPanel) {
      const html = buildNewPanelHtml(newPanel);
      if (html) return html;
    }

    // 2. Legacy Deep Research panel.
    const legacyPanels = Array.from(
      document.querySelectorAll(".attachment-container.deep-research, deep-research-immersive-panel"),
    );
    if (legacyPanels.length) {
      const html = extractLegacyPanelHtml(legacyPanels[legacyPanels.length - 1]);
      if (html) return html;
    }

    // 3. Legacy markdown main panel fallback.
    const markdownSelectors = [
      ".markdown-main-panel",
      "#markdown-main-panel",
      '[data-testid="markdown-main-panel"]',
      '[data-panel="markdown-main-panel"]',
    ];
    let markdownPanels = [];
    for (const selector of markdownSelectors) {
      const found = Array.from(document.querySelectorAll(selector));
      if (found.length) markdownPanels = found;
      if (markdownPanels.length) break;
    }
    if (markdownPanels.length) return markdownPanels[markdownPanels.length - 1]?.innerHTML || "";

    // 4. Generic fallback.
    const candidates = [];
    candidates.push(...document.querySelectorAll("[aria-live] article"));
    candidates.push(...document.querySelectorAll('article[aria-label], div[role="article"]'));
    Array.from(document.querySelectorAll("[data-md] pre, pre code, code")).forEach((codeEl) => {
      const container = codeEl.closest("article, section, div");
      if (container) candidates.push(container);
    });
    const last = Array.from(new Set(candidates)).pop();
    return last ? last.innerHTML : "";
  }

  function getSourceUrls() {
    const urls = [];

    const newPanel = getNewPanel();
    if (newPanel) {
      getSourceCards(newPanel).forEach((card) => {
        if (card.href) urls.push(card.href);
      });
      if (urls.length) return urls;
    }

    const usedSources = document.querySelector(".source-list.used-sources");
    if (usedSources) {
      Array.from(usedSources.querySelectorAll("a[href]")).forEach((a) => urls.push(a.href));
      return urls;
    }
    const legacySourceLists = document.querySelector("deep-research-source-lists");
    if (legacySourceLists) Array.from(legacySourceLists.querySelectorAll("a[href]")).forEach((a) => urls.push(a.href));
    return urls;
  }

  /* ------------------------------------------------------------------ */
  /* Export entry point                                                  */
  /* ------------------------------------------------------------------ */

  async function runExport(copyOnly = false) {
    try {
      const selection = window.getSelection();
      const newPanel = getNewPanel();
      const legacyPanel = getLegacyPanel();
      let html = "";

      if (newPanel && selection && !selection.isCollapsed && selectionCoversNode(selection, newPanel)) {
        // FIX: Ctrl+A / select-all (or any selection that fully covers the report panel)
        // goes through the structured extraction instead of the raw selection serializer.
        html = buildNewPanelHtml(newPanel);
      } else if (legacyPanel && selection && !selection.isCollapsed && selectionCoversNode(selection, legacyPanel)) {
        html = extractLegacyPanelHtml(legacyPanel);
      } else if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
        const wrapper = document.createElement("div");
        wrapper.appendChild(selection.getRangeAt(0).cloneContents());
        html = wrapper.innerHTML;
      } else {
        html = extractNoSelectionHtml();
      }

      if (!html) {
        showToast(i18n("toastNoAnswer"), "error");
        return;
      }

      const markdown = htmlToMarkdown(html, getSourceUrls());
      if (copyOnly) {
        await copyText(markdown);
        showToast(i18n("toastCopied"), "success");
      } else {
        const filename = buildFilename();
        downloadMarkdown(markdown, filename);
        showToast(i18n("toastExported") + filename, "success");
      }
    } catch (error) {
      console.error("[GeminiExporter] export error", error);
      showToast(i18n("toastError") + (error && error.message ? error.message : error), "error");
    }
  }

  /* ------------------------------------------------------------------ */
  /* HTML -> Markdown conversion (same logic as 0.2.0)                   */
  /* ------------------------------------------------------------------ */

  function htmlToMarkdown(html, sourceUrls = []) {
    const container = document.createElement("div");

    function textOf(el) {
      return el.textContent || "";
    }

    function convertTable(table) {
      const rows = Array.from(table.querySelectorAll("tr"));
      if (!rows.length) return "";
      const rowCount = rows.length;
      let colCount = 0;
      rows.forEach((row) => {
        let cols = 0;
        Array.from(row.querySelectorAll("td, th")).forEach((cell) => {
          cols += parseInt(cell.getAttribute("colspan") || "1", 10);
        });
        colCount = Math.max(colCount, cols);
      });

      const grid = Array(rowCount)
        .fill(null)
        .map(() => Array(colCount).fill(""));
      const occupied = Array(rowCount)
        .fill(null)
        .map(() => Array(colCount).fill(false));

      rows.forEach((row, rowIndex) => {
        let col = 0;
        Array.from(row.querySelectorAll("td, th")).forEach((cell) => {
          while (occupied[rowIndex][col]) col++;
          const content = cell.textContent
            .replace(/\|/g, "\\|")
            .replace(/[\n\r]+/g, " ")
            .trim();
          const rowspan = parseInt(cell.getAttribute("rowspan") || "1", 10);
          const colspan = parseInt(cell.getAttribute("colspan") || "1", 10);
          if (col < colCount) grid[rowIndex][col] = content;
          for (let r = 0; r < rowspan; r++) {
            for (let c = 0; c < colspan; c++) {
              if (rowIndex + r < rowCount && col + c < colCount) occupied[rowIndex + r][col + c] = true;
            }
          }
        });
      });

      const header = grid.length > 0 ? grid[0] : [];
      const body = grid.length > 1 ? grid.slice(1) : [];
      let result = "\n\n| " + header.join(" | ") + " |\n";
      result += "| " + header.map(() => "---").join(" | ") + " |\n";
      body.forEach((row) => {
        result += "| " + row.join(" | ") + " |\n";
      });
      return result + "\n";
    }

    function convertNode(node, depth = 0) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
      if (node.nodeType !== Node.ELEMENT_NODE) return "";

      const tag = node.tagName.toLowerCase();
      if (node.classList.contains("action-button") || tag === "button") return "";

      const math = node.getAttribute("data-math");
      if (math) {
        return node.classList.contains("math-block") || tag === "div" || node.style.display === "block"
          ? `\n\n$$ ${math} $$\n\n`
          : ` $${math}$ `;
      }

      if (tag === "pre") {
        const code = node.querySelector("code");
        let lang = "";
        const cls = (code?.getAttribute("class") || node.getAttribute("class") || "").toLowerCase();
        const match = cls.match(/language-([\w-]+)/) || cls.match(/lang(?:uage)?-([\w-]+)/);
        lang =
          (match && match[1]) ||
          code?.getAttribute("data-language") ||
          node.getAttribute("data-language") ||
          code?.getAttribute("data-lang") ||
          node.getAttribute("data-lang") ||
          "";
        return `\n\n\`\`\`${lang}\n${(code ? code.textContent : node.textContent) || ""}\n\`\`\`\n\n`;
      }
      if (tag === "code") return "`" + textOf(node) + "`";
      if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        return `\n\n${"#".repeat(level)} ${textOf(node).trim()}\n\n`;
      }
      if (tag === "p") {
        return `\n\n${Array.from(node.childNodes)
          .map((child) => convertNode(child, depth))
          .join("")}\n\n`;
      }
      if (tag === "div") {
        return `\n${Array.from(node.childNodes)
          .map((child) => convertNode(child, depth))
          .join("")}\n`;
      }
      if (tag === "ul" || tag === "ol") {
        const ordered = tag === "ol";
        const indent = "  ".repeat(depth);
        return `\n${Array.from(node.querySelectorAll(":scope > li"))
          .map((li, index) => {
            const bullet = ordered ? `${index + 1}. ` : "- ";
            const content = Array.from(li.childNodes)
              .map((child) => convertNode(child, depth + 1))
              .join("")
              .trim();
            return `${indent}${bullet}${content}`;
          })
          .join("\n")}\n`;
      }
      if (tag === "table") return convertTable(node);

      if (
        tag === "a" ||
        tag === "sup" ||
        node.classList.contains("citation") ||
        node.hasAttribute("data-turn-source-index")
      ) {
        const href = node.getAttribute("href") || node.querySelector("a")?.getAttribute("href") || "";
        let label = textOf(node).trim();
        const turnIndex = node.getAttribute("data-turn-source-index");

        if (turnIndex && !href) {
          if (!state.includeSources) return "";
          const index = parseInt(turnIndex, 10);
          return !isNaN(index) && sourceUrls[index - 1]
            ? `<sup>[[${index}](${sourceUrls[index - 1]})]</sup>`
            : `<sup>[${turnIndex}]</sup>`;
        }

        if (href) {
          if (tag === "sup" || node.classList.contains("citation") || /^[\[(]?\d+[\])]?$/.test(label)) {
            if (!state.includeSources) return "";
            if (!label.startsWith("[")) label = "[" + label + "]";
            return `<sup>[${label}](${href})</sup>`;
          }
          return `[${label}](${href})`;
        }

        if (tag === "sup") {
          if (!state.includeSources && /^[\[(]?\d+[\])]?$/.test(label)) return "";
          return `<sup>${label}</sup>`;
        }
        return label;
      }

      if (tag === "img") {
        const alt = node.getAttribute("alt") || "";
        let src = "";
        try {
          src = node.currentSrc || "";
        } catch (_) {}
        if (!src) src = node.getAttribute("src") || "";
        if (!src) src = node.getAttribute("data-src") || "";
        return `![${alt}](${src})`;
      }

      if (tag === "details") {
        const summary = node.querySelector(":scope > summary");
        const summaryText = summary ? textOf(summary).trim() : "";
        return (
          (summaryText ? `\n\n**${summaryText}**\n\n` : "\n\n") +
          Array.from(node.childNodes)
            .filter((child) => child !== summary)
            .map((child) => convertNode(child, depth))
            .join("")
            .trim() +
          "\n\n"
        );
      }

      if (tag === "mjx-container") {
        const label =
          node.getAttribute("aria-label") || node.querySelector("svg")?.getAttribute("aria-label") || node.textContent;
        return label ? ` $${label}$ ` : "";
      }

      if (tag === "svg") {
        const label = node.getAttribute("aria-label");
        return label ? `\n\n*[Image: ${label}]*\n\n` : "";
      }

      if (tag === "strong" || tag === "b") {
        return `**${Array.from(node.childNodes)
          .map((child) => convertNode(child, depth))
          .join("")}**`;
      }
      if (tag === "em" || tag === "i") {
        return `*${Array.from(node.childNodes)
          .map((child) => convertNode(child, depth))
          .join("")}*`;
      }
      if (tag === "s" || tag === "del" || tag === "strike") {
        return `~~${Array.from(node.childNodes)
          .map((child) => convertNode(child, depth))
          .join("")}~~`;
      }
      if (tag === "blockquote") {
        return `\n${Array.from(node.childNodes)
          .map((child) => convertNode(child, depth))
          .join("")
          .trim()
          .split("\n")
          .map((line) => "> " + line)
          .join("\n")}\n\n`;
      }

      return Array.from(node.childNodes)
        .map((child) => convertNode(child, depth))
        .join("");
    }

    // Sanitize: strip scripts/styles and inline event handlers.
    container.innerHTML = (function (dirty) {
      const wrapper = document.implementation.createHTMLDocument("x").createElement("div");
      wrapper.innerHTML = dirty;
      wrapper.querySelectorAll("script, style").forEach((el) => el.remove());
      wrapper.querySelectorAll("*").forEach((el) => {
        [...el.attributes].forEach((attr) => {
          if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
        });
      });
      return wrapper.innerHTML;
    })(html);

    // Legacy UI: convert <sources-carousel-inline> widgets into <sup>[n](url)</sup> links.
    Array.from(container.querySelectorAll("sources-carousel-inline")).forEach((carousel) => {
      let marker = null;
      let current = carousel;
      while (current && !marker) {
        let sibling = current.previousElementSibling;
        while (sibling) {
          const indexed = sibling.querySelectorAll ? Array.from(sibling.querySelectorAll("[data-turn-source-index]")) : [];
          if (indexed.length > 0) {
            marker = indexed[indexed.length - 1];
            break;
          }
          if (sibling.hasAttribute && sibling.hasAttribute("data-turn-source-index")) {
            marker = sibling;
            break;
          }
          sibling = sibling.previousElementSibling;
        }
        if (marker) break;
        current = current.parentElement;
        if (current && ["P", "LI", "DIV", "H1", "H2", "H3", "H4"].includes(current.tagName)) break;
      }
      if (!marker) {
        const parent = carousel.closest("p, li, div");
        if (parent) {
          const indexed = Array.from(parent.querySelectorAll("[data-turn-source-index]"));
          if (indexed.length > 0) marker = indexed[indexed.length - 1];
        }
      }
      if (!marker) return;

      const markerHost = marker.closest("source-footnote") || marker;
      if (!state.includeSources) {
        markerHost.remove();
        carousel.remove();
        return;
      }

      const startIndex = parseInt(marker.getAttribute("data-turn-source-index"), 10);
      const count = carousel.querySelectorAll(".sources-carousel-source").length;
      const total = count > 0 ? count : 1;
      const replacement = document.createElement("span");
      for (let i = 0; i < total; i++) {
        const index = startIndex + i;
        const url = sourceUrls[index - 1] || "";
        const sup = document.createElement("sup");
        if (url) {
          const link = document.createElement("a");
          link.href = url;
          link.textContent = `[${index}]`;
          sup.appendChild(link);
        } else {
          sup.textContent = `[${index}]`;
        }
        replacement.appendChild(sup);
        if (i < total - 1) replacement.appendChild(document.createTextNode(" "));
      }
      markerHost.replaceWith(replacement);
      carousel.remove();
    });

    // Remove non-content elements (keep labelled SVGs / math SVG internals).
    container.querySelectorAll("button, menu, nav, svg, style, script, noscript").forEach((el) => {
      const isSvg = el.tagName.toLowerCase() === "svg";
      if (isSvg && (el.hasAttribute("aria-label") || el.closest("mjx-container"))) return;
      el.remove();
    });

    return (
      Array.from(container.childNodes)
        .map((child) => convertNode(child, 0))
        .join("")
        .replace(/\n{3,}/g, "\n\n")
        .trim() + "\n"
    );
  }

  /* ------------------------------------------------------------------ */
  /* Bootstrap                                                           */
  /* ------------------------------------------------------------------ */

  function init() {
    createUI();
    injectInlineButtons();
    document.addEventListener("selectionchange", updateVisibility);
  }

  chrome.storage.local.get(["includeSources"], (result) => {
    if (Object.prototype.hasOwnProperty.call(result, "includeSources")) {
      state.includeSources = result.includeSources;
      const checkbox = document.querySelector(`#${WRAPPER_ID} .gemini-exporter-menu-item.checkbox-item`);
      if (checkbox) checkbox.classList.toggle("checked", state.includeSources);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.altKey && event.shiftKey && event.code === "KeyD") {
      event.preventDefault();
      runExport(false);
    }
    if (event.altKey && event.shiftKey && event.code === "KeyC") {
      event.preventDefault();
      runExport(true);
    }
  });

  new MutationObserver(() => {
    createUI();
    injectInlineButtons();
    updateVisibility();
  }).observe(document.documentElement, { subtree: true, childList: true });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
