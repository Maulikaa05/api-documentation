const fs = require("fs");
const path = require("path");

/**
 * Find input DTO used in controller
 * Example:
 *   @Body('article') createArticleDto: CreateArticleInput
 */
function findInputDto(handlerCode) {
  const rx = /@Body\(['"]?(\w+)['"]?\)\s*\w+:\s*(\w+)/g;
  const match = rx.exec(handlerCode);
  if (!match) return null;

  return {
    rootKey: match[1],
    dtoName: match[2]
  };
}

function findDtoFile(dtoName, rootDir) {
  let found = null;

  (function walk(dir) {
    if (found) return;
    fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (
        e.isFile() &&
        e.name.toLowerCase().includes(dtoName.toLowerCase())
      ) {
        found = full;
      }
    });
  })(rootDir);

  return found;
}

function parseDtoModel(code) {
  const fields = {};
  const rx = /(\w+)\??:\s*([\w\[\]]+)/g;
  let m;

  while ((m = rx.exec(code))) {
    fields[m[1]] = m[2];
  }
  return fields;
}

function extractRequestBodySchema({ handlerCode, rootDir }) {
  const dto = findInputDto(handlerCode);
  if (!dto) return null;

  const file = findDtoFile(dto.dtoName, rootDir);
  if (!file) return null;

  const code = fs.readFileSync(file, "utf-8");
  const fields = parseDtoModel(code);

  return {
    [dto.rootKey]: fields
  };
}

module.exports = { extractRequestBodySchema };
