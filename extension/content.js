const executedSignatures = new Set();
let isReady = false;
let scanTimer = null;
const BRIDGE_MARKER = "⚡[AB] ";
const BRIDGE_PROMPT = `СИСТЕМНАЯ ИНСТРУКЦИЯ (AI Bridge FULL CONTROL v6.2):
Ты подключён к моему ПК (Windows) через локальный мост. Чтобы выполнить действие на компьютере, выводи в ответе JSON-блок формата:
\`\`\`json
{"action": "название", "target": "цель", "content": "содержимое", "extra": "доп_параметр"}
\`\`\`

Доступные команды (action):
1. Программы и ссылки:
- "open_app" | target: имя программы ("calc", "notepad", "chrome", "telegram", "steam", "discord" и т.д.)
- "kill_app" | target: имя процесса ("notepad.exe")
- "open_url" | target: URL ("https://...")

2. Файлы, папки и код (по умолчанию пути от Рабочего стола, либо полный путь):
- "read_file" | target: путь к файлу, extra: опционально диапазон строк ("1:120")
- "list_dir" | target: путь к папке (если пусто — Рабочий стол)
- "write_file" | target: "Desktop/script.py", content: текст файла, extra: "open" (открыть) или "run" (запустить .py в cmd)
- "append_file" | target: путь, content: текст для дозаписи
- "delete_path" | target: путь к файлу/папке
- "open_path" | target: путь к файлу/папке

3. Клавиатура и ввод:
- "paste_text" | content: любой текст/код (вставляет через буфер Ctrl+V), extra: "enter" (нажать Enter после вставки)
- "type_text" | target: латинский текст для посимвольного ввода
- "hotkey" | target: комбинация ("ctrl+c", "alt+tab", "win+d", "ctrl+shift+esc")
- "press_key" | target: клавиша ("enter", "esc", "space", "tab"), extra: количество нажатий

4. Мышь и экран:
- "mouse_click" | target: "x,y", extra: "left" / "right" / "middle"
- "mouse_double_click" | target: "x,y"
- "mouse_move" | target: "x,y"
- "scroll" | target: число (например "-500" вниз, "500" вверх)
- "screenshot" | target: путь (или пусто), extra: "open"

5. Окна, звук, терминал и цепочки:
- "window" | target: часть заголовка окна, extra: "focus" / "minimize" / "maximize" / "close"
- "media" | target: "play_pause" / "next" / "prev" / "mute" / "vol_up" / "vol_down", extra: кол-во шагов
- "shell" | target: команда CMD (таймаут 15с)
- "powershell" | target: команда PowerShell (таймаут 15с)
- "batch" | content: JSON-массив шагов [{"action": "...", "target": "..."}, {"action": "sleep", "target": "0.5"}]

Правила:
- Для обычных разговоров отвечай текстом как обычно.
- Для проверки файлов и папок всегда предпочитай "read_file" и "list_dir". Когда нужно действие на ПК — выводи валидный JSON-блок. Если нужно сделать несколько действий подряд (например, открыть Блокнот -> подождать -> вставить текст), используй "batch".

Подтверди подключение одной короткой фразой: "⚡ Мост подключён. Готов управлять ПК."`;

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
    #ab-floating-btn {
      position: fixed;
      bottom: 18px;
      right: 18px;
      z-index: 999999;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid rgba(56, 189, 248, 0.4);
      background: rgba(15, 23, 42, 0.92);
      color: #e2e8f0;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      backdrop-filter: blur(10px);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
      transition: transform .15s ease, border-color .15s ease, opacity .15s ease;
      user-select: none;
    }
    #ab-floating-btn:hover { transform: translateY(-1px); border-color: #38bdf8; }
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

function mountFloatingButton() {
  if (document.getElementById("ab-floating-btn") || !document.body) return;
  const btn = document.createElement("button");
  btn.id = "ab-floating-btn";
  btn.type = "button";
  btn.title = "PC: Bridge — отправить системный промпт в чат";

  const dot = document.createElement("span");
  dot.className = "ab-dot";
  dot.id = "ab-btn-dot";

  const label = document.createElement("span");
  label.id = "ab-btn-label";
  label.textContent = "PC: Bridge";

  btn.appendChild(dot);
  btn.appendChild(label);

  btn.addEventListener("click", () => {
    autoReplyToChat(BRIDGE_PROMPT);
    label.textContent = "✓ Отправлено";
    setTimeout(() => {
      label.textContent = "PC: Bridge";
    }, 1500);
  });

  document.body.appendChild(btn);
}

function setButtonBusy(isBusy) {
  const dot = document.getElementById("ab-btn-dot");
  if (!dot) return;
  dot.className = isBusy ? "ab-spinner" : "ab-dot";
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
    if (obj && typeof obj.action === "string" && obj.action !== "название") return { obj, rawJson: candidate };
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
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.removeAttribute("disabled");
      sendBtn.click();
    } else {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
    }
  }, 200);
}

function collapseAssistantCommand(container, cmdObj, rawJson) {
  if (!container || container.dataset.bridgeCollapsed === "1") return;
  container.dataset.bridgeCollapsed = "1";

  setButtonBusy(true);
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
    setButtonBusy(false);
    const sec = ((performance.now() - t0) / 1000).toFixed(2);
    if (chrome.runtime.lastError || !response || !response.ok) {
      const errMsg = response?.message || chrome.runtime.lastError?.message || "Ошибка моста";
      card.wrapper.classList.add("ab-err");
      card.icon.className = "ab-dot ab-dot-err";
      card.titleEl.textContent = `${cmdObj.action}${shortTarget} — ошибка`;
      card.metaEl.textContent = `${sec}s • ~${estTokens(errMsg)} tok`;
      if (!cmdObj.no_reply) autoReplyToChat(`${BRIDGE_MARKER}Ошибка моста: ` + errMsg.slice(0, 4000));
    } else {
      const out = response.result || response.message || "Выполнено";
      const replyText = typeof out === "string" ? out : JSON.stringify(out, null, 2);
      card.wrapper.classList.add("ab-ok");
      card.icon.className = "ab-dot";
      card.titleEl.textContent = `Готово: ${cmdObj.action}${shortTarget}`;
      card.metaEl.textContent = `${sec}s • ~${estTokens(rawJson + replyText)} tok`;
      if (!cmdObj.no_reply) autoReplyToChat(`${BRIDGE_MARKER}${replyText.slice(0, 6000)}`);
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
    if (!text.startsWith(BRIDGE_MARKER)) continue;

    node.dataset.bridgeOutCollapsed = "1";
    const cleanBody = text.slice(BRIDGE_MARKER.length).trim();
    const toks = estTokens(cleanBody);
    const label = cleanBody.startsWith("Ошибка моста:") ? "Ошибка выполнения" : "Результат отправлен в ИИ";
    const card = createUiCard({
      title: `⚡ ${label}`,
      meta: `~${toks} tok • ${cleanBody.length} симв.`,
      body: cleanBody,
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
  mountFloatingButton();
  collapseBridgeOutputMessages();
  if (!isReady || isGenerating()) return;

  let blocks = [];
  try {
    blocks = Array.from(document.querySelectorAll("pre, code, code-block"));
  } catch (e) {}

  blocks.forEach((el) => {
    if (el.dataset.bridgeCollapsed === "1" || el.closest("[data-bridge-spoiler='1']")) return;
    const parsed = extractJsonCommand(getBlockText(el));
    if (!parsed) return;
    const sig = parsed.rawJson.replace(/\s+/g, "");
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
  mountFloatingButton();
  document.querySelectorAll("pre, code, code-block").forEach((el) => {
    const parsed = extractJsonCommand(getBlockText(el));
    if (parsed) executedSignatures.add(parsed.rawJson.replace(/\s+/g, ""));
  });
  isReady = true;
  collapseBridgeOutputMessages();
}, 1000);

const observer = new MutationObserver(scheduleScan);
observer.observe(document.documentElement, { childList: true, subtree: true });
