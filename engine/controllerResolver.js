const fs = require("fs");
const path = require("path");

function resolveController(handler, routeFilePath) {
  if (!handler || !handler.includes(".")) return null;

  const [objectName, methodName] = handler.split(".");

  const routeFileContent = fs.readFileSync(routeFilePath, "utf-8");

  // Supports const / let / var, with or without semicolon
  const requireRegex = new RegExp(
    `(const|let|var)\\s+${objectName}\\s*=\\s*require\\(['"](.+?)['"]\\)`
  );

  const match = requireRegex.exec(routeFileContent);
  if (!match) return null;

  const controllerRelativePath = match[2];
  const controllerPath = path.resolve(
    path.dirname(routeFilePath),
    controllerRelativePath.endsWith(".js")
      ? controllerRelativePath
      : controllerRelativePath + ".js"
  );

  if (!fs.existsSync(controllerPath)) return null;

  return {
    controllerPath,
    methodName
  };
}

module.exports = { resolveController };
