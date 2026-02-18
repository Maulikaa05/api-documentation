"use strict";
/**
 * frameworkDetector.js — Industry-Grade Multi-Language Framework Detection
 * Supports: Python (FastAPI, Flask, Django, Tornado, Starlette, Litestar)
 *           JavaScript/TypeScript (Express, NestJS, Fastify, Koa, Hapi, AdonisJS)
 *           Go (Gin, Echo, Chi, Fiber, Gorilla Mux, net/http)
 *           Java/Kotlin (Spring Boot, Micronaut, Quarkus, Vert.x)
 *           Ruby (Rails, Sinatra, Grape, Hanami)
 *           PHP (Laravel, Symfony, Slim, Lumen)
 *           Rust (Actix-web, Axum, Warp, Rocket)
 *           C# (ASP.NET Core, Minimal API)
 *           Elixir (Phoenix)
 *           Dart (Shelf)
 */

const fs   = require("fs");
const path = require("path");

function detectFramework({ rootDir, files }) {
  console.log("\n🔍 Framework detection started");

  const byExt = {};
  for (const f of files) {
    if (!f.name) continue;
    const ext = path.extname(f.name).toLowerCase();
    byExt[ext] = (byExt[ext] || 0) + 1;
  }

  const counts = {
    py:   (byExt[".py"]   || 0),
    js:   (byExt[".js"]   || 0) + (byExt[".mjs"] || 0),
    ts:   (byExt[".ts"]   || 0),
    rb:   (byExt[".rb"]   || 0),
    go:   (byExt[".go"]   || 0),
    java: (byExt[".java"] || 0),
    kt:   (byExt[".kt"]   || 0),
    php:  (byExt[".php"]  || 0),
    rs:   (byExt[".rs"]   || 0),
    cs:   (byExt[".cs"]   || 0),
    ex:   (byExt[".ex"]   || 0) + (byExt[".exs"] || 0),
    dart: (byExt[".dart"] || 0),
  };

  console.log("📊 Language counts:", JSON.stringify(counts));

  // Python
  if (counts.py > 0) {
    const pyCode = files.filter(f => f.name && f.name.endsWith(".py")).map(f => f.content || "").join("\n");
    if (/litestar|Litestar\(/i.test(pyCode)) return mk("Litestar", "Python", 97, 8000, false);
    if (/fastapi|FastAPI|APIRouter/i.test(pyCode) || hasDep(rootDir, "fastapi")) {
      const port = parseInt((pyCode.match(/port\s*=\s*(\d+)/i) || [])[1] || "8000", 10);
      return mk("FastAPI", "Python", 98, port, true);
    }
    if (/from starlette|Starlette\(/i.test(pyCode)) return mk("Starlette", "Python", 95, 8000, true);
    if (/from flask|import flask|Flask\(/i.test(pyCode) || hasDep(rootDir, "flask")) return mk("Flask", "Python", 95, 5000, false);
    if (/tornado\.web|tornado\.ioloop/i.test(pyCode)) return mk("Tornado", "Python", 92, 8888, false);
    if (/from django|import django|django\.urls|urlpatterns\s*=/i.test(pyCode) || hasDep(rootDir, "django")) return mk("Django", "Python", 95, 8000, false);
    return mk("Python API", "Python", 65, 8000, false);
  }

  // Ruby
  if (counts.rb > 0) {
    const rbCode = files.filter(f => f.name && f.name.endsWith(".rb")).map(f => f.content || "").join("\n");
    if (/sinatra|require.*sinatra/i.test(rbCode)) return mk("Sinatra", "Ruby", 92, 4567, false);
    if (/Grape::API/i.test(rbCode)) return mk("Grape", "Ruby", 92, 9292, false);
    if (/hanami/i.test(rbCode)) return mk("Hanami", "Ruby", 88, 2300, false);
    if (/rails|ApplicationController|ActionController|config\.routes/i.test(rbCode)) return mk("Rails", "Ruby", 93, 3000, false);
    return mk("Ruby API", "Ruby", 70, 3000, false);
  }

  // Go
  if (counts.go > 0) {
    const goCode = files.filter(f => f.name && f.name.endsWith(".go")).map(f => f.content || "").join("\n");
    if (/gin\.New\(\)|gin\.Default\(\)/.test(goCode)) return mk("Gin", "Go", 97, 8080, false);
    if (/echo\.New\(\)/.test(goCode)) return mk("Echo", "Go", 97, 8080, false);
    if (/chi\.NewRouter\(\)/.test(goCode)) return mk("Chi", "Go", 95, 8080, false);
    if (/fiber\.New\(\)/.test(goCode)) return mk("Fiber", "Go", 95, 3000, false);
    if (/gorilla\/mux|mux\.NewRouter\(\)/.test(goCode)) return mk("Gorilla Mux", "Go", 93, 8080, false);
    if (/httprouter\.New\(\)/.test(goCode)) return mk("HttpRouter", "Go", 92, 8080, false);
    return mk("Go net/http", "Go", 80, 8080, false);
  }

  // Java / Kotlin
  if (counts.java > 0 || counts.kt > 0) {
    const jvmCode = files.filter(f => f.name && f.name.match(/\.(java|kt)$/)).map(f => f.content || "").join("\n");
    if (/@SpringBootApplication|@RestController|@RequestMapping/.test(jvmCode) || hasBuildFile(rootDir, "spring")) return mk("Spring Boot", "Java", 95, 8080, false);
    if (/io\.micronaut|@Controller.*micronaut/.test(jvmCode)) return mk("Micronaut", "Java", 90, 8080, false);
    if (/io\.quarkus|@ApplicationScoped/.test(jvmCode)) return mk("Quarkus", "Java", 90, 8080, false);
    if (/io\.vertx|Vertx\./.test(jvmCode)) return mk("Vert.x", "Java", 88, 8888, false);
    const lang = counts.kt >= counts.java ? "Kotlin" : "Java";
    return mk("Java API", lang, 65, 8080, false);
  }

  // PHP
  if (counts.php > 0) {
    const phpCode = files.filter(f => f.name && f.name.endsWith(".php")).map(f => f.content || "").join("\n");
    if (/laravel|Illuminate\\/i.test(phpCode)) return mk("Laravel", "PHP", 93, 8000, false);
    if (/slim\/slim|Slim\\/i.test(phpCode)) return mk("Slim", "PHP", 90, 8080, false);
    if (/lumen/i.test(phpCode)) return mk("Lumen", "PHP", 90, 8000, false);
    if (/symfony|Symfony\\/i.test(phpCode)) return mk("Symfony", "PHP", 90, 8080, false);
    return mk("PHP API", "PHP", 65, 8000, false);
  }

  // Rust
  if (counts.rs > 0) {
    const rsCode = files.filter(f => f.name && f.name.endsWith(".rs")).map(f => f.content || "").join("\n");
    const cargo = readFile(path.join(rootDir, "Cargo.toml"));
    if (/actix-web|actix_web/.test(rsCode + cargo)) return mk("Actix-web", "Rust", 93, 8080, false);
    if (/^axum|\"axum\"/.test(rsCode + cargo)) return mk("Axum", "Rust", 92, 3000, false);
    if (/warp::|\"warp\"/.test(rsCode + cargo)) return mk("Warp", "Rust", 90, 3030, false);
    if (/#\[rocket::get|rocket::launch|rocket::build/.test(rsCode)) return mk("Rocket", "Rust", 92, 8000, false);
    return mk("Rust API", "Rust", 65, 8080, false);
  }

  // C# / .NET
  if (counts.cs > 0) {
    const csCode = files.filter(f => f.name && f.name.endsWith(".cs")).map(f => f.content || "").join("\n");
    if (/WebApplication\.Create|builder\.Services\.AddControllers|app\.MapControllers/.test(csCode)) return mk("ASP.NET Core", "C#", 93, 5000, true);
    if (/IEndpointRouteBuilder|MapGet|MapPost/.test(csCode)) return mk("ASP.NET Minimal API", "C#", 90, 5000, true);
    return mk(".NET API", "C#", 65, 5000, false);
  }

  // Elixir / Phoenix
  if (counts.ex > 0) {
    const exCode = files.filter(f => f.name && f.name.match(/\.(ex|exs)$/)).map(f => f.content || "").join("\n");
    if (/Phoenix\.|use.*Phoenix\.Controller/i.test(exCode)) return mk("Phoenix", "Elixir", 93, 4000, false);
    return mk("Elixir API", "Elixir", 65, 4000, false);
  }

  // Dart
  if (counts.dart > 0) {
    const dartCode = files.filter(f => f.name && f.name.endsWith(".dart")).map(f => f.content || "").join("\n");
    if (/package:shelf/.test(dartCode)) return mk("Shelf", "Dart", 88, 8080, false);
    return mk("Dart API", "Dart", 65, 8080, false);
  }

  // JavaScript / TypeScript
  if (counts.js > 0 || counts.ts > 0) {
    const pkg = readProjectPackageJson(rootDir);
    if (pkg) {
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps["@nestjs/core"]) return mk("NestJS", "TypeScript", 100, 3000, false);
      if (deps["@adonisjs/core"]) return mk("AdonisJS", "TypeScript", 98, 3333, false);
      if (deps["fastify"]) return mk("Fastify", "JavaScript / TypeScript", 100, 3000, false);
      if (deps["@hapi/hapi"] || deps["hapi"]) return mk("Hapi", "JavaScript / TypeScript", 98, 3000, false);
      if (deps["koa"]) return mk("Koa", "JavaScript / TypeScript", 100, 3000, false);
      if (deps["express"]) {
        return mk("Express", counts.ts > 0 ? "TypeScript" : "JavaScript", 100, 3000, false);
      }
    }
    const jsCode = files.filter(f => f.name && f.name.match(/\.(js|ts|mjs)$/)).map(f => f.content || "").join("\n");
    if (/@nestjs\/common|@Controller\(\)|@Injectable\(\)/.test(jsCode)) return mk("NestJS", "TypeScript", 95, 3000, false);
    if (/require\(['"]express['"]\)|from ['"]express['"]/.test(jsCode)) return mk("Express", "JavaScript", 90, 3000, false);
    if (/require\(['"]fastify['"]\)|from ['"]fastify['"]/.test(jsCode)) return mk("Fastify", "JavaScript", 90, 3000, false);
    if (/require\(['"]koa['"]\)|from ['"]koa['"]/.test(jsCode)) return mk("Koa", "JavaScript", 90, 3000, false);
    return mk("Node.js API", "JavaScript", 60, 3000, false);
  }

  console.log("⚠️ No definitive framework detected");
  return mk("Unknown", "Unknown", 10, 3000, false);
}

function mk(name, language, confidence, defaultPort, builtinDocs) {
  console.log("✅ Detected: " + name + " (" + language + ") [" + confidence + "%]");
  return { name, language, confidence, defaultPort, builtinDocs };
}

function readFile(p) { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } }

function hasDep(rootDir, dep) {
  const content = readFile(path.join(rootDir, "requirements.txt")) + 
                  readFile(path.join(rootDir, "Pipfile")) + 
                  readFile(path.join(rootDir, "pyproject.toml"));
  return content.toLowerCase().includes(dep.toLowerCase());
}

function hasBuildFile(rootDir, keyword) {
  const content = readFile(path.join(rootDir, "pom.xml")) + readFile(path.join(rootDir, "build.gradle"));
  return content.toLowerCase().includes(keyword);
}

function readProjectPackageJson(rootDir) {
  try {
    const p = path.join(rootDir, "package.json");
    if (fs.existsSync(p)) {
      const pkg = JSON.parse(fs.readFileSync(p, "utf8"));
      if (!pkg.name || !pkg.name.includes("api-doc-gen")) return pkg;
    }
    for (const e of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (e.isDirectory() && !/(node_modules|\.git)/.test(e.name)) {
        const np = path.join(rootDir, e.name, "package.json");
        if (fs.existsSync(np)) {
          try { return JSON.parse(fs.readFileSync(np, "utf8")); } catch {}
        }
      }
    }
  } catch {}
  return null;
}

module.exports = { detectFramework };
