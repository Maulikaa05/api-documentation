"use strict";
const fs   = require("fs");
const path = require("path");

/* ─── helpers ─────────────────────────────────────────────────── */
function esc(s) { return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function jBlock(obj) { if (!obj || (typeof obj==="object" && !Object.keys(obj).length)) return ""; return `<pre class="json">${esc(JSON.stringify(obj,null,2))}</pre>`; }
function has(v) { return Array.isArray(v) ? v.length>0 : (v && typeof v==="object" && Object.keys(v).length>0); }
function methodClass(m) { return {GET:"badge-get",POST:"badge-post",PUT:"badge-put",DELETE:"badge-delete",PATCH:"badge-patch"}[(m||"GET").toUpperCase()]||"badge-get"; }
function responseDesc(c) { return {200:"OK",201:"Created",202:"Accepted",204:"No Content",304:"Not Modified",400:"Bad Request",401:"Unauthorized",403:"Forbidden",404:"Not Found",409:"Conflict",422:"Unprocessable Entity",429:"Too Many Requests",500:"Internal Server Error",503:"Service Unavailable"}[String(c)]||"Response"; }

function nestBody(fields) {
  if (!Array.isArray(fields)||!fields.length) return null;
  const out={};
  fields.forEach(f=>{
    if(!f||!f.name) return;
    const parts=f.name.split(".");
    let cur=out;
    while(parts.length>1){const p=parts.shift();cur[p]=cur[p]||{};cur=cur[p];}
    const t=f.type||"string";
    let val;
    if (f.example !== undefined) val = f.example;
    else if (t==="number"||t==="integer") val = f.minimum !== undefined ? f.minimum : 0;
    else if (t==="boolean") val = false;
    else if (t==="array") val = f.items ? [typeof f.items==="object" ? (f.items.example || f.items.type || "string") : f.items] : [];
    else if (f.enum && f.enum.length) val = f.enum[0];
    else val = t;
    cur[parts[0]]=val;
  });
  return Object.keys(out).length?out:null;
}

function autoSummary(api) {
  if (api.summary) return api.summary;
  const rawPath = (api.path || "/");
  const m = (api.method || "GET").toUpperCase();
  const hasPathParam = /\{[^}]+\}/.test(rawPath) || (api.request && api.request.pathParams && api.request.pathParams.length > 0);

  const SKIP = new Set(["api", "v1", "v2", "v3", "v4", "rest", "graphql"]);
  const parts = rawPath.split("/").filter(p => p);
  const nonParamParts = parts.filter(p => !p.startsWith("{") && !p.startsWith(":"));
  const meaningfulParts = nonParamParts.filter(p => !SKIP.has(p.toLowerCase()) && !/^v\d+$/.test(p));

  // Extract primary resource and optional sub-resource
  const primaryResource = meaningfulParts[0] || "";
  const subResource = meaningfulParts[1] || ""; // e.g. "favorite", "comments", "follow"

  const primary = primaryResource ? primaryResource.charAt(0).toUpperCase() + primaryResource.slice(1).replace(/-/g," ") : "";
  const primarySingular = primary.endsWith("s") ? primary.slice(0,-1) : primary;
  const sub = subResource ? subResource.replace(/-/g," ") : "";
  const subSingular = sub.endsWith("s") ? sub.slice(0,-1) : sub;

  // Sub-resource action paths: /articles/{slug}/favorite, /profiles/{username}/follow
  if (sub && hasPathParam) {
    if (m === "POST")   return `${primarySingular}: add ${subSingular}` || `Add ${sub} to ${primarySingular}`;
    if (m === "DELETE") return `${primarySingular}: remove ${subSingular}` || `Remove ${sub} from ${primarySingular}`;
    if (m === "GET")    return `Get ${primarySingular} ${sub}`;
  }
  // Sub-resource list: /articles/{slug}/comments
  if (sub && !hasPathParam) {
    if (m === "GET")  return `List ${primary} ${sub}`;
    if (m === "POST") return `Create ${primarySingular} ${subSingular}`;
  }

  if (!primary) {
    if (m === "GET" && !hasPathParam) return "List resources";
    if (m === "GET")    return "Get resource";
    if (m === "POST")   return "Create resource";
    if (m === "PUT")    return "Update resource";
    if (m === "PATCH")  return "Partially update resource";
    if (m === "DELETE") return "Delete resource";
    return `${m} ${rawPath}`;
  }

  if (m === "GET" && !hasPathParam) return `List ${primary}`;
  if (m === "GET" && hasPathParam)  return `Get ${primarySingular}`;
  if (m === "POST")   return `Create ${primarySingular}`;
  if (m === "PUT")    return `Update ${primarySingular}`;
  if (m === "PATCH")  return `Partially update ${primarySingular}`;
  if (m === "DELETE") return `Delete ${primarySingular}`;
  return `${m} ${rawPath}`;
}
function autoDesc(api) {
  if (api.description) return api.description;
  const rawPath = (api.path || "/");
  const m = (api.method || "GET").toUpperCase();
  const hasPathParam = /\{[^}]+\}/.test(rawPath) || (api.request && api.request.pathParams && api.request.pathParams.length > 0);

  const SKIP = new Set(["api", "v1", "v2", "v3", "v4", "rest", "graphql"]);
  const parts = rawPath.split("/").filter(p => p);
  const nonParamParts = parts.filter(p => !p.startsWith("{") && !p.startsWith(":"));
  const meaningfulParts = nonParamParts.filter(p => !SKIP.has(p.toLowerCase()) && !/^v\d+$/.test(p));

  const primaryResource = meaningfulParts[0] || "resource";
  const subResource = meaningfulParts[1] || "";

  const primary = primaryResource.charAt(0).toUpperCase() + primaryResource.slice(1).replace(/-/g," ");
  const primarySingular = primary.endsWith("s") ? primary.slice(0,-1) : primary;
  const pLow = primarySingular.toLowerCase();
  const sub = subResource ? subResource.replace(/-/g," ") : "";
  const subSingular = sub.endsWith("s") ? sub.slice(0,-1) : sub;

  // Sub-resource descriptions
  if (sub && hasPathParam) {
    if (m === "POST")   return `Adds a ${subSingular} to the specified ${pLow}. Returns the updated resource.`;
    if (m === "DELETE") return `Removes a ${subSingular} from the specified ${pLow}.`;
    if (m === "GET")    return `Retrieves the ${sub} associated with the specified ${pLow}.`;
  }
  if (sub && !hasPathParam) {
    if (m === "GET")  return `Returns a list of ${sub} for the specified ${pLow}.`;
    if (m === "POST") return `Creates a new ${subSingular} for the specified ${pLow}.`;
  }

  if (m === "GET" && !hasPathParam) return `Returns a paginated list of ${primary.toLowerCase()}. Supports filtering, searching, and sorting.`;
  if (m === "GET" && hasPathParam)  return `Retrieves a single ${pLow} by its unique identifier.`;
  if (m === "POST")   return `Creates a new ${pLow} with the provided data. Returns the created resource.`;
  if (m === "PUT")    return `Replaces an existing ${pLow}. All required fields must be provided.`;
  if (m === "PATCH")  return `Partially updates an existing ${pLow}. Only provide the fields you want to change.`;
  if (m === "DELETE") return `Permanently deletes the specified ${pLow}. This action cannot be undone.`;
  return `${m} operation on ${primary.toLowerCase()}.`;
}

/* ─── smart path param helpers ──────────────────────────────── */
function smartParamExample(paramName) {
  const n = (paramName || '').toLowerCase().replace(/[{}_-]/g, '');
  if (n === 'id' || n.endsWith('id') || n === 'uuid') return '550e8400-e29b-41d4-a716-446655440000';
  if (n.includes('slug')) return 'my-resource-slug';
  if (n.includes('username') || n === 'user') return 'johndoe';
  if (n.includes('email')) return 'user@example.com';
  if (n.includes('token')) return 'abc123token';
  if (n.includes('version') || n === 'v') return 'v1';
  if (n.includes('type')) return 'standard';
  if (n.includes('status')) return 'active';
  if (n.includes('category')) return 'general';
  if (n.includes('tag')) return 'javascript';
  if (n.includes('name')) return 'example-name';
  if (n.includes('page') || n.includes('num')) return '1';
  if (n.includes('limit') || n.includes('size')) return '20';
  return paramName + '-example';
}

function fillPathParams(routePath) {
  if (!routePath) return '/';
  // Replace both Express :param and FastAPI {param} styles
  return routePath
    .replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_, name) => smartParamExample(name))
    .replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, name) => smartParamExample(name));
}

/* ─── code examples ─────────────────────────────────────────── */
function makeCurl(api, baseUrl) {
  const method = (api.method || "GET").toUpperCase();
  let urlPath = (baseUrl || "") + fillPathParams(api.path);

  // Add query params to URL for GET requests
  const qps = api.request && api.request.queryParams && api.request.queryParams.length
    ? api.request.queryParams : [];

  if (qps.length && method === "GET") {
    const qStr = qps.slice(0, 3).map(p => `${p.name}=${p.example !== undefined ? p.example : (p.default || "value")}`).join("&");
    urlPath += `?${qStr}`;
  }

  let cmd = `curl -X ${method} "${urlPath}"`;
  if (api.auth) cmd += ` \\\n  -H "Authorization: Bearer <token>"`;
  const headers = api.request && api.request.headers && typeof api.request.headers === "object" ? api.request.headers : {};
  Object.entries(headers).filter(([k]) => k !== "Authorization").forEach(([k, v]) => { cmd += ` \\\n  -H "${k}: ${v}"`; });
  const body = api.request && has(api.request.body) ? nestBody(api.request.body) : null;
  if (body && ["POST", "PUT", "PATCH"].includes(method)) {
    cmd += ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(body, null, 2)}'`;
  }
  return cmd;
}
function makePython(api, baseUrl) {
  const base=baseUrl||"http://localhost:4000";
  const body=api.request&&has(api.request.body)?nestBody(api.request.body):null;
  const hasBody=body&&["POST","PUT","PATCH"].includes((api.method||"").toUpperCase());
  // Support both Express :param and FastAPI {param} styles
  const pathExample=fillPathParams(api.path);
  let code=`import requests\n\nBASE_URL = "${base}"\n`;
  if(api.auth) code+=`TOKEN = "your_token_here"\n`;
  code+=`\nheaders = {\n    "Content-Type": "application/json"`;
  if(api.auth) code+=`,\n    "Authorization": f"Bearer {TOKEN}"`;
  code+=`\n}\n`;
  if(hasBody) code+=`\npayload = ${JSON.stringify(body,null,4)}\n`;
  code+=`\nresponse = requests.${(api.method||"get").toLowerCase()}(\n    f"{BASE_URL}${pathExample}"`;
  code+=`,\n    headers=headers`;
  if(hasBody) code+=`,\n    json=payload`;
  const qp=api.request&&api.request.queryParams&&api.request.queryParams.length;
  if(qp){const q={};api.request.queryParams.forEach(p=>{q[p.name]=p.example||p.default||"value";});code+=`,\n    params=${JSON.stringify(q)}`;}
  code+=`\n)\n\nif response.status_code in [200, 201]:\n    print(response.json())\nelse:\n    print(f"Error {response.status_code}:", response.text)`;
  return code;
}
function makeFetch(api, baseUrl) {
  // Support both Express :param and FastAPI {param} styles
  const url=(baseUrl||"")+fillPathParams(api.path);
  const body=api.request&&has(api.request.body)?nestBody(api.request.body):null;
  const hasBody=body&&["POST","PUT","PATCH"].includes((api.method||"").toUpperCase());
  let code=`const response = await fetch("${url}", {\n  method: "${api.method||"GET"}",\n  headers: {\n    "Content-Type": "application/json"`;
  if(api.auth) code+=`,\n    "Authorization": \`Bearer \${token}\``;
  code+=`\n  }`;
  if(hasBody) code+=`,\n  body: JSON.stringify(${JSON.stringify(body,null,4).replace(/^/gm,"  ")})`;
  code+=`\n});\nconst data = await response.json();\nif (!response.ok) throw new Error(data.error?.message);\nreturn data;`;
  return code;
}

/* ─── schema table ───────────────────────────────────────────── */
function schemaTable(fields) {
  if(!Array.isArray(fields)||!fields.length) return "";
  const rows=fields.map(f=>{
    const constraints=[
      f.format?`format: ${f.format}`:"",
      f.pattern?`pattern: ${f.pattern}`:"",
      f.enum?`enum: [${f.enum.slice(0,5).join(", ")}${f.enum.length>5?"...":""}]`:"",
      f.minLength!==undefined?`minLength: ${f.minLength}`:"",
      f.maxLength!==undefined?`maxLength: ${f.maxLength}`:"",
      f.minimum!==undefined?`min: ${f.minimum}`:"",
      f.maximum!==undefined?`max: ${f.maximum}`:"",
      f.default!==undefined?`default: ${f.default}`:""
    ].filter(Boolean).join(", ")||"—";
    const typeDisplay = (f.type||"string") + (f.type==="array"&&f.items?`<${typeof f.items==="object"?f.items.type||"any":f.items}>` : "");
    const reqDisplay = f.conditionallyRequired?`<span class="req-cond" title="${esc(f.conditionallyRequired)}">Conditional ⚡</span>`:(f.required!==false?'<span class="req-yes">Required</span>':'<span class="req-no">Optional</span>');
    const desc = f.description||"";
    const exVal = f.example!==undefined ? `<span class="ex-val">e.g. ${esc(String(f.example))}</span>` : "";
    return `<tr><td><code>${esc(f.name)}</code></td><td>${esc(typeDisplay)}</td><td>${reqDisplay}</td><td>${f.nullable?"✓":"—"}</td><td>${esc(constraints)}</td><td>${esc(desc)} ${exVal}</td></tr>`;
  }).join("");
  return `<table class="schema-table"><tr><th>Field</th><th>Type</th><th>Required</th><th>Nullable</th><th>Constraints</th><th>Description / Example</th></tr>${rows}</table>`;
}
function paramTable(params, type) {
  if(!has(params)) return "";
  const rows=params.map(p=>{
    // Clean default value - strip Query(), Path() wrappers and raw code
    let cleanDefault = p.default;
    if (cleanDefault !== undefined && cleanDefault !== null) {
      const ds = String(cleanDefault);
      // Strip internal Python code constructs
      if (/Query\s*\(|Path\s*\(|Field\s*\(/.test(ds)) cleanDefault = undefined;
      else if (/^[A-Z_]{4,}$/.test(ds)) cleanDefault = undefined; // ALL_CAPS constants
      else cleanDefault = ds;
    }

    const cparts=[
      p.format?`format: ${p.format}`:"",
      p.pattern?`pattern: ${p.pattern}`:"",
      p.enum?`enum: [${(Array.isArray(p.enum)?p.enum:[p.enum]).map(e=>esc(String(e))).join(", ")}]`:"",
      p.minLength!==undefined?`min length: ${p.minLength}`:"",
      p.maxLength!==undefined?`max length: ${p.maxLength}`:"",
      p.minimum!==undefined?`minimum: ${p.minimum}`:"",
      p.maximum!==undefined?`maximum: ${p.maximum}`:"",
      cleanDefault!==undefined&&cleanDefault!==null?`default: ${cleanDefault}`:""
    ].filter(Boolean);
    const constraintHtml = cparts.length ? cparts.map(c=>`<span class="c-pill">${c}</span>`).join(" ") : "—";
    const exampleVal = p.example!==undefined ? String(p.example) : (p.description || "");
    const validationHtml = p.validationError ? `<div class="param-validation">⚠ ${esc(p.validationError)}</div>` : "";
    return `<tr>
      <td><code>${esc(p.name)}</code></td>
      <td>${esc(p.type||"string")}</td>
      <td>${p.required!==false?'<span class="req-yes">Required</span>':'<span class="req-no">Optional</span>'}</td>
      <td>${constraintHtml}</td>
      <td>${esc(exampleVal)}${validationHtml}</td>
    </tr>`;
  }).join("");
  return `<table class="schema-table param-table"><tr><th>Name</th><th>Type</th><th>Required</th><th>Constraints</th><th>Description/Example</th></tr>${rows}</table>`;
}

/* ─── ERROR RESPONSE SCHEMAS ─────────────────────────────────── */
const ERROR_SCHEMAS = {
  "400": { error:{ code:"VALIDATION_ERROR", message:"Request validation failed", details:[{field:"string",issue:"required|type|min|max|pattern",message:"Specific error message",constraints:{}}], request_id:"string", timestamp:"ISO 8601" } },
  "401": { error:{ code:"UNAUTHORIZED", message:"Authentication required", details:"Missing or invalid credentials", request_id:"string", timestamp:"ISO 8601" } },
  "403": { error:{ code:"FORBIDDEN", message:"Insufficient permissions", required_scope:"string", current_scopes:["string"], request_id:"string", timestamp:"ISO 8601" } },
  "404": { error:{ code:"RESOURCE_NOT_FOUND", message:"Resource not found", resource_type:"string", resource_id:"string", request_id:"string", timestamp:"ISO 8601" } },
  "409": { error:{ code:"CONFLICT", message:"State conflict", current_status:"string", allowed_statuses:["string"], request_id:"string", timestamp:"ISO 8601" } },
  "422": { error:{ code:"BUSINESS_RULE_VIOLATION", message:"Business rule violation", details:{}, request_id:"string", timestamp:"ISO 8601" } },
  "429": { error:{ code:"RATE_LIMIT_EXCEEDED", message:"Rate limit exceeded", limit:100, remaining:0, reset_at:"ISO 8601", retry_after_seconds:3600, request_id:"string", timestamp:"ISO 8601" } },
  "500": { error:{ code:"INTERNAL_SERVER_ERROR", message:"An unexpected error occurred", incident_id:"string", request_id:"string", timestamp:"ISO 8601" } },
  "503": { error:{ code:"SERVICE_UNAVAILABLE", message:"Service temporarily unavailable", retry_after:"string", request_id:"string", timestamp:"ISO 8601" } }
};

/* ─── SECTION RENDERERS ──────────────────────────────────────── */

function renderOverviewSection(info) {
  const contact = info.contact||{};
  const envs = info.environments||{};
  return `
<div class="doc-section" id="section-overview">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
    API Overview
  </div>
  <div class="overview-grid">
    <div class="ov-card">
      <span class="ov-label">API Name</span>
      <span class="ov-value">${esc(info.title||"API Documentation")}</span>
    </div>
    <div class="ov-card">
      <span class="ov-label">Version</span>
      <span class="ov-value version-badge">v${esc(info.version||"1.0.0")}</span>
    </div>
    <div class="ov-card">
      <span class="ov-label">Status</span>
      <span class="ov-value status-${esc(info.status||"active")}">${esc(info.status||"active")}</span>
    </div>
    <div class="ov-card">
      <span class="ov-label">Last Updated</span>
      <span class="ov-value">${esc(info.lastUpdated||new Date().toISOString().split("T")[0])}</span>
    </div>
    <div class="ov-card full-width">
      <span class="ov-label">Base URL</span>
      <code class="ov-url">${esc(info.baseUrl||"http://localhost:4000")}</code>
    </div>
    ${info.description?`<div class="ov-card full-width"><span class="ov-label">Description</span><span class="ov-value">${esc(Array.isArray(info.description)?info.description.join(" "):info.description)}</span></div>`:""}
    ${Object.keys(envs).length?`<div class="ov-card full-width"><span class="ov-label">Environments</span><div class="env-list">${Object.entries(envs).map(([k,v])=>`<div class="env-item"><span class="env-name">${esc(k)}</span><code class="env-url">${esc(v)}</code></div>`).join("")}</div></div>`:""}
    ${contact.email?`<div class="ov-card"><span class="ov-label">Contact Email</span><a class="ov-link" href="mailto:${esc(contact.email)}">${esc(contact.email)}</a></div>`:""}
    ${contact.website?`<div class="ov-card"><span class="ov-label">Website</span><a class="ov-link" href="${esc(contact.website)}" target="_blank">${esc(contact.website)}</a></div>`:""}
    ${contact.repository?`<div class="ov-card"><span class="ov-label">Repository</span><a class="ov-link" href="${esc(contact.repository)}" target="_blank">${esc(contact.repository)}</a></div>`:""}
    ${info.license?`<div class="ov-card"><span class="ov-label">License</span><span class="ov-value">${esc(info.license)}</span></div>`:""}
    ${info.termsOfService?`<div class="ov-card"><span class="ov-label">Terms of Service</span><a class="ov-link" href="${esc(info.termsOfService)}" target="_blank">${esc(info.termsOfService)}</a></div>`:""}
  </div>
  ${info.builtinDocs ? `
  <div class="builtin-docs-notice">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
    <div>
      <strong>Built-in Interactive Documentation Available</strong>
      <p>This FastAPI project automatically provides interactive API documentation at:</p>
      <div class="builtin-docs-links">
        <a href="${esc(info.builtinDocs.swagger)}" target="_blank" class="builtin-doc-link swagger-link">
          <code>${esc(info.builtinDocs.swagger)}</code>
          <span class="link-label">Swagger UI</span>
        </a>
        <a href="${esc(info.builtinDocs.redoc)}" target="_blank" class="builtin-doc-link redoc-link">
          <code>${esc(info.builtinDocs.redoc)}</code>
          <span class="link-label">ReDoc</span>
        </a>
        <a href="${esc(info.builtinDocs.openapi)}" target="_blank" class="builtin-doc-link openapi-link">
          <code>${esc(info.builtinDocs.openapi)}</code>
          <span class="link-label">OpenAPI JSON</span>
        </a>
      </div>
    </div>
  </div>` : ""}
</div>`;
}

function renderAuthSection(auth) {
  if(!auth||!auth.methods||!auth.methods.length) return "";
  const methods = auth.methods.map(m => {
    let detail = "";
    if(m.type==="Bearer Token") {
      detail = `<div class="auth-detail-grid">
        <div class="auth-detail-item"><span class="ad-label">Location</span><span class="ad-val">Request Header</span></div>
        <div class="auth-detail-item"><span class="ad-label">Header Name</span><code class="ad-code">Authorization</code></div>
        <div class="auth-detail-item"><span class="ad-label">Format</span><code class="ad-code">Authorization: Bearer &lt;token&gt;</code></div>
        <div class="auth-detail-item"><span class="ad-label">Token Type</span><span class="ad-val">${esc(m.tokenType||"JWT")}</span></div>
        ${m.tokenExpiry?`<div class="auth-detail-item"><span class="ad-label">Token Expiry</span><span class="ad-val">${esc(m.tokenExpiry)}</span></div>`:""}
        ${m.howToObtain?`<div class="auth-detail-item"><span class="ad-label">How to Obtain</span><code class="ad-code">${esc(m.howToObtain)}</code></div>`:""}
        ${m.loginExample?`<div class="auth-detail-item full-width"><span class="ad-label">Login Request Body</span><pre class="json">${esc(JSON.stringify(m.loginExample,null,2))}</pre></div>`:""}
        ${m.scopesAvailable?`<div class="auth-detail-item"><span class="ad-label">Scopes</span><span class="ad-val">${m.scopesAvailable.map(s=>`<span class="scope-badge">${esc(s)}</span>`).join(" ")}</span></div>`:""}
      </div>
      <pre class="json">Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...</pre>`;
    } else if(m.type==="API Key") {
      detail = `<div class="auth-detail-grid">
        <div class="auth-detail-item"><span class="ad-label">Location</span><span class="ad-val">Header or Query Parameter</span></div>
        <div class="auth-detail-item"><span class="ad-label">Header Format</span><code class="ad-code">X-API-Key: &lt;key&gt;</code></div>
        <div class="auth-detail-item"><span class="ad-label">Query Format</span><code class="ad-code">?api_key=&lt;key&gt;</code></div>
        ${m.rateLimitPerKey?`<div class="auth-detail-item"><span class="ad-label">Rate Limit</span><span class="ad-val">${esc(m.rateLimitPerKey)}</span></div>`:""}
      </div>`;
    } else if(m.type==="OAuth 2.0") {
      detail = `<div class="auth-detail-grid">
        ${m.authorizationUrl?`<div class="auth-detail-item"><span class="ad-label">Authorization URL</span><code class="ad-code">${esc(m.authorizationUrl)}</code></div>`:""}
        ${m.tokenUrl?`<div class="auth-detail-item"><span class="ad-label">Token URL</span><code class="ad-code">${esc(m.tokenUrl)}</code></div>`:""}
        ${m.callbackUrl?`<div class="auth-detail-item"><span class="ad-label">Callback URL</span><code class="ad-code">${esc(m.callbackUrl)}</code></div>`:""}
        ${m.supportedFlows?`<div class="auth-detail-item"><span class="ad-label">Flows</span><span class="ad-val">${m.supportedFlows.map(f=>`<span class="scope-badge">${esc(f)}</span>`).join(" ")}</span></div>`:""}
      </div>`;
    } else {
      detail = `<div class="auth-detail-grid">
        ${m.location?`<div class="auth-detail-item"><span class="ad-label">Location</span><span class="ad-val">${esc(m.location)}</span></div>`:""}
        ${m.format?`<div class="auth-detail-item"><span class="ad-label">Format</span><code class="ad-code">${esc(m.format)}</code></div>`:""}
      </div>`;
    }
    return `<div class="auth-method"><div class="auth-method-title">${esc(m.type)}</div>${detail}</div>`;
  }).join("");

  const errors = (auth.errors||[]).map(e=>`<div class="error-item"><strong class="err-code">${e.code}</strong><span class="err-desc">${esc(e.description)}</span></div>`).join("");

  return `
<div class="doc-section" id="section-auth">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
    Authentication
  </div>
  <div class="auth-methods">${methods}</div>
  ${errors?`<div class="auth-errors"><h4 class="sub-heading">Authentication Errors</h4>${errors}</div>`:""}
</div>`;
}

function renderGlobalHeadersSection(globalHeaders) {
  if(!globalHeaders) return "";
  const req = globalHeaders.request||[];
  const res = globalHeaders.response||[];
  if(!req.length&&!res.length) return "";

  const reqRows = req.map(h=>`<tr><td><code>${esc(h.name)}</code></td><td>${esc(h.format||"")}</td><td>${esc(h.required||"Optional")}</td><td>${esc(h.description||"")}</td></tr>`).join("");
  const resRows = res.map(h=>`<tr><td><code>${esc(h.name)}</code></td><td>${esc(h.description||"")}</td></tr>`).join("");

  return `
<div class="doc-section" id="section-headers">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h7"/></svg>
    Global Headers
  </div>
  ${req.length?`
  <h4 class="sub-heading">Request Headers</h4>
  <table class="schema-table">
    <tr><th>Header</th><th>Format</th><th>Required</th><th>Description</th></tr>
    ${reqRows}
  </table>`:""}
  ${res.length?`
  <h4 class="sub-heading">Response Headers</h4>
  <table class="schema-table">
    <tr><th>Header</th><th>Description</th></tr>
    ${resRows}
  </table>`:""}
</div>`;
}

function renderPaginationSection(pagination) {
  if(!pagination||!pagination.detected) return "";
  return `
<div class="doc-section" id="section-pagination">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
    Pagination
  </div>
  <p class="section-desc">Pagination type: <strong>${esc(pagination.type||"page-based")}</strong></p>
  ${pagination.parameters&&pagination.parameters.length?`
  <h4 class="sub-heading">Pagination Parameters</h4>
  ${paramTable(pagination.parameters,"query")}`:""}
  ${pagination.responseStructure?`
  <h4 class="sub-heading">Pagination Response Structure</h4>
  ${jBlock(pagination.responseStructure)}`:""}
</div>`;
}

function renderRateLimitSection(rl) {
  if(!rl||!rl.detected) return "";
  const tiers = (rl.tiers||[]).map(t=>`<div class="rl-tier"><span class="rl-tier-name">${esc(t.tier)}</span><span class="rl-tier-limit">${esc(String(t.limit))} req / ${esc(t.window)}</span></div>`).join("");
  const headers = (rl.headers||[]).map(h=>`<code class="scope-badge">${esc(h)}</code>`).join(" ");
  return `
<div class="doc-section" id="section-ratelimit">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
    Rate Limiting
  </div>
  ${tiers?`<div class="rl-tiers">${tiers}</div>`:""}
  ${headers?`<h4 class="sub-heading">Rate Limit Headers</h4><div class="rl-headers">${headers}</div>`:""}
  ${rl.implementation?`<p class="section-desc">Implementation: <strong>${esc(rl.implementation)}</strong></p>`:""}
  <div class="error-item" style="margin-top:12px">
    <strong class="err-code">429</strong>
    <span class="err-desc">Rate limit exceeded. Check <code>Retry-After</code> header for wait time.</span>
  </div>
</div>`;
}

function renderWebhooksSection(webhooks) {
  if(!webhooks||!webhooks.detected) return "";
  const events = (webhooks.events||[]).map(e=>`
    <div class="webhook-event">
      <div class="we-name"><code>${esc(e.event)}</code></div>
      <div class="we-desc">${esc(e.description||"")}</div>
      ${e.trigger?`<div class="we-trigger">Trigger: ${esc(e.trigger)}</div>`:""}
    </div>`).join("");

  return `
<div class="doc-section" id="section-webhooks">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
    Webhooks
  </div>
  ${events?`<h4 class="sub-heading">Events</h4><div class="webhook-events">${events}</div>`:""}
  ${webhooks.payloadStructure?`<h4 class="sub-heading">Payload Structure</h4>${jBlock(webhooks.payloadStructure)}`:""}
  ${webhooks.security?`<h4 class="sub-heading">Security</h4>${jBlock(webhooks.security)}`:""}
  ${webhooks.retryPolicy?`<h4 class="sub-heading">Retry Policy</h4>${jBlock(webhooks.retryPolicy)}`:""}
</div>`;
}

function renderDataModelsSection(models) {
  if(!models||!models.length) return "";
  const cards = models.map(m=>{
    const fields = (m.fields||[]).map(f=>`<tr>
      <td><code>${esc(f.name)}</code></td>
      <td>${esc(f.type||"string")}${f.items?`&lt;${esc(typeof f.items==="object"?f.items.type||"any":f.items)}&gt;`:""}</td>
      <td>${f.required!==false?"<span class=\"req-yes\">✓</span>":"<span class=\"req-no\">—</span>"}</td>
      <td>${f.nullable?"<span class=\"req-yes\">✓</span>":"<span class=\"req-no\">—</span>"}</td>
      <td>${[f.format?`format: ${esc(f.format)}`:"", f.enum?`enum: [${f.enum.slice(0,4).map(e=>esc(String(e))).join(", ")}${f.enum.length>4?"...":""}]`:"", f.pattern?`pattern: ${esc(f.pattern)}`:"", f.minLength!==undefined?`minLen: ${f.minLength}`:"", f.maxLength!==undefined?`maxLen: ${f.maxLength}`:"", f.default!==undefined?`default: ${esc(String(f.default))}`:""].filter(Boolean).join(", ")||"—"}</td>
      <td>${esc(f.description||f.example!==undefined?String(f.example):"")}</td>
    </tr>`).join("");
    const rels = (m.relationships||[]).map(r=>`<div class="rel-item"><span class="rel-type">${esc(r.type)}</span><code>${esc(r.model)}</code></div>`).join("");
    return `<div class="model-card">
      <div class="model-name">${esc(m.name)}${m.modelType?` <span class="model-type-badge">${esc(m.modelType)}</span>`:""}</div>
      ${m.source?`<div class="model-source">${esc(m.source)}</div>`:""}
      <table class="schema-table">
        <tr><th>Field</th><th>Type</th><th>Required</th><th>Nullable</th><th>Constraints</th><th>Description/Example</th></tr>
        ${fields}
      </table>
      ${rels?`<div class="model-rels"><h5 class="rels-title">Relationships</h5>${rels}</div>`:""}
    </div>`;
  }).join("");
  return `
<div class="doc-section" id="section-models">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>
    Data Models
  </div>
  <div class="models-grid">${cards}</div>
</div>`;
}

function renderStatusCodesTable() {
  const codes = [
    ["200","OK","GET, PUT success"],["201","Created","POST success"],["202","Accepted","Async operations"],
    ["204","No Content","DELETE success"],["304","Not Modified","Conditional GET"],
    ["400","Bad Request","Validation failures"],["401","Unauthorized","Missing/invalid token"],
    ["403","Forbidden","Insufficient permissions"],["404","Not Found","Invalid ID"],
    ["409","Conflict","State violation"],["422","Unprocessable Entity","Business rule violation"],
    ["429","Too Many Requests","Rate limit exceeded"],["500","Internal Error","Unexpected failure"],
    ["503","Service Unavailable","Maintenance / overload"]
  ];
  const rows = codes.map(([code,name,when])=>`<tr><td><code class="${parseInt(code)<400?"code-ok":"code-err"}">${code}</code></td><td>${name}</td><td>${when}</td></tr>`).join("");
  return `
<div class="doc-section" id="section-statuscodes">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
    HTTP Status Codes
  </div>
  <table class="schema-table"><tr><th>Code</th><th>Name</th><th>When to expect</th></tr>${rows}</table>
</div>`;
}

function renderTestingFlowSection(testingFlow) {
  if (!testingFlow || !testingFlow.length) return "";
  const steps = testingFlow.map(s => {
    const body = s.sampleBody ? `<div class="tf-body"><p class="section-label">Sample Body</p><pre class="json">${esc(JSON.stringify(s.sampleBody, null, 2))}</pre></div>` : "";
    const note = s.note ? `<div class="tf-note">💡 ${esc(s.note)}</div>` : "";
    return `<div class="tf-step">
      <div class="tf-step-num">${s.step}</div>
      <div class="tf-step-body">
        <div class="tf-step-title">${esc(s.action)}</div>
        <div class="tf-step-req">
          <span class="method-badge ${methodClass(s.method)}">${esc(s.method)}</span>
          <code>${esc(s.path)}</code>
        </div>
        <p class="tf-step-desc">${esc(s.description || "")}</p>
        ${body}
        ${note}
      </div>
    </div>`;
  }).join("");
  return `
<div class="doc-section" id="section-testing-flow">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
    Suggested Testing Flow
  </div>
  <p class="section-desc">Recommended order of operations for testing this API end-to-end:</p>
  <div class="tf-steps">${steps}</div>
</div>`;
}

function renderInteractiveDocsSection(docEndpoints, baseUrl) {
  // Also check for FastAPI/Django built-in doc links
  const entries = docEndpoints || [];
  if (!entries.length) return "";

  const links = entries.map(ep => {
    const url = (baseUrl || "") + ep.path;
    const label = /swagger/i.test(ep.path) ? "Swagger UI" :
                  /redoc/i.test(ep.path) ? "ReDoc" :
                  /graphi/i.test(ep.path) ? "GraphiQL" :
                  /playground/i.test(ep.path) ? "Playground" :
                  ep.path;
    const icon = /swagger/i.test(ep.path) ? "🟢" :
                 /redoc/i.test(ep.path) ? "🔵" :
                 /graph/i.test(ep.path) ? "🟣" : "📄";
    return `<div class="ov-card">
      <span class="ov-label">${icon} ${esc(label)}</span>
      <span class="ov-value"><a href="${esc(url)}" target="_blank" style="color:var(--primary)">${esc(url)}</a>
      <br><small style="color:var(--text-muted)">Interactive API documentation — not a business endpoint</small></span>
    </div>`;
  }).join("");

  return `
<div class="doc-section" id="section-interactive-docs">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
    Interactive API Documentation
  </div>
  <p class="section-desc">These built-in documentation endpoints are available in your project. They provide an interactive interface to explore and test the API — they are not business endpoints.</p>
  <div class="overview-grid">${links}</div>
</div>`;
}

function renderCorsSection(corsInfo) {
  if (!corsInfo || !corsInfo.detected) return "";
  return `
<div class="doc-section" id="section-cors">
  <div class="section-header">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
    CORS Configuration
  </div>
  <div class="overview-grid">
    ${corsInfo.allowedOrigins ? `<div class="ov-card full-width"><span class="ov-label">Allowed Origins</span><span class="ov-value">${corsInfo.allowedOrigins.map(o => `<code class="scope-badge">${esc(o)}</code>`).join(" ")}</span></div>` : ""}
    ${corsInfo.allowedMethods ? `<div class="ov-card"><span class="ov-label">Allowed Methods</span><span class="ov-value">${corsInfo.allowedMethods.map(m => `<span class="method-badge ${methodClass(m)}">${esc(m)}</span>`).join(" ")}</span></div>` : ""}
    ${corsInfo.allowedHeaders ? `<div class="ov-card"><span class="ov-label">Allowed Headers</span><span class="ov-value">${corsInfo.allowedHeaders.map(h => `<code class="scope-badge">${esc(h)}</code>`).join(" ")}</span></div>` : ""}
    <div class="ov-card"><span class="ov-label">Credentials</span><span class="ov-value">${corsInfo.allowCredentials ? "✓ Allowed" : "✗ Not allowed"}</span></div>
    ${corsInfo.maxAge ? `<div class="ov-card"><span class="ov-label">Max Age (Preflight Cache)</span><span class="ov-value">${corsInfo.maxAge} seconds</span></div>` : ""}
  </div>
</div>`;
}

/* ─── ENDPOINT RENDERER ──────────────────────────────────────── */
function renderEndpoint(api, idx, baseUrl) {
  const id = `endpoint-${idx}`;
  api._id = id;
  const method = (api.method||"GET").toUpperCase();
  const mClass = methodClass(method);
  const summary = api.summary || autoSummary(api);
  const desc    = api.description || autoDesc(api);
  const req     = api.request || {};

  // operationId
  const operationId = `${method.toLowerCase()}${(api.path||"/").replace(/[^a-zA-Z0-9]/g,"_").replace(/_+/g,"_")}`;

  // Path params
  const pathParamSection = has(req.pathParams) ? `
    <details class="detail-section">
      <summary>Path Parameters</summary>
      <div class="section-content">
        ${paramTable(req.pathParams,"path")}
      </div>
    </details>` : "";

  // Query params
  const queryParamSection = has(req.queryParams) ? `
    <details class="detail-section">
      <summary>Query Parameters</summary>
      <div class="section-content">
        ${paramTable(req.queryParams,"query")}
      </div>
    </details>` : "";

  // Headers
  const hdrs = req.headers&&typeof req.headers==="object"?Object.entries(req.headers).filter(([k])=>k!=="Authorization"):[];
  const headerSection = hdrs.length ? `
    <details class="detail-section">
      <summary>Request Headers</summary>
      <div class="section-content">
        <table class="schema-table"><tr><th>Header</th><th>Value</th><th>Required</th></tr>
        ${hdrs.map(([k,v])=>`<tr><td><code>${esc(k)}</code></td><td>${esc(v)}</td><td>Yes</td></tr>`).join("")}
        </table>
      </div>
    </details>` : "";

  // Request body
  const bodyFields = has(req.body) ? req.body : [];
  const bodyObj = bodyFields.length ? nestBody(bodyFields) : null;
  const fileUploadInfo = req.fileUpload;
  const bodySection = ((bodyObj||api.requestBodyModel||fileUploadInfo)&&["POST","PUT","PATCH"].includes(method)) ? `
    <details class="detail-section">
      <summary>Request Body${api.requestBodyModel?` <span class="model-ref">(${esc(api.requestBodyModel)})</span>`:""}</summary>
      <div class="section-content">
        ${fileUploadInfo ? `<p class="section-label">Content-Type: <code>multipart/form-data</code></p><div class="file-upload-notice">📎 ${esc(fileUploadInfo.notes||"File upload endpoint")}</div>` : `<p class="section-label">Content-Type: <code>application/json</code></p>`}
        ${bodyFields.length?schemaTable(bodyFields):(fileUploadInfo?"":"<p style=\"color:var(--text-muted);font-size:12px\">See data models section for field definitions.</p>")}
        ${bodyObj&&!fileUploadInfo?`<p class="section-label">Example</p>${jBlock(bodyObj)}`:""}
        ${api._conditionalFields && api._conditionalFields.length ? `<div class="conditional-fields"><h5 class="sub-heading">⚠ Conditional Requirements</h5>${api._conditionalFields.map(c=>`<div class="cond-field"><code>${esc(c.requiredField)}</code> — ${esc(c.description)}</div>`).join("")}</div>` : ""}
      </div>
    </details>` : "";

  // Responses
  const responses = Array.isArray(api.responses)&&api.responses.length ? api.responses : [{code:"200",description:responseDesc("200"),schema:{}}];
  const successResps = responses.filter(r=>(r.code||r.status||"200").startsWith("2"));
  const errorResps   = responses.filter(r=>!(r.code||r.status||"200").startsWith("2"));

  // Add standard error codes if not already in responses
  const existingCodes = new Set(responses.map(r=>String(r.code||r.status||"200")));
  const standardErrors = ["400","401","404","500"].filter(c=>!existingCodes.has(c));
  if(api.auth&&!existingCodes.has("401")) standardErrors.push("401");

  const successHtml = successResps.map(r=>{
    const code = String(r.code||r.status||"200");
    const isArray = method==="GET"&&!has(req.pathParams);
    const schema = has(r.schema)?r.schema:null;
    const example = schema ? schemaExToExample(schema) : null;

    // Build HATEOAS _links if detected
    const hateoasLinks = api._hateoasLinks;

    // Build the best example we can
    let displayExample;
    if (example && isArray && typeof example === "object" && !Array.isArray(example) && (example.results || example.count !== undefined)) {
      // Already paginated format (e.g. from Django enrichment)
      displayExample = example;
    } else if (example && isArray) {
      displayExample = {
        count: 42,
        next: (baseUrl || "http://localhost:8000") + api.path + "?page=2",
        previous: null,
        results: Array.isArray(example) ? example.slice(0,1) : [example],
      };
    } else if (example) {
      displayExample = example;
    } else {
      // Generate placeholder from path segments
      const pathParts = (api.path||"/").split("/").filter(p=>p&&!p.startsWith("{")&&!p.startsWith(":"));
      const SKIP = new Set(["api","v1","v2","v3","rest"]);
      const res = pathParts.find(p=>!SKIP.has(p.toLowerCase())) || "resource";
      const singular = res.endsWith("s") ? res.slice(0,-1) : res;
      const sampleObj = {
        id: 1,
        [singular+"_name"||"name"]: "Example "+singular.charAt(0).toUpperCase()+singular.slice(1),
        created_at: "2024-01-15T10:30:00Z",
      };
      if (isArray) {
        displayExample = { count: 1, next: null, previous: null, results: [sampleObj] };
      } else {
        displayExample = sampleObj;
      }
    }

    return `<div class="response-item">
      <strong class="response-code">${esc(code)}</strong>
      <p class="response-desc">${esc(r.description||responseDesc(code))}</p>
      ${schema ? `<p class="section-label">Response Schema</p>${schemaTable(flattenSchema(schema))}` : ""}
      <p class="section-label">Example Response</p>${jBlock(displayExample)}
    </div>`;
  }).join("");

  const errorHtml = [...errorResps.map(r=>({code:String(r.code||r.status),desc:r.description})),
    ...standardErrors.map(c=>({code:c,desc:responseDesc(c)}))
  ].map(r=>`<div class="response-item">
    <strong class="response-code error-code">${esc(r.code)}</strong>
    <p class="response-desc">${esc(r.desc||responseDesc(r.code))}</p>
    <p class="section-label">Error Schema</p>
    ${jBlock(ERROR_SCHEMAS[r.code]||{error:{code:"ERROR_CODE",message:"string",request_id:"string",timestamp:"ISO 8601"}})}
  </div>`).join("");

  const responsesSection = `
    <details class="detail-section">
      <summary>Success Responses</summary>
      <div class="section-content">${successHtml}</div>
    </details>
    <details class="detail-section">
      <summary>Error Responses</summary>
      <div class="section-content">${errorHtml}</div>
    </details>`;

  // Code examples
  const curl   = makeCurl(api, baseUrl);
  const python = api.codeExamples?.python  || makePython(api, baseUrl);
  const jsCode = api.codeExamples?.javascript || makeFetch(api, baseUrl);

  const codeSection = `
    <details class="detail-section">
      <summary>Code Examples</summary>
      <div class="section-content">
        <p class="code-lang-label">cURL</p>
        <pre class="json">${esc(curl)}</pre>
        <p class="code-lang-label">Python (requests)</p>
        <pre class="json">${esc(python)}</pre>
        <p class="code-lang-label">JavaScript (fetch)</p>
        <pre class="json">${esc(jsCode)}</pre>
      </div>
    </details>`;

  const authBadge = api.auth ? `<span class="auth-badge-ep">${api.auth==="required"?"🔐 Auth Required":"🔓 Auth Optional"}</span>` : "";
  const deprecBadge = api.deprecated ? `<span class="deprecated-badge">⚠ Deprecated${api.deprecatedMsg?`: ${esc(api.deprecatedMsg)}`:""}</span>` : "";
  const betaBadge   = api.beta       ? `<span class="beta-badge">Beta</span>`       : "";
  const intBadge    = api.internal   ? `<span class="int-badge">Internal</span>`    : "";

  // Business rules section
  const businessRulesSection = (api.businessRules && api.businessRules.length) ? `
    <details class="detail-section">
      <summary>Business Rules</summary>
      <div class="section-content">
        <ul class="business-rules-list">
          ${api.businessRules.map(r=>`<li class="br-item">⚡ ${esc(r)}</li>`).join("")}
        </ul>
      </div>
    </details>` : "";

  // State transitions section
  const stateTransitionsSection = (api.stateTransitions && api.stateTransitions.length) ? `
    <details class="detail-section">
      <summary>State Transitions</summary>
      <div class="section-content">
        <div class="state-transitions">
          ${api.stateTransitions.map(t=>`
            <div class="state-transition">
              <span class="state-from">${esc(t.from)}</span>
              <span class="state-arrow">→</span>
              <span class="state-to">${esc(t.to)}</span>
              <span class="state-action">${esc(t.action)}</span>
            </div>`).join("")}
        </div>
      </div>
    </details>` : "";

  const metaLine = [
    api.versionAdded ? `<span class="meta-chip">since v${esc(api.versionAdded)}</span>` : "",
    api.lastModified ? `<span class="meta-chip">modified: ${esc(api.lastModified)}</span>` : "",
    api.tags && api.tags.length ? api.tags.map(t=>`<span class="tag-chip">${esc(t)}</span>`).join("") : ""
  ].filter(Boolean).join(" ");

  return `
<div class="endpoint" id="${id}" onclick="showEndpointCode('${id}')">
  <div class="endpoint-header">
    <div class="endpoint-title">
      <span class="method-badge ${mClass}">${esc(method)}</span>
      <code class="endpoint-path">${esc(api.path||"/")}</code>
      ${authBadge}${deprecBadge}${betaBadge}${intBadge}
    </div>
    ${metaLine?`<div class="endpoint-meta-line">${metaLine}</div>`:""}
  </div>
  <p class="endpoint-summary">${esc(summary)}</p>
  <p class="endpoint-description">${esc(desc)}</p>
  <div class="endpoint-details">
    ${pathParamSection}
    ${queryParamSection}
    ${headerSection}
    ${bodySection}
    ${businessRulesSection}
    ${stateTransitionsSection}
    ${responsesSection}
    ${codeSection}
  </div>
  <div class="endpoint-preview-hint">
    <span class="hint-text">Click to view code →</span>
  </div>
</div>`;
}

function flattenSchema(schema, prefix) {
  if(!schema||typeof schema!=="object") return [];
  const fields=[];
  Object.entries(schema).forEach(([k,v])=>{
    const name = prefix ? `${prefix}.${k}` : k;
    if(v&&typeof v==="object"&&!Array.isArray(v)&&!v.type){
      fields.push(...flattenSchema(v, name));
    } else {
      const t = typeof v==="string"?v:(v&&v.type?v.type:"string");
      fields.push({name, type:t, required:v&&v.required!==false, nullable:v&&v.nullable||false, description:v&&v.description||""});
    }
  });
  return fields;
}

function schemaExToExample(schema) {
  if(!schema||typeof schema!=="object") return null;
  const out={};
  Object.entries(schema).forEach(([k,v])=>{
    if(v&&typeof v==="object"&&!Array.isArray(v)){
      const nested=schemaExToExample(v);
      if(nested) out[k]=nested;
    } else {
      const t=typeof v==="string"?v:"string";
      out[k] = smartExampleValue(k, t);
    }
  });
  return Object.keys(out).length?out:null;
}

function smartExampleValue(fieldName, fieldType) {
  const n = (fieldName||"").toLowerCase().replace(/[_-]/g,"");
  // Name-based heuristics
  if (n==="id"||n.endsWith("id")) return 1;
  if (n==="uuid") return "550e8400-e29b-41d4-a716-446655440000";
  if (n.includes("email")) return "user@example.com";
  if (n.includes("username")||n==="user") return "johndoe";
  if (n.includes("slug")) return "my-example-slug";
  if (n.includes("title")) return "Sample Title";
  if (n.includes("name")&&!n.includes("file")) return "Example Name";
  if (n.includes("url")||n.includes("link")) return "https://example.com";
  if (n.includes("image")||n.includes("photo")||n.includes("avatar")) return "https://example.com/image.jpg";
  if (n.includes("phone")) return "+1-555-0100";
  if (n==="body"||n.includes("content")||n.includes("description")) return "This is example content.";
  if (n.includes("bio")) return "A short biography.";
  if (n.includes("token")||n.includes("key")) return "eyJhbGciOiJIUzI1NiJ9...";
  if (n.includes("password")) return "••••••••";
  if (n.includes("count")||n.includes("num")||n.includes("total")) return 42;
  if (n.includes("price")||n.includes("amount")||n.includes("cost")) return 29.99;
  if (n.includes("createdat")||n.includes("createdon")||n.includes("timestamp")) return "2024-01-15T10:30:00Z";
  if (n.includes("updatedat")||n.includes("modifiedat")) return "2024-01-16T08:00:00Z";
  if (n.includes("date")) return "2024-01-15";
  if (n.includes("active")||n.includes("enabled")||n.startsWith("is")||n.startsWith("has")) return true;
  if (n.includes("tags")||n.includes("list")||n.includes("items")||n.endsWith("s")) return ["example"];
  if (n.includes("status")) return "active";
  if (n.includes("type")) return "standard";
  if (n.includes("role")) return "user";
  if (n.includes("following")) return false;
  // Type-based fallbacks
  if (fieldType==="integer"||fieldType==="number") return 1;
  if (fieldType==="boolean") return false;
  if (fieldType==="array") return [];
  if (fieldType==="object") return {};
  return "string";
}

/* ─── SIDEBAR ────────────────────────────────────────────────── */
function renderSidebar(groups, info) {
  const navSections = [
    {id:"section-overview",      icon:"⬡", label:"Overview"},
    {id:"section-auth",          icon:"🔐", label:"Authentication",     cond: info.auth&&info.auth.methods&&info.auth.methods.length},
    {id:"section-headers",       icon:"📋", label:"Global Headers",      cond: info.globalHeaders&&(info.globalHeaders.request||[]).length},
    {id:"section-pagination",    icon:"📄", label:"Pagination",          cond: info.pagination&&info.pagination.detected},
    {id:"section-ratelimit",     icon:"⚡", label:"Rate Limiting",       cond: info.rateLimiting&&info.rateLimiting.detected},
    {id:"section-cors",          icon:"🌐", label:"CORS",                cond: info.corsInfo&&info.corsInfo.detected},
    {id:"section-webhooks",      icon:"🔗", label:"Webhooks",            cond: info.webhooks&&info.webhooks.detected},
    {id:"section-models",        icon:"📦", label:"Data Models",         cond: info.dataModels&&info.dataModels.length},
    {id:"section-testing-flow",  icon:"✅", label:"Testing Flow",        cond: info.testingFlow&&info.testingFlow.length},
    {id:"section-interactive-docs", icon:"🔗", label:"Interactive Docs",  cond: info.docEndpoints&&info.docEndpoints.length},
  ];

  const docNav = navSections.filter(s=>s.cond!==false).map(s=>`
    <li class="nav-item doc-nav-item">
      <a href="#${s.id}" onclick="scrollToSection('${s.id}')">
        <span class="doc-nav-icon">${s.icon}</span>
        <span>${s.label}</span>
      </a>
    </li>`).join("");

  const endpointNav = Object.entries(groups).map(([group, apis], gi)=>{
    const items = apis.map(api=>`
      <li class="nav-item">
        <a href="#${api._id}" onclick="showEndpointCode('${api._id}')">
          <span class="method-badge ${methodClass(api.method)}">${esc(api.method)}</span>
          <span class="endpoint-label">${esc(api.summary||api.path)}</span>
        </a>
      </li>`).join("");
    return `
    <div class="menu-group">
      <button class="group-toggle" onclick="toggleGroup(${gi})">
        <span class="toggle-arrow" id="arrow-${gi}">›</span>
        <span class="group-title">${esc(group)}</span>
        <span class="badge-count">${apis.length}</span>
      </button>
      <ul class="group-items show" id="items-${gi}">${items}</ul>
    </div>`;
  }).join("");

  return `
    <div class="sidebar-header">
      <h2>
        <svg class="logo-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 2L2 7L2 17L12 22L22 17L22 7L12 2Z"/><path d="M12 22V12"/><path d="M12 12L2 7"/><path d="M12 12L22 7"/>
        </svg>
        API Docs
      </h2>
      <input type="text" placeholder="Search endpoints..." class="search-input" onkeyup="filterSidebar(this.value)" />
    </div>
    <div class="sidebar-menu">
      <div class="nav-section-label">DOCUMENTATION</div>
      <ul class="doc-nav-list">${docNav}</ul>
      <div class="nav-section-label">ENDPOINTS</div>
      ${endpointNav}
    </div>`;
}

/* ─── MAIN ───────────────────────────────────────────────────── */
function generateHTML(apiDocs, info) {
  info = info||{};
  const baseUrl = info.baseUrl||"http://localhost:4000";
  const apiPrefix = info.apiPrefix || "";  // NEW: Get API prefix from info

  // NEW: Add API prefix to all paths
  if (apiPrefix) {
    apiDocs.forEach(api => {
      if (api.path && !api.path.startsWith(apiPrefix)) {
        api.path = apiPrefix + api.path;
      }
    });
  }

  const groups = {};
  apiDocs.forEach((api,i)=>{
    api._id=`endpoint-${i}`;
    const g=api.group||"General";
    groups[g]=groups[g]||[];
    groups[g].push(api);
  });

  const sidebarHtml = renderSidebar(groups, info);

  let mainContent = "";
  mainContent += renderOverviewSection(info);
  mainContent += renderAuthSection(info.auth||{methods:[]});
  mainContent += renderGlobalHeadersSection(info.globalHeaders);
  mainContent += renderPaginationSection(info.pagination);
  mainContent += renderRateLimitSection(info.rateLimiting);
  mainContent += renderCorsSection(info.corsInfo);
  mainContent += renderWebhooksSection(info.webhooks);
  mainContent += renderDataModelsSection(info.dataModels);
  mainContent += renderTestingFlowSection(info.testingFlow);
  mainContent += renderInteractiveDocsSection(info.docEndpoints, baseUrl);

  // Endpoints
  mainContent += `<div class="doc-section" id="section-endpoints"><div class="section-header"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="10 8 16 12 10 16"/></svg>Endpoints</div></div>`;
  Object.entries(groups).forEach(([g, apis])=>{
    mainContent += `<section class="endpoint-section"><h2>${esc(g)} <span class="group-count">${apis.length}</span></h2>`;
    apis.forEach((api,li)=>{ mainContent += renderEndpoint(api, apiDocs.indexOf(api), baseUrl); });
    mainContent += `</section>`;
  });

  const defaultCode = apiDocs.length ? makeCurl(apiDocs[0], baseUrl) : "# No endpoints found";

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${esc(info.title||"API Docs")}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;}
:root{--primary:#00d64f;--primary-dark:#00a839;--bg:#000;--bg-card:#0a0a0a;--bg-hover:#1a1a1a;--text:#fff;--text-secondary:#ccc;--text-muted:#808080;--border:#222;}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:var(--bg);color:var(--text);line-height:1.6;}
.layout{display:flex;height:100vh;overflow:hidden;}

/* SIDEBAR */
.sidebar{width:288px;background:var(--bg);border-right:1px solid var(--border);overflow-y:auto;display:flex;flex-direction:column;flex-shrink:0;}
.sidebar-header{padding:20px;border-bottom:1px solid var(--border);background:var(--bg-card);}
.sidebar-header h2{font-size:16px;font-weight:700;margin-bottom:10px;color:var(--primary);display:flex;align-items:center;gap:8px;}
.logo-icon{width:22px;height:22px;color:var(--primary);}
.search-input{width:100%;padding:9px 12px;background:var(--bg);border:1px solid var(--border);border-radius:6px;color:var(--text);font-size:12px;}
.search-input:focus{outline:none;border-color:var(--primary);}
.search-input::placeholder{color:var(--text-muted);}
.sidebar-menu{flex:1;overflow-y:auto;padding:8px 0;}
.nav-section-label{padding:12px 16px 4px;font-size:10px;font-weight:700;color:var(--text-muted);letter-spacing:1px;text-transform:uppercase;}
.doc-nav-list{list-style:none;margin-bottom:8px;}
.doc-nav-item a{display:flex;align-items:center;gap:10px;padding:8px 16px;color:var(--text-secondary);text-decoration:none;font-size:12px;transition:all 0.15s;}
.doc-nav-item a:hover{background:var(--bg-hover);color:var(--primary);}
.doc-nav-item a.active{background:rgba(0,214,79,0.12);color:var(--primary);border-left:2px solid var(--primary);}
.doc-nav-icon{font-size:13px;min-width:18px;}
.menu-group{border-top:1px solid var(--border);}
.group-toggle{width:100%;padding:10px 16px;background:transparent;border:none;color:var(--text-secondary);font-size:12px;font-weight:600;text-align:left;cursor:pointer;display:flex;align-items:center;gap:8px;transition:all 0.15s;}
.group-toggle:hover{background:var(--bg-hover);color:var(--primary);}
.toggle-arrow{display:inline-block;transition:transform 0.3s;font-size:14px;min-width:14px;}
.toggle-arrow.open{transform:rotate(90deg);}
.badge-count{margin-left:auto;background:var(--primary);color:#000;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;}
.group-items{list-style:none;max-height:0;overflow:hidden;transition:max-height 0.3s;}
.group-items.show{max-height:2000px;}
.nav-item{border-bottom:1px solid rgba(34,34,34,0.6);}
.nav-item a{display:flex;align-items:center;gap:8px;padding:9px 16px;color:var(--text-secondary);text-decoration:none;font-size:11px;transition:all 0.15s;cursor:pointer;}
.nav-item a:hover{background:var(--bg-hover);color:var(--text);padding-left:20px;}
.nav-item a.active{background:rgba(0,214,79,0.12);color:var(--primary);border-left:2px solid var(--primary);padding-left:14px;}
.endpoint-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:160px;}

/* METHOD BADGES */
.method-badge{padding:2px 6px;border-radius:3px;font-size:9px;font-weight:700;text-transform:uppercase;min-width:34px;text-align:center;}
.badge-get{background:#10b981;color:#fff;}.badge-post{background:#3b82f6;color:#fff;}.badge-put{background:#f59e0b;color:#fff;}.badge-delete{background:#ef4444;color:#fff;}.badge-patch{background:#8b5cf6;color:#fff;}

/* CONTENT */
.content-area{flex:1;display:flex;overflow:hidden;background:var(--border);gap:1px;}
.content-left{flex:1;display:flex;flex-direction:column;overflow:hidden;background:var(--bg);}
.content-right{width:36%;background:var(--bg-card);border-left:1px solid var(--border);display:flex;flex-direction:column;min-width:280px;}
.content-header{padding:24px 32px;background:var(--bg-card);border-bottom:1px solid var(--border);}
.header-info{display:flex;align-items:center;gap:12px;flex-wrap:wrap;}
.content-header h1{font-size:26px;font-weight:700;color:var(--primary);}
.version{padding:3px 9px;background:rgba(0,214,79,0.15);color:var(--primary);border-radius:4px;font-size:11px;font-weight:600;border:1px solid var(--primary);}
.fw-badge{padding:3px 9px;background:rgba(255,255,255,0.05);color:var(--text-secondary);border-radius:4px;font-size:11px;border:1px solid var(--border);}
.openapi-spec-badge{background:rgba(34,197,94,0.1);color:#22c55e;border-color:rgba(34,197,94,0.3);}
.content-body{flex:1;overflow-y:auto;padding:24px 32px;}

/* DOC SECTIONS */
.doc-section{background:var(--bg-card);border:1px solid var(--border);border-radius:8px;padding:24px;margin-bottom:20px;}
.section-header{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:700;color:var(--primary);margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--border);}
.section-desc{font-size:13px;color:var(--text-secondary);margin-bottom:12px;}
.section-label{font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin:12px 0 6px;}
.section-label:first-child{margin-top:0;}
.sub-heading{font-size:13px;font-weight:700;color:var(--text-secondary);margin:16px 0 8px;text-transform:uppercase;letter-spacing:0.5px;}
.sub-heading:first-child{margin-top:0;}

/* OVERVIEW */
.overview-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;}
.ov-card{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:12px;}
.ov-card.full-width{grid-column:1/-1;}
.ov-label{display:block;font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;}
.ov-value{font-size:13px;color:var(--text);}
.ov-url{font-family:'Courier New',monospace;font-size:13px;color:var(--primary);}
.ov-link{color:var(--primary);font-size:13px;text-decoration:none;}
.ov-link:hover{text-decoration:underline;}
.version-badge{background:rgba(0,214,79,0.15);color:var(--primary);padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;border:1px solid var(--primary);}
.status-active{color:#10b981;font-weight:600;}.status-beta{color:#f59e0b;font-weight:600;}.status-deprecated{color:#ef4444;font-weight:600;}
.env-list{display:flex;flex-direction:column;gap:6px;margin-top:4px;}
.env-item{display:flex;align-items:center;gap:10px;}
.env-name{font-size:11px;font-weight:600;color:var(--text-muted);text-transform:uppercase;min-width:80px;}
.env-url{font-family:monospace;font-size:12px;color:var(--primary);}

/* BUILT-IN DOCS NOTICE */
.builtin-docs-notice{margin-top:16px;padding:14px 16px;background:rgba(0,214,79,0.06);border:1px solid rgba(0,214,79,0.25);border-radius:6px;display:flex;gap:12px;align-items:flex-start;}
.builtin-docs-notice svg{flex-shrink:0;margin-top:2px;color:var(--primary);}
.builtin-docs-notice strong{font-size:13px;color:var(--primary);display:block;margin-bottom:4px;}
.builtin-docs-notice p{font-size:12px;color:var(--text-secondary);margin-bottom:10px;}
.builtin-docs-links{display:flex;flex-wrap:wrap;gap:8px;}
.builtin-doc-link{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:5px;text-decoration:none;border:1px solid var(--border);background:var(--bg);transition:all 0.15s;}
.builtin-doc-link:hover{border-color:var(--primary);background:rgba(0,214,79,0.08);}
.builtin-doc-link code{font-family:monospace;font-size:11px;color:var(--primary);}
.builtin-doc-link .link-label{font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;padding:2px 6px;background:var(--bg-hover);border-radius:3px;}
.auth-detail-item.full-width{grid-column:1/-1;}

/* AUTH */
.auth-methods{display:flex;flex-direction:column;gap:12px;}
.auth-method{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:16px;}
.auth-method-title{font-size:13px;font-weight:700;color:var(--text);margin-bottom:12px;}
.auth-detail-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;margin-bottom:10px;}
.auth-detail-item{display:flex;flex-direction:column;gap:2px;}
.ad-label{font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;}
.ad-val{font-size:12px;color:var(--text-secondary);}
.ad-code{font-family:'Courier New',monospace;font-size:11px;color:var(--primary);background:var(--bg-hover);padding:2px 6px;border-radius:3px;}
.scope-badge{display:inline-block;padding:2px 8px;background:rgba(0,214,79,0.1);color:var(--primary);border:1px solid rgba(0,214,79,0.3);border-radius:4px;font-size:10px;font-weight:600;margin:2px;}
.auth-errors{margin-top:16px;padding-top:16px;border-top:1px solid var(--border);}
.error-item{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid rgba(34,34,34,0.5);}
.err-code{font-size:12px;font-weight:700;color:#ef4444;min-width:30px;}
.err-desc{font-size:12px;color:var(--text-secondary);}

/* RATE LIMIT */
.rl-tiers{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px;}
.rl-tier{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:10px 14px;display:flex;flex-direction:column;gap:4px;}
.rl-tier-name{font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;}
.rl-tier-limit{font-size:14px;font-weight:700;color:var(--primary);}
.rl-headers{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;}

/* WEBHOOKS */
.webhook-events{display:flex;flex-direction:column;gap:8px;margin-bottom:12px;}
.webhook-event{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:12px;}
.we-name{margin-bottom:4px;}.we-name code{font-family:monospace;color:var(--primary);}
.we-desc{font-size:12px;color:var(--text-secondary);}
.we-trigger{font-size:11px;color:var(--text-muted);margin-top:4px;}

/* DATA MODELS */
.models-grid{display:flex;flex-direction:column;gap:12px;}
.model-card{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:16px;}
.model-name{font-size:14px;font-weight:700;color:var(--primary);margin-bottom:4px;}
.model-source{font-size:11px;color:var(--text-muted);margin-bottom:10px;font-family:monospace;}

/* STATUS CODES */
.code-ok{color:#10b981;font-weight:700;}.code-err{color:#ef4444;font-weight:700;}

/* ENDPOINT SECTIONS */
.endpoint-section{margin-bottom:32px;}
.endpoint-section h2{font-size:18px;font-weight:600;color:var(--text);margin-bottom:16px;padding-bottom:10px;border-bottom:2px solid var(--border);display:flex;align-items:center;gap:10px;}
.group-count{background:var(--border);color:var(--text-muted);padding:2px 8px;border-radius:10px;font-size:12px;font-weight:600;}
.endpoint{background:var(--bg-card);border:1px solid var(--border);border-radius:8px;padding:20px;margin-bottom:16px;transition:all 0.25s;cursor:pointer;}
.endpoint:hover{border-color:var(--primary);box-shadow:0 0 0 1px var(--primary),0 4px 16px rgba(0,214,79,0.12);transform:translateX(-2px);}
.endpoint.selected{border-color:var(--primary);background:var(--bg-hover);box-shadow:0 0 0 1px var(--primary);}
.endpoint-header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px;}
.endpoint-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.endpoint-path{background:var(--bg);color:var(--primary);padding:5px 10px;border-radius:4px;font-family:'Courier New',monospace;font-size:13px;font-weight:600;}
.endpoint-meta-right{font-size:10px;color:var(--text-muted);font-family:monospace;}
.operation-id{font-size:10px;color:var(--text-muted);}
.auth-badge-ep{padding:2px 8px;background:rgba(239,68,68,0.15);color:#ef4444;border:1px solid rgba(239,68,68,0.3);border-radius:4px;font-size:10px;font-weight:700;}
.deprecated-badge{padding:2px 8px;background:rgba(245,158,11,0.15);color:#f59e0b;border:1px solid rgba(245,158,11,0.3);border-radius:4px;font-size:10px;font-weight:700;}
.beta-badge{padding:2px 8px;background:rgba(139,92,246,0.15);color:#8b5cf6;border:1px solid rgba(139,92,246,0.3);border-radius:4px;font-size:10px;font-weight:700;}
.endpoint-summary{font-size:14px;font-weight:600;color:var(--text);margin-bottom:6px;}
.endpoint-description{font-size:12px;color:var(--text-secondary);margin-bottom:12px;}
.endpoint-details{margin-top:12px;}
.endpoint-preview-hint{margin-top:10px;padding-top:10px;border-top:1px solid var(--border);text-align:right;}
.hint-text{font-size:10px;color:var(--primary);font-weight:600;}

/* DETAIL SECTIONS */
.detail-section{margin-bottom:8px;border:1px solid var(--border);border-radius:4px;overflow:hidden;}
.detail-section summary{padding:10px 14px;background:rgba(0,214,79,0.06);cursor:pointer;font-weight:600;font-size:12px;color:var(--text-secondary);user-select:none;transition:all 0.15s;list-style:none;}
.detail-section summary::-webkit-details-marker{display:none;}
.detail-section summary:hover{background:rgba(0,214,79,0.12);color:var(--primary);}
.section-content{padding:14px;background:var(--bg);border-top:1px solid var(--border);}
.model-ref{font-size:10px;color:var(--primary);opacity:0.7;font-weight:400;margin-left:4px;font-family:monospace;}

/* SCHEMA TABLE */
.schema-table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px;}
.schema-table th{text-align:left;padding:7px 10px;background:rgba(0,214,79,0.08);color:var(--primary);font-weight:700;border:1px solid var(--border);}
.schema-table td{padding:7px 10px;border:1px solid var(--border);color:var(--text-secondary);vertical-align:top;}
.schema-table tr:hover td{background:var(--bg-hover);}
.schema-table code{background:var(--bg-card);padding:1px 4px;border-radius:3px;font-family:monospace;color:var(--primary);}
.req-yes{color:#10b981;font-weight:700;font-size:10px;}.req-no{color:var(--text-muted);font-size:10px;}
.req-cond{color:#f59e0b;font-weight:700;font-size:10px;cursor:help;border-bottom:1px dashed #f59e0b;}
.ex-val{color:var(--text-muted);font-size:10px;font-family:monospace;background:var(--bg-hover);padding:1px 4px;border-radius:3px;margin-left:4px;}

/* RESPONSES */
.response-item{margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--border);}
.response-item:last-child{margin-bottom:0;padding-bottom:0;border-bottom:none;}
.response-code{display:block;color:var(--primary);font-size:13px;font-weight:700;margin-bottom:3px;}
.error-code{color:#ef4444!important;}
.response-desc{font-size:12px;color:var(--text-secondary);margin:0 0 8px;}
.code-lang-label{font-size:10px;color:var(--text-muted);font-weight:700;text-transform:uppercase;margin:10px 0 4px;}
.code-lang-label:first-child{margin-top:0;}

/* JSON BLOCKS */
pre.json{background:var(--bg-card);color:var(--primary);padding:12px;border-radius:4px;font-family:'Courier New',monospace;font-size:11px;overflow-x:auto;line-height:1.5;margin:4px 0;border:1px solid var(--border);white-space:pre-wrap;word-break:break-word;}

/* CODE PANEL */
.code-panel{display:flex;flex-direction:column;height:100%;}
.code-panel-header{padding:14px 18px;background:var(--bg);border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;}
.code-panel-header h3{font-size:13px;font-weight:600;color:var(--primary);}
.copy-code-btn{padding:5px 10px;background:var(--primary);border:none;color:#000;border-radius:4px;cursor:pointer;font-size:11px;font-weight:700;transition:all 0.2s;}
.copy-code-btn:hover{background:var(--primary-dark);}
.code-panel-content{flex:1;overflow:auto;padding:16px;background:var(--bg);}
.code-panel-content pre{background:var(--bg-card);color:var(--primary);padding:14px;border-radius:6px;font-family:'Courier New',monospace;font-size:11px;overflow-x:auto;line-height:1.6;margin:0;border:1px solid var(--border);white-space:pre-wrap;word-break:break-all;}

.int-badge{padding:2px 8px;background:rgba(128,128,128,0.15);color:#808080;border:1px solid rgba(128,128,128,0.3);border-radius:4px;font-size:10px;font-weight:700;}
.endpoint-meta-line{margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;}
.meta-chip{font-size:10px;color:var(--text-muted);background:var(--bg);border:1px solid var(--border);padding:1px 7px;border-radius:4px;font-family:monospace;}
.tag-chip{font-size:10px;color:var(--primary);background:rgba(0,214,79,0.08);border:1px solid rgba(0,214,79,0.2);padding:1px 7px;border-radius:4px;}
.c-pill{display:inline-block;background:rgba(0,214,79,0.08);color:var(--text-secondary);border:1px solid rgba(0,214,79,0.2);border-radius:3px;padding:1px 5px;font-size:10px;font-family:monospace;margin:1px;}
.param-validation{font-size:10px;color:#f59e0b;margin-top:3px;}
.model-rels{margin-top:10px;padding-top:10px;border-top:1px solid var(--border);}
.rels-title{font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px;}
.rel-item{display:inline-flex;align-items:center;gap:6px;margin:2px 4px 2px 0;}
.rel-type{font-size:10px;font-weight:700;color:#8b5cf6;background:rgba(139,92,246,0.1);padding:1px 6px;border-radius:3px;}
.model-type-badge{font-size:9px;color:var(--text-muted);background:var(--bg);border:1px solid var(--border);padding:1px 6px;border-radius:3px;font-weight:400;font-family:monospace;}

/* TESTING FLOW */
.tf-steps{display:flex;flex-direction:column;gap:12px;}
.tf-step{display:flex;gap:14px;align-items:flex-start;}
.tf-step-num{width:28px;height:28px;min-width:28px;border-radius:50%;background:var(--primary);color:#000;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:2px;}
.tf-step-body{flex:1;background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:12px;}
.tf-step-title{font-size:13px;font-weight:700;color:var(--text);margin-bottom:6px;}
.tf-step-req{display:flex;align-items:center;gap:8px;margin-bottom:6px;}
.tf-step-req code{font-family:monospace;font-size:12px;color:var(--primary);}
.tf-step-desc{font-size:12px;color:var(--text-secondary);margin-bottom:8px;}
.tf-body{margin-top:8px;}
.tf-note{font-size:11px;color:#f59e0b;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:4px;padding:6px 10px;margin-top:8px;}

/* BUSINESS RULES */
.business-rules-list{list-style:none;display:flex;flex-direction:column;gap:6px;}
.br-item{font-size:12px;color:var(--text-secondary);padding:6px 10px;background:rgba(245,158,11,0.06);border:1px solid rgba(245,158,11,0.15);border-radius:4px;}

/* STATE TRANSITIONS */
.state-transitions{display:flex;flex-direction:column;gap:6px;}
.state-transition{display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--bg);border:1px solid var(--border);border-radius:4px;}
.state-from{font-size:12px;font-weight:600;color:#f59e0b;background:rgba(245,158,11,0.1);padding:2px 8px;border-radius:3px;}
.state-arrow{color:var(--text-muted);font-size:14px;}
.state-to{font-size:12px;font-weight:600;color:#10b981;background:rgba(16,185,129,0.1);padding:2px 8px;border-radius:3px;}
.state-action{font-size:11px;color:var(--text-muted);font-family:monospace;margin-left:auto;}

/* CONDITIONAL FIELDS */
.conditional-fields{margin-top:12px;padding-top:12px;border-top:1px solid var(--border);}
.cond-field{font-size:12px;color:var(--text-secondary);padding:4px 0;}
.cond-field code{color:#f59e0b;}

/* FILE UPLOAD */
.file-upload-notice{font-size:12px;color:#3b82f6;background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.2);border-radius:4px;padding:8px 12px;margin-bottom:10px;}

::-webkit-scrollbar{width:6px;height:6px;}
::-webkit-scrollbar-track{background:var(--bg);}
::-webkit-scrollbar-thumb{background:var(--border);border-radius:3px;}
::-webkit-scrollbar-thumb:hover{background:var(--primary);}
</style>
</head>
<body>
<div class="layout">

  <div class="sidebar">
    ${sidebarHtml}
  </div>

  <div class="content-area">
    <div class="content-left">
      <div class="content-header">
        <div class="header-info">
          <h1>${esc(info.title||"API Documentation")}</h1>
          <span class="version">v${esc(info.version||"1.0.0")}</span>
          ${info.fromOpenApiSpec
            ? `<span class="fw-badge openapi-spec-badge">✅ OpenAPI Spec · ${esc(info.openApiSpecFile||"openapi.json")} · 100% accuracy</span>`
            : (info.framework&&info.framework.name?`<span class="fw-badge">${esc(info.framework.name)} ${info.framework.language?`(${esc(info.framework.language)})`:""}${info.framework.confidence?` · ${info.framework.confidence}% confidence`:""}</span>`:"")
          }
        </div>
      </div>
      <div class="content-body">
        ${mainContent}
      </div>
    </div>

    <div class="content-right">
      <div class="code-panel">
        <div class="code-panel-header">
          <h3>Code Example</h3>
          <button class="copy-code-btn" onclick="copyCodePanel()">&#128203; Copy</button>
        </div>
        <div class="code-panel-content">
          <pre id="code-display">${esc(defaultCode)}</pre>
        </div>
      </div>
    </div>
  </div>

</div>
<script>
const allCodes = {};
${apiDocs.map(api=>{
  const examples = { curl:makeCurl(api,baseUrl), python:api.codeExamples?.python||makePython(api,baseUrl), js:api.codeExamples?.javascript||makeFetch(api,baseUrl) };
  return `allCodes["${api._id}"] = ${JSON.stringify(examples)};`;
}).join("\n")}

function showEndpointCode(id) {
  const codes = allCodes[id];
  if(!codes) return;
  document.getElementById("code-display").textContent = codes.curl;
  document.querySelectorAll(".endpoint").forEach(e=>e.classList.remove("selected"));
  document.querySelectorAll(".nav-item a, .doc-nav-item a").forEach(a=>a.classList.remove("active"));
  const el = document.getElementById(id);
  if(el) { el.classList.add("selected"); el.scrollIntoView({behavior:"smooth",block:"nearest"}); }
  const link = document.querySelector(\`a[href="#\${id}"]\`);
  if(link) link.classList.add("active");
}
function scrollToSection(id) {
  const el = document.getElementById(id);
  if(el) el.scrollIntoView({behavior:"smooth"});
  document.querySelectorAll(".doc-nav-item a").forEach(a=>a.classList.remove("active"));
  const link = document.querySelector(\`a[href="#\${id}"]\`);
  if(link) link.classList.add("active");
}
function filterSidebar(q) {
  const lq=q.toLowerCase();
  document.querySelectorAll(".nav-item").forEach(item=>{
    item.style.display=item.textContent.toLowerCase().includes(lq)?"":" none";
  });
  if(q) {
    document.querySelectorAll(".menu-group").forEach(g=>{
      const vis=[...g.querySelectorAll(".nav-item")].some(i=>i.style.display!=="none");
      if(vis){const l=g.querySelector(".group-items");const a=g.querySelector(".toggle-arrow");if(l)l.classList.add("show");if(a)a.classList.add("open");}
    });
  }
}
function toggleGroup(idx) {
  const list=document.getElementById("items-"+idx);
  const arrow=document.getElementById("arrow-"+idx);
  if(list)list.classList.toggle("show");
  if(arrow)arrow.classList.toggle("open");
}
function copyCodePanel() {
  const text=document.getElementById("code-display").textContent;
  navigator.clipboard.writeText(text).then(()=>{
    const btn=document.querySelector(".copy-code-btn");
    btn.textContent="✓ Copied!";
    setTimeout(()=>{btn.textContent="\\u{1F4CB} Copy";},2000);
  });
}
document.addEventListener("DOMContentLoaded",()=>{
  const first=document.querySelector(".endpoint");
  if(first) showEndpointCode(first.id);
});
</script>
</body>
</html>`;

  const outDir = path.join(__dirname,"../output");
  if(!fs.existsSync(outDir)) fs.mkdirSync(outDir,{recursive:true});
  fs.writeFileSync(path.join(outDir,"index.html"),html,"utf8");
  console.log("✅ HTML documentation generated → output/index.html");
  return html;
}

module.exports = { generateHTML, makeCurl, makePython, makeFetch };
