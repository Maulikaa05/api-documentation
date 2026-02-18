/**
 * Schema & documentation extractor
 * Safe static analysis only
 */

function extractRequestSchema(code) {
  const schema = {};

  // req.body.field
  const directRegex = /req\.body\.([a-zA-Z0-9_]+)/g;
  let match;
  while ((match = directRegex.exec(code)) !== null) {
    schema[match[1]] = "string";
  }

  // const { a, b } = req.body
  const destructureRegex = /const\s*{\s*([^}]+)\s*}\s*=\s*req\.body/g;
  let d;
  while ((d = destructureRegex.exec(code)) !== null) {
    d[1].split(",").forEach(f => {
      if (f.trim()) schema[f.trim()] = "string";
    });
  }

  return schema;
}

function extractQueryParams(code) {
  const params = {};

  // req.query.param
  const queryRegex = /req\.query\.([a-zA-Z0-9_]+)/g;
  let match;
  while ((match = queryRegex.exec(code)) !== null) {
    params[match[1]] = "Query parameter";
  }

  return params;
}

function extractResponseSchemas(code) {
  const responses = {};

  const resRegex =
    /res\.status\((\d+)\)\.json\s*\(\s*({[\s\S]*?})\s*\)/g;

  let match;
  while ((match = resRegex.exec(code)) !== null) {
    const status = match[1];
    const body = match[2];

    const fields = {};
    const fieldRegex = /["']?([a-zA-Z0-9_]+)["']?\s*:/g;
    let f;
    while ((f = fieldRegex.exec(body)) !== null) {
      fields[f[1]] = "string";
    }

    responses[status] = {
      description: "Response",
      body: fields
    };
  }

  return responses;
}

function extractDocHints(rawCode) {
  const code = rawCode
    .replace(/\/\*\*/g, "")
    .replace(/\*\//g, "")
    .replace(/^\s*\*\s?/gm, ""); // remove leading *

  const body = {};
  const query = {};
  const params = {};
  const responses = {};
  const notes = [];

  const bodyRegex = /@apiBody\s+(\w+):(\w+)\s*(.*)/;
  const queryRegex = /@apiQuery\s+(\w+):(\w+)\s*(.*)/;
  const paramRegex = /@apiParam\s+(\w+):(\w+)\s*(.*)/;
  const responseRegex = /@apiResponse\s+(\d+)\s+(\w+):(\w+)\s*(.*)/;
  const noteRegex = /@apiNote\s+(.+)/;

  code.split("\n").forEach(line => {
    let m;
    if ((m = bodyRegex.exec(line)))
      body[m[1]] = `${m[2]} – ${m[3] || ""}`.trim();

    else if ((m = queryRegex.exec(line)))
      query[m[1]] = `${m[2]} – ${m[3] || ""}`.trim();

    else if ((m = paramRegex.exec(line)))
      params[m[1]] = `${m[2]} – ${m[3] || ""}`.trim();

    else if ((m = responseRegex.exec(line))) {
      const status = m[1];
      if (!responses[status]) responses[status] = { body: {} };
      responses[status].body[m[2]] = `${m[3]} – ${m[4] || ""}`.trim();
    }

    else if ((m = noteRegex.exec(line)))
      notes.push(m[1].trim());
  });

  return { body, query, params, responses, notes };
}

/* ✅ SINGLE, CLEAR EXPORT */
module.exports = {
  extractRequestSchema,
  extractQueryParams,
  extractResponseSchemas,
  extractDocHints
};
