// engine/functionExtractor.js
function extractFunctionBody(fileCode, routePath, method) {
  const m = method.toLowerCase();
  const pathRx = routePath.replace(/:[^/]+/g, "[^/]+");

  const rx = new RegExp(
    `router\\.${m}\\([\\s\\S]*?['"\`]${pathRx}['"\`][\\s\\S]*?=>\\s*{([\\s\\S]*?)}\\s*\\)`,
    "m"
  );

  const match = fileCode.match(rx);
  return match ? match[1] : "";
}

module.exports = { extractFunctionBody };
