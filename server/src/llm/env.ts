import { existsSync, readFileSync } from "node:fs";
import { dirname, join, parse } from "node:path";

export function findRelayRoot(start = process.cwd()): string {
  let current = start;
  while (true) {
    const packagePath = join(current, "package.json");
    if (existsSync(packagePath)) {
      try {
        const manifest = JSON.parse(readFileSync(packagePath, "utf8")) as { name?: string };
        if (manifest.name === "relay") return current;
      } catch {
        // Keep walking when an unrelated manifest cannot be parsed.
      }
    }
    const parent = dirname(current);
    if (parent === current || current === parse(current).root) {
      throw new Error(`Could not locate the Relay repository root from ${start}.`);
    }
    current = parent;
  }
}

export function loadEnv(): void {
  const envPath = join(findRelayRoot(), ".env");
  if (!existsSync(envPath)) return;
  for (const rawLine of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || process.env[key] !== undefined) continue;
    let value = line.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnv();
