/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Loader for the accounts pure-logic tests: transpiles src/lib/*.ts and resolves "./x" and "@/lib/x" imports.
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));
const cache = new Map();
function load(rel) {
  const file = path.join(root, rel);
  if (cache.has(file)) return cache.get(file);
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: "commonjs", target: "es2020" } }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  const req = (id) => (id.startsWith("@/") ? load(`src/${id.slice(2)}.ts`) : id.startsWith("./") ? load(path.join(path.dirname(rel), id + ".ts")) : require(id));
  new Function("module", "exports", "require", js)(mod, mod.exports, req);
  cache.set(file, mod.exports);
  return mod.exports;
}
function makeEq() {
  let pass = 0, fail = 0;
  const eq = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    ok ? pass++ : fail++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  };
  const done = () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
  return { eq, done };
}
module.exports = { load, makeEq };
