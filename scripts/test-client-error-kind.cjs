/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/client-error-kind.ts.   Run: node scripts/test-client-error-kind.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const k = load("src/lib/client-error-kind.ts");
const c = (message, name) => k.classifyClientError({ message, name });

eq("the logged /signup error is a stale build", c("Failed to load chunk /_next/static/chunks/24zk88uuy8_ip.js from module 964893"), "stale-build");
eq("ChunkLoadError by name", c("anything", "ChunkLoadError"), "stale-build");
eq("webpack wording", c("Loading chunk 123 failed."), "stale-build");
eq("Safari module import", c("Importing a module script failed."), "stale-build");
eq("Chrome dynamic import", c("Failed to fetch dynamically imported module: https://x/y.js"), "stale-build");
eq("the logged /login error is a network blip (Safari)", c("Load failed"), "network");
eq("Chrome network", c("Failed to fetch"), "network");
eq("Firefox network", c("NetworkError when attempting to fetch resource."), "network");
eq("a real bug stays an app error", c("Cannot read properties of undefined (reading 'map')"), "app");
eq("a message merely mentioning 'failed' stays an app error", c("Payment load failed for sale 12"), "app");
eq("empty error is an app error", k.classifyClientError(null), "app");
done();
