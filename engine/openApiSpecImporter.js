"use strict";
/**
 * openApiSpecImporter.js
 *
 * Detects and imports OpenAPI/Swagger spec files from a project directory.
 * Supports: openapi.json, swagger.json, openapi.yaml, swagger.yaml, openapi.yml
 *
 * This is the highest-fidelity route to get 100% accurate endpoints —
 * far better than static code analysis. Used as a first-pass before
 * falling back to AST/regex-based extraction.
 */

const fs   = require("fs");
const path = require("path");

// Candidate spec file names (in priority order)
const SPEC_FILENAMES = [
  "openapi.json",
  "swagger.json",
  "openapi.yaml",
  "openapi.yml",
  "swagger.yaml",
  "swagger.yml",
  "api.json",
  "api.yaml",
  "api.yml",
  "api-docs.json",
  "api-docs.yaml",
  "api-docs.yml",
  // FastAPI common export locations
  "schema.json",
  "schema.yaml",
  "app/openapi.json",
  "app/schema.json",
  "docs/openapi.json",
  "docs/swagger.json",
  "docs/openapi.yaml",
  "docs/api.json",
  "static/openapi.json",
  "static/swagger.json",
  "public/openapi.json",
  "public/swagger.json",
  "src/openapi.json",
  "src/swagger.json",
  "config/openapi.json",
];

/**
 * Try to parse YAML (with a very simple parser for basic structures).
 * Falls back gracefully if js-yaml is not installed.
 */
function parseYaml(content) {
  try {
    // Try requiring js-yaml if available
    const yaml = require("js-yaml");
    return yaml.load(content);
  } catch (e) {
    // js-yaml not available — try basic JSON fallback
    if (content.trim().startsWith("{")) {
      return JSON.parse(content);
    }
    throw new Error("YAML parsing requires js-yaml package");
  }
}

/**
 * Parse spec content based on file extension.
 */
function parseSpec(content, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".json") {
    return JSON.parse(content);
  } else if ([".yaml", ".yml"].includes(ext)) {
    return parseYaml(content);
  }
  // Unknown extension — try JSON first, then YAML
  try { return JSON.parse(content); } catch {}
  return parseYaml(content);
}

/**
 * Walk directory tree looking for spec files (max depth 4 for performance).
 */
function findSpecFiles(rootDir) {
  const found = [];

  // First check known candidate paths
  for (const candidate of SPEC_FILENAMES) {
    const fullPath = path.join(rootDir, candidate);
    if (fs.existsSync(fullPath)) {
      found.push(fullPath);
    }
  }

  // If nothing found via candidates, do a directory walk
  if (found.length === 0) {
    const walk = (dir, depth) => {
      if (depth > 4) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.isDirectory()) {
          if (/(node_modules|\.git|dist|build|__pycache__|\.venv|venv|coverage)/.test(e.name)) continue;
          walk(path.join(dir, e.name), depth + 1);
        } else if (e.isFile() && /^(openapi|swagger|api[-_]?docs?|schema)\.(json|ya?ml)$/i.test(e.name)) {
          found.push(path.join(dir, e.name));
        }
      }
    };
    walk(rootDir, 0);
  }

  return [...new Set(found)];
}

/**
 * Convert an OpenAPI 3.x or Swagger 2.x spec to our internal route format.
 */
function specToRoutes(spec) {
  const routes = [];
  const paths  = spec.paths || {};

  // Determine base URL
  let baseUrl = "";
  if (spec.servers && spec.servers.length > 0) {
    baseUrl = spec.servers[0].url || "";
    // Remove trailing slash
    if (baseUrl.endsWith("/")) baseUrl = baseUrl.slice(0, -1);
  } else if (spec.host) {
    // Swagger 2.x
    const scheme = (spec.schemes && spec.schemes[0]) || "https";
    baseUrl = `${scheme}://${spec.host}${spec.basePath || ""}`;
  }

  const methods = ["get", "post", "put", "patch", "delete", "options", "head"];

  for (const [routePath, pathItem] of Object.entries(paths)) {
    for (const method of methods) {
      const operation = pathItem[method];
      if (!operation) continue;

      // Skip deprecated if desired (we keep them but mark)
      const deprecated = operation.deprecated === true;

      // Build parameters
      const allParams = [
        ...(pathItem.parameters || []),
        ...(operation.parameters || []),
      ];

      const pathParams  = allParams.filter(p => p.in === "path");
      const queryParams = allParams.filter(p => p.in === "query").map(p => ({
        name:        p.name,
        required:    p.required || false,
        type:        (p.schema && p.schema.type) || p.type || "string",
        description: p.description || "",
        example:     p.example || (p.schema && p.schema.example),
        default:     p.default || (p.schema && p.schema.default),
      }));

      const headerParams = allParams.filter(p => p.in === "header").map(p => p.name);

      // Build request body
      let requestBody = null;
      if (operation.requestBody) {
        const content = operation.requestBody.content || {};
        const jsonContent = content["application/json"] || content["*/*"] || Object.values(content)[0];
        if (jsonContent && jsonContent.schema) {
          requestBody = schemaToExample(jsonContent.schema, spec);
        }
      } else if (operation.parameters) {
        // Swagger 2.x: body parameter
        const bodyParam = operation.parameters.find(p => p.in === "body");
        if (bodyParam && bodyParam.schema) {
          requestBody = schemaToExample(bodyParam.schema, spec);
        }
      }

      // Build responses
      const responses = [];
      for (const [code, resp] of Object.entries(operation.responses || {})) {
        const description = resp.description || "";
        let schema = null;
        if (resp.content) {
          const jsonResp = resp.content["application/json"] || Object.values(resp.content)[0];
          if (jsonResp && jsonResp.schema) {
            schema = schemaToExample(jsonResp.schema, spec);
          }
        } else if (resp.schema) {
          schema = schemaToExample(resp.schema, spec);
        }
        responses.push({ code, description, schema });
      }

      // Infer group from tags first, then path
      const group = (operation.tags && operation.tags[0])
        ? capitalize(operation.tags[0])
        : inferGroupFromPath(routePath);

      // Detect auth requirement
      const requiresAuth = !!(
        operation.security && operation.security.length > 0 ||
        (spec.security && spec.security.length > 0)
      );

      // Build headers
      const headers = {};
      if (!["get", "delete"].includes(method) && requestBody !== null) {
        headers["Content-Type"] = "application/json";
      }
      if (requiresAuth) {
        headers["Authorization"] = "Bearer <token>";
      }
      // Include custom headers from spec
      headerParams.forEach(h => {
        if (!headers[h]) headers[h] = "<value>";
      });

      routes.push({
        method:      method.toUpperCase(),
        path:        routePath,
        group,
        summary:     operation.summary     || "",
        description: operation.description || "",
        deprecated,
        requiresAuth,
        pathParams,
        queryParams,
        requestBody,
        responses,
        headers,
        tags:        operation.tags || [],
        operationId: operation.operationId || null,
        _fromOpenApiSpec: true,
      });
    }
  }

  return routes;
}

/**
 * Resolve $ref in spec
 */
function resolveRef(ref, spec) {
  if (!ref || !ref.startsWith("#/")) return null;
  const parts = ref.replace("#/", "").split("/");
  let current = spec;
  for (const part of parts) {
    if (current == null) return null;
    current = current[part];
  }
  return current;
}

/**
 * Convert OpenAPI schema to a representative example object.
 * Handles $ref, allOf, oneOf, anyOf, type: object, array, etc.
 */
function schemaToExample(schema, spec, depth = 0) {
  if (!schema || depth > 5) return {};

  // Resolve $ref
  if (schema.$ref) {
    const resolved = resolveRef(schema.$ref, spec);
    if (!resolved) return {};
    return schemaToExample(resolved, spec, depth + 1);
  }

  // allOf: merge all schemas
  if (schema.allOf) {
    const merged = {};
    for (const sub of schema.allOf) {
      Object.assign(merged, schemaToExample(sub, spec, depth + 1));
    }
    return merged;
  }

  // oneOf / anyOf: use first
  if (schema.oneOf || schema.anyOf) {
    const subs = schema.oneOf || schema.anyOf;
    return schemaToExample(subs[0], spec, depth + 1);
  }

  // Array type
  if (schema.type === "array" || schema.items) {
    const itemExample = schema.items ? schemaToExample(schema.items, spec, depth + 1) : "string";
    return [itemExample];
  }

  // Object type
  if (schema.type === "object" || schema.properties) {
    const obj = {};
    const props = schema.properties || {};
    for (const [key, propSchema] of Object.entries(props)) {
      if (propSchema.example !== undefined) {
        obj[key] = propSchema.example;
      } else {
        obj[key] = schemaToExample(propSchema, spec, depth + 1);
      }
    }
    return obj;
  }

  // Primitive types
  if (schema.example !== undefined) return schema.example;
  if (schema.default  !== undefined) return schema.default;

  const type = schema.type || "string";
  if (type === "integer" || type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "string") {
    if (schema.format === "date-time") return "2024-01-01T00:00:00Z";
    if (schema.format === "date")      return "2024-01-01";
    if (schema.format === "email")     return "user@example.com";
    if (schema.format === "uri")       return "https://example.com";
    if (schema.format === "uuid")      return "123e4567-e89b-12d3-a456-426614174000";
    return "string";
  }
  return null;
}

/**
 * Extract API info from the spec.
 */
function extractSpecInfo(spec) {
  const info = spec.info || {};
  const servers = spec.servers || [];

  return {
    title:       info.title       || "API",
    version:     info.version     || "1.0.0",
    description: info.description || null,
    baseUrl:     servers[0] && servers[0].url ? servers[0].url : null,
    contact:     info.contact || {},
    license:     info.license || null,
    openApiVersion: spec.openapi || spec.swagger || "unknown",
  };
}

function capitalize(s) {
  if (!s) return "General";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function inferGroupFromPath(routePath) {
  const parts = routePath.split("/").filter(Boolean);
  const skip = new Set(["api", "v1", "v2", "v3", "rest"]);
  for (const part of parts) {
    if (skip.has(part.toLowerCase()) || /^v\d+$/.test(part)) continue;
    if (/^[{:]/.test(part) || /[}]$/.test(part)) continue;
    return capitalize(part);
  }
  return "General";
}

/**
 * Main function: detect and import OpenAPI spec from a project directory.
 * Returns null if no spec found.
 */
function importOpenApiSpec(rootDir) {
  const specFiles = findSpecFiles(rootDir);
  if (specFiles.length === 0) {
    console.log("📋 No OpenAPI spec files found in project.");
    return null;
  }

  console.log(`📋 Found ${specFiles.length} OpenAPI spec file(s): ${specFiles.map(f => path.relative(rootDir, f)).join(", ")}`);

  // Try each spec file in order
  for (const specFile of specFiles) {
    try {
      const content = fs.readFileSync(specFile, "utf8");
      const spec    = parseSpec(content, specFile);

      // Validate it's actually an OpenAPI/Swagger spec
      if (!spec || (!spec.openapi && !spec.swagger && !spec.paths)) {
        console.log(`⚠️  ${path.basename(specFile)} doesn't look like a valid OpenAPI spec, skipping.`);
        continue;
      }

      const routes  = specToRoutes(spec);
      const apiInfo = extractSpecInfo(spec);

      console.log(`✅ Imported ${routes.length} endpoint(s) from OpenAPI spec: ${path.relative(rootDir, specFile)}`);
      console.log(`   API: ${apiInfo.title} v${apiInfo.version} (OpenAPI ${apiInfo.openApiVersion})`);

      return {
        routes,
        apiInfo,
        specFile: specFile,
        specFileRelative: path.relative(rootDir, specFile),
        spec,
      };
    } catch (e) {
      console.warn(`⚠️  Failed to parse ${path.basename(specFile)}: ${e.message}`);
    }
  }

  return null;
}

module.exports = { importOpenApiSpec, findSpecFiles, specToRoutes, extractSpecInfo };
