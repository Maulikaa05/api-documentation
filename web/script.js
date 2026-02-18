/* ── State ── */
let selectedFile = null;
let progressInterval = null;

/* ── Tab switching ── */
function showTab(tab) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
  document.getElementById("tab-" + tab).classList.add("active");
  document.getElementById("content-" + tab).classList.add("active");
}

/* ── File handling ── */
function handleDragOver(e) {
  e.preventDefault();
  document.getElementById("dropZone").classList.add("dragging");
}
function handleDragLeave() {
  document.getElementById("dropZone").classList.remove("dragging");
}
function handleDrop(e) {
  e.preventDefault();
  document.getElementById("dropZone").classList.remove("dragging");
  const file = e.dataTransfer.files[0];
  if (file && file.name.endsWith(".zip")) {
    selectedFile = file;
    showFileSelected(file.name);
  }
}
function handleFileSelect(e) {
  const file = e.target.files[0];
  if (file) { selectedFile = file; showFileSelected(file.name); }
}
function showFileSelected(name) {
  document.getElementById("dropZone").style.display = "none";
  document.getElementById("fileSelected").style.display = "flex";
  document.getElementById("fileName").textContent = name;
  document.getElementById("generateZipBtn").disabled = false;
}
function clearFile() {
  selectedFile = null;
  document.getElementById("dropZone").style.display = "flex";
  document.getElementById("fileSelected").style.display = "none";
  document.getElementById("generateZipBtn").disabled = true;
  document.getElementById("fileInput").value = "";
}

/* ── GitHub URL validation ── */
function validateGithubUrl() {
  const url = document.getElementById("githubUrl").value.trim();
  document.getElementById("generateGithubBtn").disabled = !/^https?:\/\/github\.com\/[^/]+\/[^/]+/.test(url);
}

/* ── Progress ── */
const ANALYSIS_STEPS = [
  { pct: 8,  label: "📂 Reading project files..." },
  { pct: 20, label: "🔍 Detecting framework & language..." },
  { pct: 35, label: "🔬 Extracting API routes from source code..." },
  { pct: 50, label: "📐 Parsing request/response schemas..." },
  { pct: 62, label: "🔑 Detecting authentication patterns..." },
  { pct: 72, label: "📅 Reading git commit history..." },
  { pct: 80, label: "📖 Parsing README metadata..." },
  { pct: 88, label: "🏗️ Building documentation structure..." },
  { pct: 94, label: "✍️ Rendering interactive HTML output..." },
  { pct: 98, label: "✅ Finalizing documentation..." },
];

function startProgress(title) {
  showSection("progressSection");
  document.getElementById("progressTitle").textContent = title;
  document.getElementById("progressBar").style.width = "0%";
  document.getElementById("progressStep").textContent = "Initializing...";
  const list = document.getElementById("progressStepsList");
  list.innerHTML = "";

  let stepIdx = 0;
  let pct = 0;

  progressInterval = setInterval(() => {
    if (stepIdx < ANALYSIS_STEPS.length) {
      const step = ANALYSIS_STEPS[stepIdx];
      pct = step.pct;
      document.getElementById("progressBar").style.width = pct + "%";
      document.getElementById("progressStep").textContent = step.label;
      // Add to step list
      const div = document.createElement("div");
      div.className = "progress-step-item";
      div.textContent = step.label;
      list.appendChild(div);
      list.scrollTop = list.scrollHeight;
      stepIdx++;
    }
  }, 900);
}

function stopProgress() {
  clearInterval(progressInterval);
  document.getElementById("progressBar").style.width = "100%";
}

/* ── Generate from ZIP ── */
async function generateFromZip() {
  if (!selectedFile) return;
  const fd = new FormData();
  fd.append("file", selectedFile);
  startProgress("Analyzing " + selectedFile.name + "...");
  try {
    const res = await fetch("/upload/zip", { method: "POST", body: fd });
    const data = await res.json();
    stopProgress();
    if (data.success) showResults(data);
    else showError(data.error, data.detail);
  } catch (e) {
    stopProgress();
    showError("Network error: " + e.message);
  }
}

/* ── Generate from GitHub ── */
async function generateFromGithub() {
  const url = document.getElementById("githubUrl").value.trim();
  if (!url) return;
  document.getElementById("generateGithubBtn").disabled = true;
  const repoName = url.split("/").slice(-1)[0];
  startProgress("Cloning " + repoName + " from GitHub...");
  try {
    const res = await fetch("/upload/github", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repoUrl: url }),
    });
    const data = await res.json();
    stopProgress();
    if (data.success) showResults(data);
    else showError(data.error);
  } catch (e) {
    stopProgress();
    showError("Network error: " + e.message);
  } finally {
    document.getElementById("generateGithubBtn").disabled = false;
  }
}

/* ── Show Results ── */
function showResults(data) {
  showSection("resultsSection");

  // Meta
  const metaEl = document.getElementById("resultsMeta");
  const parts = [];
  if (data.fromOpenApiSpec) {
    parts.push(`<span class="meta-badge meta-openapi">✅ OpenAPI Spec · ${data.openApiSpecFile || "openapi.json"} · 100% accuracy</span>`);
  } else {
    if (data.framework) parts.push(`<span class="meta-badge">${data.framework}</span>`);
    if (data.confidence) parts.push(`<span class="meta-badge meta-conf">Confidence: ${data.confidence}%</span>`);
  }
  if (data.lastUpdated) parts.push(`<span class="meta-badge meta-date">📅 Last commit: ${data.lastUpdated}</span>`);
  if (data.gitCommit) parts.push(`<span class="meta-badge meta-commit">🔖 ${data.gitCommit}</span>`);
  metaEl.innerHTML = parts.join(" ");

  // Status banner
  if (data.projectStatus && data.projectStatus !== "active") {
    const banner = document.getElementById("statusBanner");
    banner.style.display = "block";
    const labels = { deprecated: "⚠️ Project Status: Deprecated / Not Actively Maintained", beta: "🧪 Project Status: Beta / Experimental" };
    const cls = data.projectStatus === "deprecated" ? "status-deprecated" : "status-beta";
    banner.className = "status-banner " + cls;
    banner.textContent = labels[data.projectStatus] || ("Status: " + data.projectStatus);
  }

  // Stats
  const statsEl = document.getElementById("statsGrid");
  statsEl.innerHTML = [
    { label: "Endpoints", value: data.apiCount || 0, icon: "🔗" },
    { label: "Source Files", value: data.fileCount || 0, icon: "📄" },
    { label: "API Groups", value: data.groupCount || 0, icon: "📁" },
    { label: "Framework", value: (data.framework || "").split(" ")[0], icon: "⚙️" },
  ].map(s => `
    <div class="stat-card">
      <div class="stat-icon">${s.icon}</div>
      <div class="stat-value">${s.value}</div>
      <div class="stat-label">${s.label}</div>
    </div>`).join("");
}

/* ── Download ── */
async function downloadDoc(format) {
  const statusEl = document.getElementById("dl-status-" + format);
  if (statusEl) { statusEl.textContent = "⏳"; statusEl.style.color = "#facc15"; }
  try {
    const res = await fetch("/export/" + format);
    if (!res.ok) throw new Error("Export failed: " + res.statusText);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const exts = { pdf: "pdf", docx: "docx", markdown: "md", openapi: "json", html: "html", all: "zip" };
    a.download = "api-documentation." + (exts[format] || format);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    if (statusEl) { statusEl.textContent = "✓"; statusEl.style.color = "#00d64f"; }
  } catch (e) {
    if (statusEl) { statusEl.textContent = "✗"; statusEl.style.color = "#ef4444"; }
    alert("Download failed: " + e.message);
  }
}

/* ── Save to Project ── */
async function saveToProject() {
  const format = document.getElementById("saveProjectFormat").value;
  const statusEl = document.getElementById("saveProjectStatus");
  statusEl.style.display = "block";
  statusEl.className = "save-status loading";
  statusEl.textContent = "⏳ Saving to project folder...";
  try {
    const res = await fetch("/export/save-to-project", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format }),
    });
    const data = await res.json();
    if (data.success) {
      statusEl.className = "save-status success";
      statusEl.innerHTML = `✅ Saved to <code>${data.path || "docs/api/"}</code><br/><small>Commit message: <em>${data.commitMessage}</em></small>`;
    } else {
      statusEl.className = "save-status error";
      statusEl.textContent = "❌ " + (data.error || "Save failed");
    }
  } catch (e) {
    statusEl.className = "save-status error";
    statusEl.textContent = "❌ " + e.message;
  }
}

/* ── Save to GitHub ── */
async function saveToGithub() {
  const repoUrl = document.getElementById("saveGithubUrl").value.trim();
  const format  = document.getElementById("saveFormat").value;
  const statusEl = document.getElementById("githubSaveStatus");
  if (!repoUrl) { alert("Please enter a GitHub repository URL"); return; }
  statusEl.style.display = "block";
  statusEl.className = "save-status loading";
  statusEl.textContent = "⏳ Committing to repository...";
  try {
    const res = await fetch("/export/github", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repoUrl, format }),
    });
    const data = await res.json();
    if (data.success) {
      statusEl.className = "save-status success";
      statusEl.innerHTML = "✅ " + data.message + (data.path ? " → <code>" + data.path + "</code>" : "");
    } else {
      statusEl.className = "save-status error";
      statusEl.textContent = "❌ " + (data.error || "Commit failed");
    }
  } catch (e) {
    statusEl.className = "save-status error";
    statusEl.textContent = "❌ " + e.message;
  }
}

/* ── Error ── */
function showError(msg, detail) {
  showSection("errorSection");
  document.getElementById("errorMessage").textContent = msg || "An unexpected error occurred";
  const detailEl = document.getElementById("errorDetail");
  if (detail) { detailEl.style.display = "block"; detailEl.textContent = detail; }
}

/* ── Section helper ── */
function showSection(id) {
  ["upload-section", "progressSection", "resultsSection", "errorSection"].forEach(s => {
    document.getElementById(s).style.display = s === id ? "" : "none";
  });
}

/* ── Reset ── */
function resetAll() {
  selectedFile = null;
  clearInterval(progressInterval);
  document.getElementById("dropZone").style.display = "flex";
  document.getElementById("fileSelected").style.display = "none";
  document.getElementById("generateZipBtn").disabled = true;
  document.getElementById("fileInput").value = "";
  document.getElementById("githubUrl").value = "";
  document.getElementById("generateGithubBtn").disabled = true;
  document.getElementById("progressStepsList").innerHTML = "";
  document.getElementById("statusBanner").style.display = "none";
  document.getElementById("saveProjectStatus").style.display = "none";
  document.getElementById("githubSaveStatus").style.display = "none";
  // Reset dl statuses
  ["html","pdf","docx","markdown","openapi","all"].forEach(f => {
    const el = document.getElementById("dl-status-" + f);
    if (el) { el.textContent = ""; }
  });
  showSection("upload-section");
}
