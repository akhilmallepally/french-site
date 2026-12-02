// Starting and stopping the `next start` server the HTTP tests use (Prompt 100), so no run depends on a
// server left over from another: test:gating starts its own on a free port, and test:progress-e2e stops
// whatever still holds Playwright's port before it starts.
//
// - The server is started as `node node_modules/next/dist/bin/next start` (not through npx), so the
//   process we hold is the server itself and stopping it leaves no orphaned child on Windows.
// - Readiness is a real condition: the server answers a page, not a fixed sleep.
// - Test output (server log, failure details, Playwright traces) goes in test-output/, git-ignored.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

const isWin = process.platform === "win32";
export const OUTPUT_DIR = path.join(process.cwd(), "test-output");

/** test-output/<name>/<timestamp>/, created. */
export function runDir(name) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(OUTPUT_DIR, name, stamp);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** The PIDs listening on a TCP port (Windows: netstat; elsewhere: lsof). */
export function pidsOnPort(port) {
  if (isWin) {
    const out = spawnSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8" }).stdout ?? "";
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      if (cols[0] === "TCP" && cols[3] === "LISTENING" && cols[1].endsWith(`:${port}`) && Number(cols[4]) > 0) pids.add(Number(cols[4]));
    }
    return [...pids];
  }
  const out = spawnSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" }).stdout ?? "";
  return out.split(/\s+/).filter(Boolean).map(Number);
}

/** Stops a process and everything it started. */
export function killTree(pid) {
  if (!pid) return;
  if (isWin) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }
}

/** Stops whatever listens on `port` and waits until the port is free. Returns the PIDs it stopped. */
export async function freeThePort(port) {
  const pids = pidsOnPort(port);
  for (const pid of pids) killTree(pid);
  for (let i = 0; i < 50 && pidsOnPort(port).length; i++) await new Promise((r) => setTimeout(r, 100));
  if (pidsOnPort(port).length) throw new Error(`port ${port} is still in use after stopping ${pids.join(", ")}`);
  return pids;
}

/** A TCP port nothing is listening on. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/**
 * Starts `next start` on `port`, logging to `logFile`, and resolves once `readyPath` answers 200.
 * Fails (and stops the server) if it exits or isn't ready within `timeoutMs`.
 */
export async function startNext({ port, logFile, env = process.env, readyPath = "/", timeoutMs = 60_000 }) {
  const log = fs.openSync(logFile, "a");
  const child = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], {
    env,
    stdio: ["ignore", log, log],
    detached: !isWin, // its own process group, so killTree(-pid) stops it on Linux and macOS
  });
  // The server mustn't keep the test's process alive: the test stops it (killTree) when it exits.
  child.unref();
  let exited = null;
  child.once("exit", (code) => (exited = code ?? "signal"));
  const url = `http://127.0.0.1:${port}${readyPath}`;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (exited !== null) throw new Error(`next start exited (${exited}) before it was ready; see ${logFile}`);
    try {
      const res = await fetch(url, { redirect: "manual" });
      await res.arrayBuffer();
      if (res.status === 200) return { pid: child.pid, url: `http://localhost:${port}`, readyMs: Date.now() - started };
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  killTree(child.pid);
  throw new Error(`next start wasn't ready on ${url} within ${timeoutMs} ms; see ${logFile}`);
}
