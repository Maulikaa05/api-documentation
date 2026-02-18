// engine/annotationParser.js

function parseAnnotations(comments = "") {
  const result = {
    summary: null,
    description: null,
    pathParams: [],
    queryParams: [],
    bodyParams: [],
    responses: [],
    notes: []
  };

  const lines = comments.split("\n").map(l => l.trim());

  lines.forEach(line => {
    if (line.startsWith("@apiSummary")) {
      result.summary = line.replace("@apiSummary", "").trim();
    }

    if (line.startsWith("@apiDescription")) {
      result.description = line.replace("@apiDescription", "").trim();
    }

    if (line.startsWith("@apiParam")) {
      // @apiParam id string User identifier
      const [, name, type, ...desc] = line.split(" ");
      result.pathParams.push({
        name,
        type,
        description: desc.join(" ")
      });
    }

    if (line.startsWith("@apiQuery")) {
      // @apiQuery page number Page number for pagination
      const [, name, type, ...desc] = line.split(" ");
      result.queryParams.push({
        name,
        type,
        description: desc.join(" ")
      });
    }

    if (line.startsWith("@apiBody")) {
      // @apiBody name string User full name
      const [, name, type, ...desc] = line.split(" ");
      result.bodyParams.push({
        name,
        type,
        description: desc.join(" ")
      });
    }

    if (line.startsWith("@apiResponse")) {
      // @apiResponse 200 Success
      const [, code, ...desc] = line.split(" ");
      result.responses.push({
        code,
        description: desc.join(" ")
      });
    }

    if (line.startsWith("@apiNote")) {
      result.notes.push(
        line.replace("@apiNote", "").trim()
      );
    }
  });

  return result;
}

module.exports = { parseAnnotations };
