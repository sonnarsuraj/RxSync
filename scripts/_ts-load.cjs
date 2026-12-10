/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tiny loader for the pure-logic tests: transpiles a src/lib/*.ts file and resolves "@/lib/x" imports the same way.
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const ts = require(path.join(root, "node_modules", "typescript"));
const cache = new Map();
function load(rel) {
  const file = path.join(root, rel);
  if (cache.has(file)) return cache.get(file);
  const src = fs.readFileSync(file, "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020", esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  const req = (id) => (id.startsWith("@/") ? load(`src/${id.slice(2)}.ts`) : id.startsWith("./") ? load(path.join(path.dirname(rel), `${id.slice(2)}.ts`)) : require(id));
  new Function("module", "exports", "require", js)(mod, mod.exports, req);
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
