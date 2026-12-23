import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const html = readFileSync(join(root, "chat.html"), "utf8");
const worker = readFileSync(join(root, "worker/kick-auth.js"), "utf8");
const wrangler = readFileSync(join(root, "wrangler.toml"), "utf8");
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1].trim())
  .filter(Boolean);

if (!scripts.length) throw new Error("No inline JavaScript found in chat.html.");

const temp = mkdtempSync(join(tmpdir(), "smk-check-"));
try {
  for (let index = 0; index < scripts.length; index++) {
    const file = join(temp, "chat-" + index + ".js");
    writeFileSync(file, scripts[index]);
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (result.status !== 0) {
      process.stderr.write(result.stderr || result.stdout);
      throw new Error("JavaScript syntax check failed for chat.html script " + (index + 1) + ".");
    }
  }
  const workerFile = join(temp, "kick-auth.js");
  writeFileSync(workerFile, worker);
  const workerCheck = spawnSync(process.execPath, ["--check", workerFile], { encoding: "utf8" });
  if (workerCheck.status !== 0) {
    process.stderr.write(workerCheck.stderr || workerCheck.stdout);
    throw new Error("JavaScript syntax check failed for worker/kick-auth.js.");
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

const checks = [
  ["Kick accepts Barbe Noire whip", worker.includes("!fouet\\s+barbe")],
  ["Kick accepts Barbe Noire ninja stars", worker.includes("!etoileninja\\s+barbe")],
  ["Kick scope parsing splits whitespace", worker.includes("tokenInfo.scope.split(/\\s+/)")],
  ["Buisson cooldown is at least ten minutes", html.includes("BUISSON_COOLDOWN_MS=10*60*1000")],
  ["Harvest priority order is persisted", html.includes("smk_harvest_priority_v1") && html.includes("harvestPriorityPersist")],
  ["Grouped automation follows the user priority order", html.includes("harvestPriorityOrder.filter(id=>harvestCommands[id])")],
  ["Priority order can be changed with accessible controls", html.includes("harvestPriorityMove(index,-1)") && html.includes("aria-label",html.indexOf("function harvestPriorityRender"))],
  ["Sequences wait for the buisson cooldown", html.includes("targets.map(buissonCooldownRemaining)")],
  ["Barbe Noire defense adapts to inventory", html.includes("function barbeDefensePlan(")],
  ["Event classification recognizes Barbe Noire", html.includes("barbe\\s*noire")],
  ["Emergency stop is persisted", html.includes("smk_emergency_stop")],
  ["Emergency stop blocks command sends", html.includes("if(emergencyStopActive)throw Error")],
  ["Emergency stop interrupts Barbe Noire defense", html.includes("barbeState.cancelRequested")],
  ["Manual resume leaves stopped automations stopped", html.includes("les automatisations restent")],
  ["Worker logs are enabled", wrangler.includes("[observability.logs]") && wrangler.includes("enabled = true")],
  ["Worker traces sample five percent", wrangler.includes("head_sampling_rate = 0.05")],
  ["Worker query strings are redacted", wrangler.includes("redact_query_string = true")]
];
const failed = checks.filter(([, passed]) => !passed);
for (const [name, passed] of checks) console.log((passed ? "PASS" : "FAIL") + "  " + name);
if (failed.length) process.exitCode = 1;
