import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Server config comes from getRuntimeConfig() (app/runtime-config.ts),
    // fetched from Google Cloud at runtime, not from Vercel env vars. Only
    // public build-time values and Vercel/Node system variables stay in env.
    files: ["app/**/*.{ts,tsx}"],
    ignores: ["app/runtime-config.ts"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "MemberExpression[object.object.name='process'][object.property.name='env'][computed=false][property.name!=/^(NEXT_PUBLIC_|NODE_ENV$|VERCEL)/]",
        message: "Read server config with getRuntimeConfig() from app/runtime-config.ts, not process.env.",
      }, {
        // process.env[name], destructuring, or passing process.env around.
        selector: "MemberExpression[object.object.name='process'][object.property.name='env'][computed=true], :not(MemberExpression) > MemberExpression[object.name='process'][property.name='env']",
        message: "Read server config with getRuntimeConfig() from app/runtime-config.ts, not process.env.",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
