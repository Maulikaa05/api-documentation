// engine/bodyReferenceDetector.js

function detectBodyReferences(code) {
  const refs = new Set();

  // req.body.article
  [...code.matchAll(/req\.body\.([a-zA-Z0-9_]+)/g)].forEach(m => {
    refs.add(m[1]);
  });

  // req.body.article passed as argument
  [...code.matchAll(/\(\s*req\.body\.([a-zA-Z0-9_]+)/g)].forEach(m => {
    refs.add(m[1]);
  });

  // req.body used directly
  if (/req\.body\b/.test(code)) {
    refs.add("__root__");
  }

  return [...refs];
}

module.exports = { detectBodyReferences };
