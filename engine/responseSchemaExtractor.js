const fs = require("fs");
const path = require("path");

/* =====================================================
   FILE HELPERS
===================================================== */

function walk(dir, cb) {
  if (!fs.existsSync(dir)) return;
  fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, cb);
    else cb(full);
  });
}

function read(file) {
  try {
    return fs.readFileSync(file, "utf-8");
  } catch {
    return "";
  }
}

/* =====================================================
   ENTITY PARSER
===================================================== */

function parseEntityFields(code) {
  const fields = {};
  const rx = /(\w+)\s*:\s*([\w\[\]]+)/g;
  let m;

  while ((m = rx.exec(code))) {
    const [, name, type] = m;
    if (name === "constructor") continue;

    if (type.endsWith("[]")) {
      fields[name] = ["string"];
    } else if (type === "number" || type === "boolean") {
      fields[name] = type;
    } else {
      fields[name] = "string";
    }
  }

  return fields;
}

function loadEntitySchema(entityName, rootDir, seen = new Set()) {
  if (!entityName || seen.has(entityName)) return {};
  seen.add(entityName);

  let file = null;

  walk(rootDir, f => {
    if (
      f.endsWith(".ts") &&
      new RegExp(`class\\s+${entityName}\\b`).test(read(f))
    ) {
      file = f;
    }
  });

  if (!file) return {};
  return parseEntityFields(read(file));
}

/* =====================================================
   MAPPER PARSER
===================================================== */

function parseMapperReturn(code, rootDir, seen) {
  const out = {};
  const m = code.match(/return\s*{\s*([\s\S]*?)}/m);
  if (!m) return out;

  const rx = /(\w+)\s*:\s*([a-zA-Z0-9_.()]+)/g;
  let f;

  while ((f = rx.exec(m[1]))) {
    const [, key, value] = f;

    const nested = value.match(/(\w+)Mapper\./);
    if (nested) {
      out[key] = resolveMapperSchema(nested[1] + "Mapper", rootDir, seen);
    } else {
      out[key] = "string";
    }
  }

  return out;
}

function resolveMapperSchema(mapperName, rootDir, seen = new Set()) {
  if (seen.has(mapperName)) return {};
  seen.add(mapperName);

  let file = null;
  walk(rootDir, f => {
    if (f.endsWith(`${mapperName}.ts`)) file = f;
  });

  if (!file) return {};
  const code = read(file);

  const parsed = parseMapperReturn(code, rootDir, seen);
  if (Object.keys(parsed).length) return parsed;

  const entity = code.match(/:\s*(\w+)Entity/);
  if (entity) {
    return loadEntitySchema(entity[1] + "Entity", rootDir, seen);
  }

  return {};
}

/* =====================================================
   CONTROLLER / SERVICE RETURN PARSING (🔥 FIX)
===================================================== */

function parseControllerReturn(handlerCode) {
  // res.json({ ... })
  const json = handlerCode.match(/res\.json\s*\(\s*{([\s\S]*?)}\s*\)/m);
  if (json) {
    const keys = {};
    json[1].split(",").forEach(p => {
      const k = p.trim().split(":")[0].trim();
      keys[k] = true;
    });
    return keys;
  }

  // return this.service.method()
  const direct = handlerCode.match(/return\s+([\w.()]+)/);
  if (direct) {
    return { __serviceCall: direct[1] };
  }

  return null;
}

function resolveServiceReturn(serviceCall, rootDir) {
  const name = serviceCall.split(".")[1]?.split("(")[0];
  if (!name) return null;

  let found = null;
  walk(rootDir, f => {
    if (f.endsWith(".service.ts") && new RegExp(`\\b${name}\\b`).test(read(f))) {
      found = read(f);
    }
  });

  if (!found) return null;

  const m = found.match(/return\s*{\s*([\s\S]*?)}/m);
  if (!m) return null;

  const keys = {};
  m[1].split(",").forEach(p => {
    const k = p.trim().split(":")[0].trim();
    keys[k] = true;
  });

  return keys;
}

/* =====================================================
   MAIN EXTRACTOR
===================================================== */

function extractResponseSchemas({ handlerCode, controllerFile, rootDir }) {
  let shape = parseControllerReturn(handlerCode);

  if (shape?.__serviceCall) {
    shape = resolveServiceReturn(shape.__serviceCall, rootDir);
  }

  if (!shape) {
    return {
      success: {},
      errors: {
        401: { error: "string" },
        403: { error: "string" },
        404: { error: "string" },
        422: { error: "string" }
      }
    };
  }

  const success = {};

  Object.keys(shape).forEach(key => {
    const mapperMatch = controllerFile.match(
      new RegExp(`${key}.*?(\\w+Mapper)`)
    );

    if (mapperMatch) {
      success[key] = resolveMapperSchema(mapperMatch[1], rootDir);
    } else {
      success[key] = "string";
    }
  });

  return {
    success: {
      200: success,
      201: success
    },
    errors: {
      401: { error: "string" },
      403: { error: "string" },
      404: { error: "string" },
      422: { error: "string" }
    }
  };
}

module.exports = { extractResponseSchemas };
