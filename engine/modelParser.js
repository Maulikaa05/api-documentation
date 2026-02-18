// engine/modelParser.js
const fs = require("fs");
const path = require("path");

function parseModelFile(modelName, rootDir) {
  const results = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);

      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".model.ts")) {
        const code = fs.readFileSync(full, "utf-8");

        // Match: interface Article | ArticleEntity | ArticleModel
        const rx = new RegExp(
          `interface\\s+${modelName}(Entity|Model)?\\s*{([\\s\\S]*?)}`,
          "m"
        );

        const match = code.match(rx);
        if (match) extractFields(match[2], results);
      }
    }
  }

  function extractFields(body, out) {
    body.split("\n").forEach(line => {
      const m = line.trim().match(
        /^([a-zA-Z0-9_]+)(\?)?:\s*([^;]+);/
      );
      if (m) {
        out.push({
          name: m[1],
          type: m[3].trim(),
          required: !m[2]
        });
      }
    });
  }

  walk(rootDir);
  return results;
}

module.exports = { parseModelFile };
