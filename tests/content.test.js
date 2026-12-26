"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const CONTENT_JS = fs.readFileSync(path.join(ROOT, "src", "content.js"), "utf8");
const MESSAGES = JSON.parse(fs.readFileSync(path.join(ROOT, "_locales", "zh_CN", "messages.json"), "utf8"));

// Collapse formatting whitespace between tags, like React's DOM output.
const fixture = (name) =>
  fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8").replace(/>\s+</g, "><");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 2000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out waiting for condition");
    await sleep(10);
  }
}

async function boot(html, { storage = {} } = {}) {
  const dom = new JSDOM(html, {
    url: "https://gemini.google.com/app/7ca5b71ead36df4a",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const captured = { blob: null, download: null, clipboard: null, storage: { ...storage } };

  window.chrome = {
    i18n: {
      getMessage: (key) => (MESSAGES[key] && MESSAGES[key].message) || "",
    },
    storage: {
      local: {
        get: (keys, callback) => callback({ ...captured.storage }),
        set: (obj) => Object.assign(captured.storage, obj),
      },
    },
  };
  window.Blob = Blob;
  window.URL.createObjectURL = (blob) => {
    captured.blob = blob;
    return "blob:stub";
  };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () {
    captured.download = this.download;
  };
  Object.defineProperty(window.navigator, "clipboard", {
    value: {
      writeText: async (text) => {
        captured.clipboard = text;
      },
    },
    configurable: true,
  });

  window.eval(CONTENT_JS);
  await sleep(30);

  const doc = window.document;
  const wrapper = doc.getElementById("gemini-exporter-wrapper-v2");
  assert.ok(wrapper, "fixed wrapper should be created");

  return { window, doc, wrapper, captured };
}

async function download(ctx) {
  ctx.captured.blob = null;
  ctx.wrapper.querySelector(".gemini-exporter-main-btn").click();
  await waitFor(() => ctx.captured.blob !== null);
  return ctx.captured.blob.text();
}

test("new islands UI: button visible without selection, clean Markdown export", async () => {
  const ctx = await boot(fixture("new-ui.html"));
  assert.equal(ctx.wrapper.style.display, "flex", "button should show without a selection");

  const md = await download(ctx);
  assert.match(md, /# LLM 高效推理研究诊断与新主线\n/);
  assert.match(md, /# ICML 2027 高效推理研究主线深度诊断、顶会录用审计与新方向提案\n/);
  assert.ok(md.includes("**加粗**"));
  assert.ok(md.includes("- 第一项\n- 第二项\n  - 嵌套项"));
  assert.ok(md.includes("1. 步骤一\n2. 步骤二"));
  assert.ok(md.includes("> 引用段落"));
  assert.ok(md.includes("| 模型 | KV |\n| --- | --- |\n| Llama | 16 GiB |"));
  assert.ok(md.includes("$$ x^2 + y^2 = z^2 $$"));
  assert.ok(md.includes("$\\alpha + \\beta$"));
  assert.ok(md.includes('```python\nprint("hi")\n```'));
  assert.ok(md.includes("[普通链接](https://example.com/page)"));
  assert.ok(md.includes("![示意图](https://example.com/a.png)"));

  // UI chrome must not leak into the export.
  assert.ok(!md.includes("THINKING SECRET"));
  assert.ok(!md.includes("snippet 1 不应出现"));
  assert.ok(!md.split("## 参考来源")[0].includes("arxiv.org"), "citation chips should be stripped");

  // Sources become one readable bullet per card.
  assert.ok(md.includes("## 参考来源"));
  assert.ok(md.includes("- [**arxiv.org [1]** KVDiagnosis: 长上下文诊断](https://arxiv.org/abs/2608.09412)"));
  assert.ok(md.includes("- [**github.com [2]** example/repo - GitHub](https://github.com/example/repo)"));
  assert.ok(!md.includes("2608.09412)["), "references must not run together on one line");
  assert.ok(!md.includes("\n\n\n"));
  assert.ok(!/\n[ \t]+\n/.test(md));
});

test("new islands UI: Include References off removes the references list", async () => {
  const ctx = await boot(fixture("new-ui.html"), { storage: { includeSources: false } });
  const md = await download(ctx);
  assert.ok(md.includes("# ICML 2027 高效推理研究主线深度诊断、顶会录用审计与新方向提案"));
  assert.ok(!md.includes("## 参考来源"));
  assert.ok(!md.includes("arxiv.org/abs/2608.09412"));
});

test("new islands UI: select-all falls back to the structured extractor", async () => {
  const ctx = await boot(fixture("new-ui.html"));
  const range = ctx.doc.createRange();
  range.selectNodeContents(ctx.doc.body);
  const selection = ctx.window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  ctx.doc.dispatchEvent(new ctx.window.Event("selectionchange"));
  await sleep(20);

  const md = await download(ctx);
  assert.ok(!md.includes("THINKING SECRET"));
  assert.ok(md.includes("- [**arxiv.org [1]**"));
  assert.ok(!md.includes("2608.09412)["));
});

test("new islands UI: duplicate title heading in the body is removed", async () => {
  const html = fixture("new-ui.html").replace(
    "<h1>ICML 2027 高效推理研究主线深度诊断、顶会录用审计与新方向提案</h1>",
    "<h1>LLM 高效推理研究诊断与新主线</h1>",
  );
  const ctx = await boot(html);
  const md = await download(ctx);
  const occurrences = (md.match(/^# LLM 高效推理研究诊断与新主线$/gm) || []).length;
  assert.equal(occurrences, 1);
});

test("legacy UI: still detected and exported", async () => {
  const ctx = await boot(fixture("legacy-ui.html"));
  assert.equal(ctx.wrapper.style.display, "flex");
  const md = await download(ctx);
  assert.ok(md.includes("# 旧版报告标题"));
  assert.ok(md.includes("旧版正文内容"));
  assert.ok(md.includes("## 参考来源"));
  const sourceLines = md.split("\n").filter((line) => line.includes("https://example.com/a") || line.includes("https://example.org/b"));
  assert.equal(sourceLines.length, 2);
});

test("plain page: hidden without selection, shown when text is selected", async () => {
  const ctx = await boot(fixture("plain.html"));
  assert.equal(ctx.wrapper.style.display, "none");

  const range = ctx.doc.createRange();
  range.selectNodeContents(ctx.doc.querySelector("p"));
  const selection = ctx.window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  ctx.doc.dispatchEvent(new ctx.window.Event("selectionchange"));
  await sleep(20);
  assert.equal(ctx.wrapper.style.display, "flex");
});

test("coexistence: fixed build still works when the store wrapper exists", async () => {
  const html = fixture("new-ui.html").replace(
    "<main>",
    '<div id="gemini-exporter-wrapper" class="gemini-exporter-wrapper" style="display:none"></div><main>',
  );
  const ctx = await boot(html);
  assert.equal(ctx.wrapper.id, "gemini-exporter-wrapper-v2");
  assert.equal(ctx.wrapper.style.display, "flex");
  const md = await download(ctx);
  assert.ok(md.includes("- [**arxiv.org [1]**"));
  assert.ok(!md.includes("THINKING SECRET"));
});
