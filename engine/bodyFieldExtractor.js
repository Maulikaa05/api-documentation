// engine/bodyFieldExtractor.js

function extractBodyFields(code) {
  const fields = new Set();

  // req.body.field
  const directMatches = [...code.matchAll(/req\.body\.(\w+)/g)];
  directMatches.forEach(m => fields.add(m[1]));

  // const { a, b } = req.body
  const destructureMatch = code.match(
    /const\s*{\s*([^}]+)\s*}\s*=\s*req\.body/
  );

  if (destructureMatch) {
    destructureMatch[1]
      .split(",")
      .map(f => f.trim())
      .forEach(f => fields.add(f));
  }

  return Array.from(fields).map(name => ({
    name,
    type: "string",
    description: "Request body field"
  }));
}

module.exports = { extractBodyFields };
