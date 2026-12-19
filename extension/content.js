const executedSignatures = new Set();
let isReady = false;
let scanTimer = null;

const HOST = location.hostname;

const ADAPTERS = [
  {
    name: "gemini",
    match: () => HOST.includes("gemini.google.com"),
    assistant: "model-response, message-content, .model-response-text",
    user: "user-query, .query-text, [data-test-id='user-query']",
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

const BRIDGE_SYSTEM_PROMPT = `СИСТЕМНАЯ ИНСТРУКЦИЯ (AI Bridge FULL CONTROL v6.3):
Ты подключён к моему ПК (Windows) через локальный мост. Чтобы выполнить действие на компьютере, выводи в ответе JSON-блок формата:
\`\`\`json
{"action": "название", "target": "цель", "content": "содержимое", "extra": "доп_параметр"}
\`\`\`

Доступные команды (action):
- open_app, kill_app, open_url
- read_file, list_dir, write_file, append_file, delete_path, open_path
- paste_text, type_text, hotkey, press_key
- mouse_click, mouse_double_click, mouse_move, scroll, screenshot
- window, media, shell, powershell, batch

Правила:
- Для обычных разговоров отвечай текстом как обычно.
- Когда нужно действие на ПК — выводи валидный JSON-блок.
Подтверди подключение одной короткой фразой: "⚡ Мост подключён. Готов управлять ПК."`;

function getBlockText(el) {
  return (el?.textContent || el?.innerText || "").trim();
}

function extractJsonCommand(rawText) {
  if (!rawText) return null;
  const cleaned = rawText.replace(/\u200B|\u00A0/g, " ").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  const candidate = cleaned.slice(start, end + 1);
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

function createSpoiler(titleText, bodyText, accentColor = "#38bdf8") {
  const wrapper = document.createElement("details");
  wrapper.dataset.bridgeSpoiler = "1";
  wrapper.style.cssText = [
    "background:#141b2d",
    "border:1px solid #2b3a55",
    "border-radius:10px",
    "padding:6px 12px",
    "margin:6px 0",
    "color:#e2e8f0",
    "font-family:'Segoe UI',system-ui,sans-serif",
    "font-size:12.5px",
    "cursor:pointer",
    "max-width:100%",
    "box-sizing:border-box"
  ].join(";");

  const summary = document.createElement("summary");
  summary.style.cssText = `font-weight:600;color:${accentColor};list-style:none;outline:none;user-select:none;display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;
  summary.textContent = titleText;

  const pre = document.createElement("pre");
  pre.style.cssText = "margin:8px 0 2px;padding:8px;background:#0b1120;border-radius:6px;font-size:11.5px;color:#94a3b8;overflow-x:auto;white-space:pre-wrap;max-height:280px;overflow-y:auto;";
  pre.textContent = bodyText;

  wrapper.appendChild(summary);
  wrapper.appendChild(pre);
  return { wrapper, summary, pre };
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
    if (sendBtn && !sendBtn.disabled) {
      sendBtn.click();
    } else {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
    }
  }, 200);
}

function collapseAssistantCommand(container, cmdObj, rawJson) {
  if (!container || container.dataset.bridgeCollapsed === "1") return;
  container.dataset.bridgeCollapsed = "1";

  const shortTarget = cmdObj.target ? `: ${String(cmdObj.target).slice(0, 48)}` : "";
  const { wrapper, summary } = createSpoiler(`⏳ ${cmdObj.action}${shortTarget}`, rawJson, "#38bdf8");

  container.style.display = "none";
  container.parentNode?.insertBefore(wrapper, container);

  chrome.runtime.sendMessage({ type: "EXEC_CMD", cmd: cmdObj }, (response) => {
    if (chrome.runtime.lastError || !response || !response.ok) {
      const errMsg = response?.message || chrome.runtime.lastError?.message || "Ошибка моста (проверь start.bat)";
      summary.style.color = "#f87171";
      summary.textContent = `⚠️ ${cmdObj.action}${shortTarget} — ${errMsg.slice(0, 60)}`;
      if (!cmdObj.no_reply) autoReplyToChat("⚡ Ошибка моста: " + errMsg.slice(0, 4000));
    } else {
      const out = response.result || response.message || "Выполнено";
      summary.style.color = "#4ade80";
      summary.textContent = `✅ ${cmdObj.action}${shortTarget}`;
      if (!cmdObj.no_reply) {
        const replyText = typeof out === "string" ? out : JSON.stringify(out, null, 2);
        autoReplyToChat(`⚡ ${replyText.slice(0, 6000)}`);
      }
    }
  });
}

function collapseBridgeOutputMessages() {
  let userNodes = [];
  try {
    userNodes = Array.from(document.querySelectorAll(ACTIVE_ADAPTER.user));
  } catch (e) {}

  for (const node of userNodes) {
    if (node.dataset.bridgeOutCollapsed === "1") continue;
    const text = getBlockText(node);
    if (!text.startsWith("⚡")) continue;

    node.dataset.bridgeOutCollapsed = "1";
    const firstLine = text.split("\n")[0].replace(/^⚡\s*/, "").slice(0, 68);
    const label = `⚡ ${firstLine || "Результат команды"} (${text.length} симв.) — нажми чтобы развернуть`;
    const { wrapper } = createSpoiler(label, text, "#a78bfa");

    Array.from(node.childNodes).forEach(ch => {
      if (ch.nodeType === 1) ch.style.display = "none";
    });
    node.appendChild(wrapper);
  }
}

function scanPage() {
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
  document.querySelectorAll("pre, code, code-block").forEach((el, idx) => {
    const parsed = extractJsonCommand(getBlockText(el));
    if (parsed) executedSignatures.add(`cmd_${idx}_${parsed.rawJson.replace(/\s+/g, "")}`);
  });
  isReady = true;
  collapseBridgeOutputMessages();
}, 1200);

const observer = new MutationObserver(scheduleScan);
observer.observe(document.documentElement, { childList: true, subtree: true });
