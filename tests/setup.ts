import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

mkdirSync("data", { recursive: true });
const file = "./data/test-" + randomUUID() + ".db";
writeFileSync(file, "", { flag: "wx" });

process.on("exit", () => rmSync(file, { force: true }));

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "file:" + file;
process.env.JWT_SECRET = randomBytes(32).toString("hex");

if (!existsSync("generated/prisma/client.ts")) {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "generate"]);
}

execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"]);
