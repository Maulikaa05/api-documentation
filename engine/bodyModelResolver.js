const fs = require("fs");
const path = require("path");

/**
 * Extract DTO name from controller handler
 * Example:
 *   create(@Body() dto: CreateArticleDto)
 */
function extractBodyDTO(handlerCode) {
  const rx = /@Body\(\)\s*(\w+)\s*:\s*(\w+)/;
  const m = handlerCode.match(rx);
  return m ? m[2] : null;
}

/**
 * Locate DTO file by name
 */
function findDTOFile(dtoName, rootDir) {
  let found = null;

  function walk(dir) {
    if (found) return;
    fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (
        e.isFile() &&
        e.name.toLowerCase().includes(dtoName.toLowerCase()) &&
        e.name.endsWith(".ts")
      ) {
        found = full;
      }
    });
  }

  walk(rootDir);
  return found;
}

/**
 * Parse DTO fields
 * Handles:
 *  title: string;
 *  tagList?: string[];
 */
function parseDTOFields(code) {
  const fields = [];
  const rx = /(\w+)(\?)?\s*:\s*([\w\[\]]+)/g;
  let m;

  while ((m = rx.exec(code))) {
    fields.push({
      name: m[1],
      type: m[3],
      required: !m[2]
    });
  }

  return fields;
}

function resolveRequestBodyFromDTO(handlerCode, rootDir) {
  const dtoName = extractBodyDTO(handlerCode);
  if (!dtoName) return null;

  const dtoFile = findDTOFile(dtoName, rootDir);
  if (!dtoFile) return null;

  const dtoCode = fs.readFileSync(dtoFile, "utf-8");
  return {
    wrapper: dtoName.replace(/Dto$/, "").toLowerCase(),
    fields: parseDTOFields(dtoCode)
  };
}

module.exports = { resolveRequestBodyFromDTO };
