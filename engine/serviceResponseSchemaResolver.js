const fs = require("fs");
const path = require("path");

function findServiceCall(handlerCode) {
  const rx = /this\.(\w+Service)\.(\w+)\(/;
  const m = handlerCode.match(rx);
  return m ? { service: m[1], method: m[2] } : null;
}

function findServiceFile(serviceName, rootDir) {
  let found = null;
  (function walk(dir) {
    if (found) return;
    fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name === `${serviceName}.ts`) found = full;
    });
  })(rootDir);
  return found;
}

function parseServiceReturn(code, methodName) {
  const rx = new RegExp(
    `${methodName}\\s*\\([^)]*\\)\\s*{([\\s\\S]*?)}`,
    "m"
  );
  const m = code.match(rx);
  if (!m) return null;

  if (/return\s*{\s*articles/.test(m[1])) {
    return {
      articles: "Article[]",
      articlesCount: "number"
    };
  }

  if (/return\s*article/.test(m[1])) {
    return { article: "Article" };
  }

  return null;
}

function resolveServiceResponseSchema({ handlerCode, rootDir }) {
  const call = findServiceCall(handlerCode);
  if (!call) return null;

  const file = findServiceFile(call.service, rootDir);
  if (!file) return null;

  const code = fs.readFileSync(file, "utf-8");
  return parseServiceReturn(code, call.method);
}

module.exports = { resolveServiceResponseSchema };
