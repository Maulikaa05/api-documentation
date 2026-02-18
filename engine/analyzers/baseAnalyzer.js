class BaseAnalyzer {
  canHandle(fileName, code) {
    throw new Error("Not implemented");
  }

  extractRoutes(code) {
    throw new Error("Not implemented");
  }
}

module.exports = BaseAnalyzer;
