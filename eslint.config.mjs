import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const UI_PACKAGES = ["react", "react-*", "next", "next/*", "lucide-react", "@xyflow/*"];
const UI_FOLDERS = ["@/app/*", "@/features/*", "@/components/*", "@/lib/*"];

const restrict = (group, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group, message }] }],
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
    },
  },
  {
    // The domain layer is pure TypeScript. Node definitions reach it only as
    // arguments typed by domain/workflow/catalog.ts.
    files: ["src/domain/**/*.ts"],
    rules: restrict(
      [...UI_PACKAGES, ...UI_FOLDERS, "zustand", "dexie", "mongodb", "@/server/*", "@/data/*", "@/nodes/*", "**/nodes/*"],
      "src/domain must stay free of UI, storage and the node registry.",
    ),
  },
  {
    // The behaviour half of each node type: no icons, labels or components.
    files: ["src/nodes/**/definition.ts", "src/nodes/registry.ts", "src/nodes/{operators,rules,definition}.ts"],
    rules: restrict(
      [...UI_PACKAGES, ...UI_FOLDERS, "./ui", "**/ui", "**/ui-registry"],
      "Node definitions hold behaviour only; put UI metadata in ui.ts.",
    ),
  },
  {
    // Server code must never be bundled into the browser.
    files: ["src/{features,components,data,lib}/**/*.{ts,tsx}"],
    rules: restrict(
      ["@/server/*", "mongodb", "@better-auth/*", "better-auth/api", "better-auth/adapters/*"],
      "Client code talks to the server over HTTP only.",
    ),
  },
  {
    // Runs are simulated: nothing that simulates may reach the network.
    files: ["src/domain/**/*.ts", "src/nodes/**/*.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "navigator"].map((name) => ({
          name,
          message: "Simulated nodes never make network calls.",
        })),
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
