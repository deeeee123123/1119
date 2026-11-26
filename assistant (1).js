(() => {
  const panel = document.querySelector("#aiPanel");
  const toggle = document.querySelector("#aiToggle");
  const close = document.querySelector("#aiClose");
  const form = document.querySelector("#aiForm");
  const input = document.querySelector("#aiInput");
  const send = document.querySelector("#aiSend");
  const messages = document.querySelector("#aiMessages");
  const quick = document.querySelector("#aiQuickPrompts");
  const history = [];
  let busy = false;

  function openPanel() {
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    input.focus();
  }
  function closePanel() {
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }
  function addMessage(role, text) {
    const item = document.createElement("div");
    item.className = `ai-message ${role}`;
    item.textContent = text;
    messages.append(item);
    messages.scrollTop = messages.scrollHeight;
    return item;
  }
  function setBusy(value) {
    busy = value;
    send.disabled = value;
    input.disabled = value;
    send.textContent = value ? "…" : "↑";
    send.setAttribute("aria-label", value ? "正在回覆" : "送出訊息");
  }
  async function ask(question) {
    const text = question.trim();
    if (!text || busy) return;
    openPanel();
    quick.hidden = true;
    addMessage("user", text);
    history.push({ role: "user", text });
    input.value = "";
    setBusy(true);
    const pending = addMessage("assistant pending", "正在整理你的行程…");
    try {
      if (!window.firebaseAI) throw new Error("Firebase AI Logic 尚未初始化，請重新整理頁面後再試。" );
      const answer = await window.firebaseAI.ask(text, window.getPlannerAiContext?.() || [], history.slice(0, -1));
      pending.remove();
      addMessage("assistant", answer || "目前沒有回覆，請換個方式提問。");
      history.push({ role: "model", text: answer || "" });
    } catch (error) {
      pending.remove();
      history.pop();
      const message = error?.message || "連線 Gemini 時發生問題，請稍後再試。";
      addMessage("error", message.includes("App Check") || message.includes("Site key") ? message : `Gemini 暫時無法回覆：${message}`);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  toggle.addEventListener("click", () => panel.hidden ? openPanel() : closePanel());
  close.addEventListener("click", closePanel);
  form.addEventListener("submit", event => {
    event.preventDefault();
    ask(input.value);
  });
  quick.addEventListener("click", event => {
    const button = event.target.closest("button[data-prompt]");
    if (button) ask(button.dataset.prompt);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });
})();
