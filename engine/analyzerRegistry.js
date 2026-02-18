const ExpressAnalyzer = require("./analyzers/expressAnalyzer");

const analyzers = [
  new ExpressAnalyzer()
];

function getAnalyzer(fileName, code) {
  return analyzers.find(a => a.canHandle(fileName, code));
}

module.exports = { getAnalyzer };
