const BaseAnalyzer = require("./baseAnalyzer");

class ExpressAnalyzer extends BaseAnalyzer {
  canHandle(fileName, code) {
    return code.includes("express");
  }

  extractRoutes(code) {
    const regex = /(app|router)\.(get|post|put|delete)\s*\(\s*['"`](.*?)['"`]/gi;
    const routes = [];
    let match;

    while ((match = regex.exec(code)) !== null) {
      routes.push({
        method: match[2].toUpperCase(),
        path: match[3]
      });
    }

    return routes;
  }
}

module.exports = ExpressAnalyzer;
