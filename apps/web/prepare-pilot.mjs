import { copyFileSync, existsSync } from "node:fs";
const source = "../../services/api/pune-roads.json";
const snapshot = "public/pilot-graph.json";
if (existsSync(source)) copyFileSync(source, snapshot);
if (
  (process.env.VERCEL || process.env.BUNDLED_ROUTES === "1") &&
  !existsSync(snapshot)
)
  throw Error(
    "Stage services/api/pune-roads.json as apps/web/public/pilot-graph.json before deploying.",
  );
