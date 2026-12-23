import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["apps/web/**", "ai/**"]),
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    // node:test returns promises that the test runner itself waits for.
    files: ["**/tests/**/*.ts"],
    rules: { "@typescript-eslint/no-floating-promises": "off" },
  },
]);
