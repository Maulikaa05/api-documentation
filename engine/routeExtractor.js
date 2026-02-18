/**
 * Robust Express route extractor (MVP)
 * Supports:
 *  - router.get/post/put/delete
 *  - middleware chains
 *  - inline async handlers
 *  - service call detection (Option A)
 */

console.log("🚀 routeExtractor loaded");

/* ---------- PATH PARAMS ---------- */
function extractPathParams(routePath) {
  const params = [];
  const regex = /:([^/]+)/g;
  let match;

  while ((match = regex.exec(routePath)) !== null) {
    params.push({
      name: match[1],
      in: "path",
      required: true,
      type: "string",
    });
  }

  return params;
}

/* ---------- SERVICE CALL EXTRACTION ---------- */
/**
 * Matches:
 *  - await getArticles(...)
 *  - await service.getArticles(...)
 */
function extractServiceMethod(handlerCode) {
  if (!handlerCode) return null;

  const match = handlerCode.match(
    /await\s+(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)\s*\(/
  );

  return match ? match[1] : null;
}

function inferServiceFile(controllerFilePath) {
  // article.controller.ts → article.service.ts
  return controllerFilePath.replace(".controller.ts", ".service.ts");
}

/* ---------- SAFE ARGUMENT SPLITTER ---------- */
/**
 * Splits arguments on top-level commas only.
 * Handles (), {}, []
 */
function splitTopLevelArgs(rawArgs) {
  const parts = [];
  let current = "";
  let depth = 0;

  for (let i = 0; i < rawArgs.length; i++) {
    const char = rawArgs[i];

    if (char === "(" || char === "{" || char === "[") depth++;
    if (char === ")" || char === "}" || char === "]") depth--;

    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  return parts;
}

/* ---------- ROUTE EXTRACTION ---------- */
function extractRoutes(code, filePath = "unknown", projectRoot = "") {
  console.log("📄 Analyzing file:", filePath);

  const routes = [];

  const routeRegex =
    /router\.(get|post|put|delete)\s*\(\s*["'`](.*?)["'`]\s*,([\s\S]*?)\)/gi;

  let match;

  while ((match = routeRegex.exec(code)) !== null) {
    const method = match[1].toUpperCase();
    const path = match[2];
    const rawArgs = match[3];

    // 🔑 Robust argument parsing
    const parts = splitTopLevelArgs(rawArgs);

    const middlewares = parts.slice(0, -1);
    const handlerPart = parts[parts.length - 1];

    let handlerType = "unknown";
    let handlerName = null;
    let handlerCode = null;

    if (
      handlerPart.startsWith("(") ||
      handlerPart.startsWith("async")
    ) {
      handlerType = "inline";
      handlerCode = handlerPart;
    } else {
      handlerType = "controller";
      handlerName = handlerPart;
    }

    // 🔑 Option A metadata
    const serviceMethod = extractServiceMethod(handlerCode);
    const serviceFile = serviceMethod
      ? inferServiceFile(filePath)
      : null;

    routes.push({
      method,
      path,
      handlerType,
      handlerName,
      handlerCode,
      middlewares,
      parameters: {
        path: extractPathParams(path),
      },

      // 🔥 Enables Service → Mapper → Response resolution
      serviceMethod,
      serviceFile,
      apiRoot: projectRoot,
    });

    console.log("✅ ROUTE FOUND:", method, path);
  }

  console.log("📦 Routes extracted from file:", filePath);
  return routes;
}

module.exports = { extractRoutes };
