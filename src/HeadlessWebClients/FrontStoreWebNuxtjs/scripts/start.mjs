// Runs the production build with the settings of .env (variables already set win), on port 3001 unless PORT says otherwise.
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const envFile = path.join(root, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
process.env.PORT ??= "3001";
process.env.NODE_ENV ??= "production";
await import(pathToFileURL(path.join(root, ".output", "server", "index.mjs")).href);
