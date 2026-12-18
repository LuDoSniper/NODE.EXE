import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync("data", { recursive: true });
appendFileSync("data/helpdesk-demo.db", "");

if (!existsSync(".env")) {
    const example = readFileSync(".env.example", "utf8");
    const secret = randomBytes(32).toString("hex");
    writeFileSync(".env", example.replace("JWT_SECRET=", "JWT_SECRET=" + secret), { flag: "wx" });
}

process.env.NODE_ENV = "development";
process.env.DATABASE_URL = "file:./data/helpdesk-demo.db";

for (const args of [["generate"], ["migrate", "deploy"], ["db", "seed"]]) {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", ...args], { stdio: "inherit" });
}

await import("../src/server.ts");
