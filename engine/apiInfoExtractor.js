const fs = require("fs");
const path = require("path");

/* -------------------------------
   PACKAGE.JSON → NAME & VERSION
-------------------------------- */
function extractFromPackageJson(rootDir) {
  try {
    const pkgPath = path.join(rootDir, "package.json");
    if (!fs.existsSync(pkgPath)) return {};

    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));

    return {
      title: pkg.name
        ? pkg.name.replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase())
        : "API Documentation",
      version: pkg.version || "1.0.0"
    };
  } catch {
    return {};
  }
}

/* -------------------------------
   INFER API CAPABILITIES
-------------------------------- */
function inferCapabilities(apiDocs) {
  const caps = new Set();

  apiDocs.forEach(api => {
    if (/user|customer/i.test(api.path)) caps.add("customer management");
    if (/quote/i.test(api.path)) caps.add("quote generation");
    if (/config/i.test(api.path)) caps.add("configuration");
    if (/webhook/i.test(api.path)) caps.add("webhook integrations");
  });

  return caps.size
    ? [
        `This API provides endpoints for ${Array.from(caps).join(", ")}.`,
        "The API is code-first and always remains in sync with the backend implementation."
      ]
    : ["This API provides programmatic access to backend services."];
}

/* -------------------------------
   AUTH SCHEME DETECTION (E4)
-------------------------------- */
function detectAuthScheme(appCode) {
  if (!appCode) return null;

  // Basic Auth
  if (
    /basic-auth|passport\.authenticate\(['"]basic['"]\)/i.test(appCode)
  ) {
    return {
      type: "Basic Authentication",
      details: [
        "Username: User ID",
        "Password: API Key",
        "Credentials must be sent with every request."
      ]
    };
  }

  // Bearer / JWT
  if (
    /jwt\.verify|bearer|authorization/i.test(appCode)
  ) {
    return {
      type: "Bearer Token Authentication (JWT)",
      details: [
        "Send the token in the Authorization header.",
        "Format: Authorization: Bearer <token>"
      ]
    };
  }

  return null;
}

/* -------------------------------
   GROUP INFERENCE (E2)
-------------------------------- */
function inferGroup(routePath) {
  if (!routePath) return "General";
  const SKIP = new Set(["api", "v1", "v2", "v3", "rest", "graphql"]);
  const parts = routePath.split("/").filter(Boolean);
  for (const part of parts) {
    if (SKIP.has(part.toLowerCase()) || /^v\d+$/.test(part)) continue;
    if (/^[{:<]/.test(part) || /[}>]$/.test(part)) continue;
    // Capitalize first letter of the actual resource name
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  }
  return "General";
}

/* -------------------------------
   MAIN EXTRACTOR
-------------------------------- */
function extractApiInfo({ rootDir, appFile, apiDocs }) {
  const pkgInfo = extractFromPackageJson(rootDir);
  const description = inferCapabilities(apiDocs);
  const auth = detectAuthScheme(appFile?.content);

  // attach group to each api
  apiDocs.forEach(api => {
    api.group = inferGroup(api.path);
  });

  return {
    title: pkgInfo.title || "API Documentation",
    version: pkgInfo.version || "1.0.0",
    description,
    auth
  };
}

module.exports = { extractApiInfo };
