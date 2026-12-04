// Lets node:test load the app's real migrations and encryption service.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(fileURLToPath(import.meta.url), "../../..");
const stubs = {
  "expo-sqlite": "tests/support/stubs/expo-sqlite.ts",
  "expo-crypto": "tests/support/stubs/expo-crypto.ts",
  "expo-secure-store": "tests/support/stubs/expo-secure-store.ts",
  "@/utils/logger": "tests/support/stubs/logger.ts",
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = stubs[specifier];
    if (stub) {
      return { url: pathToFileURL(path.join(root, stub)).href, shortCircuit: true };
    }
    let base = null;
    if (specifier.startsWith("@/")) {
      base = path.join(root, specifier.slice(2));
    } else if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts")) {
      base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    // Names such as "base.repository" look like they have an extension already
    if (base && existsSync(`${base}.ts`)) {
      return { url: pathToFileURL(`${base}.ts`).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
