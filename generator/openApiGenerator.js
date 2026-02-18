const fs = require("fs");
const path = require("path");

function generateOpenApi(apiDocs) {
  const openapi = {
    openapi: "3.0.0",
    info: {
      title: "Smart API Documentation",
      version: "1.0.0",
      description: "Generated automatically from source code"
    },
    paths: {}
  };

  apiDocs.forEach(api => {
    const pathKey = api.path.replace(/:([a-zA-Z0-9_]+)/g, "{$1}");

    if (!openapi.paths[pathKey]) {
      openapi.paths[pathKey] = {};
    }

    const parameters = [];

    // Path params
    api.request.params.forEach(param => {
      parameters.push({
        name: param,
        in: "path",
        required: true,
        schema: { type: "string" }
      });
    });

    // Query params
    api.request.query.forEach(param => {
      parameters.push({
        name: param,
        in: "query",
        required: false,
        schema: { type: "string" }
      });
    });

    const requestBody =
      Object.keys(api.request.body).length > 0
        ? {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: Object.fromEntries(
                    Object.keys(api.request.body).map(key => [
                      key,
                      { type: api.request.body[key] }
                    ])
                  )
                }
              }
            }
          }
        : undefined;

    const responses = {};

    Object.entries(api.responses).forEach(([code, res]) => {
      responses[code] = {
        description: res.description || "Response",
        content:
          Object.keys(res.example || {}).length > 0
            ? {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: Object.fromEntries(
                      Object.keys(res.example).map(key => [
                        key,
                        { type: res.example[key] }
                      ])
                    )
                  }
                }
              }
            : undefined
      };
    });

    openapi.paths[pathKey][api.method.toLowerCase()] = {
      summary: api.summary,
      parameters: parameters.length ? parameters : undefined,
      requestBody,
      responses
    };
  });

  const outputPath = path.join(__dirname, "../output/openapi.json");
  fs.writeFileSync(outputPath, JSON.stringify(openapi, null, 2));
}

module.exports = { generateOpenApi };
