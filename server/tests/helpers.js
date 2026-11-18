// Replace a module in the require cache with a stub (used instead of real DB / Firebase / Ollama).
const path = require('path');
exports.stub = (rel, exports_) => {
  const p = require.resolve(path.join(__dirname, '..', rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports: exports_ };
};
