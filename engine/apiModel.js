"use strict";
const { parseAnnotations } = require("./annotationParser");
const { extractFunctionBody } = require("./functionExtractor");
const { extractResponseSchemas } = require("./responseSchemaExtractor");
const { resolveRequestBodyFromDTO } = require("./bodyModelResolver");
const { extractRequestBodySchema } = require("./bodySchemaExtractor");

/* ---------- GROUP ---------- */
function inferGroupFromPath(fullPath) {
  const parts = (fullPath || "").split("/").filter(Boolean);
  const skip = new Set(["api", "v1", "v2", "v3", "api/v1", "api/v2"]);
  let idx = 0;
  while (idx < parts.length && (skip.has(parts[idx]) || /^v\d+$/.test(parts[idx]))) idx++;
  const seg = parts[idx] || "general";
  return seg.charAt(0).toUpperCase() + seg.slice(1);
}

/* ---------- QUERY PARAMS ---------- */
function extractQueryParams(code) {
  const set = new Set();
  // req.query.xxx
  [...(code.matchAll(/req\.query\.([a-zA-Z0-9_]+)/g))].forEach(m => set.add(m[1]));
  // const { a, b } = req.query
  const dRx = /\{([^}]+)\}\s*=\s*req\.query/g;
  let dm;
  while ((dm = dRx.exec(code)) !== null) {
    dm[1].split(",").map(s => s.trim().split(":")[0].trim().replace(/^\.\.\./, "")).filter(Boolean).forEach(f => {
      if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(f)) set.add(f);
    });
  }
  return [...set].map(name => buildQueryParamMeta(name, code));
}

function buildQueryParamMeta(name, code) {
  const n = name.toLowerCase();
  const param = { name, type: "string", required: false, description: humanize(name) };

  // Type inference
  if (n === "limit" || n === "per_page" || n === "size") { param.type = "integer"; param.minimum = 1; param.maximum = 100; param.default = "20"; }
  else if (n === "offset" || n === "skip") { param.type = "integer"; param.minimum = 0; param.default = "0"; }
  else if (n === "page") { param.type = "integer"; param.minimum = 1; param.default = "1"; }
  else if (n === "sort" || n === "order_by" || n === "orderby") { param.type = "string"; param.example = "created_at:desc"; }
  else if (n === "order" || n === "direction" || n === "dir") { param.type = "string"; param.enum = ["asc", "desc"]; param.default = "asc"; }
  else if (n === "q" || n === "query" || n === "search" || n === "filter") { param.type = "string"; param.example = "search term"; }
  else if (n === "status") { param.type = "string"; param.example = "active"; }
  else if (n === "type") { param.type = "string"; param.example = "standard"; }
  else if (n.endsWith("_id") || n.endsWith("id")) { param.type = "string"; param.format = "uuid"; param.example = "550e8400-e29b-41d4-a716-446655440000"; }
  else if (n.startsWith("is_") || n.startsWith("has_")) { param.type = "boolean"; param.example = "true"; }
  else if (n.endsWith("_at") || n.endsWith("date")) { param.type = "string"; param.format = "date"; param.example = "2024-01-15"; }
  else if (n.includes("tag") || n.includes("category")) { param.type = "string"; param.example = "javascript"; }
  else if (n.includes("author") || n.includes("user")) { param.type = "string"; param.example = "johndoe"; }

  // Detect required from code
  if (/required.*req\.query/i.test(code) && new RegExp(`${name}.*required|required.*${name}`, "i").test(code)) {
    param.required = true;
  }

  // Detect enum from code
  const enumRx = new RegExp(`${name}.*(?:===|includes).*\\[([^\\]]+)\\]`, "i");
  const em = code.match(enumRx);
  if (em) {
    const vals = em[1].match(/['"`]([^'"`]+)['"`]/g);
    if (vals && vals.length >= 2) param.enum = vals.map(v => v.replace(/['"`]/g, ""));
  }

  // Detect default from code
  const defM = code.match(new RegExp(`(?:req\\.query\\.)?${name}\\s*(?:\\?\\?|\\|\\|)\\s*['"]?([\\w.-]+)['"]?`, "i"));
  if (defM && defM[1] && !["undefined", "null"].includes(defM[1])) param.default = defM[1].replace(/['"]/g, "");

  return param;
}

function humanize(name) {
  return name.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^\w/, c => c.toUpperCase());
}

/* ---------- AUTH ---------- */
function detectAuth(route, handlerCode) {
  if (Array.isArray(route.middlewares)) {
    if (route.middlewares.some(m => /auth\.required/i.test(m))) return "required";
    if (route.middlewares.some(m => /auth\.optional/i.test(m))) return "optional";
    if (route.middlewares.some(m => /auth|jwt|token|protect/i.test(m))) return "required";
  }
  if (/req\.auth\?/i.test(handlerCode)) return "optional";
  if (/authorization|bearer|jwt|req\.auth|req\.user|currentUser|getCurrentUser/i.test(handlerCode)) return "required";
  return false;
}

/* ---------- MULTIPART ---------- */
function detectMultipart(handlerCode) {
  return /multer|upload\.|req\.file|req\.files/i.test(handlerCode);
}

/* ---------- RESPONSE CODES ---------- */
function inferResponsesFromCode(code, method) {
  const map = {};
  [...(code.matchAll(/res\.status\s*\(\s*(\d{3})\s*\)/g))].forEach(m => { map[m[1]] = true; });
  if (/unauthorized|forbidden|auth/i.test(code)) map["401"] = true;
  if (/not found|null/i.test(code)) map["404"] = true;
  if (/validation|422/i.test(code)) map["422"] = true;
  if (!Object.keys(map).length) {
    map[method === "POST" ? "201" : method === "DELETE" ? "204" : "200"] = true;
  }
  if (method === "GET") delete map["201"];
  if (method === "DELETE") map["204"] = true;
  return Object.keys(map).map(code => ({
    code,
    description:
      code === "200" ? "Success" :
      code === "201" ? "Created" :
      code === "204" ? "No Content" :
      code === "400" ? "Bad Request" :
      code === "401" ? "Unauthorized" :
      code === "403" ? "Forbidden" :
      code === "404" ? "Not Found" :
      code === "409" ? "Conflict" :
      code === "422" ? "Validation Error" :
      code === "429" ? "Too Many Requests" :
      code === "500" ? "Internal Server Error" :
      "Response"
  }));
}

/* ---------- INFER RESPONSE SCHEMA FROM HANDLER ---------- */
function inferResponseSchema(handlerCode, fileCode, rootDir) {
  // Try to extract from res.json({...}) calls
  const jsonRx = /res\.(?:json|send)\s*\(\s*\{([\s\S]*?)\}\s*\)/gm;
  const schemas = [];
  let jm;
  while ((jm = jsonRx.exec(handlerCode)) !== null) {
    const body = jm[1];
    const schema = {};
    // Extract key: value pairs
    const kvRx = /(\w+)\s*:/g;
    let kv;
    while ((kv = kvRx.exec(body)) !== null) {
      const key = kv[1];
      if (["const", "let", "var", "return", "function", "if", "else"].includes(key)) continue;
      schema[key] = inferResponseFieldType(key);
    }
    if (Object.keys(schema).length > 0) schemas.push(schema);
  }
  return schemas.length > 0 ? schemas[0] : null;
}

function inferResponseFieldType(key) {
  const n = key.toLowerCase();
  if (n.endsWith("_at") || n.includes("date") || n.includes("time")) return { type: "string", format: "date-time", example: "2024-01-15T10:30:00Z" };
  if (n.endsWith("_id") || n === "id") return { type: "string", format: "uuid", example: "550e8400-e29b-41d4-a716-446655440000" };
  if (n.includes("count") || n.includes("total") || n.includes("num") || n.includes("page")) return { type: "integer", example: 10 };
  if (n.startsWith("is_") || n.startsWith("has_") || n.includes("enabled") || n.includes("active")) return { type: "boolean", example: true };
  if (n.includes("url") || n.includes("link") || n.includes("href")) return { type: "string", format: "uri", example: "https://example.com" };
  if (n.includes("email")) return { type: "string", format: "email", example: "user@example.com" };
  if (n.includes("list") || n.includes("items") || n.includes("data") || n.endsWith("s")) return { type: "array", items: { type: "object" } };
  if (n.includes("meta") || n.includes("pagination")) return { type: "object" };
  return { type: "string" };
}

/* ---------- BUSINESS RULES ---------- */
function detectBusinessRules(handlerCode, route) {
  const rules = [];
  const code = handlerCode || "";
  
  // Self-follow prevention
  if (/follow/i.test(route.path) && /req\.user.*req\.params|req\.params.*req\.user|userId.*=.*user\.id/i.test(code)) {
    rules.push("Users cannot follow themselves");
  }
  // Ownership checks
  if (/createdBy|author|owner|userId.*!==|!==.*userId/i.test(code)) {
    rules.push("Only the resource owner can perform this action");
  }
  // Uniqueness
  if (/already.*exists|duplicate|unique/i.test(code)) {
    rules.push("Resource must be unique (duplicate check enforced)");
  }
  // Status transitions
  if (/published.*draft|draft.*published|status.*transition|invalid.*state/i.test(code)) {
    rules.push("Status transitions are validated before processing");
  }
  // Rate limiting per resource
  if (/tooMany|rateLimited|throttle.*user/i.test(code)) {
    rules.push("Per-user rate limiting is enforced");
  }
  return rules;
}

/* ---------- DETECT STATE TRANSITIONS ---------- */
function detectStateTransitions(handlerCode, route) {
  const code = handlerCode || "";
  const transitions = [];

  const statusPatterns = [
    /status\s*[=:]\s*['"](\w+)['"]/g,
    /state\s*[=:]\s*['"](\w+)['"]/g,
    /\.status\s*=\s*['"](\w+)['"]/g,
  ];

  const states = new Set();
  statusPatterns.forEach(rx => {
    let m;
    while ((m = rx.exec(code)) !== null) {
      states.add(m[1]);
    }
  });

  if (states.size >= 2) {
    const stateArr = [...states];
    // Infer transitions from common patterns
    if (stateArr.includes("draft") && stateArr.includes("published")) {
      transitions.push({ from: "draft", to: "published", action: "publish" });
      transitions.push({ from: "published", to: "draft", action: "unpublish" });
    }
    if (stateArr.includes("pending") && stateArr.includes("approved")) {
      transitions.push({ from: "pending", to: "approved", action: "approve" });
      transitions.push({ from: "approved", to: "rejected", action: "reject" });
    }
    if (stateArr.includes("active") && stateArr.includes("inactive")) {
      transitions.push({ from: "active", to: "inactive", action: "deactivate" });
      transitions.push({ from: "inactive", to: "active", action: "activate" });
    }
  }
  return transitions;
}

/* ---------- DETECT FILE UPLOAD ---------- */
function detectFileUpload(handlerCode) {
  if (!detectMultipart(handlerCode)) return null;
  return {
    contentType: "multipart/form-data",
    fields: [
      { name: "file", type: "file", required: true, description: "File to upload" },
    ],
    notes: "Use multipart/form-data encoding for file uploads"
  };
}

/* ---------- MAIN ---------- */
function createApiModel(route, fileCode, source) {
  let handlerCode = "";
  if (route.handlerType === "inline") {
    handlerCode = route.handlerCode || "";
  } else {
    handlerCode = extractFunctionBody(fileCode, route.path, route.method) || "";
  }

  console.log("\n===============================");
  console.log("🧠 API:", route.method, route.path);

  /* ---------- QUERY PARAMS (ALL endpoints) ---------- */
  const queryParams = extractQueryParams(handlerCode);

  /* ---------- AUTH ---------- */
  const auth = detectAuth(route, handlerCode);

  /* ---------- HEADERS ---------- */
  const headers = {};
  if (!["GET", "DELETE"].includes(route.method)) headers["Content-Type"] = "application/json";
  if (auth) headers["Authorization"] = "Bearer <token>";

  /* ---------- REQUEST BODY ---------- */
  let body = [];
  const isFileUpload = detectFileUpload(handlerCode);

  if (!isFileUpload && ["POST", "PUT", "PATCH"].includes(route.method)) {
    // Try DTO-based first (NestJS/TypeScript)
    const dto = resolveRequestBodyFromDTO(handlerCode, "uploaded-api");
    if (dto && dto.fields && dto.fields.length > 0) {
      body = dto.fields.map(f => ({
        name: `${dto.wrapper}.${f.name}`,
        type: f.type || "string",
        required: f.required !== false,
        description: humanize(f.name)
      }));
    } else {
      // Fall back to Express body extraction
      body = extractRequestBodySchema(handlerCode);
    }
  }

  /* ---------- RESPONSE SCHEMAS ---------- */
  const responseSchemas = extractResponseSchemas({
    handlerCode,
    fileCode,
    rootDir: "uploaded-api"
  });

  // Also try to infer response schema from handler code
  const inferredResponseSchema = inferResponseSchema(handlerCode, fileCode, "uploaded-api");

  const responses = inferResponsesFromCode(handlerCode, route.method).map(r => {
    if (r.code === "204") return { ...r, schema: null };
    if (!r.code.startsWith("2")) {
      return {
        ...r,
        schema: responseSchemas.errors?.[r.code] || { error: "string" }
      };
    }
    const schema =
      responseSchemas.success?.[r.code] ||
      responseSchemas.success?.["200"] ||
      inferredResponseSchema ||
      {};
    return { ...r, schema };
  });

  /* ---------- BUSINESS RULES / STATE ---------- */
  const businessRules = detectBusinessRules(handlerCode, route);
  const stateTransitions = detectStateTransitions(handlerCode, route);

  return {
    group: inferGroupFromPath(route.path),
    method: route.method,
    path: route.path,
    auth,

    request: {
      pathParams: route.parameters?.path || [],
      queryParams,
      headers,
      body,
      ...(isFileUpload ? { fileUpload: isFileUpload } : {})
    },

    responses,
    businessRules: businessRules.length ? businessRules : undefined,
    stateTransitions: stateTransitions.length ? stateTransitions : undefined,
    source
  };
}

module.exports = { createApiModel };
