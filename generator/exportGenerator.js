"use strict";

function _smartParam(n) {
  const p = (n || '').toLowerCase().replace(/[{}_-]/g, '');
  if (p === 'id' || p.endsWith('id') || p === 'uuid') return '550e8400-e29b-41d4-a716-446655440000';
  if (p.includes('slug')) return 'my-resource-slug';
  if (p.includes('username') || p === 'user') return 'johndoe';
  if (p.includes('email')) return 'user@example.com';
  if (p.includes('token')) return 'abc123token';
  if (p.includes('name')) return 'example-name';
  if (p.includes('status')) return 'active';
  if (p.includes('version') || p === 'v') return 'v1';
  return n + '-example';
}
function _fillPath(p) {
  if (!p) return '/';
  return p.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_, n) => _smartParam(n))
           .replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, n) => _smartParam(n));
}
const fs      = require("fs");
const path    = require("path");
const archiver = require("archiver");

/* ─── helpers ────────────────────────────────────────────────────────── */

function has(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === "object") return Object.keys(v).length > 0;
  return false;
}

function methodColor(m) {
  const map = { GET:"#10b981", POST:"#3b82f6", PUT:"#f59e0b", DELETE:"#ef4444", PATCH:"#8b5cf6" };
  return map[(m||"GET").toUpperCase()] || "#10b981";
}

function nestBody(fields) {
  if (!Array.isArray(fields) || !fields.length) return null;
  const out = {};
  fields.forEach(f => {
    if (!f || !f.name) return;
    const parts = f.name.split(".");
    let cur = out;
    while (parts.length > 1) { const p = parts.shift(); cur[p] = cur[p] || {}; cur = cur[p]; }
    cur[parts[0]] = f.example !== undefined ? f.example : (f.type || "string");
  });
  return Object.keys(out).length ? out : null;
}

function responseDesc(code) {
  const map = { "200":"Success","201":"Created","204":"No Content","400":"Bad Request","401":"Unauthorized","403":"Forbidden","404":"Not Found","422":"Unprocessable Entity","429":"Rate Limit Exceeded","500":"Internal Server Error" };
  return map[String(code)] || "Response";
}

const outDir = path.join(__dirname, "../output");
function ensureOut() { if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true }); }

function makeCurlMd(api, baseUrl) {
  const url = (baseUrl||"http://localhost:4000") + _fillPath(api.path || "/");
  let cmd = `curl -X ${api.method||"GET"} "${url}"`;
  if (api.auth) cmd += ` \\\n  -H "Authorization: Bearer <token>"`;
  const body = nestBody((api.request && api.request.body) || []);
  if (body && ["POST","PUT","PATCH"].includes((api.method||"").toUpperCase())) {
    cmd += ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(body)}'`;
  }
  return cmd;
}

function makePythonMd(api, baseUrl) {
  const base = baseUrl || "http://localhost:4000";
  const method = (api.method||"get").toLowerCase();
  const body = nestBody((api.request && api.request.body) || []);
  const hasBody = body && ["post","put","patch"].includes(method);
  let code = `import requests\n\nheaders = {"Content-Type": "application/json"`;
  if (api.auth) code += `, "Authorization": "Bearer <token>"`;
  code += `}\n`;
  if (hasBody) code += `\npayload = ${JSON.stringify(body, null, 2)}\n`;
  code += `\nresponse = requests.${method}(\n    "${base}${_fillPath(api.path || "/")}"`;
  code += `,\n    headers=headers`;
  if (hasBody) code += `,\n    json=payload`;
  code += `\n)\nprint(response.json())`;
  return code;
}

/* ─── MARKDOWN ───────────────────────────────────────────────────────── */

function exportToMarkdown(apiDocs, framework, apiInfo) {
  ensureOut();
  apiInfo = apiInfo || {};
  const title   = apiInfo.title   || "API Documentation";
  const version = apiInfo.version || "1.0.0";
  const desc    = apiInfo.description ? (Array.isArray(apiInfo.description) ? apiInfo.description.join(" ") : apiInfo.description) : "Generated from source code.";
  const fw = framework || {};
  const contact = apiInfo.contact || {};
  const baseUrl = apiInfo.baseUrl || "http://localhost:4000";

  let md = `# ${title}\n\n`;
  md += `> **Version:** ${version}  |  **Framework:** ${fw.name||"Unknown"} ${fw.language?`(${fw.language})`:""}  |  **Generated:** ${new Date().toISOString().split("T")[0]}\n\n`;
  md += `${desc}\n\n`;

  // TOC
  md += `## Table of Contents\n\n`;
  md += `- [API Overview](#api-overview)\n`;
  if(apiInfo.auth&&apiInfo.auth.methods&&apiInfo.auth.methods.length) md += `- [Authentication](#authentication)\n`;
  if(apiInfo.globalHeaders&&(apiInfo.globalHeaders.request||[]).length) md += `- [Global Headers](#global-headers)\n`;
  if(apiInfo.pagination&&apiInfo.pagination.detected) md += `- [Pagination](#pagination)\n`;
  if(apiInfo.rateLimiting&&apiInfo.rateLimiting.detected) md += `- [Rate Limiting](#rate-limiting)\n`;
  if(apiInfo.webhooks&&apiInfo.webhooks.detected) md += `- [Webhooks](#webhooks)\n`;
  if(apiInfo.dataModels&&apiInfo.dataModels.length) md += `- [Data Models](#data-models)\n`;
  md += `- [HTTP Status Codes](#http-status-codes)\n`;
  md += `- [Endpoints](#endpoints)\n`;

  const groups = {};
  apiDocs.forEach(api => { const g = api.group || "General"; groups[g] = groups[g] || []; groups[g].push(api); });
  Object.entries(groups).forEach(([g]) => { md += `  - [${g}](#${g.toLowerCase().replace(/\s+/g,"-")})\n`; });
  md += "\n---\n\n";

  // 1. API OVERVIEW
  md += `## API Overview\n\n`;
  md += `| Field | Value |\n|-------|-------|\n`;
  md += `| **API Name** | ${title} |\n`;
  md += `| **Version** | ${version} |\n`;
  md += `| **Base URL** | \`${baseUrl}\` |\n`;
  md += `| **Status** | ${apiInfo.status||"active"} |\n`;
  md += `| **Last Updated** | ${apiInfo.lastUpdated||new Date().toISOString().split("T")[0]} |\n`;
  if(apiInfo.license) md += `| **License** | ${apiInfo.license} |\n`;
  if(contact.email) md += `| **Contact** | ${contact.email} |\n`;
  if(contact.website) md += `| **Website** | ${contact.website} |\n`;
  if(contact.repository) md += `| **Repository** | ${contact.repository} |\n`;
  md += `\n`;
  if(apiInfo.environments&&Object.keys(apiInfo.environments).length) {
    md += `### Environments\n\n| Environment | URL |\n|-------------|-----|\n`;
    Object.entries(apiInfo.environments).forEach(([k,v]) => { md += `| ${k} | \`${v}\` |\n`; });
    md += `\n`;
  }

  // 2. AUTHENTICATION
  if(apiInfo.auth&&apiInfo.auth.methods&&apiInfo.auth.methods.length) {
    md += `## Authentication\n\n`;
    apiInfo.auth.methods.forEach(m => {
      md += `### ${m.type}\n\n`;
      if(m.type==="Bearer Token") {
        md += `- **Location:** Request Header\n- **Header:** \`Authorization\`\n- **Format:** \`Authorization: Bearer <token>\`\n`;
        if(m.tokenType) md += `- **Token Type:** ${m.tokenType}\n`;
        if(m.tokenExpiry) md += `- **Expiry:** ${m.tokenExpiry}\n`;
        if(m.howToObtain) md += `- **Obtain Token:** \`${m.howToObtain}\`\n`;
        if(m.scopesAvailable) md += `- **Scopes:** ${m.scopesAvailable.join(", ")}\n`;
        md += `\n\`\`\`\nAuthorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...\n\`\`\`\n\n`;
      } else if(m.type==="API Key") {
        md += `- **Location:** Header or Query Parameter\n- **Header Format:** \`X-API-Key: <key>\`\n- **Query Format:** \`?api_key=<key>\`\n\n`;
      } else if(m.type==="OAuth 2.0") {
        if(m.authorizationUrl) md += `- **Authorization URL:** \`${m.authorizationUrl}\`\n`;
        if(m.tokenUrl) md += `- **Token URL:** \`${m.tokenUrl}\`\n`;
        if(m.supportedFlows) md += `- **Flows:** ${m.supportedFlows.join(", ")}\n`;
        md += `\n`;
      }
    });
    if(apiInfo.auth.errors&&apiInfo.auth.errors.length) {
      md += `### Authentication Errors\n\n| Code | Description |\n|------|-------------|\n`;
      apiInfo.auth.errors.forEach(e => { md += `| ${e.code} | ${e.description} |\n`; });
      md += `\n`;
    }
  }

  // 3. GLOBAL HEADERS
  if(apiInfo.globalHeaders&&(apiInfo.globalHeaders.request||[]).length) {
    md += `## Global Headers\n\n### Request Headers\n\n| Header | Format | Required | Description |\n|--------|--------|----------|-------------|\n`;
    (apiInfo.globalHeaders.request||[]).forEach(h => { md += `| \`${h.name}\` | ${h.format||""} | ${h.required||"Optional"} | ${h.description||""} |\n`; });
    md += `\n`;
    if((apiInfo.globalHeaders.response||[]).length) {
      md += `### Response Headers\n\n| Header | Description |\n|--------|-------------|\n`;
      (apiInfo.globalHeaders.response||[]).forEach(h => { md += `| \`${h.name}\` | ${h.description||""} |\n`; });
      md += `\n`;
    }
  }

  // 4. PAGINATION
  if(apiInfo.pagination&&apiInfo.pagination.detected) {
    md += `## Pagination\n\nType: **${apiInfo.pagination.type||"page-based"}**\n\n`;
    if((apiInfo.pagination.parameters||[]).length) {
      md += `### Parameters\n\n| Name | Type | Default | Description |\n|------|------|---------|-------------|\n`;
      apiInfo.pagination.parameters.forEach(p => { md += `| \`${p.name}\` | ${p.type||"string"} | ${p.default||"-"} | ${p.description||""} |\n`; });
      md += `\n`;
    }
    if(apiInfo.pagination.responseStructure) {
      md += `### Response Structure\n\n\`\`\`json\n${JSON.stringify(apiInfo.pagination.responseStructure,null,2)}\n\`\`\`\n\n`;
    }
  }

  // 5. RATE LIMITING
  if(apiInfo.rateLimiting&&apiInfo.rateLimiting.detected) {
    md += `## Rate Limiting\n\n`;
    if((apiInfo.rateLimiting.tiers||[]).length) {
      md += `| Tier | Limit | Window |\n|------|-------|--------|\n`;
      apiInfo.rateLimiting.tiers.forEach(t => { md += `| ${t.tier} | ${t.limit} requests | ${t.window} |\n`; });
      md += `\n`;
    }
    if((apiInfo.rateLimiting.headers||[]).length) {
      md += `**Rate Limit Headers:** ${apiInfo.rateLimiting.headers.map(h=>`\`${h}\``).join(", ")}\n\n`;
    }
  }

  // 6. WEBHOOKS
  if(apiInfo.webhooks&&apiInfo.webhooks.detected) {
    md += `## Webhooks\n\n`;
    if((apiInfo.webhooks.events||[]).length) {
      md += `### Events\n\n| Event | Description | Trigger |\n|-------|-------------|--------|\n`;
      apiInfo.webhooks.events.forEach(e => { md += `| \`${e.event}\` | ${e.description||""} | ${e.trigger||""} |\n`; });
      md += `\n`;
    }
    if(apiInfo.webhooks.payloadStructure) {
      md += `### Payload Structure\n\n\`\`\`json\n${JSON.stringify(apiInfo.webhooks.payloadStructure,null,2)}\n\`\`\`\n\n`;
    }
    if(apiInfo.webhooks.retryPolicy) md += `### Retry Policy\n\n${Object.entries(apiInfo.webhooks.retryPolicy).map(([k,v])=>`- **${k}:** ${v}`).join("\n")}\n\n`;
  }

  // 7. DATA MODELS
  if(apiInfo.dataModels&&apiInfo.dataModels.length) {
    md += `## Data Models\n\n`;
    apiInfo.dataModels.forEach(m => {
      md += `### ${m.name}\n\n`;
      if(m.source) md += `> Source: \`${m.source}\`\n\n`;
      md += `| Field | Type | Required | Nullable |\n|-------|------|----------|----------|\n`;
      (m.fields||[]).forEach(f => { md += `| \`${f.name}\` | ${f.type||"string"} | ${f.required!==false?"Yes":"No"} | ${f.nullable?"Yes":"No"} |\n`; });
      md += `\n`;
    });
  }

  // 8. STATUS CODES
  md += `## HTTP Status Codes\n\n| Code | Name | When to Expect |\n|------|------|----------------|\n`;
  [["200","OK","GET, PUT success"],["201","Created","POST success"],["204","No Content","DELETE success"],["400","Bad Request","Validation failures"],["401","Unauthorized","Missing/invalid token"],["403","Forbidden","Insufficient permissions"],["404","Not Found","Invalid ID"],["409","Conflict","State violation"],["422","Unprocessable Entity","Business rules"],["429","Too Many Requests","Rate limit exceeded"],["500","Internal Error","Unexpected failure"],["503","Service Unavailable","Maintenance"]].forEach(([c,n,w]) => { md += `| ${c} | ${n} | ${w} |\n`; });
  md += "\n";

  // 9. ENDPOINTS
  md += `## Endpoints\n\n`;
  Object.entries(groups).forEach(([g, apis]) => {
    md += `### ${g}\n\n`;
    apis.forEach(api => {
      const req = api.request || {};
      const responses = api.responses && api.responses.length ? api.responses : [{ code:"200", description:"Success", schema:{} }];
      const bodyObj = has(req.body) ? nestBody(req.body) : null;

      md += `#### \`${api.method} ${api.path}\`\n\n`;
      if(api.summary) md += `**${api.summary}**\n\n`;
      if(api.description) md += `${api.description}\n\n`;
      if(api.auth) md += `> 🔐 **Authentication Required**\n\n`;

      if(has(req.pathParams)) {
        md += `**Path Parameters**\n\n| Name | Type | Required | Description |\n|------|------|----------|-------------|\n`;
        req.pathParams.forEach(p => { md += `| \`${p.name}\` | ${p.type||"string"} | Yes | ${p.description||p.example||""} |\n`; });
        md += "\n";
      }
      if(has(req.queryParams)) {
        md += `**Query Parameters**\n\n| Name | Type | Required | Default | Description |\n|------|------|----------|---------|-------------|\n`;
        req.queryParams.forEach(p => { md += `| \`${p.name}\` | ${p.type||"string"} | ${p.required?"Yes":"No"} | ${p.default!==undefined?p.default:"-"} | ${p.description||""} |\n`; });
        md += "\n";
      }
      if(bodyObj&&["POST","PUT","PATCH"].includes((api.method||"").toUpperCase())) {
        md += `**Request Body** (\`application/json\`)\n\n\`\`\`json\n${JSON.stringify(bodyObj,null,2)}\n\`\`\`\n\n`;
      }

      md += `**Responses**\n\n`;
      responses.forEach(r => {
        const code = String(r.code||r.status||"200");
        md += `- **${code}** ${r.description||responseDesc(code)}\n`;
        if(has(r.schema)) md += `\`\`\`json\n${JSON.stringify(r.schema,null,2)}\n\`\`\`\n`;
      });
      md += "\n";

      md += `**cURL Example**\n\n\`\`\`bash\n${makeCurlMd(api, baseUrl)}\n\`\`\`\n\n`;
      md += `**Python Example**\n\n\`\`\`python\n${makePythonMd(api, baseUrl)}\n\`\`\`\n\n`;
      md += "---\n\n";
    });
  });

  const filePath = path.join(outDir, "api-documentation.md");
  fs.writeFileSync(filePath, md, "utf8");
  console.log("✅ Markdown generated → output/api-documentation.md");
  return filePath;
}

/* ─── OPENAPI JSON ───────────────────────────────────────────────────── */

function exportToOpenAPI(apiDocs, framework, apiInfo) {
  ensureOut();
  apiInfo = apiInfo || {};
  const title   = apiInfo.title   || "API Documentation";
  const version = apiInfo.version || "1.0.0";
  const baseUrl = apiInfo.baseUrl || "http://localhost:4000";

  const spec = {
    openapi: "3.0.3",
    info: {
      title,
      version,
      description: apiInfo.description
        ? (Array.isArray(apiInfo.description) ? apiInfo.description.join(" ") : apiInfo.description)
        : "Auto-generated API documentation",
      "x-generated-by": "Smart API Doc Generator",
      "x-generated-at": new Date().toISOString(),
      "x-framework": framework ? `${framework.name} (${framework.language})` : "Unknown"
    },
    servers: [{ url: baseUrl, description: "API Server" }],
    paths: {},
    components: { schemas: {}, securitySchemes: {} }
  };

  // Add security if any auth found
  if (apiDocs.some(a => a.auth)) {
    spec.components.securitySchemes.bearerAuth = { type:"http", scheme:"bearer", bearerFormat:"JWT" };
  }

  const groups = {};
  apiDocs.forEach(api => { const g = api.group || "General"; groups[g] = groups[g] || []; groups[g].push(api); });

  apiDocs.forEach(api => {
    const pathKey = api.path.replace(/:([^/]+)/g, "{$1}");
    if (!spec.paths[pathKey]) spec.paths[pathKey] = {};
    const method = (api.method || "GET").toLowerCase();

    const req = api.request || {};
    const params = [];

    if (has(req.pathParams)) {
      req.pathParams.forEach(p => params.push({ name:p.name, in:"path", required:true, schema:{ type:p.type||"string" }, description:p.description||"" }));
    }
    if (has(req.queryParams)) {
      req.queryParams.forEach(p => params.push({ name:p.name, in:"query", required:!!p.required, schema:{ type:p.type||"string" }, description:p.description||"" }));
    }

    const op = {
      tags: [api.group || "General"],
      summary: api.summary || `${api.method} ${api.path}`,
      description: api.description || "",
      operationId: `${method}${pathKey.replace(/[^a-zA-Z0-9]/g,"_")}`,
      parameters: params.length ? params : undefined
    };

    if (api.auth) op.security = [{ bearerAuth: [] }];

    // Request body
    const bodyObj = has(req.body) ? nestBody(req.body) : null;
    if (bodyObj && ["post","put","patch"].includes(method)) {
      const props = {};
      Object.entries(bodyObj).forEach(([k,v]) => {
        props[k] = { type: typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string" };
      });
      op.requestBody = {
        required: true,
        content: { "application/json": { schema: { type:"object", properties: props } } }
      };
    }

    // Responses
    op.responses = {};
    const responses = api.responses && api.responses.length ? api.responses : [{ code:"200", description:"Success", schema:{} }];
    responses.forEach(r => {
      const code = String(r.code || r.status || "200");
      const s = r.schema && has(r.schema) ? r.schema : null;
      op.responses[code] = {
        description: r.description || responseDesc(code),
        content: s ? { "application/json": { schema: { type:"object", properties: Object.fromEntries(Object.entries(s).map(([k,v]) => [k, { type: typeof v === "string" ? v : "string" }])) } } } : undefined
      };
    });

    spec.paths[pathKey][method] = op;
  });

  const filePath = path.join(outDir, "openapi.json");
  fs.writeFileSync(filePath, JSON.stringify(spec, null, 2), "utf8");
  console.log("✅ OpenAPI spec generated → output/openapi.json");
  return filePath;
}

/* ─── PDF (via HTML + puppeteer) ─────────────────────────────────────── */

async function exportToPDF(apiDocs, framework, apiInfo) {
  ensureOut();
  console.log("📄 Generating PDF documentation...");

  // Generate a print-friendly HTML
  const title   = (apiInfo && apiInfo.title)   || "API Documentation";
  const version = (apiInfo && apiInfo.version) || "1.0.0";
  const desc    = apiInfo && apiInfo.description ? (Array.isArray(apiInfo.description) ? apiInfo.description.join(" ") : apiInfo.description) : "";
  const fw = framework || {};
  const baseUrl = (apiInfo && apiInfo.baseUrl) || "http://localhost:4000";

  const groups = {};
  apiDocs.forEach(api => { const g = api.group || "General"; groups[g] = groups[g] || []; groups[g].push(api); });

  let body = "";
  Object.entries(groups).forEach(([g, apis]) => {
    body += `<div class="group-title">${g}</div>`;
    apis.forEach(api => {
      const req = api.request || {};
      const responses = api.responses && api.responses.length ? api.responses : [{ code:"200", description:"Success", schema:{} }];
      const bodyObj = has(req.body) ? nestBody(req.body) : null;
      const mc = methodColor(api.method);

      body += `<div class="endpoint">`;
      body += `<div class="ep-header"><span class="method" style="background:${mc}">${api.method}</span><span class="ep-path">${api.path}</span>${api.auth ? `<span class="auth-req">Auth Required</span>` : ""}</div>`;
      if (api.summary) body += `<p class="summary">${api.summary}</p>`;
      if (api.description) body += `<p class="ep-desc">${api.description}</p>`;

      if (has(req.pathParams)) {
        body += `<h4>Path Parameters</h4><table><tr><th>Name</th><th>Type</th><th>Required</th></tr>`;
        req.pathParams.forEach(p => { body += `<tr><td><code>${p.name}</code></td><td>${p.type||"string"}</td><td>Yes</td></tr>`; });
        body += `</table>`;
      }
      if (has(req.queryParams)) {
        body += `<h4>Query Parameters</h4><table><tr><th>Name</th><th>Type</th><th>Required</th></tr>`;
        req.queryParams.forEach(p => { body += `<tr><td><code>${p.name}</code></td><td>${p.type||"string"}</td><td>${p.required?"Yes":"No"}</td></tr>`; });
        body += `</table>`;
      }
      if (bodyObj && ["POST","PUT","PATCH"].includes((api.method||"").toUpperCase())) {
        body += `<h4>Request Body</h4><pre>${JSON.stringify(bodyObj, null, 2)}</pre>`;
      }
      body += `<h4>Responses</h4>`;
      responses.forEach(r => {
        const code = r.code || r.status || "200";
        body += `<div class="response"><span class="resp-code">${code}</span><span class="resp-desc">${r.description || responseDesc(String(code))}</span></div>`;
        if (has(r.schema)) body += `<pre>${JSON.stringify(r.schema, null, 2)}</pre>`;
      });
      body += `<h4>cURL Example</h4><pre>curl -X ${api.method} "${baseUrl + api.path}"${api.auth ? ` \\\n  -H "Authorization: Bearer <token>"` : ""}${bodyObj && ["POST","PUT","PATCH"].includes((api.method||"").toUpperCase()) ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(bodyObj)}'` : ""}</pre>`;
      body += `</div>`;
    });
  });

  const printHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${title}</title>
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; background: #fff; padding: 24px; font-size: 13px; }
h1 { font-size: 28px; color: #111; margin-bottom: 6px; }
.subtitle { color: #555; font-size: 14px; margin-bottom: 4px; }
.meta { font-size: 12px; color: #888; margin-bottom: 32px; }
.group-title { font-size: 18px; font-weight: 700; margin: 32px 0 16px; padding-bottom: 8px; border-bottom: 2px solid #e5e7eb; color: #111; }
.endpoint { border: 1px solid #e5e7eb; border-radius: 6px; padding: 20px; margin-bottom: 20px; page-break-inside: avoid; }
.ep-header { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.method { padding: 4px 10px; border-radius: 4px; color: #fff; font-size: 11px; font-weight: 700; }
.ep-path { font-family: monospace; font-size: 15px; font-weight: 600; color: #111; }
.auth-req { padding: 2px 8px; background: #fef2f2; color: #ef4444; border: 1px solid #fecaca; border-radius: 4px; font-size: 11px; }
.summary { font-weight: 600; color: #111; margin-bottom: 4px; }
.ep-desc { color: #555; margin-bottom: 12px; }
h4 { font-size: 12px; font-weight: 700; color: #888; text-transform: uppercase; letter-spacing: 0.5px; margin: 12px 0 6px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px; }
th { background: #f9fafb; padding: 8px 10px; text-align: left; border: 1px solid #e5e7eb; font-weight: 600; color: #374151; }
td { padding: 8px 10px; border: 1px solid #e5e7eb; color: #374151; }
code { background: #f3f4f6; padding: 2px 5px; border-radius: 3px; font-family: monospace; font-size: 11px; }
pre { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 4px; font-family: monospace; font-size: 11px; white-space: pre-wrap; word-break: break-all; margin: 6px 0; }
.response { display: flex; gap: 10px; align-items: center; margin-bottom: 4px; }
.resp-code { font-weight: 700; color: #059669; font-size: 13px; }
.resp-desc { color: #555; font-size: 12px; }
</style>
</head>
<body>
<h1>${title}</h1>
<p class="subtitle">Version: ${version} &nbsp;|&nbsp; Framework: ${fw.name || "Unknown"} ${fw.language ? `(${fw.language})` : ""}</p>
<p class="meta">Generated: ${new Date().toLocaleString()} &nbsp;|&nbsp; Total Endpoints: ${apiDocs.length}</p>
${body}
</body>
</html>`;

  const tempPath = path.join(outDir, "_temp_pdf.html");
  fs.writeFileSync(tempPath, printHtml, "utf8");

  let pdfPath = path.join(outDir, "api-documentation.pdf");

  try {
    const puppeteer = require("puppeteer");
    const browser = await puppeteer.launch({ headless: "new", args: ["--no-sandbox","--disable-setuid-sandbox"] });
    const page = await browser.newPage();
    await page.goto(`file://${tempPath}`, { waitUntil: "networkidle0" });
    await page.pdf({ path: pdfPath, format: "A4", margin: { top:"20mm", right:"15mm", bottom:"20mm", left:"15mm" }, printBackground: true });
    await browser.close();
    fs.unlinkSync(tempPath);
    console.log("✅ PDF generated → output/api-documentation.pdf");
  } catch(e) {
    console.warn("⚠️  Puppeteer not available, saving HTML as fallback:", e.message);
    fs.copyFileSync(tempPath, pdfPath.replace(".pdf", ".html"));
    fs.unlinkSync(tempPath);
    pdfPath = pdfPath.replace(".pdf", "-fallback.html");
    throw new Error("PDF generation requires puppeteer. Try downloading Markdown or DOCX instead.");
  }

  return pdfPath;
}

/* ─── DOCX ───────────────────────────────────────────────────────────── */

async function exportToDocx(apiDocs, framework, apiInfo) {
  ensureOut();
  console.log("📄 Generating DOCX documentation...");
  apiInfo = apiInfo || {};
  const title   = apiInfo.title   || "API Documentation";
  const version = apiInfo.version || "1.0.0";
  const fw = framework || {};

  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel,
    Table, TableRow, TableCell, WidthType, BorderStyle,
    ShadingType, AlignmentType, LevelFormat
  } = require("docx");

  const border = { style: BorderStyle.SINGLE, size: 1, color: "E5E7EB" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const cellMargins = { top: 80, bottom: 80, left: 120, right: 120 };

  function makeTable(headers, rows, colWidths) {
    const totalW = colWidths.reduce((a,b) => a+b, 0);
    const headerRow = new TableRow({
      children: headers.map((h, i) => new TableCell({
        borders,
        width: { size: colWidths[i], type: WidthType.DXA },
        margins: cellMargins,
        shading: { fill: "F0FDF4", type: ShadingType.CLEAR },
        children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20 })] })]
      }))
    });
    const dataRows = rows.map(row => new TableRow({
      children: row.map((cell, i) => new TableCell({
        borders,
        width: { size: colWidths[i], type: WidthType.DXA },
        margins: cellMargins,
        children: [new Paragraph({ children: [new TextRun({ text: String(cell || ""), size: 18 })] })]
      }))
    }));
    return new Table({ width: { size: totalW, type: WidthType.DXA }, columnWidths: colWidths, rows: [headerRow, ...dataRows] });
  }

  function codeBlock(text) {
    return new Paragraph({
      shading: { fill: "1A1A1A", type: ShadingType.CLEAR },
      indent: { left: 360 },
      spacing: { before: 80, after: 80 },
      children: [new TextRun({ text: text.substring(0, 3000), font: "Courier New", size: 17, color: "00D64F" })]
    });
  }

  const children = [];

  // Title page
  children.push(new Paragraph({
    heading: HeadingLevel.TITLE,
    spacing: { before: 480, after: 240 },
    children: [new TextRun({ text: title, bold: true, size: 56, color: "00D64F" })]
  }));
  children.push(new Paragraph({
    spacing: { after: 120 },
    children: [new TextRun({ text: `Version: ${version}  |  Framework: ${fw.name || "Unknown"} ${fw.language ? `(${fw.language})` : ""}`, size: 24, color: "6B7280" })]
  }));
  children.push(new Paragraph({
    spacing: { after: 480 },
    children: [new TextRun({ text: `Generated: ${new Date().toLocaleDateString()}  |  Total Endpoints: ${apiDocs.length}`, size: 22, color: "9CA3AF" })]
  }));

  if (apiInfo.description) {
    const d = Array.isArray(apiInfo.description) ? apiInfo.description.join(" ") : apiInfo.description;
    children.push(new Paragraph({ spacing: { before: 120, after: 240 }, children: [new TextRun({ text: d, size: 22, color: "374151" })] }));
  }

  // Auth section
  if (apiDocs.some(a => a.auth)) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 160 }, children: [new TextRun({ text: "Authentication", bold: true, size: 36 })] }));
    children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "Some endpoints require authentication via Bearer token.", size: 22, color: "374151" })] }));
    children.push(codeBlock("Authorization: Bearer <your-token>"));
  }

  // Error codes
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 160 }, children: [new TextRun({ text: "HTTP Status Codes", bold: true, size: 36 })] }));
  children.push(makeTable(
    ["Code", "Meaning", "When to Expect"],
    [["200","OK - Success","GET, PUT success"],["201","Created","POST success"],["204","No Content","DELETE success"],["400","Bad Request","Validation failed"],["401","Unauthorized","Missing/invalid token"],["403","Forbidden","Insufficient permissions"],["404","Not Found","Invalid ID"],["422","Unprocessable","Business rule violation"],["429","Rate Limited","Too many requests"],["500","Server Error","Unexpected failures"]],
    [1560, 3000, 4800]
  ));

  // Endpoints by group
  const groups = {};
  apiDocs.forEach(api => { const g = api.group || "General"; groups[g] = groups[g] || []; groups[g].push(api); });

  Object.entries(groups).forEach(([group, apis]) => {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 480, after: 200 }, children: [new TextRun({ text: group, bold: true, size: 40 })] }));

    apis.forEach(api => {
      const req = api.request || {};
      const responses = api.responses && api.responses.length ? api.responses : [{ code:"200", description:"Success" }];
      const bodyObj = has(req.body) ? nestBody(req.body) : null;
      const mc = methodColor(api.method);
      const baseUrl = (apiInfo && apiInfo.baseUrl) || "http://localhost:4000";

      // Endpoint heading
      children.push(new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 320, after: 120 },
        children: [
          new TextRun({ text: `${api.method}  `, bold: true, size: 28, color: mc.replace("#","") }),
          new TextRun({ text: api.path, bold: true, size: 28, font: "Courier New" }),
          ...(api.auth ? [new TextRun({ text: "  🔐", size: 22 })] : [])
        ]
      }));

      if (api.summary) children.push(new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: api.summary, bold: true, size: 22 })] }));
      if (api.description) children.push(new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: api.description, size: 21, color: "374151" })] }));

      // Path params
      if (has(req.pathParams)) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: "Path Parameters", bold: true, size: 24 })] }));
        children.push(makeTable(["Name","Type","Required","Description"], req.pathParams.map(p => [p.name, p.type||"string", "Yes", p.description||""]), [2000, 2000, 1600, 3760]));
      }

      // Query params
      if (has(req.queryParams)) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: "Query Parameters", bold: true, size: 24 })] }));
        children.push(makeTable(["Name","Type","Required","Description"], req.queryParams.map(p => [p.name, p.type||"string", p.required?"Yes":"No", p.description||""]), [2000, 2000, 1600, 3760]));
      }

      // Request body
      if (bodyObj && ["POST","PUT","PATCH"].includes((api.method||"").toUpperCase())) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: "Request Body", bold: true, size: 24 })] }));
        children.push(codeBlock(JSON.stringify(bodyObj, null, 2)));
      }

      // Responses
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: "Responses", bold: true, size: 24 })] }));
      children.push(makeTable(["Code","Description","Schema"], responses.map(r => {
        const code = String(r.code || r.status || "200");
        const sc = has(r.schema) ? JSON.stringify(r.schema).substring(0, 200) : "-";
        return [code, r.description || responseDesc(code), sc];
      }), [1200, 3600, 4560]));

      // cURL example
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: "cURL Example", bold: true, size: 24 })] }));
      let curlCmd = `curl -X ${api.method} "${baseUrl + api.path}"`;
      if (api.auth) curlCmd += ` \\\n  -H "Authorization: Bearer <token>"`;
      if (bodyObj && ["POST","PUT","PATCH"].includes((api.method||"").toUpperCase())) curlCmd += ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(bodyObj)}'`;
      children.push(codeBlock(curlCmd));
    });
  });

  const doc = new Document({
    styles: {
      default: { document: { run: { font: "Arial", size: 22 } } },
      paragraphStyles: [
        { id:"Heading1", name:"Heading 1", basedOn:"Normal", next:"Normal", quickFormat:true, run:{ size:40, bold:true, color:"111111" }, paragraph:{ spacing:{ before:480, after:200 }, outlineLevel:0 } },
        { id:"Heading2", name:"Heading 2", basedOn:"Normal", next:"Normal", quickFormat:true, run:{ size:30, bold:true, color:"111111" }, paragraph:{ spacing:{ before:320, after:120 }, outlineLevel:1 } },
        { id:"Heading3", name:"Heading 3", basedOn:"Normal", next:"Normal", quickFormat:true, run:{ size:25, bold:true, color:"374151" }, paragraph:{ spacing:{ before:200, after:80 }, outlineLevel:2 } },
      ]
    },
    sections: [{ properties: { page: { size: { width:12240, height:15840 }, margin: { top:1440, right:1440, bottom:1440, left:1440 } } }, children }]
  });

  const buf = await Packer.toBuffer(doc);
  const filePath = path.join(outDir, "api-documentation.docx");
  fs.writeFileSync(filePath, buf);
  console.log("✅ DOCX generated → output/api-documentation.docx");
  return filePath;
}

/* ─── ALL FORMATS ZIP ────────────────────────────────────────────────── */

async function exportAll(apiDocs, framework, apiInfo) {
  ensureOut();
  console.log("📦 Generating all formats...");

  // Generate all formats
  exportToMarkdown(apiDocs, framework, apiInfo);
  exportToOpenAPI(apiDocs, framework, apiInfo);
  try { await exportToDocx(apiDocs, framework, apiInfo); } catch(e) { console.warn("DOCX skipped:", e.message); }

  // Create zip
  const zipPath = path.join(outDir, "api-documentation-all.zip");
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", reject);
    output.on("close", resolve);
    archive.pipe(output);

    const filesToAdd = [
      { name:"api-documentation.md",   path:path.join(outDir,"api-documentation.md") },
      { name:"openapi.json",           path:path.join(outDir,"openapi.json") },
      { name:"api-documentation.docx", path:path.join(outDir,"api-documentation.docx") },
      { name:"index.html",             path:path.join(outDir,"index.html") }
    ];

    filesToAdd.forEach(f => { if (fs.existsSync(f.path)) archive.file(f.path, { name: f.name }); });
    archive.finalize();
  });

  console.log("✅ All-formats ZIP generated → output/api-documentation-all.zip");
  return zipPath;
}

module.exports = { exportToPDF, exportToDocx, exportToMarkdown, exportToOpenAPI, exportAll };
