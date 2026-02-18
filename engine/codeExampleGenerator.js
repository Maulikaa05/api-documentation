function generateCurl(api, baseUrl = "https://api.example.com") {
  let cmd = `curl -X ${api.method} ${baseUrl}${api.path}`;

  Object.entries(api.request.headers || {}).forEach(([k, v]) => {
    cmd += ` \\\n  -H "${k}: ${v}"`;
  });

  if (api.request.body.length) {
    const body = {};
    api.request.body.forEach(f => {
      body[f.name] = `<${f.type || "value"}>`;
    });

    cmd += ` \\\n  -d '${JSON.stringify(body, null, 2)}'`;
  }

  return cmd;
}

module.exports = { generateCurl };
