#!/usr/bin/env node
const { spawn } = require("node:child_process");
const path = require("node:path");

const cli = require.resolve("@playwright/test/cli");
const child = spawn(process.execPath, [cli, "test", "tests/calculator-simulator.spec.js", ...process.argv.slice(2)], {
  cwd: path.join(__dirname, ".."),
  stdio: "inherit"
});

child.on("error", error => {
  console.error("Could not start calculator audit:", error.message);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
