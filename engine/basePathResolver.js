const path = require("path");

/**
 * Supports:
 * const userRoutes = require("./routes/users.routes");
 * app.use("/users", userRoutes);
 */
function extractBasePaths(appCode) {
  const baseMap = {};

  // 1️⃣ capture variable → require mapping
  const requireRegex =
    /const\s+(\w+)\s*=\s*require\(\s*["'`](.*?)["'`]\s*\)/g;

  const varToFile = {};
  let match;

  while ((match = requireRegex.exec(appCode)) !== null) {
    const varName = match[1];
    const requirePath = match[2];
    const fileName = path.basename(requirePath) + ".js";
    varToFile[varName] = fileName;
  }

  // 2️⃣ capture app.use("/base", variable)
  const useRegex =
    /app\.use\s*\(\s*["'`](.*?)["'`]\s*,\s*(\w+)\s*\)/g;

  while ((match = useRegex.exec(appCode)) !== null) {
    const basePath = match[1];
    const varName = match[2];
    const fileName = varToFile[varName];

    if (fileName) {
      baseMap[fileName] = basePath;
    }
  }

  return baseMap;
}

module.exports = { extractBasePaths };
