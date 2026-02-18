/**
 * Detects presence of auth middleware in app.js
 * Very simple heuristic: app.use(authSomething)
 */
function detectAuth(appCode) {
  // Matches: app.use(authMiddleware)
  const authRegex = /app\.use\s*\(\s*([a-zA-Z0-9_]+)\s*\)/g;

  let match;
  while ((match = authRegex.exec(appCode)) !== null) {
    const middlewareName = match[1].toLowerCase();

    if (
      middlewareName.includes("auth") ||
      middlewareName.includes("jwt") ||
      middlewareName.includes("token")
    ) {
      return true;
    }
  }

  return false;
}

module.exports = { detectAuth };
