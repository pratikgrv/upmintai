import { spawn } from "node:child_process";

const procs = [
  spawn("pnpm", ["dev:server"], { stdio: "inherit", shell: true }),
  spawn("pnpm", ["dev:client"], { stdio: "inherit", shell: true }),
];

const shutdown = () => {
  for (const proc of procs) {
    if (!proc.killed) proc.kill("SIGTERM");
  }
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
