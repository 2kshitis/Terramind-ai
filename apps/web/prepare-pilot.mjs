import { copyFileSync, existsSync, writeFileSync, readFileSync } from "node:fs";
const source = "../../services/api/pune-roads.json";
const snapshot = "public/pilot-graph.json";
if (existsSync(source)) copyFileSync(source, snapshot);
if (
  (process.env.VERCEL || process.env.BUNDLED_ROUTES === "1") &&
  (!existsSync(snapshot) || !JSON.parse(readFileSync(snapshot, "utf8")).points)
)
  throw Error(
    "Stage services/api/pune-roads.json as apps/web/public/pilot-graph.json before deploying.",
  );

// Compose uses the Python API and builds the web folder in isolation.
if (!existsSync(snapshot)) writeFileSync(snapshot, "{}");
