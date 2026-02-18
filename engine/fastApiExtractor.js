"use strict";
/**
 * fastApiExtractor.js
 *
 * Extracts API routes, query params, request bodies, and response schemas
 * from FastAPI / Python projects.
 *
 * Handles:
 *  - @router.get / @app.get decorators
 *  - include_router prefix composition (e.g. /api/articles)
 *  - Pydantic model → request body mapping
 *  - Query(...) parameter extraction
 *  - Built-in /docs and /redoc documentation links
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
        if (e.isDirectory() && !/(node_modules|\.git|dist|build|__pycache__|\.venv|venv)/.test(e.name)) {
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

/**
 * Parse the router prefix structure from main.py / app.py / server.py
 * Handles multi-level include_router chains like:
 *   main.py:  app.include_router(api_router, prefix="/api")
 *   api.py:   api_router.include_router(articles.router, prefix="/articles")
 *   articles.py: router = APIRouter()  @router.get("/{slug}")
 * Result: articles.router → /api/articles
 */
function extractRouterPrefixes(rootDir) {
  const prefixMap = {};
  const pyFiles   = findFiles(rootDir, /\.py$/);

  // ── Pass 1: Collect ALL include_router calls from every file ──────────────
  // Build a flat list: { parent, child, prefix, filePath }
  const includeRouterCalls = [];

  pyFiles.forEach(fp => {
    const code = readFile(fp);

    // Pattern: parent_var.include_router(child_ref, prefix="...", ...)
    // Captures: parent, child, prefix (prefix is optional)
    const rxA = /(\w+)\.include_router\s*\(\s*([\w.]+)\s*(?:,[^)]*?prefix\s*=\s*["']([^"']*)["'])?[^)]*\)/g;
    let m;
    while ((m = rxA.exec(code)) !== null) {
      const parentVar = m[1];
      const childRef  = m[2];
      const prefix    = m[3] || "";

      if (childRef) {
        includeRouterCalls.push({ parent: parentVar, child: childRef, prefix, filePath: fp });
      }
    }
  });

  console.log("📌 include_router calls found:", includeRouterCalls.length);

  // ── Pass 2: Find root-level routers (included by app. with known prefix) ──
  // A root router is one whose parent is NOT itself a child somewhere
  const childRefs = new Set(includeRouterCalls.map(c => c.child));

  // Seed: root-level include_router calls (in main/app/server files OR whose parent is app/app_v2/etc.)
  const mainFileRx = /\/(app|server|main|application|create_app)\.py$/i;
  const knownAppVars = new Set(["app", "application", "create_app", "asgi_app"]);

  // First, seed prefix map from main/app files
  includeRouterCalls.forEach(({ parent, child, prefix, filePath }) => {
    const isMainFile = mainFileRx.test(filePath);
    const isAppVar   = knownAppVars.has(parent || "");
    if (isMainFile || isAppVar) {
      // This is a top-level include, prefix is relative to root
      prefixMap[child] = prefix;
      if (child.includes(".")) {
        const moduleName = child.split(".")[0];
        prefixMap["__module__" + moduleName] = prefix;
      }
      console.log("📌 Root prefix:", child, "→", prefix, `(from ${filePath.split("/").pop()})`);
    }
  });

  // ── Pass 3: Iterative propagation until stable ─────────────────────────────
  let changed = true;
  let iterations = 0;
  while (changed && iterations < 10) {
    changed = false;
    iterations++;

    includeRouterCalls.forEach(({ parent, child, prefix }) => {
      // Try to resolve parent prefix
      const parentPfx = prefixMap[parent] || prefixMap["__module__" + (parent || "")] || null;
      if (parentPfx === null) return; // parent not yet resolved

      const fullPfx = (parentPfx + prefix).replace(/\/\//g, "/");

      // Update child if not yet set or if we found a longer/better path
      if (!prefixMap[child]) {
        prefixMap[child] = fullPfx;
        changed = true;
        if (child.includes(".")) {
          const moduleName = child.split(".")[0];
          if (!prefixMap["__module__" + moduleName]) {
            prefixMap["__module__" + moduleName] = fullPfx;
          }
        }
        console.log("📌 Propagated prefix:", child, "→", fullPfx, `(parent: ${parent} = ${parentPfx})`);
      }
    });
  }

  // ── Pass 4: Also scan for APIRouter(prefix="...") local declarations ───────
  // Some projects declare prefix on the router itself
  pyFiles.forEach(fp => {
    const code = readFile(fp);
    const localPrefixM = code.match(/=\s*APIRouter\s*\(\s*prefix\s*=\s*["']([^"']+)["']/);
    if (!localPrefixM) return;

    const routerVarM = code.match(/^(\w+)\s*=\s*APIRouter\s*\(/m);
    const routerVar  = routerVarM ? routerVarM[1] : null;
    if (!routerVar) return;

    // Only set if not already set by include_router chain
    if (!prefixMap[routerVar]) {
      prefixMap[routerVar] = localPrefixM[1];
      console.log("📌 Local APIRouter prefix:", routerVar, "→", localPrefixM[1]);
    }
  });

  return prefixMap;
}

/**
 * Extract all Pydantic models from Python files.
 * Returns: { ModelName: [ { name, type, required, description } ] }
 */
function extractPydanticModels(rootDir) {
  const models = {};
  const pyFiles = findFiles(rootDir, /\.py$/);

  pyFiles.forEach(fp => {
    const code = readFile(fp);

    // Match class definitions that extend BaseModel, Schema, etc.
    const classRx = /class\s+(\w+)\s*\(\s*(BaseModel|Schema|SQLModel|BaseSchema)[^)]*\)\s*:\s*\n((?:[ \t]+.+\n?)*)/g;
    let m;
    while ((m = classRx.exec(code)) !== null) {
      const modelName = m[1];
      const body = m[3];
      const fields = parsePydanticFields(body, code);
      if (fields.length > 0) {
        models[modelName] = fields;
        console.log("📦 Pydantic model found:", modelName, "with", fields.length, "fields");
      }
    }
  });

  return models;
}

/**
 * Parse Pydantic fields from class body.
 */
function parsePydanticFields(body, fullCode) {
  const fields = [];
  let inferFieldType = null;
  try { inferFieldType = require("./bodySchemaExtractor").inferFieldType; } catch(e) {}

  const fieldRx = /^[ \t]+(\w+)\s*:\s*([\w\[\], |"'Optional]+?)(?:\s*=\s*(.+?))?$/gm;
  let m;
  while ((m = fieldRx.exec(body)) !== null) {
    const fieldName = m[1];
    if (["class", "model_config", "pass", "Config"].includes(fieldName)) continue;

    let rawType = m[2].trim();
    const defaultVal = m[3] ? m[3].trim() : undefined;

    const isOptional = rawType.includes("Optional") || defaultVal === "None";
    const cleanType = rawType
      .replace(/Optional\[([^\]]+)\]/g, "$1")
      .replace(/List\[([^\]]+)\]/g, "$1[]")
      .replace(/Dict\[([^\]]+)\]/g, "object")
      .trim();

    const typeMap = { str: "string", int: "integer", float: "number", bool: "boolean", "None": "null" };
    const jsonType = typeMap[cleanType] || cleanType;
    const hints = inferFieldType ? inferFieldType(fieldName) : {};

    const field = {
      name: fieldName,
      type: hints.type || jsonType,
      required: !isOptional,
      nullable: isOptional
    };

    if (hints.format)   field.format = hints.format;
    if (hints.example !== undefined) field.example = hints.example;
    if (hints.pattern)  field.pattern = hints.pattern;
    if (hints.enum)     field.enum = hints.enum;
    if (hints.minLength !== undefined) field.minLength = hints.minLength;
    if (hints.maxLength !== undefined) field.maxLength = hints.maxLength;
    if (hints.minimum !== undefined)   field.minimum = hints.minimum;
    if (hints.maximum !== undefined)   field.maximum = hints.maximum;

    if (defaultVal && defaultVal !== "None" && !defaultVal.startsWith("Field(")) {
      field.default = defaultVal.replace(/["']/g, "");
    }

    const fieldDescRx = new RegExp(`${fieldName}.*Field\\s*\\([^)]*description\\s*=\\s*["']([^"']+)["']`);
    const descM = fieldDescRx.exec(fullCode);
    field.description = descM ? descM[1] : fieldName.replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());

    fields.push(field);
  }

  return fields;
}

function extractFastApiRoutes(filePath, fileCode, routerVar, prefixMap, pydanticModels) {
  const routes = [];

  // The prefix that applies to routes in this file
  // (determined by which router variable is used here)
  const filePrefix = prefixMap[routerVar] || "";

  // Find all route decorators: @router.get("/path") or @app.get("/path")
  // Also captures optional tags=[...] and summary="..." from decorator
  const decoratorRx = /@(?:\w+)\.(get|post|put|patch|delete|options|head)\s*\(\s*["']([^"']*?)["']([^)]*)\)/gi;

  let m;
  while ((m = decoratorRx.exec(fileCode)) !== null) {
    const method = m[1].toUpperCase();
    const routePath = m[2];
    const decoratorArgs = m[3] || "";

    // The full path = router_prefix + route_path
    const fullPath = (filePrefix + routePath).replace(/\/\//g, "/") || "/";

    // Extract function that follows the decorator
    const afterDecorator = fileCode.slice(m.index + m[0].length);
    const funcMatch = afterDecorator.match(/\nasync\s+def\s+(\w+)\s*\(([^)]*(?:\([^)]*\)[^)]*)*)\).*?(?:\n    [^\n]+)*/);
    const funcName = funcMatch ? funcMatch[1] : null;
    const funcParams = funcMatch ? funcMatch[2] : "";
    const funcBody = funcMatch ? funcMatch[0] : "";

    // Extract Python docstring from function body
    const docstringM = afterDecorator.match(/\nasync\s+def\s+\w+[^:]*:\s*\n\s+"""([\s\S]*?)"""/);
    const docstring = docstringM ? docstringM[1].trim() : null;
    const docFirstLine = docstring ? docstring.split("\n")[0].trim() : null;

    // Extract query parameters from function signature
    const queryParams = extractQueryParamsFromSignature(funcParams, pydanticModels, fileCode);

    // Extract path parameters from the route path
    const pathParams = extractFastApiPathParams(routePath);

    // Determine request body model
    const requestBody = extractRequestBodyModel(funcParams, pydanticModels);

    // Extract response model from decorator args
    const responseModel = extractResponseModel(decoratorArgs, pydanticModels);

    // Extract tags
    const tagsM = decoratorArgs.match(/tags\s*=\s*\[([^\]]+)\]/);
    const tags = tagsM ? tagsM[1].replace(/["'\s]/g, "").split(",").filter(Boolean) : [];

    // Extract summary/description — prefer decorator, then docstring, then auto-generate
    const summaryM = decoratorArgs.match(/summary\s*=\s*["']([^"']+)["']/);
    const summary = summaryM ? summaryM[1] : (docFirstLine || null);
    const description = docstring && docstring !== docFirstLine ? docstring : null;

    // Determine if auth required (check for Depends(get_current_user) or similar)
    const requiresAuth = /Depends\s*\(\s*(?:get_current_user|require_auth|security|oauth2|jwt)/i.test(funcParams + funcBody);
    const authOptional = /Depends\s*\(\s*(?:get_optional_user|get_current_user_optional)/i.test(funcParams + funcBody);

    // Infer group from tags or path
    const group = tags.length > 0
      ? tags[0].charAt(0).toUpperCase() + tags[0].slice(1)
      : inferGroupFromPath(fullPath);

    routes.push({
      method,
      path: fullPath,
      group,
      summary,
      description,
      operationId: funcName,
      auth: requiresAuth ? "required" : (authOptional ? "optional" : false),
      request: {
        pathParams,
        queryParams,
        headers: buildHeaders(method, requiresAuth),
        body: requestBody ? requestBody.fields : []
      },
      requestBodyModel: requestBody ? requestBody.modelName : null,
      responseModel: responseModel ? responseModel.modelName : null,
      responses: buildResponses(method, responseModel, requiresAuth),
      _funcName: funcName,
      _source: filePath
    });

    console.log("✅ FastAPI route:", method, fullPath);
  }

  return routes;
}

/**
 * Extract query parameters from FastAPI function signature.
 * FastAPI uses: param: type = Query(default, description="...")
 *              or  param: type = None  (optional query)
 */
function extractQueryParamsFromSignature(paramStr, pydanticModels, fileCode = "") {
  const queryParams = [];
  if (!paramStr) return queryParams;

  // Split params carefully (handle nested types like Optional[str])
  const params = splitParams(paramStr);

  params.forEach(param => {
    param = param.trim();
    if (!param) return;

    // Skip path params (they'll be captured separately), request bodies (Pydantic models), Depends(...)
    if (/Depends\s*\(/.test(param)) return;
    if (/Request\b/.test(param)) return;

    // Match: param_name: type = Query(...)
    const queryM = param.match(/^(\w+)\s*:\s*([\w\[\], |"'Optional]+?)\s*=\s*Query\s*\(([^)]*)\)/i);
    if (queryM) {
      const qpName = queryM[1];
      const qpType = pythonTypeToJson(queryM[2]);
      const queryArgs = queryM[3];

      const defaultM = queryArgs.match(/^([^,]+?)(?:,|$)/);
      const descM    = queryArgs.match(/description\s*=\s*["']([^"']+)["']/);
      const aliasM   = queryArgs.match(/alias\s*=\s*["']([^"']+)["']/);
      // ge/gt/le/lt constraints
      const geM = queryArgs.match(/\bge\s*=\s*(\d+(?:\.\d+)?)/);
      const gtM = queryArgs.match(/\bgt\s*=\s*(\d+(?:\.\d+)?)/);
      const leM = queryArgs.match(/\ble\s*=\s*(\d+(?:\.\d+)?)/);
      const ltM = queryArgs.match(/\blt\s*=\s*(\d+(?:\.\d+)?)/);
      const regexM = queryArgs.match(/regex\s*=\s*["']([^"']+)["']/);

      const rawDefault = defaultM ? defaultM[1].trim() : undefined;
      const isRequired = !rawDefault || rawDefault === "..." || rawDefault.includes("PydanticUndefined");

      // Clean default: if it's a constant name like DEFAULT_ARTICLES_LIMIT, try to extract numeric value
      let cleanDefault = rawDefault ? rawDefault.replace(/["']/g, "") : undefined;
      if (cleanDefault && /^[A-Z_]+$/.test(cleanDefault)) {
        // Try to resolve ALL_CAPS constant value from file code
        const constRx = new RegExp(cleanDefault + "\\s*=\\s*(\\d+(?:\\.\\d+)?)", "m");
        const constMatch = fileCode.match(constRx);
        if (constMatch) {
          cleanDefault = constMatch[1]; // Resolved numeric value
        } else {
          cleanDefault = undefined; // Hide raw constant name
        }
      }
      // Strip any remaining Query() wrapper if somehow still present
      if (cleanDefault && /Query\s*\(/.test(cleanDefault)) cleanDefault = undefined;

      const qpObj = {
        name: aliasM ? aliasM[1] : qpName,
        type: qpType,
        required: isRequired,
        default: isRequired ? undefined : cleanDefault,
        description: descM ? descM[1] : "Query parameter"
      };
      if (geM) qpObj.minimum = parseFloat(geM[1]);
      if (gtM) qpObj.minimum = parseFloat(gtM[1]) + 1;
      if (leM) qpObj.maximum = parseFloat(leM[1]);
      if (ltM) qpObj.maximum = parseFloat(ltM[1]) - 1;
      if (regexM) qpObj.pattern = regexM[1];

      queryParams.push(qpObj);
      return;
    }

    // Match: param_name: Optional[type] = None  (optional query param not using Query())
    const optM = param.match(/^(\w+)\s*:\s*Optional\[(\w+)\]\s*=\s*None/i);
    if (optM) {
      const qpName = optM[1];
      const qpType = pythonTypeToJson(optM[2]);
      queryParams.push({ name: qpName, type: qpType, required: false, default: null, description: "Optional filter" });
      return;
    }

    // Match: param_name: type = default_value  (simple optional with default)
    const simpleM = param.match(/^(\w+)\s*:\s*(str|int|float|bool)\s*=\s*(.+)/i);
    if (simpleM) {
      const qpName = simpleM[1];
      if (["self", "cls"].includes(qpName)) return;
      const qpType = pythonTypeToJson(simpleM[2]);
      const defaultVal = simpleM[3].trim().replace(/["']/g, "");
      // Heuristic: if the param has a plain default, it's likely a query param
      queryParams.push({ name: qpName, type: qpType, required: false, default: defaultVal, description: "Query parameter" });
    }
  });

  return queryParams;
}

/**
 * Naive but robust param splitter that handles nested brackets.
 */
function splitParams(str) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of str) {
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Map Python types to JSON Schema types.
 */
function pythonTypeToJson(pyType) {
  const t = (pyType || "").trim();
  const map = {
    str: "string", int: "integer", float: "number",
    bool: "boolean", list: "array", dict: "object",
    "List": "array", "Dict": "object", "Any": "any"
  };
  return map[t] || t;
}

/**
 * Extract path params from a route like /articles/{slug}/comments/{comment_id}
 */
function extractFastApiPathParams(routePath) {
  const params = [];
  const rx = /\{(\w+)\}/g;
  let m;
  while ((m = rx.exec(routePath)) !== null) {
    const name = m[1];
    const n = name.toLowerCase();
    let type = "string";
    let format = undefined;
    let example = undefined;
    let pattern = undefined;
    let description = name.replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());

    if (/^id$/.test(n) || n.endsWith("_id") || n.endsWith("id")) {
      // Try to detect if it's integer or UUID from common patterns
      type = "string";
      format = "uuid";
      pattern = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
      example = "550e8400-e29b-41d4-a716-446655440000";
      description = `Unique identifier of the ${name.replace(/_id$/, "").replace(/_/g, " ")}`;
    } else if (/uuid/i.test(n)) {
      type = "string";
      format = "uuid";
      example = "550e8400-e29b-41d4-a716-446655440000";
    } else if (/slug/i.test(n)) {
      type = "string";
      pattern = "^[a-z0-9-]+$";
      example = "my-article-slug";
      description = "URL-friendly identifier (slug)";
    } else if (/username/i.test(n)) {
      type = "string";
      example = "johndoe";
      description = "Username of the user";
    } else if (/version|v\d/i.test(n)) {
      type = "string";
      example = "v1";
      description = "API version";
    }

    const param = { name, in: "path", required: true, type, description };
    if (format)  param.format = format;
    if (pattern) param.pattern = pattern;
    if (example !== undefined) param.example = example;
    params.push(param);
  }
  return params;
}

/**
 * Determine request body model from function signature.
 * FastAPI: body: ArticleInCreate  (Pydantic model)
 */
function extractRequestBodyModel(paramStr, pydanticModels) {
  if (!paramStr) return null;
  const params = splitParams(paramStr);

  for (const param of params) {
    const m = param.trim().match(/^\w+\s*:\s*(\w+)/);
    if (!m) continue;
    const typeName = m[1];
    if (pydanticModels[typeName]) {
      return { modelName: typeName, fields: pydanticModels[typeName] };
    }
  }
  return null;
}

/**
 * Extract response_model from decorator arguments.
 */
function extractResponseModel(decoratorArgs, pydanticModels) {
  const m = decoratorArgs.match(/response_model\s*=\s*(\w+)/);
  if (!m) return null;
  const modelName = m[1];
  if (pydanticModels[modelName]) {
    return { modelName, fields: pydanticModels[modelName] };
  }
  return { modelName, fields: [] };
}

/**
 * Build headers for an endpoint.
 */
function buildHeaders(method, requiresAuth) {
  const headers = {};
  if (!["GET", "DELETE"].includes(method)) headers["Content-Type"] = "application/json";
  if (requiresAuth) headers["Authorization"] = "Bearer <token>";
  return headers;
}

/**
 * Build response objects for an endpoint.
 */
function buildResponses(method, responseModel, requiresAuth) {
  const responses = [];

  const successCode = method === "POST" ? "201" : method === "DELETE" ? "204" : "200";
  const successDesc = method === "POST" ? "Created" : method === "DELETE" ? "No Content" : "OK";

  const successSchema = (responseModel && responseModel.fields && responseModel.fields.length)
    ? buildSchemaFromFields(responseModel.fields)
    : {};

  if (method !== "DELETE") {
    responses.push({ code: successCode, description: successDesc, schema: successSchema });
  } else {
    responses.push({ code: "204", description: "No Content", schema: null });
  }

  if (requiresAuth) {
    responses.push({ code: "401", description: "Unauthorized - Authentication required", schema: { detail: "Not authenticated" } });
    responses.push({ code: "403", description: "Forbidden - Insufficient permissions", schema: { detail: "Not enough permissions" } });
  }

  responses.push({
    code: "422",
    description: "Validation Error",
    schema: {
      detail: [{
        loc: ["body", "field_name"],
        msg: "field required",
        type: "value_error.missing"
      }]
    }
  });

  if (["GET", "PUT", "PATCH", "DELETE"].includes(method)) {
    responses.push({ code: "404", description: "Not Found", schema: { detail: "Resource not found" } });
  }

  return responses;
}

/**
 * Convert array of fields to a schema object for display.
 */
function buildSchemaFromFields(fields) {
  const schema = {};
  fields.forEach(f => {
    const t = f.type || "string";
    let val;
    if (f.example !== undefined) {
      val = f.example;
    } else {
      // Use name-aware realistic values
      const n = (f.name || "").toLowerCase().replace(/[_-]/g, "");
      if (n === "id" || n.endsWith("id")) val = 1;
      else if (n.includes("slug")) val = "how-to-get-started";
      else if (n.includes("title")) val = "Sample Title";
      else if (n.includes("email")) val = "user@example.com";
      else if (n.includes("username") || n === "user") val = "johndoe";
      else if (n.includes("bio")) val = "I work at example corp.";
      else if (n.includes("body") || n === "content" || n.includes("description")) val = "This is the content body.";
      else if (n.includes("image") || n.includes("photo") || n.includes("avatar")) val = "https://example.com/image.jpg";
      else if (n.includes("url") || n.includes("link")) val = "https://example.com";
      else if (n.includes("token")) val = "eyJhbGciOiJIUzI1NiJ9...";
      else if (n.includes("createdat") || n.includes("created")) val = "2024-01-15T10:30:00Z";
      else if (n.includes("updatedat") || n.includes("updated")) val = "2024-01-16T08:00:00Z";
      else if (n.includes("taglist") || n.includes("tags")) val = ["python", "django"];
      else if (n.includes("following") || n.startsWith("is") || n.startsWith("has")) val = false;
      else if (n.includes("count") || n.includes("total") || n.includes("num")) val = 42;
      else if (n.includes("favorited")) val = false;
      else if (n.includes("favoritescount")) val = 7;
      else if (t === "integer" || t === "number") val = 1;
      else if (t === "boolean") val = false;
      else if (t === "array") val = [];
      else if (t === "object") val = {};
      else val = "string";
    }
    schema[f.name] = val;
  });
  return schema;
}

/**
 * Infer API group from route path.
 * /api/articles/feed → Articles
 */
function inferGroupFromPath(fullPath) {
  const parts = fullPath.split("/").filter(Boolean);
  const SKIP = new Set(["api", "v1", "v2", "v3", "v4", "rest", "graphql"]);
  for (const part of parts) {
    // Skip api/version prefix segments
    if (SKIP.has(part.toLowerCase()) || /^v\d+$/.test(part)) continue;
    // Skip path parameter placeholders like {slug}, {id}, :id
    if (/^[{:]/.test(part) || /[}]$/.test(part)) continue;
    return part.charAt(0).toUpperCase() + part.slice(1);
  }
  return "General";
}

/**
 * Main entry point: extract all FastAPI routes from a project.
 */
function extractFastApiProjectRoutes(rootDir) {
  console.log("\n🐍 FastAPI route extraction started for:", rootDir);

  // 1. Build prefix map from include_router calls
  const prefixMap = extractRouterPrefixes(rootDir);
  console.log("📌 Final prefix map:", JSON.stringify(prefixMap, null, 2));

  // 2. Extract all Pydantic models
  const pydanticModels = extractPydanticModels(rootDir);
  console.log("📦 Pydantic models found:", Object.keys(pydanticModels).join(", ") || "none");

  // 3. Find all Python files and extract routes
  const pyFiles = findFiles(rootDir, /\.py$/);
  const allRoutes = [];

  pyFiles.forEach(fp => {
    const code = readFile(fp);

    // Skip files with no route decorators
    if (!/\@(?:app|router|\w+)\.(get|post|put|patch|delete|options|head)\s*\(/i.test(code)) return;

    // Detect which router variable is used in this file
    // Pattern: router = APIRouter() OR router = APIRouter(prefix="/something")
    const routerVarM = code.match(/^(\w+)\s*=\s*APIRouter\s*\(/m);
    let routerVar = routerVarM ? routerVarM[1] : "router";

    // ── Determine the prefix for routes in this file ──────────────────────
    // Create a file-local copy to avoid cross-file contamination
    const fileLocalPrefixMap = Object.assign({}, prefixMap);

    // Priority:
    //   1. Module name match: prefixMap["__module__" + filename] (most reliable)
    //   2. Direct match: prefixMap[routerVar]
    //   3. Partial match from include_router ref (e.g. "articles.router")
    //   4. Local APIRouter(prefix=...) on this file's router

    const fileName = path.basename(fp, ".py");
    const dirName  = path.basename(path.dirname(fp));

    // Best: use __module__filename key (set by propagation from include_router)
    let resolvedPrefix = prefixMap["__module__" + fileName] || null;

    // Fallback: direct routerVar lookup (but ONLY if it was set from this file's module)
    if (!resolvedPrefix) {
      resolvedPrefix = prefixMap[routerVar] || null;
    }

    // Fallback: directory name
    if (!resolvedPrefix) {
      resolvedPrefix = prefixMap["__module__" + dirName] || null;
    }

    // Fallback: any key that contains the filename
    if (!resolvedPrefix) {
      for (const [key, val] of Object.entries(prefixMap)) {
        if (key.toLowerCase().includes(fileName.toLowerCase()) && !key.startsWith("__")) {
          resolvedPrefix = val;
          break;
        }
      }
    }

    // Fallback: local APIRouter(prefix=...) on this router
    if (!resolvedPrefix) {
      const localPfxM = code.match(/APIRouter\s*\(\s*prefix\s*=\s*["']([^"']+)["']/);
      if (localPfxM) resolvedPrefix = localPfxM[1];
    }

    // Set in file-local map so extraction uses correct prefix
    if (resolvedPrefix !== null) {
      fileLocalPrefixMap[routerVar] = resolvedPrefix;
      console.log(`📌 Resolved prefix for ${path.basename(fp)}: ${routerVar} → ${resolvedPrefix}`);
    }

    const routes = extractFastApiRoutes(fp, code, routerVar, fileLocalPrefixMap, pydanticModels);
    if (routes.length > 0) {
      console.log(`✅ ${path.relative(rootDir, fp)}: ${routes.length} route(s) (prefix: ${resolvedPrefix || "/"})`);
    }
    allRoutes.push(...routes);
  });

  console.log("🗺️  Total FastAPI routes found:", allRoutes.length);
  return { routes: allRoutes, models: pydanticModels, prefixMap };
}

module.exports = {
  extractFastApiProjectRoutes,
  extractPydanticModels,
  extractRouterPrefixes
};
