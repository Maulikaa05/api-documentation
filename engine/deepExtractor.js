"use strict";
/**
 * deepExtractor.js
 * Extracts ALL sections required by the "perfect API document" spec:
 *  1. API Overview (name, version, baseUrl, env, status, contact, license)
 *  2. Authentication (Bearer, API Key, OAuth)
 *  3. Global Headers (request + response)
 *  4. Pagination detection
 *  5. Rate limiting
 *  6. Webhook detection
 *  7. Data Models
 *  8. Per-endpoint: detailed params with constraints, body schema, responses
 *  9. Code examples: cURL, Python, JavaScript
 */

const fs   = require("fs");
const path = require("path");

/* ══════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════ */

function readFile(p) { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } }

function findFile(dir, pattern) {
  try {
    const walk = (d) => {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && !/(node_modules|\.git|dist|build|\.next)/.test(e.name)) {
          const r = walk(full);
          if (r) return r;
        } else if (e.isFile() && pattern.test(e.name)) {
          return full;
        }
      }
    };
    return walk(dir);
  } catch { return null; }
}

function findFiles(dir, pattern) {
  const results = [];
  try {
    const walk = (d) => {
      const entries = fs.readdirSync(d, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory() && !/(node_modules|\.git|dist|build|__pycache__)/.test(e.name)) {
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

/* ══════════════════════════════════════════════════════════════════
   1. API OVERVIEW
══════════════════════════════════════════════════════════════════ */

function extractApiOverview(rootDir) {
  const overview = {
    name: "API Documentation",
    version: "1.0.0",
    description: "Auto-generated API documentation.",
    baseUrl: null,
    apiPrefix: "",  // NEW: API route prefix like /api
    environments: {},
    status: "active",
    lastUpdated: new Date().toISOString().split("T")[0],
    contact: {},
    license: null,
    termsOfService: null,
    documentationVersion: "1.0.0"
  };

  /* ── package.json ── */
  const pkgPath = findFile(rootDir, /^package\.json$/);
  if (pkgPath) {
    try {
      const pkg = JSON.parse(readFile(pkgPath));
      if (pkg.name)        overview.name    = pkg.name.replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      if (pkg.version)     overview.version = pkg.version;
      if (pkg.description) overview.description = pkg.description;
      if (pkg.license)     overview.license = pkg.license;
      if (pkg.homepage)    overview.contact.website = pkg.homepage;
      if (pkg.author) {
        if (typeof pkg.author === "string") overview.contact.name = pkg.author;
        else { if (pkg.author.name) overview.contact.name = pkg.author.name; if (pkg.author.email) overview.contact.email = pkg.author.email; }
      }
      if (pkg.bugs && pkg.bugs.url) overview.contact.issues = pkg.bugs.url;
      if (pkg.repository && pkg.repository.url) overview.contact.repository = pkg.repository.url.replace("git+","").replace(".git","");
    } catch {}
  }

  /* ── setup.py / pyproject.toml ── */
  const pyproj = findFile(rootDir, /^pyproject\.toml$/);
  if (pyproj) {
    const c = readFile(pyproj);
    const nameM = c.match(/name\s*=\s*"([^"]+)"/);
    const verM  = c.match(/version\s*=\s*"([^"]+)"/);
    const descM = c.match(/description\s*=\s*"([^"]+)"/);
    if (nameM) overview.name    = nameM[1].replace(/[-_]/g," ").replace(/\b\w/g,c=>c.toUpperCase());
    if (verM)  overview.version = verM[1];
    if (descM) overview.description = descM[1];
  }

  /* ── .env / config files → baseUrl + environments ── */
  const envFiles = [".env", ".env.example", ".env.sample", "config.js", "config.json", "config/default.json", "config/production.json"];
  envFiles.forEach(f => {
    const fp = path.join(rootDir, f);
    if (!fs.existsSync(fp)) return;
    const content = readFile(fp);

    const urlPatterns = [
      /BASE_URL\s*=\s*["']?([^\s"'#\n]+)/i,
      /API_URL\s*=\s*["']?([^\s"'#\n]+)/i,
      /SERVER_URL\s*=\s*["']?([^\s"'#\n]+)/i,
      /"baseUrl"\s*:\s*"([^"]+)"/,
      /"apiUrl"\s*:\s*"([^"]+)"/,
    ];
    urlPatterns.forEach(p => {
      const m = content.match(p);
      // CRITICAL FIX: Exclude database connection strings
      if (m && m[1] && !overview.baseUrl) {
        const url = m[1];
        // Skip if it's a database connection string
        if (!url.includes('postgresql://') && 
            !url.includes('mysql://') && 
            !url.includes('mongodb://') &&
            !url.includes('redis://') &&
            !url.includes('@localhost/') &&
            !url.includes(':5432') &&
            !url.includes(':3306') &&
            !url.includes(':27017')) {
          overview.baseUrl = url;
        }
      }
    });

    // Environments
    if (/PROD/i.test(content)) { const m = content.match(/PROD.*?=\s*["']?([^\s"'#\n]+)/i); if (m) overview.environments.production = m[1]; }
    if (/STAGING/i.test(content)) { const m = content.match(/STAGING.*?=\s*["']?([^\s"'#\n]+)/i); if (m) overview.environments.staging = m[1]; }
    if (/DEV/i.test(content)) { const m = content.match(/DEV.*?=\s*["']?([^\s"'#\n]+)/i); if (m) overview.environments.development = m[1]; }
  });

  // Detect port from code
  if (!overview.baseUrl) {
    const mainFiles = findFiles(rootDir, /^(app|server|main|index)\.(js|ts|py|rb)$/);
    mainFiles.forEach(f => {
      const c = readFile(f);
      // Detect port - prioritize explicit port definitions
      const portM = c.match(/PORT\s*[=:]\s*(?:process\.env\.PORT\s*\|\|\s*)?(\d{4,5})/);
      if (portM && !overview.baseUrl) overview.baseUrl = `http://localhost:${portM[1]}`;
      
      // FastAPI/uvicorn specific detection
      if (!overview.baseUrl && /uvicorn|fastapi/i.test(c)) {
        const uvicornPort = c.match(/port[=:\s]+(\d+)/i);
        overview.baseUrl = uvicornPort ? `http://localhost:${uvicornPort[1]}` : 'http://localhost:8000';
      }
    });
    // Default fallback - detect language from filesystem
    if (!overview.baseUrl) {
      let pyCount = 0, goCount = 0, rbCount = 0, javaCount = 0;
      try {
        const walk = (d) => {
          fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
            if (e.isDirectory() && !/(node_modules|\.git|__pycache__|venv|vendor)/.test(e.name)) walk(require('path').join(d, e.name));
            else if (e.isFile()) {
              if (e.name.endsWith('.py')) pyCount++;
              else if (e.name.endsWith('.go')) goCount++;
              else if (e.name.endsWith('.rb')) rbCount++;
              else if (e.name.endsWith('.java') || e.name.endsWith('.kt')) javaCount++;
            }
          });
        };
        walk(rootDir);
      } catch {}
      if (pyCount > 0) overview.baseUrl = 'http://localhost:8000';
      else if (goCount > 0) overview.baseUrl = 'http://localhost:8080';
      else if (javaCount > 0) overview.baseUrl = 'http://localhost:8080';
      else if (rbCount > 0) overview.baseUrl = 'http://localhost:3000';
      else overview.baseUrl = 'http://localhost:3000';
    }
  }

  /* ── Detect API prefix (e.g., /api) from router includes ── */
  const prefixScanFiles = findFiles(rootDir, /^(app|server|main|index)\.(js|ts|py|rb|go)$/);
  prefixScanFiles.forEach(f => {
    const c = readFile(f);
    // FastAPI: app.include_router(api_router, prefix="/api")
    const fastapiPrefix = c.match(/include_router\([^,]+,\s*prefix=["']([^"']+)["']/);
    if (fastapiPrefix) {
      overview.apiPrefix = fastapiPrefix[1];
      return;
    }
    // Express: app.use('/api', router)
    const expressPrefix = c.match(/app\.use\s*\(\s*["']([^"']+)["']\s*,\s*\w+Router/);
    if (expressPrefix) {
      overview.apiPrefix = expressPrefix[1];
      return;
    }
  });

  /* ── README → description supplement ── */
  const readme = findFile(rootDir, /^README\.(md|txt|rst)$/i);
  if (readme && overview.description === "Auto-generated API documentation.") {
    const lines = readFile(readme).split("\n").filter(l => l.trim() && !l.startsWith("#")).slice(0, 3);
    if (lines.length) overview.description = lines.join(" ").substring(0, 300);
  }

  return overview;
}

/* ══════════════════════════════════════════════════════════════════
   2. AUTHENTICATION
══════════════════════════════════════════════════════════════════ */

function extractAuth(rootDir, allCode) {
  const combined = allCode;
  const auth = { methods: [], errors: [] };

  /* ── Bearer / JWT ── */
  const hasBearerAuth = /jwt|bearer|jsonwebtoken|passport-jwt|oauth2_scheme|HTTPBearer|Depends.*token|create_access_token/i.test(combined);
  if (hasBearerAuth) {
    const method = {
      type: "Bearer Token",
      location: "Header",
      format: "Authorization: Bearer <token>",
      tokenType: /jwt/i.test(combined) ? "JWT" : "Bearer",
      headerName: "Authorization"
    };

    const expiryM = combined.match(/expiresIn\s*[=:]\s*["']([^"']+)["']/i)
                 || combined.match(/ACCESS_TOKEN_EXPIRE_(?:MINUTES|HOURS|DAYS)\s*=\s*(\d+)/i);
    if (expiryM) {
      const expVal = expiryM[1];
      const expUnit = expiryM[0].includes("MINUTES") ? " minutes" : expiryM[0].includes("HOURS") ? " hours" : expiryM[0].includes("DAYS") ? " days" : "";
      method.tokenExpiry = expVal + expUnit;
    }

    // Express pattern
    const loginExpressM = combined.match(/router\.(post|app\.post)\s*\(["'](\/auth\/login|\/login|\/token|\/signin)["']/i);
    // FastAPI pattern: @router.post("/users/login") or @app.post("/login")
    const loginFastM = combined.match(/@(?:router|app)\.post\s*\(\s*["']([^"']*(?:login|token|auth|signin)[^"']*)["']/i);
    // RealWorld/Conduit pattern
    const loginRwM = /\/api\/users\/login/.test(combined);

    if (loginExpressM) {
      method.howToObtain = "POST " + loginExpressM[2];
    } else if (loginFastM) {
      method.howToObtain = "POST " + loginFastM[1];
    } else if (loginRwM) {
      method.howToObtain = "POST /api/users/login";
    } else if (/\/login|\/token/i.test(combined)) {
      method.howToObtain = "POST /login";
    }

    // Build login example body based on codebase patterns
    if (/class.*UserLogin|class.*LoginIn|UserIn.*email.*password/i.test(combined)) {
      method.loginExample = { user: { email: "user@example.com", password: "password123" } };
    } else if (/["']user["']\s*:\s*\{.*["']email["']|UserInCreate|UserInLogin/i.test(combined)) {
      method.loginExample = { user: { email: "user@example.com", password: "password123" } };
    } else if (/username.*password|form_data/i.test(combined)) {
      method.loginExample = { username: "john_doe", password: "password123" };
    } else if (/email.*password/i.test(combined)) {
      method.loginExample = { email: "user@example.com", password: "password123" };
    }

    const scopeM = combined.match(/scope[s]?\s*[:=]\s*[\[{]([^\]}\n]+)/i);
    if (scopeM) method.scopesAvailable = scopeM[1].replace(/["'\s]/g,"").split(",").filter(Boolean);

    auth.methods.push(method);
  }

  /* ── API Key ── */
  if (/x-api-key|api[_-]key|apikey/i.test(combined)) {
    const method = {
      type: "API Key",
      location: "Header or Query",
      format: "X-API-Key: <key>",
      headerName: "X-API-Key",
      queryParam: "api_key"
    };
    const rateLimitM = combined.match(/rateLimit.*?(\d+)\s*(?:per|\/)\s*(?:hour|hr|minute|min)/i);
    if (rateLimitM) method.rateLimitPerKey = rateLimitM[0];
    auth.methods.push(method);
  }

  /* ── OAuth 2.0 ── */
  if (/oauth2?|passport-google|passport-github|clientid|client_id/i.test(combined)) {
    const method = {
      type: "OAuth 2.0",
      supportedFlows: []
    };
    if (/authorization_code|authorizationCode/i.test(combined)) method.supportedFlows.push("authorization_code");
    if (/client_credentials|clientCredentials/i.test(combined))  method.supportedFlows.push("client_credentials");
    if (/refresh_token|refreshToken/i.test(combined))             method.supportedFlows.push("refresh_token");
    if (!method.supportedFlows.length) method.supportedFlows = ["authorization_code"];

    const authUrlM = combined.match(/authorizationURL\s*[:=]\s*["']([^"']+)["']/i);
    if (authUrlM) method.authorizationUrl = authUrlM[1];
    const tokenUrlM = combined.match(/tokenURL\s*[:=]\s*["']([^"']+)["']/i);
    if (tokenUrlM) method.tokenUrl = tokenUrlM[1];
    const callbackM = combined.match(/callbackURL\s*[:=]\s*["']([^"']+)["']/i);
    if (callbackM) method.callbackUrl = callbackM[1];

    auth.methods.push(method);
  }

  /* ── Session / Cookie ── */
  if (/express-session|cookie-session|session\.save|req\.session/i.test(combined)) {
    auth.methods.push({ type: "Session Cookie", location: "Cookie", headerName: "Cookie", format: "Cookie: connect.sid=<session_id>" });
  }

  /* ── Auth errors ── */
  if (auth.methods.length) {
    auth.errors = [
      { code: 401, description: "Unauthorized - Missing or invalid credentials" },
      { code: 403, description: "Forbidden - Valid credentials, insufficient permissions" },
      { code: 422, description: "Invalid Scope - Token missing required scope" }
    ];
  }

  return auth;
}

/* ══════════════════════════════════════════════════════════════════
   3. GLOBAL HEADERS
══════════════════════════════════════════════════════════════════ */

function extractGlobalHeaders(allCode, auth) {
  const request = [];
  const response = [];

  if (auth && auth.methods.length) {
    request.push({ name:"Authorization", format:"Bearer <token>", required:"Required for protected endpoints", description:"Authentication token" });
  }
  if (/content-type|application\/json/i.test(allCode)) {
    request.push({ name:"Content-Type", format:"application/json", required:"Required for POST/PUT/PATCH", description:"Request body format" });
  }
  request.push({ name:"Accept", format:"application/json", required:"Optional", description:"Expected response format" });

  if (/x-request-id|requestid/i.test(allCode)) {
    request.push({ name:"X-Request-ID", format:"uuid", required:"Optional", description:"Idempotency and request tracing" });
  }
  if (/x-api-version|api-version/i.test(allCode)) {
    request.push({ name:"X-API-Version", format:"2024-01-15", required:"Optional", description:"Pin to specific API version" });
  }
  if (/accept-language|i18n|locale/i.test(allCode)) {
    request.push({ name:"Accept-Language", format:"en-US", required:"Optional", description:"Preferred response language" });
  }
  if (/idempotency/i.test(allCode)) {
    request.push({ name:"X-Idempotency-Key", format:"uuid", required:"Required for POST", description:"Prevents duplicate request processing" });
  }

  // Response headers
  if (/x-ratelimit|rate.?limit/i.test(allCode)) {
    response.push({ name:"X-RateLimit-Limit",     description:"Total requests allowed per window" });
    response.push({ name:"X-RateLimit-Remaining", description:"Requests remaining in current window" });
    response.push({ name:"X-RateLimit-Reset",     description:"Unix timestamp when window resets" });
    response.push({ name:"Retry-After",            description:"Seconds to wait before retrying (429 responses)" });
  }
  if (/x-request-id|requestid/i.test(allCode)) {
    response.push({ name:"X-Request-ID", description:"Echo of request ID for tracing" });
  }
  response.push({ name:"Content-Type", description:"application/json for most responses" });

  return { request, response };
}

/* ══════════════════════════════════════════════════════════════════
   4. PAGINATION
══════════════════════════════════════════════════════════════════ */

function detectPagination(allCode) {
  const pagination = { detected: false, type: null, parameters: [], responseStructure: null };

  // Express pattern
  const hasExpressPagination = /req\.query\.(page|offset|cursor|per_page|limit|skip)/i.test(allCode);
  // FastAPI pattern: limit: int = 20, offset: int = 0 in function signatures
  const hasFastApiPagination = /limit\s*:\s*int\s*=\s*\d+|offset\s*:\s*int\s*=\s*\d+|skip\s*:\s*int\s*=\s*\d+/i.test(allCode)
                             || /Query\(\d+.*(?:limit|offset|skip)/i.test(allCode)
                             || /(?:limit|offset|skip).*Query\(/i.test(allCode);

  if (hasExpressPagination || hasFastApiPagination) {
    pagination.detected = true;
    const params = [];

    const hasLimit  = /req\.query\.limit|limit\s*:\s*int|limit.*Query|Query.*limit/i.test(allCode);
    const hasOffset = /req\.query\.offset|offset\s*:\s*int|offset.*Query|Query.*offset/i.test(allCode);
    const hasSkip   = /req\.query\.skip|skip\s*:\s*int/i.test(allCode);
    const hasPage   = /req\.query\.page|page\s*:\s*int/i.test(allCode);
    const hasCursor = /req\.query\.cursor|cursor\s*:\s*str/i.test(allCode);

    // Extract actual default values from FastAPI code
    const limitDefault = (allCode.match(/limit\s*:\s*int\s*=\s*(\d+)/i) || [null, 20])[1];
    const offsetDefault = (allCode.match(/offset\s*:\s*int\s*=\s*(\d+)/i) || [null, 0])[1];

    if (hasLimit)  params.push({ name:"limit",  type:"integer", default: parseInt(limitDefault, 10) || 20, max:100, description:"Maximum number of items to return" });
    if (hasOffset) params.push({ name:"offset", type:"integer", default: parseInt(offsetDefault, 10) || 0,  description:"Number of items to skip (for pagination)" });
    if (hasSkip && !hasOffset)   params.push({ name:"skip",   type:"integer", default:0,   description:"Number of items to skip" });
    if (hasPage)   params.push({ name:"page",   type:"integer", default:1,   description:"Page number (1-indexed)" });
    if (hasCursor) params.push({ name:"cursor", type:"string",              description:"Cursor for cursor-based pagination" });

    if (/req\.query\.sort/i.test(allCode)) params.push({ name:"sort", type:"string", example:"created_at:desc", description:"Sort field and direction" });

    pagination.parameters = params;
    pagination.type = hasCursor ? "cursor-based" : (hasPage ? "page-based" : "offset-based");

    if (hasFastApiPagination && !hasExpressPagination) {
      // FastAPI typically returns total count separately
      pagination.responseStructure = {
        items: "array",
        total: "integer (total matching items)"
      };
    } else {
      pagination.responseStructure = {
        data: "array",
        meta: { current_page:"integer", total_pages:"integer", total_count:"integer", per_page:"integer", has_next:"boolean", has_prev:"boolean" },
        links: { first:"url", last:"url", next:"url|null", prev:"url|null" }
      };
    }
  }

  return pagination;
}

/* ══════════════════════════════════════════════════════════════════
   5. RATE LIMITING
══════════════════════════════════════════════════════════════════ */

function detectRateLimiting(allCode, rootDir) {
  const rl = { detected: false, tiers: [], headers: [], implementation: null };

  if (/express-rate-limit|rate-limit|ratelimit|rate_limit|throttle/i.test(allCode)) {
    rl.detected = true;

    const windowM = allCode.match(/windowMs\s*[:=]\s*(\d+)/i);
    const maxM    = allCode.match(/max\s*[:=]\s*(\d+)/i);

    if (maxM) {
      rl.tiers.push({ tier:"Standard", limit: parseInt(maxM[1]), window: windowM ? `${parseInt(windowM[1])/60000} minutes` : "15 minutes" });
    } else {
      rl.tiers = [
        { tier:"Free",       limit:100,   window:"1 hour" },
        { tier:"Pro",        limit:1000,  window:"1 hour" },
        { tier:"Enterprise", limit:10000, window:"1 hour" }
      ];
    }

    rl.headers = ["X-RateLimit-Limit","X-RateLimit-Remaining","X-RateLimit-Reset","Retry-After"];
    rl.implementation = /express-rate-limit/i.test(allCode) ? "express-rate-limit" : "custom";
  }

  return rl;
}

/* ══════════════════════════════════════════════════════════════════
   6. WEBHOOKS
══════════════════════════════════════════════════════════════════ */

function detectWebhooks(allCode, apis) {
  const webhooks = { detected: false, events: [], payloadStructure: null, security: null, retryPolicy: null };

  if (/webhook|event.*emit|emit.*event|socket\.emit/i.test(allCode)) {
    webhooks.detected = true;

    const eventPatterns = [
      /emit\s*\(\s*["']([^"']+)["']/g,
      /webhook.*?["']([a-z]+\.[a-z]+)["']/g,
      /event\s*[=:]\s*["']([^"']+)["']/g
    ];
    const events = new Set();
    eventPatterns.forEach(rx => {
      let m;
      while ((m = rx.exec(allCode)) !== null) {
        if (m[1] && m[1].includes(".")) events.add(m[1]);
      }
    });

    if (events.size === 0) {
      // Infer from routes
      apis.forEach(api => {
        const r = api.path.replace(/^\/|\/:\w+/g,"");
        if (r) {
          events.add(`${r}.created`);
          events.add(`${r}.updated`);
        }
      });
    }

    webhooks.events = [...events].slice(0, 8).map(e => ({
      event: e,
      description: `Triggered when a ${e.replace("."," is ")} event occurs`,
      trigger: `After successful ${e.split(".")[1] || "action"}`
    }));

    webhooks.payloadStructure = {
      event:    "string (event type)",
      id:       "string (unique event ID)",
      created_at: "string (ISO 8601 timestamp)",
      api_version: "string (API version)",
      data:     "object (event-specific payload)",
      previous_attributes: "object (for update events)"
    };

    if (/hmac|sha256|webhook.*secret/i.test(allCode)) {
      webhooks.security = {
        signatureHeader: "X-Signature",
        algorithm: "HMAC-SHA256",
        verification: "Compare HMAC of raw payload body with provided signature"
      };
    }

    webhooks.retryPolicy = { attempts:3, backoff:"Exponential (1s, 5s, 30s)", timeout:"5 seconds per attempt" };
  }

  return webhooks;
}

/* ══════════════════════════════════════════════════════════════════
   7. DATA MODELS
══════════════════════════════════════════════════════════════════ */

function extractDataModels(rootDir) {
  const models = [];

  /* ── TypeScript interfaces / classes ── */
  const tsFiles = findFiles(rootDir, /\.(ts|d\.ts)$/);
  tsFiles.forEach(f => {
    const code = readFile(f);
    const interfaceRx = /(?:export\s+)?interface\s+(\w+)\s*(?:extends\s+\w+)?\s*\{([^}]+)\}/g;
    const classRx     = /(?:export\s+)?class\s+(\w+)\s*\{([^}]+)\}/g;

    [interfaceRx, classRx].forEach(rx => {
      let m;
      while ((m = rx.exec(code)) !== null) {
        const name = m[1];
        if (/test|spec|mock|dto|module/i.test(name)) continue;
        const fields = parseTypeScriptFields(m[2]);
        if (fields.length > 0) models.push({ name, fields, source: path.relative(rootDir, f) });
      }
    });
  });

  /* ── Python dataclasses / Pydantic ── */
  const pyFiles = findFiles(rootDir, /\.py$/);
  pyFiles.forEach(f => {
    const code = readFile(f);
    // Match Pydantic BaseModel, SQLModel, and dataclasses - but not plain Python classes
    const classRx = /class\s+(\w+)\s*\(\s*(BaseModel|Schema|SQLModel|BaseSchema|TypedDict|dataclass)[^)]*\)\s*:\s*\n((?:[ \t]+.+\n?)*)/g;
    let m;
    while ((m = classRx.exec(code)) !== null) {
      const name = m[1];
      if (/test|mock|view|admin/i.test(name)) continue;
      const fields = parsePydanticFieldsDeep(m[3], code);
      if (fields.length > 0) models.push({ name, fields, source: path.relative(rootDir, f), modelType: "Pydantic" });
    }

    // Also check for dataclasses
    const dataclassRx = /@dataclass\s+class\s+(\w+)[^:]*:\s*\n((?:[ \t]+.+\n?)*)/g;
    while ((m = dataclassRx.exec(code)) !== null) {
      const name = m[1];
      if (/test|mock/i.test(name)) continue;
      const fields = parsePydanticFieldsDeep(m[2], code);
      if (fields.length > 0 && !models.find(mx => mx.name === name)) {
        models.push({ name, fields, source: path.relative(rootDir, f), modelType: "dataclass" });
      }
    }
  });

  /* ── Mongoose / Sequelize schemas ── */
  const jsFiles = findFiles(rootDir, /\.(js|mjs)$/);
  jsFiles.forEach(f => {
    const code = readFile(f);
    if (!/Schema|Model|mongoose|sequelize/i.test(code)) return;
    const schemaRx = /new\s+Schema\s*\(\s*\{([^}]+(?:\{[^}]*\}[^}]*)*)\}/;
    const sm = code.match(schemaRx);
    if (sm) {
      const nameM = f.match(/([A-Z]\w+)\.(?:model|schema)\.(js|ts)$/i);
      const name = nameM ? nameM[1] : path.basename(f, ".js");
      const fields = parseMongooseSchema(sm[1]);
      if (fields.length > 0) models.push({ name: capitalizeFirst(name), fields, source: path.relative(rootDir, f) });
    }
  });

  return models.slice(0, 20); // cap at 20 models
}

function parseTypeScriptFields(body) {
  const fields = [];
  const rx = /(\w+)\s*(\?)?\s*:\s*([\w\[\]<>|&]+)/g;
  let m;
  while ((m = rx.exec(body)) !== null) {
    if (m[1] === "constructor") continue;
    fields.push({
      name: m[1],
      type: m[3].replace(/</g,"<").replace(/>/g,">"),
      required: !m[2],
      nullable: m[3].includes("null") || m[3].includes("undefined")
    });
  }
  return fields;
}

function parsePythonFields(body) {
  const fields = [];
  const rx = /(\w+)\s*:\s*([\w\[\]Optional,\s]+?)(?:\s*=.*)?$/gm;
  let m;
  while ((m = rx.exec(body)) !== null) {
    const type = m[2].trim();
    fields.push({ name: m[1], type, required: !type.includes("Optional"), nullable: type.includes("Optional") });
  }
  return fields;
}

/**
 * Enhanced Pydantic field parser that handles:
 * - Optional[type] = None
 * - List[type], Dict[str, type]
 * - Field(default, description="...")
 * - Validator and type mapping to JSON Schema types
 */
function parsePydanticFieldsDeep(body, fullCode) {
  const fields = [];
  const typeMap = { str: "string", int: "integer", float: "number", bool: "boolean",
                    list: "array", dict: "object", List: "array", Dict: "object",
                    "None": "null", datetime: "string", date: "string", UUID: "string" };

  const rx = /^[ \t]+(\w+)\s*:\s*([\w\[\], |"'Optional]+?)(?:\s*=\s*(.+?))?$/gm;
  let m;
  while ((m = rx.exec(body)) !== null) {
    const fieldName = m[1];
    if (["class", "model_config", "Config", "pass"].includes(fieldName)) continue;

    let rawType = m[2].trim();
    const defaultVal = m[3] ? m[3].trim() : undefined;
    const isOptional = rawType.includes("Optional") || defaultVal === "None";

    // Resolve nested types like Optional[str], List[Article]
    let cleanType = rawType
      .replace(/Optional\[([^\]]+)\]/g, "$1")
      .replace(/List\[([^\]]+)\]/g, "$1[]")
      .replace(/Dict\[([^,\]]+),\s*([^\]]+)\]/g, "object")
      .trim();

    const jsonType = typeMap[cleanType] || cleanType;

    const field = {
      name: fieldName,
      type: jsonType,
      required: !isOptional,
      nullable: isOptional
    };

    // Assign format for known types
    if (/email/i.test(fieldName)) { field.format = "email"; }
    else if (/password|secret/i.test(fieldName)) { field.format = "password"; }
    else if (/url|link/i.test(fieldName)) { field.format = "uri"; }
    else if (/datetime|_at$/i.test(fieldName)) { field.format = "date-time"; }
    else if (/date$/i.test(fieldName)) { field.format = "date"; }
    else if (/uuid|id$/i.test(fieldName) && jsonType === "string") { field.format = "uuid"; }

    // Get default value
    if (defaultVal && defaultVal !== "None" && !defaultVal.startsWith("Field(")) {
      field.default = defaultVal.replace(/["']/g, "");
    }

    // Try to extract description from Field(...)
    const fieldDescRx = new RegExp(`${fieldName}.*Field\\s*\\([^)]*description\\s*=\\s*["']([^"']+)["']`);
    const descM = fieldDescRx.exec(fullCode);
    if (descM) field.description = descM[1];

    fields.push(field);
  }

  return fields;
}

function parseMongooseSchema(body) {
  const fields = [];
  const rx = /(\w+)\s*:\s*\{[^}]*type\s*:\s*(\w+)/g;
  let m;
  while ((m = rx.exec(body)) !== null) {
    fields.push({ name: m[1], type: m[2].toLowerCase(), required: body.includes(`${m[1]}`) && body.includes("required: true"), nullable: false });
  }
  return fields;
}

function capitalizeFirst(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

/* ══════════════════════════════════════════════════════════════════
   8. ENHANCED PARAMETER EXTRACTION
══════════════════════════════════════════════════════════════════ */

function enhanceQueryParams(params, handlerCode) {
  return params.map(p => {
    const enhanced = { ...p };

    // Type inference from code context
    const intPatterns = [/parseInt.*req\.query\.\w+/, new RegExp(`(?:parseInt|Number).*${p.name}`)];
    if (intPatterns.some(rx => rx.test(handlerCode))) enhanced.type = "integer";

    // Required detection
    if (new RegExp(`${p.name}.*required|required.*${p.name}`, "i").test(handlerCode)) enhanced.required = true;

    // Default value
    const defM = handlerCode.match(new RegExp(`${p.name}.*\\?\\?\\s*([\\d"']+)`, "i"));
    if (defM) enhanced.default = defM[1].replace(/["']/g, "");

    // Enum values
    const enumM = handlerCode.match(new RegExp(`${p.name}.*(?:===|includes).*\\[([^\\]]+)\\]`, "i"));
    if (enumM) {
      enhanced.enum = enumM[1].replace(/["']/g,"").split(",").map(s=>s.trim()).filter(Boolean);
      enhanced.type = "enum";
    }

    // Example from code context
    const exM = handlerCode.match(new RegExp(`${p.name}[^;\\n]*[=\\?]\\s*["']([^"']+)["']`, "i"));
    if (exM) enhanced.example = exM[1];

    return enhanced;
  });
}

function enhanceBodyFields(fields, handlerCode) {
  return fields.map(f => {
    const enhanced = { ...f };
    const fname = f.name.split(".").pop();

    // Type inference
    if (/(email|mail)/i.test(fname)) { enhanced.type = "string"; enhanced.format = "email"; }
    else if (/(password|pass)/i.test(fname)) { enhanced.type = "string"; enhanced.format = "password"; enhanced.minLength = 8; }
    else if (/(phone|mobile)/i.test(fname)) { enhanced.type = "string"; enhanced.pattern = "^\\+?[1-9]\\d{1,14}$"; }
    else if (/(age|count|quantity|amount|price|total|id)/i.test(fname)) enhanced.type = "number";
    else if (/(is_|has_|enabled|active|verified)/i.test(fname)) enhanced.type = "boolean";
    else if (/(date|time|at)$/i.test(fname)) { enhanced.type = "string"; enhanced.format = "date-time"; }
    else if (/(url|link|href)/i.test(fname)) { enhanced.type = "string"; enhanced.format = "uri"; }

    // Required detection from validation code
    if (new RegExp(`${fname}.*required|required.*${fname}|check.*${fname}|validate.*${fname}`, "i").test(handlerCode)) {
      enhanced.required = true;
    }

    // Min/max from validation
    const minM = handlerCode.match(new RegExp(`${fname}.*min(?:Length)?\\s*[:(]\\s*(\\d+)`, "i"));
    if (minM) enhanced.minLength = parseInt(minM[1]);
    const maxM = handlerCode.match(new RegExp(`${fname}.*max(?:Length)?\\s*[:(]\\s*(\\d+)`, "i"));
    if (maxM) enhanced.maxLength = parseInt(maxM[1]);

    return enhanced;
  });
}


/* ─── Smart path param helper (no hardcoded "123") ─────────── */
function _smartParam(paramName) {
  const n = (paramName || '').toLowerCase().replace(/[{}_\-]/g, '');
  if (n === 'id' || n.endsWith('id') || n === 'uuid') return '550e8400-e29b-41d4-a716-446655440000';
  if (n.includes('slug')) return 'my-resource-slug';
  if (n.includes('username') || n === 'user') return 'johndoe';
  if (n.includes('email')) return 'user@example.com';
  if (n.includes('token')) return 'abc123token';
  if (n.includes('version') || n === 'v') return 'v1';
  if (n.includes('type')) return 'standard';
  if (n.includes('status')) return 'active';
  if (n.includes('name')) return 'example-name';
  if (n.includes('page') || n.includes('num')) return '1';
  if (n.includes('limit') || n.includes('size')) return '20';
  return paramName + '-example';
}
function fillParams(routePath) {
  if (!routePath) return '/';
  return routePath
    .replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, function(_, n) { return _smartParam(n); })
    .replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, function(_, n) { return _smartParam(n); });
}

/* ══════════════════════════════════════════════════════════════════
   9. CODE EXAMPLES
══════════════════════════════════════════════════════════════════ */

function generatePythonExample(api, baseUrl) {
  const method = (api.method || "GET").upper || api.method;
  const url = (baseUrl || "http://localhost:4000") + (api.path || "/").replace(/:(\w+)/g, "{$1}");
  const hasBody = ["POST","PUT","PATCH"].includes(api.method) && api.request && api.request.body && api.request.body.length;
  const bodyObj = hasBody ? nestBody(api.request.body) : null;

  let code = `import requests\n\n`;
  code += `BASE_URL = "${baseUrl || "http://localhost:4000"}"\n`;
  if (api.auth) code += `TOKEN = "your_token_here"\n`;
  code += `\n`;

  code += `headers = {\n    "Content-Type": "application/json"`;
  if (api.auth) code += `,\n    "Authorization": f"Bearer {TOKEN}"`;
  code += `\n}\n\n`;

  if (bodyObj && ["POST","PUT","PATCH"].includes(api.method)) {
    code += `payload = ${JSON.stringify(bodyObj, null, 4).replace(/^/gm, "")}\n\n`;
  }

  const pathExample = fillParams(api.path);
  code += `response = requests.${method.toLowerCase()}(\n    f"{BASE_URL}${pathExample}"`;
  code += `,\n    headers=headers`;
  if (bodyObj && ["POST","PUT","PATCH"].includes(api.method)) code += `,\n    json=payload`;
  if (api.request && api.request.queryParams && api.request.queryParams.length) {
    const qp = {};
    api.request.queryParams.forEach(p => { qp[p.name] = p.example || p.default || "value"; });
    code += `,\n    params=${JSON.stringify(qp)}`;
  }
  code += `\n)\n\n`;
  code += `if response.status_code == 200:\n    data = response.json()\n    print(data)\nelse:\n    print(f"Error {response.status_code}:", response.text)`;
  return code;
}

function generateJsExample(api, baseUrl) {
  const url = (baseUrl || "http://localhost:4000") + fillParams(api.path);
  const hasBody = ["POST","PUT","PATCH"].includes(api.method) && api.request && api.request.body && api.request.body.length;
  const bodyObj = hasBody ? nestBody(api.request.body) : null;

  let code = `const BASE_URL = "${baseUrl || "http://localhost:4000"}";\n`;
  if (api.auth) code += `const TOKEN = "your_token_here";\n`;
  code += `\nasync function call() {\n`;
  code += `  const response = await fetch(\`\${BASE_URL}${fillParams(api.path)}\`, {\n`;
  code += `    method: "${api.method}",\n`;
  code += `    headers: {\n      "Content-Type": "application/json"`;
  if (api.auth) code += `,\n      "Authorization": \`Bearer \${TOKEN}\``;
  code += `\n    }`;
  if (bodyObj && ["POST","PUT","PATCH"].includes(api.method)) {
    code += `,\n    body: JSON.stringify(${JSON.stringify(bodyObj, null, 4).replace(/^/gm,"    ")})`;
  }
  code += `\n  });\n\n`;
  code += `  const data = await response.json();\n`;
  code += `  if (!response.ok) throw new Error(data.error?.message || "Request failed");\n`;
  code += `  return data;\n}\n\ncall().then(console.log).catch(console.error);`;
  return code;
}

function nestBody(fields) {
  if (!Array.isArray(fields) || !fields.length) return null;
  const out = {};
  fields.forEach(f => {
    if (!f || !f.name) return;
    const parts = f.name.split(".");
    let cur = out;
    while (parts.length > 1) { const p = parts.shift(); cur[p] = cur[p] || {}; cur = cur[p]; }
    const t = f.type || "string";
    cur[parts[0]] = f.example !== undefined ? f.example : (t==="number"||t==="integer" ? 0 : t==="boolean" ? false : "string");
  });
  return Object.keys(out).length ? out : null;
}

/* ══════════════════════════════════════════════════════════════════
   6b. MODEL RELATIONSHIPS
══════════════════════════════════════════════════════════════════ */

function extractRelationships(code, modelName) {
  const rels = [];
  // Mongoose/Sequelize has_many
  const hmRx = /hasMany\s*\(\s*(?:require\(["'][^"']+["']\)|(\w+))/g;
  let m;
  while ((m = hmRx.exec(code)) !== null) {
    if (m[1]) rels.push({ type: "has_many", model: m[1] });
  }
  // belongsTo
  const btRx = /belongsTo\s*\(\s*(?:require\(["'][^"']+["']\)|(\w+))/g;
  while ((m = btRx.exec(code)) !== null) {
    if (m[1]) rels.push({ type: "belongs_to", model: m[1] });
  }
  // TypeORM / Prisma
  const torRx = /\@(OneToMany|ManyToOne|OneToOne|ManyToMany)\s*\([^)]*\)\s+\w+\s*:\s*(\w+)/g;
  while ((m = torRx.exec(code)) !== null) {
    rels.push({ type: m[1].toLowerCase().replace("tomanY","to_many"), model: m[2] });
  }
  return rels;
}

/* ══════════════════════════════════════════════════════════════════
   7b. HATEOAS LINK DETECTION
══════════════════════════════════════════════════════════════════ */

function detectHateoasLinks(handlerCode, api) {
  const links = {};
  if (!handlerCode) return links;

  // Detect explicit _links or links in response
  if (/_links|hateoas|self.*url|\.href/i.test(handlerCode)) {
    const base = (api && api.path ? api.path.replace(/:(\w+)/g, "${id}") : "");
    links.self   = `{baseUrl}${base}`;
    links.collection = `{baseUrl}${(api && api.path ? api.path.replace(/\/:[^/]+$/, "") : "")}`;
  }
  // Payment / invoice patterns
  if (/payment|pay_/i.test(handlerCode)) links.payment = "{baseUrl}/payments/{payment_id}";
  if (/invoice|bill/i.test(handlerCode))  links.invoice = "{baseUrl}/invoices/{id}";

  return Object.keys(links).length ? links : null;
}

/* ══════════════════════════════════════════════════════════════════
   8b. PER-ENDPOINT META FLAGS
══════════════════════════════════════════════════════════════════ */

function extractEndpointMeta(handlerCode, route) {
  const meta = {
    deprecated:     false,
    deprecatedMsg:  null,
    beta:           false,
    internal:       false,
    versionAdded:   null,
    lastModified:   null,
    operationId:    null
  };

  if (!handlerCode) return meta;

  if (/@deprecated|deprecated\s*[:=]\s*true/i.test(handlerCode)) {
    meta.deprecated = true;
    const altM = handlerCode.match(/@deprecated\s+Use\s+([^\n]+)/i);
    if (altM) meta.deprecatedMsg = `Use ${altM[1].trim()} instead`;
  }
  if (/@beta|beta\s*[:=]\s*true/i.test(handlerCode)) meta.beta = true;
  if (/@internal|internal\s*[:=]\s*true/i.test(handlerCode)) meta.internal = true;

  const verM = handlerCode.match(/@since\s+v?(\d+\.\d+\.\d+)/i) ||
               handlerCode.match(/version(?:Added)?\s*[:=]\s*["']?v?(\d+\.\d+\.\d+)/i);
  if (verM) meta.versionAdded = verM[1];

  return meta;
}

/* ══════════════════════════════════════════════════════════════════
   9b. PATH PARAM DEEP ANALYSIS
══════════════════════════════════════════════════════════════════ */

function enhancePathParams(params, handlerCode) {
  return params.map(p => {
    const enhanced = { ...p };
    const fname = p.name || "";

    // UUID detection
    if (/(id|uuid|guid)/i.test(fname) || /uuid|[0-9a-f]{8}-[0-9a-f]{4}/i.test(handlerCode)) {
      enhanced.format   = "uuid";
      enhanced.pattern  = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
      enhanced.example  = "123e4567-e89b-12d3-a456-426614174000";
      enhanced.minLength = 36;
      enhanced.maxLength = 36;
      enhanced.validationError = `${fname} must be a valid UUID`;
    } else if (/slug/i.test(fname)) {
      enhanced.format  = "slug";
      enhanced.pattern = "^[a-z0-9-]+$";
      enhanced.example = "my-resource-name";
      enhanced.validationError = `${fname} must be a valid slug`;
    } else if (/phone/i.test(fname)) {
      enhanced.format   = "phone";
      enhanced.pattern  = "^\\+?[1-9]\\d{1,14}$";
      enhanced.example  = "+14155552671";
      enhanced.validationError = `${fname} must be a valid E.164 phone number`;
    }

    return enhanced;
  });
}

/* ══════════════════════════════════════════════════════════════════
   10. RICH CODE EXAMPLES WITH RETRY LOGIC
══════════════════════════════════════════════════════════════════ */

function generateRichPythonExample(api, baseUrl) {
  const base = baseUrl || "http://localhost:4000";
  const method = (api.method || "GET").toLowerCase();
  const path = fillParams(api.path);
  const bodyObj = (api.request && has(api.request.body)) ? nestBodySimple(api.request.body) : null;
  const hasBody = bodyObj && ["post","put","patch"].includes(method);
  const hasAuth = !!api.auth;

  let code = `import requests\nimport uuid\nimport time\n\nAPI_BASE = "${base}"\n`;
  if (hasAuth) code += `TOKEN = "your_token_here"\n`;
  code += `\nheaders = {\n    "Content-Type": "application/json",\n    "X-Request-ID": str(uuid.uuid4())`;
  if (hasAuth) code += `,\n    "Authorization": f"Bearer {TOKEN}"`;
  code += `\n}\n`;
  if (hasBody) code += `\npayload = ${JSON.stringify(bodyObj, null, 4)}\n`;

  code += `\ndef call_api(retries=3):\n    for attempt in range(retries):\n        try:\n`;
  code += `            response = requests.${method}(\n                f"{API_BASE}${path}",\n                headers=headers`;
  if (hasBody) code += `,\n                json=payload`;
  if (api.request && api.request.queryParams && api.request.queryParams.length) {
    const qp = {};
    api.request.queryParams.forEach(p => { qp[p.name] = p.example || p.default || "value"; });
    code += `,\n                params=${JSON.stringify(qp)}`;
  }
  code += `\n            )\n\n`;
  code += `            if response.status_code in [200, 201]:\n                return response.json()\n`;
  code += `            elif response.status_code == 404:\n                print("Resource not found")\n                return None\n`;
  code += `            elif response.status_code == 429:\n                retry_after = int(response.headers.get("Retry-After", 5))\n                print(f"Rate limited. Waiting {retry_after}s...")\n                time.sleep(retry_after)\n                continue\n`;
  code += `            else:\n                response.raise_for_status()\n`;
  code += `        except requests.exceptions.RequestException as e:\n            print(f"Attempt {attempt + 1} failed: {e}")\n            if attempt == retries - 1:\n                raise\n            time.sleep(2 ** attempt)  # Exponential backoff\n\nresult = call_api()\nprint(result)`;
  return code;
}

function generateRichJsExample(api, baseUrl) {
  const base = baseUrl || "http://localhost:4000";
  const method = (api.method || "GET").toUpperCase();
  const path = fillParams(api.path);
  const bodyObj = (api.request && has(api.request.body)) ? nestBodySimple(api.request.body) : null;
  const hasBody = bodyObj && ["POST","PUT","PATCH"].includes(method);
  const hasAuth = !!api.auth;

  let code = `const API_BASE = "${base}";\n`;
  if (hasAuth) code += `const TOKEN = "your_token_here";\n`;
  code += `\nconst headers = {\n  "Content-Type": "application/json",\n  "X-Request-ID": crypto.randomUUID(),\n  "X-Idempotency-Key": crypto.randomUUID()`;
  if (hasAuth) code += `,\n  "Authorization": \`Bearer \${TOKEN}\``;
  code += `\n};\n\nasync function callApiWithRetry(retries = 3) {\n  for (let i = 0; i < retries; i++) {\n    try {\n`;
  code += `      const response = await fetch(\`\${API_BASE}${path}\`, {\n        method: "${method}",\n        headers`;
  if (hasBody) code += `,\n        body: JSON.stringify(${JSON.stringify(bodyObj, null, 8).replace(/^/gm,"        ")})`;
  code += `\n      });\n\n      const data = await response.json();\n\n`;
  code += `      if (response.ok) return data;\n      if (response.status === 404) return null;\n`;
  code += `      if (response.status === 429) {\n        const retryAfter = response.headers.get("Retry-After") || 5;\n        await new Promise(r => setTimeout(r, retryAfter * 1000));\n        continue;\n      }\n`;
  code += `      throw new Error(data.error?.message || \`HTTP \${response.status}\`);\n`;
  code += `    } catch (err) {\n      if (i === retries - 1) throw err;\n      await new Promise(r => setTimeout(r, Math.pow(2, i) * 1000));\n    }\n  }\n}\n\ncallApiWithRetry().then(console.log).catch(console.error);`;
  return code;
}

function has(v) { return Array.isArray(v) ? v.length > 0 : (v && typeof v === "object" && Object.keys(v).length > 0); }

function nestBodySimple(fields) {
  if (!Array.isArray(fields) || !fields.length) return null;
  const out = {};
  fields.forEach(f => {
    if (!f || !f.name) return;
    const parts = f.name.split(".");
    let cur = out;
    while (parts.length > 1) { const p = parts.shift(); cur[p] = cur[p] || {}; cur = cur[p]; }
    const t = f.type || "string";
    cur[parts[0]] = f.example !== undefined ? f.example : (t === "number" || t === "integer" ? 0 : t === "boolean" ? false : t);
  });
  return Object.keys(out).length ? out : null;
}



/* ══════════════════════════════════════════════════════════════════
   CORS EXTRACTION
══════════════════════════════════════════════════════════════════ */

function extractCorsInfo(allCode, rootDir) {
  const cors = { detected: false };

  if (!/cors/i.test(allCode)) return cors;

  cors.detected = true;

  // Origins
  const originsM = allCode.match(/origin\s*[=:]\s*(?:\[([^\]]+)\]|['"]([^'"]+)['"])/i);
  if (originsM) {
    const raw = originsM[1] || originsM[2] || "";
    if (raw === "*") {
      cors.allowedOrigins = ["*"];
    } else {
      cors.allowedOrigins = raw.replace(/['"\s]/g, "").split(",").filter(Boolean);
    }
  } else if (/cors\s*\(\s*\)/i.test(allCode)) {
    cors.allowedOrigins = ["*"];
  }

  // Methods
  const methodsM = allCode.match(/methods\s*[=:]\s*['"]([^'"]+)['"]/i);
  if (methodsM) cors.allowedMethods = methodsM[1].split(/[,\s]+/).filter(Boolean);
  else cors.allowedMethods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

  // Headers
  const headersM = allCode.match(/(?:allowedHeaders|allowed_headers)\s*[=:]\s*['"]([^'"]+)['"]/i);
  if (headersM) cors.allowedHeaders = headersM[1].split(/[,\s]+/).filter(Boolean);

  // Credentials
  cors.allowCredentials = /credentials\s*[=:]\s*true/i.test(allCode);

  // Max age
  const maxAgeM = allCode.match(/maxAge\s*[=:]\s*(\d+)/i);
  if (maxAgeM) cors.maxAge = parseInt(maxAgeM[1]);

  return cors;
}

/* ══════════════════════════════════════════════════════════════════
   TESTING FLOW GENERATION
══════════════════════════════════════════════════════════════════ */

function generateTestingFlow(apis, auth) {
  const flow = [];
  let step = 1;

  // Normalize route to handle both OpenAPI spec routes (ep.pathParams) and
  // code-analyzed routes (ep.request.pathParams)
  function getPathParams(ep) {
    if (!ep) return [];
    // OpenAPI spec routes store params directly
    if (Array.isArray(ep.pathParams)) return ep.pathParams;
    // Code-analyzed routes store params in ep.request
    if (ep.request && Array.isArray(ep.request.pathParams)) return ep.request.pathParams;
    return [];
  }

  // Helper: get a clean resource name from a route (singular, title-case)
  function resourceName(ep) {
    if (!ep) return "Resource";
    // Use group if it doesn't look like a path param
    const g = ep.group || "";
    if (g && !/^\{/.test(g)) {
      // Convert CamelCase: "BlogPost" → "Blog Post"
      const words = g.replace(/([a-z])([A-Z])/g, "$1 $2");
      // Singularize last word
      const parts = words.split(" ");
      const last = parts[parts.length-1];
      parts[parts.length-1] = last.endsWith("s") && !last.endsWith("ss") ? last.slice(0,-1) : last;
      return parts.join(" ");
    }
    // Fall back to path segments
    const SKIP = new Set(["api","v1","v2","v3","rest","graphql"]);
    const pathParts = (ep.path || "").split("/").filter(p => p && !p.startsWith("{") && !SKIP.has(p.toLowerCase()));
    const seg = pathParts[0] || "resource";
    const singular = seg.endsWith("s") && !seg.endsWith("ss") ? seg.slice(0,-1) : seg;
    return singular.charAt(0).toUpperCase() + singular.slice(1).replace(/-/g," ");
  }

  // Step 1: Register if endpoint exists
  const registerEp = apis.find(a => /register|signup|sign[-_]?up/i.test(a.path) && a.method === "POST");
  if (registerEp) {
    flow.push({
      step: step++,
      action: "Register a new user",
      method: registerEp.method,
      path: registerEp.path,
      description: "Create your test account first",
      sampleBody: extractSampleBody(registerEp),
      note: "Save the returned user ID"
    });
  }

  // Step 2: Login
  const loginEp = apis.find(a => /login|signin|token|auth/i.test(a.path) && a.method === "POST");
  if (loginEp && auth && auth.methods && auth.methods.length) {
    flow.push({
      step: step++,
      action: "Authenticate",
      method: loginEp.method,
      path: loginEp.path,
      description: "Obtain your access token",
      sampleBody: auth.methods[0] && auth.methods[0].loginExample ? auth.methods[0].loginExample : { email: "user@example.com", password: "password123" },
      note: "Copy the token from the response — you'll need it for all authenticated requests"
    });
  } else if (auth && auth.methods && auth.methods.length) {
    flow.push({
      step: step++,
      action: "Authenticate",
      method: "POST",
      path: auth.methods[0].howToObtain || "/auth/login",
      description: "Obtain your access token",
      sampleBody: auth.methods[0].loginExample || { email: "user@example.com", password: "password123" },
      note: "Set Authorization: Bearer <token> header for subsequent requests"
    });
  }

  // Step 3: Fetch resources (list)
  const listEps = apis.filter(a => a.method === "GET" && !(getPathParams(a).length));
  listEps.slice(0, 2).forEach(ep => {
    const rName = resourceName(ep);
    // Use group as plural (already correct), or add 's' to singular
    const rPlural = ep.group && !/^\{/.test(ep.group) ? ep.group : (rName + "s");
    flow.push({
      step: step++,
      action: `List ${rPlural}`,
      method: ep.method,
      path: ep.path,
      description: `Retrieve existing ${rPlural.toLowerCase()}`,
      note: auth ? "Include Authorization header" : undefined
    });
  });

  // Step 4: Create resource (skip auth/user management paths)
  const createEps = apis.filter(a => {
    if (a.method !== "POST") return false;
    const p = a.path || "";
    // Skip login, register, auth, token, bare user endpoints
    if (/login|register|auth|token|sign.?in|sign.?up/i.test(p)) return false;
    // Skip pure user creation endpoint (/users, /api/users) - that's registration
    if (/^\/?(api\/)?(v\d+\/)?(users?)\/?$/i.test(p)) return false;
    return true;
  });
  createEps.slice(0, 1).forEach(ep => {
    const rName = resourceName(ep);
    flow.push({
      step: step++,
      action: `Create ${rName}`,
      method: ep.method,
      path: ep.path,
      description: `Create a new ${rName.toLowerCase()} to test with`,
      sampleBody: extractSampleBody(ep),
      note: "Save the returned ID for the next steps"
    });
  });

  // Step 5: Fetch single
  const getOneEps = apis.filter(a => a.method === "GET" && getPathParams(a).length > 0);
  getOneEps.slice(0, 1).forEach(ep => {
    const rName = resourceName(ep);
    flow.push({
      step: step++,
      action: `Get ${rName} by ID`,
      method: ep.method,
      path: ep.path,
      description: `Retrieve the ${rName} you just created`,
      note: "Use the ID from the create response"
    });
  });

  // Step 6: Update
  const updateEps = apis.filter(a => (a.method === "PUT" || a.method === "PATCH") && getPathParams(a).length > 0);
  updateEps.slice(0, 1).forEach(ep => {
    const rName = resourceName(ep);
    flow.push({
      step: step++,
      action: `Update ${rName}`,
      method: ep.method,
      path: ep.path,
      description: `Modify the ${rName}`,
      note: "Only changed fields are required for PATCH"
    });
  });

  // Step 7: Delete
  const deleteEps = apis.filter(a => a.method === "DELETE" && getPathParams(a).length > 0);
  deleteEps.slice(0, 1).forEach(ep => {
    const rName = resourceName(ep);
    flow.push({
      step: step++,
      action: `Delete ${rName}`,
      method: ep.method,
      path: ep.path,
      description: `Clean up the test ${rName}`,
      note: "Expect 204 No Content on success"
    });
  });

  return flow;
}

function extractSampleBody(api) {
  if (!api || !api.request || !api.request.body || !api.request.body.length) return null;
  const out = {};
  api.request.body.slice(0, 6).forEach(f => {
    if (!f || !f.name) return;
    const parts = f.name.split(".");
    let cur = out;
    while (parts.length > 1) { const p = parts.shift(); cur[p] = cur[p] || {}; cur = cur[p]; }
    const t = f.type || "string";
    cur[parts[0]] = f.example !== undefined ? f.example :
      (t === "integer" || t === "number") ? 1 :
      t === "boolean" ? true :
      t === "array" ? [] : "string";
  });
  return Object.keys(out).length ? out : null;
}

/* ══════════════════════════════════════════════════════════════════
   DUPLICATE ENDPOINT FILTERING
══════════════════════════════════════════════════════════════════ */

function deduplicateApis(apis) {
  const seen = new Set();
  const result = [];
  for (const api of apis) {
    // Normalize path: remove trailing slash, lowercase
    const normalizedPath = (api.path || "").replace(/\/$/, "").toLowerCase();
    const key = `${(api.method || "GET").toUpperCase()}:${normalizedPath}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(api);
    }
  }
  return result;
}

/* ══════════════════════════════════════════════════════════════════
   CONDITIONAL FIELDS DETECTION
══════════════════════════════════════════════════════════════════ */

function detectConditionalFields(apis) {
  apis.forEach(api => {
    const handler = api._handlerCode || "";
    if (!handler) return;

    const conditionals = [];
    // if (type === 'card') { require cardNumber }  pattern
    const condRx = /if\s*\(.*?type.*?===.*?['"]([\w-]+)['"]\s*\)[^{]*\{[^}]*(?:req\.body\.|body\.)([\w]+)/gi;
    let m;
    while ((m = condRx.exec(handler)) !== null) {
      conditionals.push({
        condition: `type === "${m[1]}"`,
        requiredField: m[2],
        description: `${m[2]} is required when type is "${m[1]}"`
      });
    }

    // Mark body fields with conditional requirement
    if (conditionals.length && api.request && api.request.body) {
      conditionals.forEach(cond => {
        const field = api.request.body.find(f => f.name === cond.requiredField || f.name.endsWith("." + cond.requiredField));
        if (field) {
          field.conditionallyRequired = cond.description;
          field.required = false;
        }
      });
      api._conditionalFields = conditionals;
    }
  });
}

/* ══════════════════════════════════════════════════════════════════
   ENVIRONMENT DETECTION (ENHANCED)
══════════════════════════════════════════════════════════════════ */

function extractEnvironments(rootDir) {
  const fs = require("fs");
  const path = require("path");
  const envs = {};

  // Read .env.example or .env for variable names
  const envFiles = [
    { file: ".env", name: "development" },
    { file: ".env.development", name: "development" },
    { file: ".env.staging", name: "staging" },
    { file: ".env.production", name: "production" },
    { file: ".env.example", name: "example" },
  ];

  envFiles.forEach(({ file, name }) => {
    const fp = path.join(rootDir, file);
    if (!fs.existsSync(fp)) return;
    const content = fs.readFileSync(fp, "utf8");
    const urlM = content.match(/(?:BASE_URL|API_URL|SERVER_URL|APP_URL)\s*=\s*(.+)/i);
    if (urlM) {
      const url = urlM[1].trim().replace(/["'#].*$/, "").trim();
      if (url && !url.includes("://") === false) envs[name] = url;
    }
  });

  // Detect from Dockerfile / docker-compose
  const dockerFiles = ["docker-compose.yml", "docker-compose.yaml", "Dockerfile"];
  dockerFiles.forEach(f => {
    const fp = path.join(rootDir, f);
    if (!fs.existsSync(fp)) return;
    const content = fs.readFileSync(fp, "utf8");
    const portM = content.match(/(?:EXPOSE|ports.*?)[:\s]+(\d{4,5})/);
    if (portM && !envs.docker) envs.docker = `http://localhost:${portM[1]}`;
  });

  return envs;
}

/**
 * Run all deep extraction on a project directory.
 * Returns a comprehensive info object to be merged into apiInfo.
 */
function deepExtract(rootDir, apis, allFileContents) {
  const allCode = allFileContents || "";

  const overview      = extractApiOverview(rootDir);
  const auth          = extractAuth(rootDir, allCode);
  const globalHeaders = extractGlobalHeaders(allCode, auth);
  const pagination    = detectPagination(allCode);
  const rateLimiting  = detectRateLimiting(allCode, rootDir);
  const webhooks      = detectWebhooks(allCode, apis);

  // Extract data models WITH relationships
  const dataModels = extractDataModels(rootDir);
  const jsModelFiles = findFiles(rootDir, /\.(js|ts|mjs)$/);
  dataModels.forEach(model => {
    const relCode = jsModelFiles.map(f => readFile(f)).join("\n");
    model.relationships = extractRelationships(relCode, model.name);
  });

  // Enhance per-endpoint params + add meta flags + rich examples
  apis.forEach(api => {
    const handler = api._handlerCode || "";

    if (api.request) {
      if (api.request.pathParams && api.request.pathParams.length) {
        api.request.pathParams = enhancePathParams(api.request.pathParams, handler);
      }
      if (api.request.queryParams && api.request.queryParams.length) {
        api.request.queryParams = enhanceQueryParams(api.request.queryParams, handler);
      }
      if (api.request.body && api.request.body.length) {
        api.request.body = enhanceBodyFields(api.request.body, handler);
      }
    }

    // Endpoint meta flags (deprecated, beta, internal, versionAdded)
    const meta = extractEndpointMeta(handler, api);
    Object.assign(api, meta);

    // HATEOAS links
    const hateoasLinks = detectHateoasLinks(handler, api);
    if (hateoasLinks) api._hateoasLinks = hateoasLinks;

    // Rich code examples with retry logic
    api.codeExamples = {
      python:     generateRichPythonExample(api, overview.baseUrl),
      javascript: generateRichJsExample(api, overview.baseUrl)
    };
  });

  // Detect conditional fields across all endpoints
  detectConditionalFields(apis);

  // Generate testing flow
  const testingFlow = generateTestingFlow(apis, auth);

  // Extract CORS info
  const corsInfo = extractCorsInfo(allCode, rootDir);

  // Enhanced environments
  const detectedEnvs = extractEnvironments(rootDir);
  const mergedEnvs = Object.assign({}, overview.environments || {}, detectedEnvs);

  return {
    ...overview,
    environments: mergedEnvs,
    auth,
    globalHeaders,
    pagination,
    rateLimiting,
    webhooks,
    dataModels,
    testingFlow,
    corsInfo,
  };
}

module.exports = {
  deepExtract,
  extractApiOverview,
  extractAuth,
  extractGlobalHeaders,
  detectPagination,
  detectRateLimiting,
  detectWebhooks,
  extractDataModels,
  extractRelationships,
  detectHateoasLinks,
  extractEndpointMeta,
  enhancePathParams,
  generateRichPythonExample,
  generateRichJsExample,
  extractCorsInfo,
  generateTestingFlow,
  deduplicateApis,
  detectConditionalFields,
  extractEnvironments,
};
