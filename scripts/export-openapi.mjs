#!/usr/bin/env node
// Writes the API reference shown on the project site (docs/api) from the running API hosts.
//
//   ./scripts/dev.sh api              # in another terminal: starts the three hosts
//   node scripts/export-openapi.mjs
//
// Each API gives two files with the same content: <name>.json (OpenAPI, for Postman, code generators…) and <name>.js
// (for docs/api/index.html, which also works when opened from disk, where a page may not read .json files).
// Addresses: BACKOFFICE_API_URL, STORE_API_URL, POS_API_URL (default: the development ports).
import { writeFileSync } from "node:fs";
import { get } from "node:https";

const apis = [
  ["store-api", process.env.STORE_API_URL ?? "https://localhost:7300"],
  ["backoffice-api", process.env.BACKOFFICE_API_URL ?? "https://localhost:7200"],
  ["pos-api", process.env.POS_API_URL ?? "https://localhost:7400"],
];

// The hosts use the ASP.NET development certificate, which Node does not know.
const read = (url) =>
  new Promise((resolve, reject) => {
    get(url, { rejectUnauthorized: false }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (part) => (body += part));
      response.on("end", () => (response.statusCode === 200 ? resolve(body) : reject(new Error(`HTTP ${response.statusCode}`))));
    }).on("error", reject);
  });

const folder = new URL("../docs/api/", import.meta.url);
for (const [name, origin] of apis) {
  try {
    const document = JSON.parse(await read(`${origin}/openapi/v1.json`));
    const methods = ["get", "post", "put", "patch", "delete"];
    const count = Object.values(document.paths).flatMap((path) => Object.keys(path)).filter((x) => methods.includes(x)).length;
    writeFileSync(new URL(`${name}.json`, folder), JSON.stringify(document, null, 2) + "\n");
    writeFileSync(new URL(`${name}.js`, folder), `window.vibeApi = ${JSON.stringify(document)};\n`);
    console.log(`${name}: ${count} operations`);
  } catch (error) {
    console.error(`${name}: ${origin} does not answer (${error.message}). Start the hosts with ./scripts/dev.sh api`);
    process.exitCode = 1;
  }
}
