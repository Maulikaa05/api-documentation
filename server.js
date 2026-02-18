"use strict";
const express   = require("express");
const multer    = require("multer");
const unzipper  = require("unzipper");
const fs        = require("fs");
const path      = require("path");
const { execSync } = require("child_process");
const simpleGit = require("simple-git");

const { readFilesFromDir }   = require("./engine/fileReader");
const { extractRoutes }      = require("./engine/routeExtractor");
const { createApiModel }     = require("./engine/apiModel");
const { generateHTML }       = require("./generator/htmlGenerator");
const { detectFramework }    = require("./engine/frameworkDetector");
const { toOpenAPI }          = require("./engine/openapiGenerator");
const { exportToPDF, exportToDocx, exportToMarkdown, exportToOpenAPI, exportAll } = require("./generator/exportGenerator");
const { extractApiInfo }     = require("./engine/apiInfoExtractor");
const { deepExtract, deduplicateApis } = require("./engine/deepExtractor");
const { extractFastApiProjectRoutes } = require("./engine/fastApiExtractor");
const { extractUniversalRoutes } = require("./engine/universalExtractor");
const { importOpenApiSpec } = require("./engine/openApiSpecImporter");
const { enrichDjangoRoutes, extractDjangoModels } = require("./engine/djangoAnalyzer");

const Complete40ElementsGenerator = require("./engine/complete40ElementsGenerator");
const DynamicDisplayLogic = require("./engine/dynamicDisplayLogic");
const { enhanceWithComplete40Elements } = require("./generator/htmlEnhancement");
const { exportComplete40ElementsAsJSON, exportComplete40ElementsAsMarkdown, exportComplete40ElementsAsYAML } = require("./generator/exportEnhancement");

const app    = express();
const upload = multer({ dest: "uploads/", limits: { fileSize: 200 * 1024 * 1024 } });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

app.use(express.static("web"));
app.use("/output", express.static("output"));
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "web", "index.html")));

global.generatedApis    = [];
global.detectedFramework = {};
global.detectedApiInfo   = {};

// ── Git metadata extraction ─────────────────────────────────────
async function extractGitMetadata(repoDir) {
  const meta = { lastUpdated: null, commitHash: null, branch: null, isRepo: false };
  try {
    const git = simpleGit(repoDir);
    const isRepo = await git.checkIsRepo().catch(() => false);
    if (!isRepo) return meta;
    meta.isRepo = true;
    const log = await git.log(["--max-count=1"]).catch(() => null);
    if (log && log.latest) {
      meta.lastUpdated = log.latest.date ? new Date(log.latest.date).toISOString().split("T")[0] : null;
      meta.commitHash  = log.latest.hash ? log.latest.hash.substring(0, 7) : null;
    }
    const branchRes = await git.revparse(["--abbrev-ref", "HEAD"]).catch(() => null);
    meta.branch = branchRes ? branchRes.trim() : null;
  } catch {}
  return meta;
}

// ── Parse README for project status ─────────────────────────────
function parseReadmeMetadata(rootDir) {
  const data = { status: "active", description: null, statusNote: null };
  const readmePaths = ["README.md", "readme.md", "README.rst", "README.txt"];
  for (const rp of readmePaths) {
    const fp = path.join(rootDir, rp);
    if (!fs.existsSync(fp)) continue;
    const content = fs.readFileSync(fp, "utf8");
    // Extract first paragraph as description
    const descMatch = content.match(/^#+\s*.+\n+([^#\n].+)/m);
    if (descMatch) data.description = descMatch[1].trim().substring(0, 300);
    // Detect deprecation / maintenance status
    if (/not\s+(?:actively\s+)?maintained|deprecated|archived|unmaintained|no\s+longer/i.test(content)) {
      data.status = "deprecated";
      const noteMatch = content.match(/(?:note|warning|⚠️|!)[:\s]*(.{10,100}(?:maintain|deprecat|archived)[^\n]*)/i);
      data.statusNote = noteMatch ? noteMatch[0].trim().substring(0, 200) : "Project is no longer actively maintained.";
    } else if (/beta|experimental|work.in.progress/i.test(content)) {
      data.status = "beta";
    }
    break;
  }
  return data;
}

// ── processProject ──────────────────────────────────────────────
async function processProject(uploadedDir) {
  console.log("\n📂 Reading directory: " + uploadedDir);

  const files = readFilesFromDir(uploadedDir);
  console.log("📄 Total files found: " + files.length);
  if (files.length === 0) throw new Error("No valid source files found in the project. Make sure the ZIP contains source code files.");

  const framework = detectFramework({ rootDir: uploadedDir, files });
  console.log("🧠 Framework: " + framework.name + " (" + framework.language + ") [" + framework.confidence + "%]");

  let apiInfo = {};
  try { apiInfo = extractApiInfo({ rootDir: uploadedDir, apiDocs: [], appFile: null }) || {}; } catch (e) {}

  // ── STEP 1: Try importing OpenAPI spec file (highest accuracy) ──
  const allApis = [];
  let openApiImport = null;
  try {
    openApiImport = importOpenApiSpec(uploadedDir);
  } catch (e) {
    console.warn("⚠️  OpenAPI spec import failed:", e.message);
  }

  if (openApiImport && openApiImport.routes.length > 0) {
    console.log(`🎯 Using OpenAPI spec (${openApiImport.specFileRelative}) — ${openApiImport.routes.length} endpoint(s) with 100% accuracy`);
    openApiImport.routes.forEach(r => allApis.push(r));
    if (openApiImport.apiInfo.title)       apiInfo.title       = openApiImport.apiInfo.title;
    if (openApiImport.apiInfo.version)     apiInfo.version     = openApiImport.apiInfo.version;
    if (openApiImport.apiInfo.description) apiInfo.description = openApiImport.apiInfo.description;
    if (openApiImport.apiInfo.baseUrl)     apiInfo.baseUrl     = openApiImport.apiInfo.baseUrl;
    if (openApiImport.apiInfo.contact)     apiInfo.contact     = openApiImport.apiInfo.contact;
    if (openApiImport.apiInfo.license)     apiInfo.license     = openApiImport.apiInfo.license;
    apiInfo._fromOpenApiSpec = true;
    apiInfo._specFile = openApiImport.specFileRelative;
  }

  // ── STEP 2: Fall back to language-aware routing if no spec found ──
  const lang   = framework.language || "";
  const fwName = framework.name || "";

  if (allApis.length === 0) {
  // Python family
  if (lang === "Python") {
    try {
      if (/FastAPI|Starlette/i.test(fwName)) {
        const { routes: faRoutes, models: faModels } = extractFastApiProjectRoutes(uploadedDir);
        faRoutes.forEach(r => allApis.push(r));
        apiInfo._pydanticModels = faModels;
        console.log("🐍 FastAPI: " + faRoutes.length + " route(s)");
      }
      if (allApis.length === 0) {
        const uRoutes = extractUniversalRoutes(uploadedDir, framework);
        uRoutes.forEach(r => allApis.push(r));
        console.log("🐍 Python/Universal: " + uRoutes.length + " route(s)");
      }
    } catch (e) { console.warn("Python extraction error:", e.message); }
  }
  // Go family
  else if (lang === "Go") {
    try {
      const goRoutes = extractUniversalRoutes(uploadedDir, framework);
      goRoutes.forEach(r => allApis.push(r));
      console.log("🐹 Go: " + goRoutes.length + " route(s)");
    } catch (e) { console.warn("Go extraction error:", e.message); }
  }
  // Java/Kotlin family
  else if (["Java", "Kotlin"].includes(lang)) {
    try {
      const jvmRoutes = extractUniversalRoutes(uploadedDir, framework);
      jvmRoutes.forEach(r => allApis.push(r));
      console.log("☕ JVM: " + jvmRoutes.length + " route(s)");
    } catch (e) { console.warn("JVM extraction error:", e.message); }
  }
  // Ruby family
  else if (lang === "Ruby") {
    try {
      const rbRoutes = extractUniversalRoutes(uploadedDir, framework);
      rbRoutes.forEach(r => allApis.push(r));
      console.log("💎 Ruby: " + rbRoutes.length + " route(s)");
    } catch (e) { console.warn("Ruby extraction error:", e.message); }
  }
  // PHP family
  else if (lang === "PHP") {
    try {
      const phpRoutes = extractUniversalRoutes(uploadedDir, framework);
      phpRoutes.forEach(r => allApis.push(r));
      console.log("🐘 PHP: " + phpRoutes.length + " route(s)");
    } catch (e) { console.warn("PHP extraction error:", e.message); }
  }
  // Rust family
  else if (lang === "Rust") {
    try {
      const rsRoutes = extractUniversalRoutes(uploadedDir, framework);
      rsRoutes.forEach(r => allApis.push(r));
      console.log("🦀 Rust: " + rsRoutes.length + " route(s)");
    } catch (e) { console.warn("Rust extraction error:", e.message); }
  }
  // C# family
  else if (lang === "C#") {
    try {
      const csRoutes = extractUniversalRoutes(uploadedDir, framework);
      csRoutes.forEach(r => allApis.push(r));
      console.log("🔷 C#: " + csRoutes.length + " route(s)");
    } catch (e) { console.warn("C# extraction error:", e.message); }
  }
  // Elixir family
  else if (lang === "Elixir") {
    try {
      const exRoutes = extractUniversalRoutes(uploadedDir, framework);
      exRoutes.forEach(r => allApis.push(r));
      console.log("💜 Elixir: " + exRoutes.length + " route(s)");
    } catch (e) { console.warn("Elixir extraction error:", e.message); }
  }
  // Dart family
  else if (lang === "Dart") {
    try {
      const dartRoutes = extractUniversalRoutes(uploadedDir, framework);
      dartRoutes.forEach(r => allApis.push(r));
      console.log("🎯 Dart: " + dartRoutes.length + " route(s)");
    } catch (e) { console.warn("Dart extraction error:", e.message); }
  }
  // NestJS
  else if (fwName === "NestJS" || fwName === "AdonisJS") {
    try {
      const nestRoutes = extractUniversalRoutes(uploadedDir, framework);
      nestRoutes.forEach(r => allApis.push(r));
      console.log("🦅 " + fwName + ": " + nestRoutes.length + " route(s)");
    } catch (e) { console.warn("NestJS extraction error:", e.message); }
    if (allApis.length === 0) {
      for (const file of files) {
        try {
          const routes = extractRoutes(file.content, file.fullPath, framework);
          if (routes && routes.length > 0) {
            routes.forEach(r => {
              try {
                const model = createApiModel(r, file.content, uploadedDir, framework);
                if (!allApis.some(a => a.method === model.method && a.path === model.path)) allApis.push(model);
              } catch {}
            });
          }
        } catch {}
      }
    }
  }
  // Express / Fastify / Koa / JS
  else {
    for (const file of files) {
      try {
        const routes = extractRoutes(file.content, file.fullPath, framework);
        if (routes && routes.length > 0) {
          console.log("⚡ " + routes.length + " route(s) in: " + path.relative(uploadedDir, file.fullPath));
          routes.forEach(r => {
            try {
              const model = createApiModel(r, file.content, uploadedDir, framework);
              if (!allApis.some(a => a.method === model.method && a.path === model.path)) allApis.push(model);
            } catch {}
          });
        }
      } catch {}
    }
    // Also try universal for Fastify/Koa
    if (allApis.length === 0 && (fwName === "Fastify" || fwName === "Koa")) {
      const universalRoutes = extractUniversalRoutes(uploadedDir, framework);
      universalRoutes.forEach(r => allApis.push(r));
    }
  }
  } // end if(allApis.length === 0) — OpenAPI spec import takes priority

  // Filter test/invalid routes — also separate documentation endpoints
  const DOC_PATHS = /\/(swagger|redoc|api-docs|schema|openapi|api\/schema|docs|graphiql|playground)(\/|$|\?)/i;
  const ADMIN_PATHS = /\/(admin|django-admin|_admin)(\/|$)/i;

  const docEndpoints = [];
  const filtered = allApis.filter(api => {
    const p = (api.path || "").toLowerCase();
    if (/wrong[_-]?path|test[_-]?route|debug|__test__|_test_/i.test(p)) return false;
    if (/^\/:[^/]+$/.test(api.path)) return false;
    // Separate doc/admin endpoints
    if (DOC_PATHS.test(api.path)) { docEndpoints.push(api); return false; }
    if (ADMIN_PATHS.test(api.path)) return false;
    return true;
  });
  allApis.length = 0;
  filtered.forEach(r => allApis.push(r));

  const deduped = deduplicateApis(allApis);
  if (deduped.length < allApis.length) {
    console.log("🔁 Deduplicated " + (allApis.length - deduped.length) + " duplicate route(s)");
    allApis.length = 0;
    deduped.forEach(r => allApis.push(r));
  }

  // ── Django deep enrichment (model linking, response schemas, query params) ──
  if (/Django/i.test(fwName || "") && !apiInfo._fromOpenApiSpec && allApis.length > 0) {
    try {
      console.log("🎯 Running Django deep analysis...");
      const enriched = enrichDjangoRoutes(allApis, uploadedDir);
      allApis.length = 0;
      enriched.forEach(r => allApis.push(r));

      // Also extract Django models as data models
      const djangoModels = extractDjangoModels(uploadedDir);
      apiInfo._djangoModels = djangoModels;
      console.log(`✅ Django analysis complete: ${allApis.length} routes enriched, ${Object.keys(djangoModels).length} models found`);
    } catch (e) {
      console.warn("⚠️  Django enrichment failed:", e.message);
    }
  }

  const groupSet = new Set(allApis.map(a => a.group || "General"));
  global.generatedApis    = allApis;
  global.detectedFramework = framework;

  const allCode = files.map(f => f.content).join("\n");
  const deepInfo = deepExtract(uploadedDir, allApis, allCode);

  // ── Git metadata ──
  const gitMeta = await extractGitMetadata(uploadedDir);
  console.log("📅 Git last updated:", gitMeta.lastUpdated || "not a git repo");

  // ── README metadata ──
  const readmeMeta = parseReadmeMetadata(uploadedDir);
  console.log("📖 README status:", readmeMeta.status);

  // ── 40-element generation ──
  const analysisResult = {
    routes: allApis,
    models: deepInfo.dataModels || [],
    rawCode: allCode,
    apiInfo: {
      title: deepInfo.name || "API",
      version: deepInfo.version || "1.0.0",
      description: deepInfo.description ? (Array.isArray(deepInfo.description) ? deepInfo.description[0] : deepInfo.description) : "API Documentation",
      basePath: deepInfo.baseUrl || "http://localhost:" + framework.defaultPort,
    },
  };

  const generator40 = new Complete40ElementsGenerator(analysisResult);
  const all40Elements = generator40.generateAll40Elements();
  const displayLogic = new DynamicDisplayLogic(analysisResult);
  const visibleSections = displayLogic.getVisibleSections();
  const structuredContent = displayLogic.getStructuredContent(all40Elements);
  const features = displayLogic.features;

  console.log("✅ Generated all 40 elements, detected features: " + Object.values(features).filter(f => f).length);

  const isPythonProject = lang === "Python";
  const defaultBaseUrl = `http://localhost:${framework.defaultPort || (isPythonProject ? 8000 : 3000)}`;

  const fastApiModels = isPythonProject && apiInfo._pydanticModels
    ? Object.entries(apiInfo._pydanticModels).map(([name, fields]) => ({ name, fields, source: "pydantic" }))
    : [];
  const djangoModelsList = apiInfo._djangoModels
    ? Object.entries(apiInfo._djangoModels).map(([name, fields]) => ({ name, fields, source: "django-orm" }))
    : [];
  const combinedModels = [...(deepInfo.dataModels || []), ...fastApiModels, ...djangoModelsList]
    .filter((m, i, arr) => arr.findIndex(x => x.name === m.name) === i);

  // Determine "last updated" — prefer git, then package.json, then today
  const lastUpdated = gitMeta.lastUpdated || deepInfo.lastUpdated || new Date().toISOString().split("T")[0];
  // Determine status — prefer readme detection, then deepInfo
  const projectStatus = readmeMeta.status !== "active" ? readmeMeta.status : (deepInfo.status || "active");

  const mergedInfo = {
    title:       apiInfo.title       || deepInfo.name       || capitalizeWords(path.basename(uploadedDir).replace(/[-_]/g, " ")),
    version:     apiInfo.version     || deepInfo.version    || "1.0.0",
    description: readmeMeta.description || apiInfo.description || deepInfo.description || [`Generated from ${framework.name} (${framework.language}) project. Detected ${allApis.length} endpoint(s).`],
    baseUrl:     apiInfo.baseUrl     || deepInfo.baseUrl    || defaultBaseUrl,
    framework,
    gitMeta,
    builtinDocs: framework.builtinDocs ? {
      swagger: `${deepInfo.baseUrl || defaultBaseUrl}/docs`,
      redoc:   `${deepInfo.baseUrl || defaultBaseUrl}/redoc`,
      openapi: `${deepInfo.baseUrl || defaultBaseUrl}/openapi.json`
    } : null,
    environments:  deepInfo.environments  || {},
    status:        projectStatus,
    statusNote:    readmeMeta.statusNote  || null,
    lastUpdated,
    commitHash:    gitMeta.commitHash     || null,
    contact:       deepInfo.contact       || {},
    license:       deepInfo.license       || null,
    auth:          deepInfo.auth          || { methods: [], errors: [] },
    globalHeaders: deepInfo.globalHeaders || { request: [], response: [] },
    pagination:    deepInfo.pagination    || { detected: false },
    rateLimiting:  deepInfo.rateLimiting  || { detected: false },
    webhooks:      deepInfo.webhooks      || { detected: false },
    dataModels:    combinedModels,
    testingFlow:   deepInfo.testingFlow   || [],
    corsInfo:      deepInfo.corsInfo      || { detected: false },
    docEndpoints:  docEndpoints || [],
    elements40: all40Elements,
    visibleSections,
    structuredContent,
    features,
    elementCount: Object.values(all40Elements).filter(e => e !== null).length,
    fromOpenApiSpec: apiInfo._fromOpenApiSpec || false,
    openApiSpecFile: apiInfo._specFile || null,
  };

  global.detectedApiInfo = mergedInfo;
  generateHTML(allApis, mergedInfo);

  return {
    apiCount:   allApis.length,
    fileCount:  files.length,
    groupCount: groupSet.size,
    framework:  `${framework.name} (${framework.language})`,
    confidence: framework.confidence,
    lastUpdated,
    gitCommit:  gitMeta.commitHash,
    projectStatus,
    fromOpenApiSpec: apiInfo._fromOpenApiSpec || false,
    openApiSpecFile: apiInfo._specFile || null,
  };
}

function capitalizeWords(s) {
  return s.replace(/\b\w/g, c => c.toUpperCase());
}

// ── ZIP UPLOAD ────────────────────────────────────────────────────
app.post("/upload/zip", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: "No file uploaded" });
  const zipPath     = req.file.path;
  const uploadedDir = path.join(__dirname, "uploaded-api");
  try {
    if (fs.existsSync(uploadedDir)) fs.rmSync(uploadedDir, { recursive: true });
    fs.mkdirSync(uploadedDir, { recursive: true });
    await fs.createReadStream(zipPath).pipe(unzipper.Extract({ path: uploadedDir })).promise();
    const entries = fs.readdirSync(uploadedDir);
    let workDir = uploadedDir;
    if (entries.length === 1) {
      const nested = path.join(uploadedDir, entries[0]);
      if (fs.statSync(nested).isDirectory()) workDir = nested;
    }
    const result = await processProject(workDir);
    fs.unlinkSync(zipPath);
    res.json({ success: true, ...result, redirectUrl: "/output/index.html" });
  } catch (err) {
    console.error("❌ ZIP upload error:", err);
    try { if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath); } catch {}
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── GITHUB CLONE ──────────────────────────────────────────────────
app.post("/upload/github", async (req, res) => {
  const { repoUrl } = req.body;
  if (!repoUrl) return res.status(400).json({ success: false, error: "Repository URL required" });
  if (!/^https?:\/\/github\.com\//i.test(repoUrl)) return res.status(400).json({ success: false, error: "Only GitHub URLs are supported" });
  const uploadedDir = path.join(__dirname, "uploaded-api");
  try {
    if (fs.existsSync(uploadedDir)) fs.rmSync(uploadedDir, { recursive: true });
    console.log("🔄 Cloning: " + repoUrl);
    const git = simpleGit();
    await git.clone(repoUrl, uploadedDir, ["--depth=50"]); // Depth 50 for git log
    console.log("✅ Clone complete");
    const result = await processProject(uploadedDir);
    res.json({ success: true, ...result, redirectUrl: "/output/index.html" });
  } catch (err) {
    console.error("❌ GitHub clone error:", err);
    res.status(500).json({ success: false, error: err.message.includes("Authentication") ? "Cannot access repository. Ensure it is public." : err.message });
  }
});

// ── EXPORT ENDPOINTS ──────────────────────────────────────────────
app.get("/export/40-elements-json", (req, res) => {
  if (!global.detectedApiInfo.elements40) return res.status(404).json({ error: "No documentation generated yet." });
  try {
    exportComplete40ElementsAsJSON(global.detectedApiInfo);
    res.download(path.join(__dirname, "output", "api-documentation-complete-40-elements.json"), "api-documentation-complete-40-elements.json");
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/40-elements-markdown", (req, res) => {
  if (!global.detectedApiInfo.elements40) return res.status(404).json({ error: "No documentation generated yet." });
  try {
    exportComplete40ElementsAsMarkdown(global.detectedApiInfo);
    res.download(path.join(__dirname, "output", "API_Documentation_Complete_40_Elements.md"), "API_Documentation_Complete_40_Elements.md");
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/40-elements-yaml", (req, res) => {
  if (!global.detectedApiInfo.elements40) return res.status(404).json({ error: "No documentation generated yet." });
  try {
    exportComplete40ElementsAsYAML(global.detectedApiInfo);
    res.download(path.join(__dirname, "output", "api-documentation-40-elements.yaml"), "api-documentation-40-elements.yaml");
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/html", (req, res) => {
  const f = path.join(__dirname, "output", "index.html");
  if (!fs.existsSync(f)) return res.status(404).json({ error: "No documentation generated yet. Upload a project first." });
  res.download(f, "api-documentation.html");
});

app.get("/export/markdown", async (req, res) => {
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  try { const f = exportToMarkdown(global.generatedApis, global.detectedFramework, global.detectedApiInfo); res.download(f, "api-documentation.md"); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/openapi", async (req, res) => {
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  try { const f = exportToOpenAPI(global.generatedApis, global.detectedFramework, global.detectedApiInfo); res.download(f, "openapi.json"); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/pdf", async (req, res) => {
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  try { const f = await exportToPDF(global.generatedApis, global.detectedFramework, global.detectedApiInfo); res.download(f, "api-documentation.pdf"); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/docx", async (req, res) => {
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  try { const f = await exportToDocx(global.generatedApis, global.detectedFramework, global.detectedApiInfo); res.download(f, "api-documentation.docx"); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/export/all", async (req, res) => {
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  try { const f = await exportAll(global.generatedApis, global.detectedFramework, global.detectedApiInfo); res.download(f, "api-documentation-all.zip"); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Save to project folder ────────────────────────────────────────
app.post("/export/save-to-project", async (req, res) => {
  const { format, targetDir, filename } = req.body;
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  const outputDir = targetDir || path.join(__dirname, "uploaded-api", "docs", "api");
  try {
    fs.mkdirSync(outputDir, { recursive: true });
    const formatMap = {
      html: { src: "index.html", dest: filename || "api-documentation.html" },
      markdown: { src: "api-documentation.md", dest: filename || "api-documentation.md" },
      openapi: { src: "openapi.json", dest: filename || "openapi.json" },
    };
    const fmt = formatMap[format] || formatMap.markdown;
    const srcPath = path.join(__dirname, "output", fmt.src);
    // Generate if needed
    if (!fs.existsSync(srcPath)) {
      if (format === "markdown") exportToMarkdown(global.generatedApis, global.detectedFramework, global.detectedApiInfo);
      else if (format === "openapi") exportToOpenAPI(global.generatedApis, global.detectedFramework, global.detectedApiInfo);
    }
    if (!fs.existsSync(srcPath)) return res.status(500).json({ success: false, error: "Could not generate " + format });
    const destPath = path.join(outputDir, fmt.dest);
    fs.copyFileSync(srcPath, destPath);
    res.json({
      success: true,
      message: "Documentation saved to " + destPath,
      path: destPath,
      commitMessage: "docs: Add API documentation (" + (format || "markdown").toUpperCase() + ")",
    });
  } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// ── GitHub push ───────────────────────────────────────────────────
app.post("/export/github", async (req, res) => {
  const { repoUrl, format, filename } = req.body;
  if (!repoUrl) return res.status(400).json({ error: "Repository URL required" });
  if (!global.generatedApis.length) return res.status(404).json({ error: "No documentation generated yet." });
  const ext   = { pdf: "pdf", docx: "docx", markdown: "md", openapi: "json", html: "html" }[format] || "md";
  const srcMap = { pdf: "api-documentation.pdf", docx: "api-documentation.docx", markdown: "api-documentation.md", openapi: "openapi.json", html: "index.html" };
  const srcFile = path.join(__dirname, "output", srcMap[format] || "api-documentation.md");
  if (!fs.existsSync(srcFile)) {
    try {
      if (format === "markdown") exportToMarkdown(global.generatedApis, global.detectedFramework, global.detectedApiInfo);
      else if (format === "openapi") exportToOpenAPI(global.generatedApis, global.detectedFramework, global.detectedApiInfo);
      else if (format === "docx") await exportToDocx(global.generatedApis, global.detectedFramework, global.detectedApiInfo);
    } catch (e) { return res.status(500).json({ success: false, error: "Could not generate format: " + e.message }); }
  }
  const tempDir = path.join(__dirname, `temp-repo-${Date.now()}`);
  try {
    const git = simpleGit();
    await git.clone(repoUrl, tempDir, ["--depth=1"]);
    const docsDir = path.join(tempDir, "docs", "api");
    fs.mkdirSync(docsDir, { recursive: true });
    const destFile = path.join(docsDir, filename || `api-documentation.${ext}`);
    fs.copyFileSync(srcFile, destFile);
    const repoGit = simpleGit(tempDir);
    await repoGit.addConfig("user.email", "api-doc-gen@auto.com");
    await repoGit.addConfig("user.name", "API Doc Generator");
    await repoGit.add(".");
    await repoGit.commit("docs: Add API documentation (" + (format || "markdown").toUpperCase() + ")");
    await repoGit.push("origin", "HEAD").catch(async () => {
      await repoGit.push("origin", "main").catch(() => repoGit.push("origin", "master"));
    });
    fs.rmSync(tempDir, { recursive: true });
    res.json({ success: true, message: "Documentation committed to repository", path: `/docs/api/${path.basename(destFile)}` });
  } catch (err) {
    if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true });
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── API data endpoints ────────────────────────────────────────────
app.get("/api/status", (req, res) => {
  res.json({ ready: global.generatedApis.length > 0, apiCount: global.generatedApis.length, framework: global.detectedFramework });
});

app.get("/api/elements40", (req, res) => {
  if (!global.detectedApiInfo.elements40) return res.status(404).json({ error: "No documentation generated yet." });
  res.json({ success: true, elements: global.detectedApiInfo.elements40, features: global.detectedApiInfo.features, visibleSections: global.detectedApiInfo.visibleSections, elementCount: global.detectedApiInfo.elementCount });
});

app.get("/api/features", (req, res) => {
  if (!global.detectedApiInfo.features) return res.status(404).json({ error: "No features detected yet." });
  const enabled = Object.entries(global.detectedApiInfo.features).filter(([_, v]) => v === true).map(([k]) => k);
  res.json({ success: true, total: enabled.length, features: enabled, allFeatures: global.detectedApiInfo.features });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log("\n🚀 Industry-Grade API Doc Generator running at http://localhost:" + PORT + "\n");
});
