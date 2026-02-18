const fs = require("fs");
const path = require("path");

/**
 * Recursively read source files from a directory
 * Applies filtering to avoid noise (tests, configs, builds, etc.)
 */

// folders we NEVER want to scan
const EXCLUDED_DIRS = [
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".vscode",
  ".git",
  "e2e",
  "__pycache__",    // Python
  ".pytest_cache",  // Python
  "venv",           // Python virtual env
  "env",            // Python virtual env
  ".venv",          // Python virtual env
  "target",         // Java/Maven
  "bin",            // General binaries
  "obj",            // .NET
  "vendor"          // PHP/Go dependencies
];

// filename patterns to skip
const EXCLUDED_FILE_PATTERNS = [
  ".spec.",
  ".test.",
  ".config.",
  ".setup."
];

// allowed source extensions - multi-language support
const ALLOWED_EXTENSIONS = [
  ".js",   // JavaScript
  ".ts",   // TypeScript
  ".py",   // Python
  ".java", // Java
  ".go",   // Go
  ".php",  // PHP
  ".rb",   // Ruby
  ".cs"    // C#
];

function shouldSkipFile(fileName) {
  return EXCLUDED_FILE_PATTERNS.some(pattern =>
    fileName.toLowerCase().includes(pattern)
  );
}

function readFilesFromDir(dirPath) {
  let results = [];

  console.log("📂 Reading directory:", dirPath);

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  entries.forEach(entry => {
    const fullPath = path.join(dirPath, entry.name);

    /* ---------- DIRECTORY FILTER ---------- */
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.includes(entry.name)) {
        console.log("⏭️ SKIPPED directory:", fullPath);
        return;
      }

      results = results.concat(readFilesFromDir(fullPath));
      return;
    }

    /* ---------- FILE FILTER ---------- */
    if (!entry.isFile()) return;

    const ext = path.extname(entry.name).toLowerCase();

    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      console.log("⏭️ SKIPPED (extension):", entry.name);
      return;
    }

    if (shouldSkipFile(entry.name)) {
      console.log("⏭️ SKIPPED (test/config):", entry.name);
      return;
    }

    /* ---------- READ FILE ---------- */
    const content = fs.readFileSync(fullPath, "utf-8");

    console.log("📄 FILE READ:", fullPath);
    console.log("📏 CONTENT LENGTH:", content.length);

    results.push({
      name: entry.name,
      fullPath,
      content
    });
  });

  return results;
}

module.exports = { readFilesFromDir };
