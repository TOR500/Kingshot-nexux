#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const script = path.join(__dirname, "i18n-sync.js");
const result = spawnSync(process.execPath, [script, "--check"], { stdio: "inherit" });
process.exit(result.status ?? 1);
