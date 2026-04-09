const S = { inputType: "text", mode: "bullet_points", length: "medium", formality: "professional", file: null };
const LENGTHS = ["short", "medium", "detailed"];
const MODE_LABELS = { bullet_points: "Bullets", short_paragraph: "Paragraph", tldr: "TLDR" };
const API_BASE = ["localhost", "127.0.0.1"].includes(window.location.hostname) ? "http://localhost:5000" : null;

function showView(view, btn) {
  document.getElementById("view-summarize").style.display = view === "summarize" ? "block" : "none";
  document.getElementById("view-history").style.display = view === "history" ? "block" : "none";
  document.querySelectorAll(".nav-btn").forEach((button) => button.classList.remove("active"));
  if (btn) btn.classList.add("active");
  if (view === "history") renderHistory();
}

function switchTab(tab, btn) {
  S.inputType = tab;
  hideErr();
  document.querySelectorAll(".itab").forEach((button) => button.classList.remove("on"));
  btn.classList.add("on");
  ["text", "url", "file"].forEach((id) => {
    document.getElementById("tab-" + id).style.display = id === tab ? "block" : "none";
  });
}

function updateCC() {
  const len = document.getElementById("inputText").value.length;
  document.getElementById("char-ct").textContent = len.toLocaleString() + " characters";
}

function setMode(mode, btn) {
  S.mode = mode;
  document.querySelectorAll(".mbtn").forEach((button) => button.classList.remove("on"));
  btn.classList.add("on");
}

function setLength(value) {
  S.length = LENGTHS[value];
  document.getElementById("len-label").textContent = LENGTHS[value];
  LENGTHS.forEach((_, index) => {
    document.getElementById("ll" + index).className = index == value ? "on" : "";
  });
}

function setTone(tone, btn) {
  S.formality = tone;
  document.querySelectorAll(".tbtn").forEach((button) => button.classList.remove("on"));
  btn.classList.add("on");
}

function handleFileSelect(input) {
  const file = input.files[0];
  if (file) setFile(file);
}

function handleDrop(event) {
  event.preventDefault();
  document.getElementById("drop-zone").classList.remove("over");
  const file = event.dataTransfer.files[0];
  if (file) setFile(file);
}

function setFile(file) {
  if (!file.name.toLowerCase().endsWith(".txt")) {
    showErr("Only .txt files are supported.");
    return;
  }
  hideErr();
  S.file = file;
  document.getElementById("drop-inner").innerHTML = `
    <div class="file-info">
      <span style="font-size: 24px;">TXT</span>
      <div>
        <div class="fi-name">${escapeHtml(file.name)}</div>
        <div class="fi-size">${(file.size / 1024).toFixed(1)} KB</div>
      </div>
      <button class="rm-btn" onclick="event.stopPropagation(); clearFile()">X</button>
    </div>`;
}

function clearFile() {
  S.file = null;
  document.getElementById("file-input").value = "";
  document.getElementById("drop-inner").innerHTML = `
    <div class="drop-inner">
      <div class="drop-ic">TXT</div>
      <div class="drop-lbl">Drop a file or click to browse</div>
      <div class="drop-sub">TXT files only</div>
    </div>`;
}

function showErr(message) {
  const box = document.getElementById("err-box");
  box.textContent = message;
  box.style.display = "block";
}

function hideErr() {
  document.getElementById("err-box").style.display = "none";
}

function wc(text) {
  const normalizedText = String(text || "").trim();
  if (!normalizedText) return 0;
  return normalizedText.split(/\s+/).length;
}

async function summarizeText() {
  hideErr();
  const button = document.getElementById("gen-btn");
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Summarizing...";

  try {
    const text = await resolveInputText();
    const language = document.getElementById("lang-select").value;
    const data = API_BASE
      ? await summarizeWithBackend(text, language)
      : summarizeClientSide(text);

    renderSummary(data, text);
    saveToHistory({
      inputType: S.inputType,
      mode: S.mode,
      language,
      date: new Date().toISOString(),
      preview: text.slice(0, 140),
      summary: data.summaryText,
      wordOrig: data.originalWordCount,
      wordSum: data.summaryWordCount
    });
  } catch (error) {
    showErr(error.message || "Something went wrong.");
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

async function summarizeWithBackend(text, language) {
  const response = await fetch(`${API_BASE}/summarize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, tone: S.formality, language, mode: S.mode, length: S.length })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to summarize text.");
  return data;
}

function summarizeClientSide(text) {
  const sentences = String(text)
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  if (!sentences.length) throw new Error("Please enter readable text.");

  let picked = [];
  if (S.mode === "tldr") {
    picked = [sentences[0]];
  } else if (S.mode === "short_paragraph") {
    const count = S.length === "short" ? 2 : S.length === "detailed" ? 5 : 3;
    picked = sentences.slice(0, count);
  } else {
    const count = S.length === "short" ? 3 : S.length === "detailed" ? 7 : 5;
    picked = sentences.slice(0, count);
  }

  const summaryText = picked.join(" ");
  const summary =
    S.mode === "bullet_points"
      ? `<h3>Summary</h3><ul>${picked.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>`
      : `<h3>Summary</h3><p class="summary ${escapeHtml(S.formality)}">${escapeHtml(summaryText)}</p>`;

  return {
    summary,
    summaryText,
    originalWordCount: wc(text),
    summaryWordCount: wc(summaryText)
  };
}

async function resolveInputText() {
  if (S.inputType === "text") {
    const text = document.getElementById("inputText").value.trim();
    if (!text) throw new Error("Please enter some text.");
    return text;
  }

  if (S.inputType === "url") {
    const url = document.getElementById("input-url").value.trim();
    if (!url) throw new Error("Please enter a URL.");
    if (!API_BASE) throw new Error("URL extraction requires backend. On GitHub Pages, paste article text directly.");

    const response = await fetch(`${API_BASE}/extract-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, language: document.getElementById("lang-select").value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to read the URL.");
    return data.text;
  }

  if (!S.file) throw new Error("Please choose a .txt file.");
  return readFileText(S.file);
}

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").trim());
    reader.onerror = () => reject(new Error("Unable to read the selected file."));
    reader.readAsText(file);
  });
}

function renderSummary(data, sourceText) {
  const renderedText = document.getElementById("output");
  const outputText = data.summaryText || stripHtml(data.summary || "");
  const originalWords = data.originalWordCount ?? wc(sourceText);
  const summaryWords = data.summaryWordCount ?? wc(outputText);
  const reduction = originalWords ? Math.max(0, Math.round(((originalWords - summaryWords) / originalWords) * 100)) : 0;

  document.getElementById("out-placeholder").style.display = "none";
  document.getElementById("out-card").style.display = "block";
  renderedText.innerHTML = data.summary;
  document.getElementById("s-orig").textContent = `${originalWords} words`;
  document.getElementById("s-sum").textContent = `${summaryWords} words`;
  document.getElementById("s-pct").textContent = `${reduction}%`;
}

function exportTxt() {
  const text = document.getElementById("output").textContent.trim();
  if (!text) return;
  const link = document.createElement("a");
  const href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  link.href = href;
  link.download = "summary.txt";
  link.click();
  URL.revokeObjectURL(href);
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem("condensr_history") || "[]");
  } catch {
    return [];
  }
}

function saveToHistory(entry) {
  const history = getHistory();
  history.unshift(entry);
  if (history.length > 20) history.length = 20;
  localStorage.setItem("condensr_history", JSON.stringify(history));
}

function clearHistory() {
  if (!confirm("Delete all history?")) return;
  localStorage.removeItem("condensr_history");
  renderHistory();
}

function renderHistory() {
  const history = getHistory();
  const list = document.getElementById("hist-list");
  const empty = document.getElementById("hist-empty");
  const count = document.getElementById("hist-count");
  count.textContent = history.length ? `${history.length} summar${history.length === 1 ? "y" : "ies"}` : "History";

  if (!history.length) {
    empty.style.display = "block";
    list.innerHTML = "";
    return;
  }

  empty.style.display = "none";
  const typeClass = { text: "bt", url: "bu", file: "bf" };
  list.innerHTML = history.map((item, index) => `
    <div class="hcard">
      <div class="hcard-hdr" onclick="toggleHist(${index})">
        <div class="hmeta">
          <span class="hbadge ${typeClass[item.inputType] || "bt"}">${escapeHtml(item.inputType)}</span>
          <span class="hbadge bm">${escapeHtml(MODE_LABELS[item.mode] || item.mode || "")}</span>
          <span class="hbadge bm">${escapeHtml(item.language || "english")}</span>
          <span class="hdate">${new Date(item.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
        </div>
        <div class="hprev">${escapeHtml(item.preview || "-")}</div>
        <div class="hstats">${Number(item.wordOrig || 0).toLocaleString()} -&gt; ${Number(item.wordSum || 0).toLocaleString()} words</div>
      </div>
      <div class="hcard-body" id="hb-${index}">
        <div class="hsum">${escapeHtml(item.summary || "")}</div>
        <button class="hdel" onclick="deleteHist(${index})">Delete</button>
      </div>
    </div>`).join("");
}

function toggleHist(index) {
  document.getElementById("hb-" + index).classList.toggle("open");
}

function deleteHist(index) {
  const history = getHistory();
  history.splice(index, 1);
  localStorage.setItem("condensr_history", JSON.stringify(history));
  renderHistory();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtml(value) {
  const temp = document.createElement("div");
  temp.innerHTML = value;
  return temp.textContent || temp.innerText || "";
}
