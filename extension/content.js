const executedSignatures = new Set();
let isReady = false;
let scanTimer = null;

const HOST = location.hostname;

const ADAPTERS = [
  {
    name: "gemini",
    match: () => HOST.includes("gemini.google.com"),
    assistant: "model-response, message-content, .model-response-text",
    user: "user-query, .user-query-container, .query-text, [data-test-id='user-query']",
    input: "div[contenteditable='true'][role='textbox'], rich-textarea div[contenteditable='true'], textarea",
    send: "button[aria-label*='Send' i], button[aria-label*='Отправить' i], button.send-button",
    stop: "button[aria-label*='Stop' i], button[aria-label*='Остановить' i]"
  },
  {
    name: "aistudio",
    match: () => HOST.includes("aistudio.google.com"),
    assistant: "ms-chat-turn[data-turn-role='Model'], .model-prompt-container, [data-turn-role='Model']",
    user: "ms-chat-turn[data-turn-role='User'], [data-turn-role='User']",
    input: "textarea, div[contenteditable='true']",
    send: "button[aria-label*='Run' i], button.run-button, button[type='submit']",
    stop: "button[aria-label*='Stop' i]"
  },
  {
    name: "chatgpt",
    match: () => HOST.includes("chatgpt.com") || HOST.includes("chat.openai.com"),
    assistant: "[data-message-author-role='assistant']",
    user: "[data-message-author-role='user']",
    input: "#prompt-textarea, div[contenteditable='true'], textarea",
    send: "button[data-testid='send-button'], button[aria-label*='Send' i]",
    stop: "button[data-testid='stop-button'], button[aria-label*='Stop' i]"
  },
  {
    name: "claude",
    match: () => HOST.includes("claude.ai"),
    assistant: ".font-claude-message, [data-is-streaming], div.font-claude-response",
    user: "[data-testid='user-message'], .font-user-message",
    input: "div[contenteditable='true'].ProseMirror, div[contenteditable='true']",
    send: "button[aria-label*='Send' i], button[aria-label*='Отправить' i]",
    stop: "button[aria-label*='Stop' i]"
  },
  {
    name: "deepseek",
    match: () => HOST.includes("deepseek.com"),
    assistant: ".ds-markdown, [class*='markdown']",
    user: "[class*='message-user'], .fbb737a4",
    input: "textarea#chat-input, textarea",
    send: "div[role='button'][aria-disabled='false'], button[type='submit']",
    stop: "button[aria-label*='Stop' i]"
  },
  {
    name: "alice",
    match: () => HOST.includes("alice.yandex.ru") || HOST.includes("ya.ru"),
    assistant: "[class*='message_type_bot'], [class*='answer'], [class*='markdown']",
    user: "[class*='message_type_user'], [class*='query']",
    input: "textarea, div[contenteditable='true']",
    send: "button[type='submit'], button[aria-label*='Отправить' i]",
    stop: "button[aria-label*='Остановить' i]"
  },
  {
    name: "gigachat",
    match: () => HOST.includes("giga.chat"),
    assistant: "[class*='assistant'], [class*='answer'], [class*='markdown']",
    user: "[class*='user-message'], [class*='question']",
    input: "textarea, div[contenteditable='true']",
    send: "button[type='submit'], button[aria-label*='Отправить' i]",
    stop: "button[aria-label*='Остановить' i]"
  },
  {
    name: "perplexity",
    match: () => HOST.includes("perplexity.ai"),
    assistant: ".prose, [class*='markdown']",
    user: "[class*='query'], h1",
    input: "textarea, div[contenteditable='true']",
    send: "button[aria-label*='Submit' i], button[aria-label*='Ask' i]",
    stop: "button[aria-label*='Stop' i]"
  },
  {
    name: "qwen",
    match: () => HOST.includes("qwen.ai"),
    assistant: ".markdown-body, [class*='assistant'] [class*='markdown']",
    user: "[class*='user-message']",
    input: "textarea#chat-input, textarea",
    send: "button#send-message-button, button[type='submit']",
    stop: "button[aria-label*='Stop' i]"
  },
  {
    name: "kimi",
    match: () => HOST.includes("kimi.moonshot.cn") || HOST.includes("kimi.ai"),
    assistant: ".markdown, [class*='segment-assistant']",
    user: "[class*='segment-user']",
    input: "div[contenteditable='true'], textarea",
    send: "button[class*='send'], button[type='submit']",
    stop: "button[class*='stop']"
  },
  {
    name: "grok",
    match: () => HOST.includes("grok.com"),
    assistant: ".response-content-markdown, .prose, [class*='markdown']",
    user: "[class*='user-message'], .bg-surface-l2",
    input: "textarea, div[contenteditable='true']",
    send: "button[aria-label*='Submit' i], button[type='submit']",
    stop: "button[aria-label*='Stop' i]"
  }
];

const ACTIVE_ADAPTER = ADAPTERS.find(a => a.match()) || {
  name: "generic",
  assistant: "model-response, .markdown, .prose, pre, code",
  user: "[data-message-author-role='user'], user-query",
  input: "textarea, div[contenteditable='true']",
  send: "button[type='submit'], button[aria-label*='Send' i], button[aria-label*='Отправить' i]",
  stop: "button[aria-label*='Stop' i], button[aria-label*='Остановить' i]"
};

function injectStyles() {
  if (document.getElementById("ai-bridge-ui-styles")) return;
  const style = document.createElement("style");
  style.id = "ai-bridge-ui-styles";
  style.textContent = `
    @keyframes ab-spin { to { transform: rotate(360deg); } }
    @keyframes ab-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
    .ab-card {
      background: rgba(18, 24, 38, 0.92);
      border: 1px solid rgba(56, 189, 248, 0.25);
      border-radius: 12px;
      padding: 6px 12px;
      margin: 6px 0;
      color: #e2e8f0;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      font-size: 12.5px;
      max-width: 100%;
      box-sizing: border-box;
      backdrop-filter: blur(8px);
    }
    .ab-card.ab-out {
      border-color: rgba(167, 139, 250, 0.35);
      background: rgba(24, 19, 41, 0.92);
    }
    .ab-card.ab-ok { border-color: rgba(74, 222, 128, 0.35); }
    .ab-card.ab-err { border-color: rgba(248, 113, 113, 0.45); }
    .ab-card summary {
      list-style: none;
      outline: none;
      cursor: pointer;
      user-select: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .ab-card summary::-webkit-details-marker { display: none; }
    .ab-left { display: flex; align-items: center; gap: 8px; min-width: 0; overflow: hidden; }
    .ab-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ab-meta {
      font-size: 11px;
      color: #94a3b8;
      background: rgba(255,255,255,0.06);
      padding: 2px 7px;
      border-radius: 999px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .ab-spinner {
      width: 12px; height: 12px;
      border: 2px solid rgba(56, 189, 248, 0.3);
      border-top-color: #38bdf8;
      border-radius: 50%;
      animation: ab-spin .8s linear infinite;
      flex-shrink: 0;
    }
    .ab-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: #4ade80; flex-shrink: 0;
    }
    .ab-dot.ab-dot-out { background: #a78bfa; }
    .ab-dot.ab-dot-err { background: #f87171; }
    .ab-pre {
      margin: 8px 0 2px;
      padding: 8px 10px;
      background: #0b101d;
      border-radius: 8px;
      font-size: 11.5px;
      color: #cbd5e1;
      overflow-x: auto;
      white-space: pre-wrap;
      max-height: 280px;
      overflow-y: auto;
      border: 1px solid rgba(255,255,255,0.06);
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function estTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function getBlockText(el) {
  return (el?.textContent || el?.innerText || "").replace(/\u200B|\u00A0/g, " ").trim();
}

function extractJsonCommand(rawText) {
  if (!rawText) return null;
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  const candidate = rawText.slice(start, end + 1);
  if (!candidate.includes('"action"')) return null;
  try {
    const obj = JSON.parse(candidate);
    if (obj && typeof obj.action === "string") return { obj, rawJson: candidate };
  } catch (e) {}
  return null;
}

function isGenerating() {
  try {
    return !!document.querySelector(ACTIVE_ADAPTER.stop);
  } catch (e) {
    return false;
  }
}

function createUiCard({ title, meta, body, cls = "", iconType = "dot-out" }) {
  injectStyles();
  const wrapper = document.createElement("details");
  wrapper.dataset.bridgeSpoiler = "1";
  wrapper.className = `ab-card ${cls}`;

  const summary = document.createElement("summary");
  const left = document.createElement("span");
  left.className = "ab-left";

  const icon = document.createElement("span");
  if (iconType === "spinner") icon.className = "ab-spinner";
  else if (iconType === "dot-ok") icon.className = "ab-dot";
  else if (iconType === "dot-err") icon.className = "ab-dot ab-dot-err";
  else icon.className = "ab-dot ab-dot-out";

  const titleEl = document.createElement("span");
  titleEl.className = "ab-title";
  titleEl.textContent = title;

  left.appendChild(icon);
  left.appendChild(titleEl);

  const metaEl = document.createElement("span");
  metaEl.className = "ab-meta";
  metaEl.textContent = meta;

  summary.appendChild(left);
  summary.appendChild(metaEl);

  const pre = document.createElement("pre");
  pre.className = "ab-pre";
  pre.textContent = body;

  wrapper.appendChild(summary);
  wrapper.appendChild(pre);
  return { wrapper, icon, titleEl, metaEl, pre };
}

function autoReplyToChat(text) {
  const input = document.querySelector(ACTIVE_ADAPTER.input);
  if (!input) return;
  input.focus();

  if (input.tagName === "TEXTAREA" || input.tagName === "INPUT") {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
    if (setter) setter.call(input, text);
    else input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  setTimeout(() => {
    const sendBtn = document.querySelector(ACTIVE_ADAPTER.send);
    if (sendBtn && !sendBtn.disabled) sendBtn.click();
    else input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
  }, 200);
}

function collapseAssistantCommand(container, cmdObj, rawJson) {
  if (!container || container.dataset.bridgeCollapsed === "1") return;
  container.dataset.bridgeCollapsed = "1";

  const t0 = performance.now();
  const shortTarget = cmdObj.target ? `: ${String(cmdObj.target).slice(0, 40)}` : "";
  const card = createUiCard({
    title: `Выполняю ${cmdObj.action}${shortTarget}...`,
    meta: `~${estTokens(rawJson)} tok`,
    body: rawJson,
    iconType: "spinner"
  });

  container.style.display = "none";
  container.parentNode?.insertBefore(card.wrapper, container);

  chrome.runtime.sendMessage({ type: "EXEC_CMD", cmd: cmdObj }, (response) => {
    const sec = ((performance.now() - t0) / 1000).toFixed(2);
    if (chrome.runtime.lastError || !response || !response.ok) {
      const errMsg = response?.message || chrome.runtime.lastError?.message || "Ошибка моста";
      card.wrapper.classList.add("ab-err");
      card.icon.className = "ab-dot ab-dot-err";
      card.titleEl.textContent = `${cmdObj.action}${shortTarget} — ошибка`;
      card.metaEl.textContent = `${sec}s • ~${estTokens(errMsg)} tok`;
      if (!cmdObj.no_reply) autoReplyToChat("⚡ Ошибка моста: " + errMsg.slice(0, 4000));
    } else {
      const out = response.result || response.message || "Выполнено";
      const replyText = typeof out === "string" ? out : JSON.stringify(out, null, 2);
      card.wrapper.classList.add("ab-ok");
      card.icon.className = "ab-dot";
      card.titleEl.textContent = `Готово: ${cmdObj.action}${shortTarget}`;
      card.metaEl.textContent = `${sec}s • ~${estTokens(rawJson + replyText)} tok`;
      if (!cmdObj.no_reply) autoReplyToChat(`⚡ ${replyText.slice(0, 6000)}`);
    }
  });
}

function collapseBridgeOutputMessages() {
  let nodes = [];
  try {
    nodes = Array.from(document.querySelectorAll(ACTIVE_ADAPTER.user));
  } catch (e) {}

  for (const node of nodes) {
    if (node.dataset.bridgeOutCollapsed === "1" || node.querySelector("[data-bridge-spoiler='1']")) continue;
    const text = getBlockText(node);
    if (!text.startsWith("⚡") && !text.includes("⚡ CMD:") && !text.includes("⚡ 📄") && !text.includes("⚡ Файл записан")) continue;

    node.dataset.bridgeOutCollapsed = "1";
    const toks = estTokens(text);
    const label = text.includes("Ошибка моста") ? "Ошибка выполнения" : "Результат отправлен в ИИ";
    const card = createUiCard({
      title: `⚡ ${label}`,
      meta: `~${toks} tok • ${text.length} симв.`,
      body: text,
      cls: "ab-out",
      iconType: "dot-out"
    });

    Array.from(node.childNodes).forEach(ch => {
      if (ch.nodeType === 1) ch.style.display = "none";
      else if (ch.nodeType === 3 && ch.textContent.trim()) ch.textContent = "";
    });
    node.appendChild(card.wrapper);
  }
}

function scanPage() {
  injectStyles();
  collapseBridgeOutputMessages();
  if (!isReady || isGenerating()) return;

  let blocks = [];
  try {
    blocks = Array.from(document.querySelectorAll("pre, code, code-block"));
  } catch (e) {}

  blocks.forEach((el, idx) => {
    if (el.dataset.bridgeCollapsed === "1" || el.closest("[data-bridge-spoiler='1']")) return;
    const parsed = extractJsonCommand(getBlockText(el));
    if (!parsed) return;
    const sig = `cmd_${idx}_${parsed.rawJson.replace(/\s+/g, "")}`;
    if (executedSignatures.has(sig)) return;
    executedSignatures.add(sig);
    collapseAssistantCommand(el, parsed.obj, parsed.rawJson);
  });
}

function scheduleScan() {
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(scanPage, 150);
}

setTimeout(() => {
  injectStyles();
  document.querySelectorAll("pre, code, code-block").forEach((el, idx) => {
    const parsed = extractJsonCommand(getBlockText(el));
    if (parsed) executedSignatures.add(`cmd_${idx}_${parsed.rawJson.replace(/\s+/g, "")}`);
  });
  isReady = true;
  collapseBridgeOutputMessages();
}, 1000);

const observer = new MutationObserver(scheduleScan);
observer.observe(document.documentElement, { childList: true, subtree: true });
