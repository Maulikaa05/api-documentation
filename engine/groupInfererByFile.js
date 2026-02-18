const path = require("path");

function inferGroupByFile(filename) {
  if (!filename) return "General";

  const base = path.basename(filename, path.extname(filename))
    .replace(/\.(route|controller|handler|router|api|view)s?$/i, "")
    .replace(/[-_]/g, " ")
    .trim();

  if (!base) return "General";
  return base.charAt(0).toUpperCase() + base.slice(1);
}

module.exports = { inferGroupByFile };
