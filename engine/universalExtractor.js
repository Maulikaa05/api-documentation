"use strict";
/**
 * universalExtractor.js — Industry-Grade Multi-Language Route Extractor
 * Supports: Django, Flask, FastAPI, Rails, Sinatra, Grape
 *           Go (Gin, Chi, Echo, Fiber, Gorilla Mux, net/http)
 *           Spring Boot, Micronaut, Quarkus
 *           NestJS, Express, Fastify, Koa, Hapi
 *           Laravel, Symfony, Slim
 *           Rust (Actix-web, Axum, Rocket, Warp)
 *           C# ASP.NET Core, Minimal API
 *           Elixir Phoenix
 *           Dart Shelf
 */

const fs   = require("fs");
const path = require("path");

function readFile(p) { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } }

function findFiles(dir, pattern) {
  const results = [];
  try {
    const walk = (d) => {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && !/(node_modules|\.git|dist|build|__pycache__|\.venv|venv|vendor|\.gradle|target|\.next|\.nuxt)/.test(e.name)) {
          walk(full);
        } else if (e.isFile() && pattern.test(e.name)) {
          results.push(full);
        }
      }
    };
    walk(dir);
  } catch {}
  return results;
}

const SKIP_SEGMENTS = new Set(["api", "v1", "v2", "v3", "v4", "rest", "graphql", "rpc"]);

function inferGroupFromPath(routePath) {
  if (!routePath) return "General";
  const parts = routePath.split("/").filter(Boolean);
  for (const part of parts) {
    if (SKIP_SEGMENTS.has(part.toLowerCase()) || /^v\d+$/.test(part)) continue;
    if (/^[{:<]/.test(part) || /[}>]$/.test(part)) continue;
    return part.charAt(0).toUpperCase() + part.slice(1);
  }
  return "General";
}

function extractQueryParamsFromCode(code) {
  if (!code) return [];
  const params = new Set();
  [...(code.matchAll(/req\.query\.([a-zA-Z_][a-zA-Z0-9_]*)/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/request\.args\.get\(['"]([^'"]+)['"]/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/(\w+)\s*:\s*\w+\s*=\s*Query\s*\(/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/Query\s*\(\s*\)\s*\.Get\s*\(\s*["']([^"']+)["']/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/c\.Query\(['"]([^'"]+)['"]\)/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/c\.QueryParam\(['"]([^'"]+)['"]\)/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/ctx\.query\(['"]([^'"]+)['"]\)/g))].forEach(m => params.add(m[1]));
  [...(code.matchAll(/request\.query_params\.get\(['"]([^'"]+)['"]\)/g))].forEach(m => params.add(m[1]));
  return [...params].map(name => {
    const n = name.toLowerCase();
    const p = { name, type: "string", required: false };
    if (n === "limit" || n === "per_page" || n === "size" || n === "count") { p.type = "integer"; p.minimum = 1; p.maximum = 100; p.default = "20"; }
    else if (n === "offset" || n === "skip" || n === "page") { p.type = "integer"; p.minimum = 0; p.default = "0"; }
    else if (n.includes("id") || n.endsWith("_id")) { p.type = "string"; p.format = "uuid"; }
    else if (n.startsWith("is_") || n.startsWith("has_")) { p.type = "boolean"; }
    return p;
  });
}

function extractPathParams(routePath) {
  const params = [];
  // Match both {param} and :param styles
  const rx = /\{(\w+)\}|:([a-zA-Z_][a-zA-Z0-9_]*)/g;
  let m;
  while ((m = rx.exec(routePath)) !== null) {
    const name = m[1] || m[2];
    const n = name.toLowerCase();
    let type = "string";
    let example, description, format, pattern;
    description = name.replace(/_/g," ").replace(/^\w/,c=>c.toUpperCase());
    if (/^id$/.test(n)||n.endsWith("_id")||n.endsWith("id")) {
      type="integer"; example=1; description=`ID of the ${name.replace(/_?id$/,"").replace(/_/g," ")||"resource"}`;
    } else if (/uuid/i.test(n)) {
      type="string"; format="uuid"; example="550e8400-e29b-41d4-a716-446655440000";
    } else if (/slug/i.test(n)) {
      type="string"; pattern="^[a-z0-9-]+$"; example="my-resource-slug"; description="URL-friendly identifier";
    } else if (/username/i.test(n)) {
      type="string"; example="johndoe"; description="Username";
    } else if (/version|^v$/i.test(n)) {
      type="string"; example="v1"; description="API version";
    } else if (/pk|primary/i.test(n)) {
      type="integer"; example=1; description="Primary key";
    }
    const p = { name, in:"path", required:true, type, description };
    if (format) p.format=format;
    if (pattern) p.pattern=pattern;
    if (example!==undefined) p.example=example;
    params.push(p);
  }
  return params;
}

function route(method, routePath, source, extra = {}) {
  const cleanPath = routePath.replace(/\\/g, "/").replace(/\/+/g, "/") || "/";
  const hasPathParam = /\{[^}]+\}|:[a-zA-Z_]/.test(cleanPath);
  const isListEndpoint = method.toUpperCase() === "GET" && !hasPathParam;

  // Extract path params from the URL
  const pathParams = extra.pathParams || extractPathParams(cleanPath);

  // Auto-inject standard pagination params on all GET list endpoints
  const defaultQueryParams = isListEndpoint ? [
    { name: "page", type: "integer", required: false, default: "1", description: "Page number", example: 1 },
    { name: "limit", type: "integer", required: false, default: "20", maximum: 100, description: "Number of results per page", example: 20 },
  ] : [];

  // Merge with any extra queryParams already specified
  const mergedQueryParams = [
    ...defaultQueryParams,
    ...(extra.queryParams || []).filter(p => !defaultQueryParams.find(d => d.name === p.name)),
  ];

  return {
    method: method.toUpperCase(),
    path: cleanPath,
    group: inferGroupFromPath(cleanPath),
    auth: false,
    request: { pathParams, queryParams: mergedQueryParams, headers: {}, body: [] },
    responses: [{ code: "200", description: "Success" }],
    source,
    ...extra,
    request: { pathParams, queryParams: mergedQueryParams, headers: {}, body: [], ...(extra.request || {}) },
  };
}

// ─── DJANGO ──────────────────────────────────────────────────────
function extractDjangoRoutes(rootDir) {
  const routes = [];
  const urlFiles = findFiles(rootDir, /urls\.py$/);
  urlFiles.forEach(fp => {
    const code = readFile(fp);
    const pathRx = /(?:path|re_path|url)\s*\(\s*['"]r?([^'"]+)['"]/g;
    let m;
    while ((m = pathRx.exec(code)) !== null) {
      const urlPattern = m[1];
      if (/admin|swagger|redoc|schema|openapi|api-docs|graphiql/.test(urlPattern)) continue;
      const viewMatch = code.substring(m.index, m.index + 200).match(/views?\.(\w+)|(\w+)\.as_view/);
      const viewName = viewMatch ? (viewMatch[1] || viewMatch[2] || "") : "";
      const methods = inferMethodsFromViewName(viewName);
      const cleanPath = "/" + urlPattern.replace(/<(?:[^:>]+:)?([^>]+)>/g, "{$1}").replace(/^\//, "");
      methods.forEach(method => routes.push(route(method, cleanPath, fp, {
        auth: /login_required|IsAuthenticated|permission_classes/i.test(code) ? "required" : false,
        description: viewName ? `${viewName} view` : undefined,
      })));
    }
  });
  return deduplicateRoutes(routes);
}

function inferMethodsFromViewName(name) {
  const n = (name || "").toLowerCase();
  if (!n) return ["GET"];
  if (n.includes("create") || n.includes("register")) return ["POST"];
  if (n.includes("update")) return ["PUT"];
  if (n.includes("partial") || n.includes("patch")) return ["PATCH"];
  if (n.includes("delete") || n.includes("destroy")) return ["DELETE"];
  if (n.includes("list") || n.includes("detail") || n.includes("retrieve") || n.includes("get")) return ["GET"];
  if (n.includes("view")) return ["GET", "POST"];
  return ["GET"];
}

// ─── FLASK ───────────────────────────────────────────────────────
function extractFlaskRoutes(rootDir) {
  const routes = [];
  const pyFiles = findFiles(rootDir, /\.py$/);
  pyFiles.forEach(fp => {
    const code = readFile(fp);
    const routeRx = /@(?:app|blueprint|bp|api)\.route\s*\(\s*['"]([^'"]+)['"]\s*(?:,\s*methods\s*=\s*\[([^\]]+)\])?\s*\)/g;
    let m;
    while ((m = routeRx.exec(code)) !== null) {
      const routePath = m[1];
      const methodsStr = m[2] || "'GET'";
      const methods = (methodsStr.match(/['"]([A-Z]+)['"]/gi) || ["GET"]).map(s => s.replace(/['"]/g, ""));
      const cleanPath = "/" + routePath.replace(/<(?:[^:>]+:)?([^>]+)>/g, "{$1}").replace(/^\//, "");
      const handlerCode = code.substring(m.index, m.index + 500);
      methods.forEach(method => routes.push(route(method, cleanPath, fp, {
        auth: /login_required|jwt_required|@token_required/i.test(handlerCode) ? "required" : false,
        queryParams: extractQueryParamsFromCode(handlerCode),
      })));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── RAILS ───────────────────────────────────────────────────────
function extractRailsRoutes(rootDir) {
  const routes = [];
  const routeFiles = findFiles(rootDir, /routes\.rb$/);
  routeFiles.forEach(fp => {
    const code = readFile(fp);
    // resources :articles → REST routes
    const resourcesRx = /resources\s+:(\w+)(?:\s*,\s*only:\s*\[([^\]]+)\])?/g;
    let m;
    while ((m = resourcesRx.exec(code)) !== null) {
      const resource = m[1];
      const onlyStr = m[2];
      const base = `/${resource}`;
      let restRoutes = [
        { method: "GET", path: base },
        { method: "POST", path: base },
        { method: "GET", path: `${base}/{id}` },
        { method: "PUT", path: `${base}/{id}` },
        { method: "PATCH", path: `${base}/{id}` },
        { method: "DELETE", path: `${base}/{id}` },
      ];
      if (onlyStr) {
        const allowed = onlyStr.match(/:(\w+)/g)?.map(s => s.replace(":", "")) || [];
        const actionMethodMap = { index: "GET", create: "POST", show: "GET", update: "PUT", destroy: "DELETE" };
        restRoutes = restRoutes.filter(r => {
          const actions = allowed.filter(a => actionMethodMap[a] === r.method);
          return actions.length > 0;
        });
      }
      restRoutes.forEach(r => routes.push(route(r.method, r.path, fp)));
    }
    // Explicit: get '/path', to: 'controller#action'
    const explicitRx = /(get|post|put|patch|delete)\s+['"]([^'"]+)['"]/gi;
    while ((m = explicitRx.exec(code)) !== null) {
      const cleanPath = "/" + m[2].replace(/:([\w]+)/g, "{$1}").replace(/^\//, "");
      routes.push(route(m[1].toUpperCase(), cleanPath, fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── GO ──────────────────────────────────────────────────────────
function extractGoRoutes(rootDir) {
  const routes = [];
  const goFiles = findFiles(rootDir, /\.go$/);
  goFiles.forEach(fp => {
    const code = readFile(fp);
    // Gin/Echo/Fiber/Chi: router.GET("/path", handler)
    const routerRx = /(?:router|r|engine|app|group|v\d+|api)\.(GET|POST|PUT|PATCH|DELETE|Head|Options)\s*\(\s*["']([^"']+)["']/gi;
    let m;
    while ((m = routerRx.exec(code)) !== null) {
      const routePath = m[2].replace(/:(\w+)/g, "{$1}");
      routes.push(route(m[1].toUpperCase(), routePath, fp, {
        auth: /middleware\.Auth|JWTAuth|AuthRequired|mustAuth/i.test(code.substring(m.index, m.index + 300)) ? "required" : false,
      }));
    }
    // Gorilla Mux: r.HandleFunc("/path", handler).Methods("GET")
    const muxRx = /HandleFunc\s*\(\s*["']([^"']+)["'][^)]*\).*?Methods\s*\(\s*["']([A-Z,\s]+)["']/g;
    while ((m = muxRx.exec(code)) !== null) {
      m[2].split(",").map(s => s.trim()).filter(Boolean).forEach(method => {
        routes.push(route(method.toUpperCase(), m[1], fp));
      });
    }
    // Standard net/http: http.HandleFunc("/path", handler)
    const httpRx = /http\.HandleFunc\s*\(\s*["']([^"']+)["']/g;
    while ((m = httpRx.exec(code)) !== null) {
      routes.push(route("GET", m[1], fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── SPRING BOOT ────────────────────────────────────────────────
function extractSpringRoutes(rootDir) {
  const routes = [];
  const HTTP_METHODS = { GetMapping: "GET", PostMapping: "POST", PutMapping: "PUT", PatchMapping: "PATCH", DeleteMapping: "DELETE", RequestMapping: "GET" };
  const javaFiles = findFiles(rootDir, /\.(java|kt)$/);
  javaFiles.forEach(fp => {
    const code = readFile(fp);
    if (!/@RestController|@Controller/.test(code)) return;
    const classMapping = (code.match(/@RequestMapping\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']/) || [])[1] || "";
    const annotationRx = /@(GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping|RequestMapping)(?:\s*\(\s*(?:value\s*=\s*)?(?:["']([^"']*?)["'])?\s*(?:,\s*method\s*=\s*RequestMethod\.(\w+))?\s*\))?/g;
    let m;
    while ((m = annotationRx.exec(code)) !== null) {
      const annotation = m[1];
      const methodPath = (m[2] || "").replace(/^\//, "");
      const explicitMethod = m[3];
      const httpMethod = explicitMethod || HTTP_METHODS[annotation] || "GET";
      let fullPath = "/" + [classMapping, methodPath].map(s => s.replace(/^\//, "").replace(/\/$/, "")).filter(Boolean).join("/");
      fullPath = fullPath.replace(/\/+/g, "/") || "/";
      routes.push(route(httpMethod.toUpperCase(), fullPath, fp, {
        auth: /@PreAuthorize|@Secured|hasRole|isAuthenticated/i.test(code.substring(Math.max(0, m.index - 300), m.index + 100)) ? "required" : false,
        description: extractJavaDocComment(code, m.index),
      }));
    }
  });
  return deduplicateRoutes(routes);
}

function extractJavaDocComment(code, index) {
  const before = code.substring(Math.max(0, index - 400), index);
  const javadoc = before.match(/\/\*\*([\s\S]*?)\*\//g);
  if (javadoc && javadoc.length > 0) {
    const last = javadoc[javadoc.length - 1];
    return last.replace(/\/\*\*|\*\/|\s*\*\s*/g, " ").trim().substring(0, 150);
  }
  return undefined;
}

// ─── NESTJS ─────────────────────────────────────────────────────
function extractNestJSRoutes(rootDir) {
  const routes = [];
  const tsFiles = findFiles(rootDir, /\.(ts|js)$/);
  tsFiles.forEach(fp => {
    const code = readFile(fp);
    if (!/@Controller|@Get|@Post|@Put|@Delete|@Patch/.test(code)) return;
    const controllerMatch = code.match(/@Controller\s*\(\s*['"` + "`" + `]([^'"` + "`" + `]*?)['"` + "`" + `]\s*\)/);
    const controllerPrefix = controllerMatch ? ("/" + controllerMatch[1].replace(/^\//, "")) : "";
    const methodRx = /@(Get|Post|Put|Delete|Patch)\s*\(\s*(?:['"` + "`" + `]([^'"` + "`" + `]*?)['"` + "`" + `])?\s*\)/g;
    let m;
    while ((m = methodRx.exec(code)) !== null) {
      const httpMethod = m[1].toUpperCase();
      const methodSuffix = m[2] || "";
      const fullPath = (controllerPrefix + "/" + methodSuffix).replace(/\/+/g, "/") || "/";
      const cleanPath = fullPath.replace(/:(\w+)/g, "{$1}");
      routes.push(route(httpMethod, cleanPath, fp, {
        auth: /@UseGuards|@Auth|@JwtAuth/i.test(code.substring(Math.max(0, m.index - 500), m.index + 100)) ? "required" : false,
      }));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── PHP (Laravel, Symfony, Slim) ────────────────────────────────
function extractPHPRoutes(rootDir) {
  const routes = [];
  const phpFiles = findFiles(rootDir, /\.php$/);
  phpFiles.forEach(fp => {
    const code = readFile(fp);
    // Laravel: Route::get('/path', ...) or $router->get(...)
    const laravelRx = /(?:Route::|(?:\$router|\$app)->)(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/gi;
    let m;
    while ((m = laravelRx.exec(code)) !== null) {
      const cleanPath = "/" + m[2].replace(/^\//, "").replace(/\{(\w+)\?\}/g, "{$1}");
      routes.push(route(m[1].toUpperCase(), cleanPath, fp, {
        auth: /middleware.*auth|auth.*middleware|jwt|bearerToken/i.test(code.substring(Math.max(0, m.index - 100), m.index + 200)) ? "required" : false,
      }));
    }
    // Symfony: #[Route('/path', methods: ['GET'])]
    const symfonyRx = /#\[Route\s*\(\s*['"]([^'"]+)['"][^\]]*methods:\s*\[['"]([^'"]+)['"]\]/g;
    while ((m = symfonyRx.exec(code)) !== null) {
      routes.push(route(m[2].toUpperCase(), m[1], fp));
    }
    // Slim: $app->get('/path', function...)
    const slimRx = /\$app->(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/gi;
    while ((m = slimRx.exec(code)) !== null) {
      const cleanPath = "/" + m[2].replace(/\{(\w+):?[^}]*\}/g, "{$1}").replace(/^\//, "");
      routes.push(route(m[1].toUpperCase(), cleanPath, fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── RUST (Actix-web, Axum, Rocket, Warp) ────────────────────────
function extractRustRoutes(rootDir) {
  const routes = [];
  const rsFiles = findFiles(rootDir, /\.rs$/);
  rsFiles.forEach(fp => {
    const code = readFile(fp);
    
    // Actix-web: #[get("/path")] or web::get().to(handler)
    const actixAttrRx = /#\[(get|post|put|patch|delete)\s*\(\s*["']([^"']+)["']\s*\)\]/gi;
    let m;
    while ((m = actixAttrRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
    const actixWebRx = /web::(get|post|put|patch|delete)\s*\(\s*\).*?(?:route|service)\s*\(\s*["']([^"']+)["']/gi;
    while ((m = actixWebRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
    
    // Axum: .route("/path", get(handler)) or .route("/path", post(handler))
    const axumRx = /\.route\s*\(\s*["']([^"']+)["']\s*,\s*(get|post|put|patch|delete)\s*\(/gi;
    while ((m = axumRx.exec(code)) !== null) {
      const cleanPath = m[1].replace(/:(\w+)/g, "{$1}");
      routes.push(route(m[2].toUpperCase(), cleanPath, fp));
    }
    
    // Rocket: #[get("/path")] macro
    const rocketRx = /#\[(get|post|put|patch|delete)\s*\(\s*["']([^"']+)["']/gi;
    while ((m = rocketRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
    
    // Warp: warp::path("segment").and(warp::get())
    const warpGetRx = /warp::path!\s*\(\s*["']([^"']+)["']\s*\)/gi;
    while ((m = warpGetRx.exec(code)) !== null) {
      routes.push(route("GET", "/" + m[1], fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── C# ASP.NET Core ─────────────────────────────────────────────
function extractCSharpRoutes(rootDir) {
  const routes = [];
  const csFiles = findFiles(rootDir, /\.cs$/);
  csFiles.forEach(fp => {
    const code = readFile(fp);
    
    // Controller-based: [HttpGet("path")], [HttpPost], etc.
    const routeAttrMatch = code.match(/\[Route\s*\(\s*["']([^"']+)["']\s*\)/);
    const controllerBase = routeAttrMatch ? routeAttrMatch[1].replace("[controller]", "") : "";
    
    const httpMethodRx = /\[(HttpGet|HttpPost|HttpPut|HttpPatch|HttpDelete)(?:\s*\(\s*["']([^"']*?)["']\s*\))?\]/g;
    let m;
    while ((m = httpMethodRx.exec(code)) !== null) {
      const httpMethod = m[1].replace("Http", "").toUpperCase();
      const methodPath = m[2] || "";
      let fullPath = "/" + [controllerBase, methodPath].filter(Boolean).join("/");
      fullPath = fullPath.replace(/\/+/g, "/");
      routes.push(route(httpMethod, fullPath, fp, {
        auth: /\[Authorize\]|\[Authorize\s*\(/.test(code.substring(Math.max(0, m.index - 200), m.index + 100)) ? "required" : false,
      }));
    }
    
    // Minimal API: app.MapGet("/path", handler)
    const minimalRx = /app\.(MapGet|MapPost|MapPut|MapPatch|MapDelete)\s*\(\s*["']([^"']+)["']/gi;
    while ((m = minimalRx.exec(code)) !== null) {
      const httpMethod = m[1].replace("Map", "").toUpperCase();
      routes.push(route(httpMethod, m[2], fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── ELIXIR PHOENIX ──────────────────────────────────────────────
function extractElixirRoutes(rootDir) {
  const routes = [];
  const exFiles = findFiles(rootDir, /\.(ex|exs)$/);
  exFiles.forEach(fp => {
    const code = readFile(fp);
    // Phoenix router.ex: get "/path", Controller, :action
    const routeRx = /(get|post|put|patch|delete)\s+["']([^"']+)["']/gi;
    let m;
    while ((m = routeRx.exec(code)) !== null) {
      const cleanPath = m[2].replace(/:(\w+)/g, "{$1}");
      routes.push(route(m[1].toUpperCase(), cleanPath, fp));
    }
    // resources "/path", Controller
    const resourcesRx = /resources\s+["']([^"']+)["']/gi;
    while ((m = resourcesRx.exec(code)) !== null) {
      const base = m[1];
      [{ method: "GET", path: base }, { method: "POST", path: base },
       { method: "GET", path: `${base}/{id}` }, { method: "PUT", path: `${base}/{id}` },
       { method: "DELETE", path: `${base}/{id}` }].forEach(r => {
        routes.push(route(r.method, r.path, fp));
      });
    }
  });
  return deduplicateRoutes(routes);
}

// ─── DART SHELF ──────────────────────────────────────────────────
function extractDartRoutes(rootDir) {
  const routes = [];
  const dartFiles = findFiles(rootDir, /\.dart$/);
  dartFiles.forEach(fp => {
    const code = readFile(fp);
    // shelf_router: router.get('/path', handler)
    const routerRx = /router\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/gi;
    let m;
    while ((m = routerRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── FASTIFY ─────────────────────────────────────────────────────
function extractFastifyRoutes(rootDir) {
  const routes = [];
  const jsFiles = findFiles(rootDir, /\.(js|ts|mjs)$/);
  jsFiles.forEach(fp => {
    const code = readFile(fp);
    // fastify.get('/path', handler) or fastify.route({ method, url })
    const fastifyRx = /(?:fastify|app|server|instance)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
    let m;
    while ((m = fastifyRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
    // fastify.route({ method: 'GET', url: '/path' })
    const routeObjRx = /\.route\s*\(\s*\{[^}]*method\s*:\s*['"]([A-Z]+)['"]\s*,[^}]*url\s*:\s*['"]([^'"]+)['"]/gi;
    while ((m = routeObjRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── KOA ─────────────────────────────────────────────────────────
function extractKoaRoutes(rootDir) {
  const routes = [];
  const jsFiles = findFiles(rootDir, /\.(js|ts|mjs)$/);
  jsFiles.forEach(fp => {
    const code = readFile(fp);
    // router.get('/path', ctx => ...)
    const koaRx = /router\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
    let m;
    while ((m = koaRx.exec(code)) !== null) {
      routes.push(route(m[1].toUpperCase(), m[2], fp));
    }
  });
  return deduplicateRoutes(routes);
}

// ─── DEDUPLICATION ───────────────────────────────────────────────
function deduplicateRoutes(routes) {
  const seen = new Set();
  return routes.filter(r => {
    const key = `${r.method}:${r.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ─── MAIN ENTRY POINT ────────────────────────────────────────────
function extractUniversalRoutes(rootDir, framework) {
  const name = (framework.name || "").toLowerCase();
  const lang = (framework.language || "").toLowerCase();
  console.log("🌐 Universal extractor: " + framework.name + " (" + framework.language + ")");

  if (name.includes("django")) return extractDjangoRoutes(rootDir);
  if (name.includes("flask") || name.includes("starlette") || name.includes("tornado")) return extractFlaskRoutes(rootDir);
  if (name.includes("rails") || name.includes("sinatra") || name.includes("grape") || name.includes("hanami") || lang === "ruby") return extractRailsRoutes(rootDir);
  if (lang === "go" || name.includes("gin") || name.includes("chi") || name.includes("echo") || name.includes("fiber") || name.includes("gorilla") || name.includes("net/http") || name.includes("httprouter")) return extractGoRoutes(rootDir);
  if (name.includes("spring") || name.includes("micronaut") || name.includes("quarkus") || name.includes("vert.x") || lang === "java" || lang === "kotlin") return extractSpringRoutes(rootDir);
  if (name.includes("nestjs") || name.includes("nest") || name.includes("adonisjs")) return extractNestJSRoutes(rootDir);
  if (name.includes("laravel") || name.includes("symfony") || name.includes("slim") || name.includes("lumen") || lang === "php") return extractPHPRoutes(rootDir);
  if (lang === "rust" || name.includes("actix") || name.includes("axum") || name.includes("rocket") || name.includes("warp")) return extractRustRoutes(rootDir);
  if (lang === "c#" || name.includes("asp.net") || name.includes(".net") || name.includes("minimal api")) return extractCSharpRoutes(rootDir);
  if (lang === "elixir" || name.includes("phoenix")) return extractElixirRoutes(rootDir);
  if (lang === "dart" || name.includes("shelf") || name.includes("aqueduct")) return extractDartRoutes(rootDir);
  if (name.includes("fastify")) return extractFastifyRoutes(rootDir);
  if (name.includes("koa")) return extractKoaRoutes(rootDir);

  // Fallback: try all extractors, return best match
  console.log("⚠️ No specific extractor — trying all languages...");
  const candidates = [
    { name: "Go",       routes: extractGoRoutes(rootDir) },
    { name: "Django",   routes: extractDjangoRoutes(rootDir) },
    { name: "Flask",    routes: extractFlaskRoutes(rootDir) },
    { name: "Rails",    routes: extractRailsRoutes(rootDir) },
    { name: "Spring",   routes: extractSpringRoutes(rootDir) },
    { name: "NestJS",   routes: extractNestJSRoutes(rootDir) },
    { name: "PHP",      routes: extractPHPRoutes(rootDir) },
    { name: "Rust",     routes: extractRustRoutes(rootDir) },
    { name: "C#",       routes: extractCSharpRoutes(rootDir) },
    { name: "Elixir",   routes: extractElixirRoutes(rootDir) },
    { name: "Fastify",  routes: extractFastifyRoutes(rootDir) },
    { name: "Koa",      routes: extractKoaRoutes(rootDir) },
  ];
  const best = candidates.reduce((a, b) => b.routes.length > a.routes.length ? b : a, { routes: [] });
  if (best.routes.length > 0) {
    console.log("✅ Best match: " + best.name + " with " + best.routes.length + " routes");
    return best.routes;
  }
  return [];
}

module.exports = {
  extractUniversalRoutes,
  extractDjangoRoutes,
  extractFlaskRoutes,
  extractRailsRoutes,
  extractGoRoutes,
  extractSpringRoutes,
  extractNestJSRoutes,
  extractPHPRoutes,
  extractRustRoutes,
  extractCSharpRoutes,
  extractElixirRoutes,
  extractDartRoutes,
  extractFastifyRoutes,
  extractKoaRoutes,
};
