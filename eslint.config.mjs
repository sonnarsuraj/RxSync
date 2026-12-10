import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local QA scratch scripts (gitignored, throwaway) - not part of the product.
    ".qa/**",
    // Electron desktop app has its own toolchain, tsconfig, and dependencies.
    "desktop/**",
  ]),
]);

export default eslintConfig;
