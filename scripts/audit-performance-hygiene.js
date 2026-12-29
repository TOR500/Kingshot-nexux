#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MAX_SOURCE_BYTES = 256 * 1024;
const MAX_ASSET_BYTES = {
  ".avif": 512 * 1024,
  ".gif": 512 * 1024,
  ".html": 256 * 1024,
  ".jpeg": 512 * 1024,
  ".jpg": 512 * 1024,
  ".json": 256 * 1024,
  ".mp4": 8 * 1024 * 1024,
  ".otf": 512 * 1024,
  ".png": 512 * 1024,
  ".svg": 256 * 1024,
  ".ttf": 512 * 1024,
  ".wasm": 1024 * 1024,
  ".webm": 8 * 1024 * 1024,
  ".webp": 512 * 1024,
  ".woff": 512 * 1024,
  ".woff2": 512 * 1024
};
const STATIC_ASSET_EXTENSIONS = new Set(Object.keys(MAX_ASSET_BYTES));
const IGNORED_ASSET_DIRECTORIES = new Set([
  ".git", ".github", "docs", "node_modules", "playwright-report",
  "scripts", "test-results", "tests"
]);

function collectSources(directory, extension, root = directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSources(file, extension, root));
    } else if (entry.isFile() && path.extname(entry.name) === extension) {
      files.push({
        path: path.relative(root, file).split(path.sep).join("/"),
        source: fs.readFileSync(file, "utf8")
      });
    }
  }
  return files;
}

function readSource(root, relativePath) {
  return {
    path: relativePath,
    source: fs.readFileSync(path.join(root, relativePath), "utf8")
  };
}

function collectStaticAssets(root) {
  const assets = [];
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_ASSET_DIRECTORIES.has(entry.name)) visit(path.join(directory, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const file = path.join(directory, entry.name);
      const extension = path.extname(entry.name).toLowerCase();
      if (!STATIC_ASSET_EXTENSIONS.has(extension)) continue;
      assets.push({
        path: path.relative(root, file).split(path.sep).join("/"),
        extension,
        sizeBytes: fs.statSync(file).size
      });
    }
  }
  visit(root);
  return assets;
}

function withoutCssComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, " "));
}

function withoutJsComments(source) {
  let state = "code";
  let quote = "";
  let escaped = false;
  const output = source.split("");

  for (let index = 0; index < source.length; index++) {
    const current = source[index];
    const next = source[index + 1];
    if (state === "line-comment") {
      if (current === "\n") state = "code";
      else output[index] = " ";
      continue;
    }
    if (state === "block-comment") {
      if (current === "*" && next === "/") {
        output[index] = output[index + 1] = " ";
        index++;
        state = "code";
      } else if (current !== "\n") {
        output[index] = " ";
      }
      continue;
    }
    if (state === "string") {
      if (escaped) escaped = false;
      else if (current === "\\") escaped = true;
      else if (current === quote) state = "code";
      continue;
    }
    if (current === "'" || current === '"' || current === "`") {
      state = "string";
      quote = current;
    } else if (current === "/" && next === "/") {
      output[index] = output[index + 1] = " ";
      index++;
      state = "line-comment";
    } else if (current === "/" && next === "*") {
      output[index] = output[index + 1] = " ";
      index++;
      state = "block-comment";
    }
  }
  return output.join("");
}

function lineAt(source, index) {
  return source.slice(0, index).split("\n").length;
}

function countIdentifier(source, identifier) {
  return [...source.matchAll(new RegExp(`\\b${identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"))].length;
}

function hasAttribute(attributes, name) {
  const match = attributes.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return Boolean(match && match[2].trim());
}

function extractText(markup) {
  return markup
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|#160);/gi, " ")
    .replace(/&(?:amp|lt|gt|quot|#39);/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inspectIconButtons(htmlFiles, javascriptFiles) {
  const advisories = [];
  const runtimeCode = javascriptFiles.map(file => withoutJsComments(file.source)).join("\n");
  for (const file of htmlFiles) {
    const buttonPattern = /<button\b([^>]*)>([\s\S]*?)<\/button\s*>/gi;
    for (const match of file.source.matchAll(buttonPattern)) {
      const attributes = match[1];
      const content = match[2];
      const declaredName = [
        "aria-label", "aria-labelledby", "title",
        "data-i18n-aria-label", "data-i18n-title", "data-i18n"
      ].some(name => hasAttribute(attributes, name));
      const text = extractText(content);
      if (declaredName || /[\p{L}\p{N}]/u.test(text)) continue;
      const id = attributes.match(/\bid\s*=\s*(["'])(.*?)\1/i)?.[2];
      if (id) {
        const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const dynamicName = new RegExp(
          `(?:getElementById\\(\\s*["']${escapedId}["']\\s*\\)|querySelector\\(\\s*["']#${escapedId}["']\\s*\\))\\s*\\.\\s*(?:textContent|innerText|innerHTML|ariaLabel)\\s*=`
        );
        if (dynamicName.test(runtimeCode)) continue;
      }
      const label = id || attributes.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2] || "button";
      advisories.push({
        file: file.path,
        line: lineAt(file.source, match.index),
        message: `button "${label}" appears icon-only and has no static accessible name; verify or add an aria-label`
      });
    }
  }
  return advisories;
}

function inspectDeadCode(javascriptFiles, stylesheetFiles, htmlFiles) {
  const advisories = [];
  const markupAndScripts = [...javascriptFiles, ...htmlFiles].map(file => withoutJsComments(file.source)).join("\n");
  const cssNames = new Set();
  for (const file of stylesheetFiles) {
    const source = withoutCssComments(file.source);
    for (const match of source.matchAll(/(?:^|[\s>+~,:])\.([A-Za-z_][\w-]*)/gm)) {
      cssNames.add(match[1]);
    }
  }
  const unusedClasses = [...cssNames].filter(name => !new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(markupAndScripts));
  if (unusedClasses.length) {
    advisories.push({
      file: "css/",
      line: 1,
      message: `possible unused CSS classes (${unusedClasses.length}): ${unusedClasses.slice(0, 10).join(", ")}${unusedClasses.length > 10 ? ", …" : ""}`
    });
  }

  const javascript = javascriptFiles.map(file => withoutJsComments(file.source)).join("\n");
  const functionNames = new Set();
  for (const file of javascriptFiles) {
    for (const match of withoutJsComments(file.source).matchAll(/\bfunction\s+([\w$]+)\s*\(/g)) {
      functionNames.add(match[1]);
    }
  }
  const possiblyUnusedFunctions = [...functionNames].filter(name => countIdentifier(javascript + "\n" + htmlFiles.map(file => file.source).join("\n"), name) === 1);
  if (possiblyUnusedFunctions.length) {
    advisories.push({
      file: "js/",
      line: 1,
      message: `possible unused function declarations (${possiblyUnusedFunctions.length}): ${possiblyUnusedFunctions.slice(0, 10).join(", ")}${possiblyUnusedFunctions.length > 10 ? ", …" : ""}`
    });
  }
  return advisories;
}

function inspectConsoleErrors(javascriptFiles) {
  const advisories = [];
  for (const file of javascriptFiles) {
    const source = withoutJsComments(file.source);
    const matches = [...source.matchAll(/\bconsole\s*\.\s*error\s*\(/g)];
    if (matches.length) {
      advisories.push({
        file: file.path,
        line: lineAt(source, matches[0].index),
        message: `${matches.length} console.error call site(s); review for intentional diagnostics (not treated as a failure)`
      });
    }
  }
  return advisories;
}

function inspectServiceWorkerVersion(serviceWorkerSource, applicationSource) {
  if (!serviceWorkerSource || !applicationSource) return [];
  const cacheName = serviceWorkerSource.match(/\bCACHE_NAME\s*=\s*(["'])(.*?)\1/);
  const appVersion = applicationSource.match(/\bASSET_VERSION\s*=\s*(["'])(.*?)\1/);
  if (!cacheName || !appVersion) {
    return [{
      file: "sw.js",
      line: 1,
      message: "could not read CACHE_NAME and ASSET_VERSION; verify their values after changing precached app assets"
    }];
  }
  const cacheVersion = cacheName[2].match(/-v(\d+)$/)?.[1];
  if (!cacheVersion || !/^\d+$/.test(appVersion[2])) {
    return [{
      file: "sw.js",
      line: 1,
      message: "CACHE_NAME or ASSET_VERSION uses an unrecognized format; verify the relationship when changing precached assets"
    }];
  }
  if (cacheVersion !== appVersion[2]) {
    return [{
      file: "sw.js",
      line: lineAt(serviceWorkerSource, cacheName.index),
      message: `static cache version v${cacheVersion} differs from app ASSET_VERSION v${appVersion[2]}; confirm this is intentional when changing precached assets`
    }];
  }
  return [];
}

function auditSources({
  javascriptFiles = [],
  stylesheetFiles = [],
  assetFiles = [],
  htmlFiles = [],
  serviceWorkerSource = "",
  applicationSource = ""
} = {}) {
  const findings = [];
  const advisories = [];

  for (const file of [...javascriptFiles, ...stylesheetFiles]) {
    const bytes = Buffer.byteLength(file.source, "utf8");
    if (bytes > MAX_SOURCE_BYTES) {
      findings.push({
        file: file.path,
        line: 1,
        message: `source is ${Math.ceil(bytes / 1024)} KiB (maximum ${MAX_SOURCE_BYTES / 1024} KiB); split the feature or load it only when needed`
      });
    }
  }

  for (const asset of assetFiles) {
    const budget = MAX_ASSET_BYTES[asset.extension];
    if (budget && asset.sizeBytes > budget) {
      findings.push({
        file: asset.path,
        line: 1,
        message: `asset is ${Math.ceil(asset.sizeBytes / 1024)} KiB (maximum ${budget / 1024} KiB); compress, resize, or split it`
      });
    }
  }

  for (const file of stylesheetFiles) {
    const source = withoutCssComments(file.source);
    for (const match of source.matchAll(/@import\b/gi)) {
      findings.push({
        file: file.path,
        line: lineAt(source, match.index),
        message: "CSS @import delays stylesheet discovery; use a link element or combine the stylesheet"
      });
    }
  }

  for (const file of javascriptFiles) {
    const source = withoutJsComments(file.source);
    if (!/\bnew\s+XMLHttpRequest\s*\(/.test(source)) continue;
    const synchronousOpen = /\b[\w$]+\.open\s*\(\s*(["'])[^"'\n]*\1\s*,\s*[^,\n]+,\s*false\s*\)/g;
    for (const match of source.matchAll(synchronousOpen)) {
      findings.push({
        file: file.path,
        line: lineAt(source, match.index),
        message: "synchronous XMLHttpRequest blocks the main thread; use fetch or asynchronous XHR"
      });
    }
  }

  advisories.push(...inspectServiceWorkerVersion(serviceWorkerSource, applicationSource));
  advisories.push(...inspectConsoleErrors(javascriptFiles));
  advisories.push(...inspectIconButtons(htmlFiles, javascriptFiles));
  advisories.push(...inspectDeadCode(javascriptFiles, stylesheetFiles, htmlFiles));
  return { findings, advisories };
}

function main() {
  const root = path.join(__dirname, "..");
  const javascriptFiles = [
    ...collectSources(path.join(root, "js"), ".js", root),
    readSource(root, "sw.js")
  ];
  const stylesheetFiles = collectSources(path.join(root, "css"), ".css", root);
  const htmlFiles = [
    ...collectSources(path.join(root, "partials"), ".html", root),
    readSource(root, "index.html")
  ];
  const serviceWorkerSource = javascriptFiles.find(file => file.path === "sw.js")?.source || "";
  const applicationSource = javascriptFiles.find(file => file.path === "js/app.js")?.source || "";
  const assetFiles = collectStaticAssets(root);
  const { findings, advisories } = auditSources({
    javascriptFiles,
    stylesheetFiles,
    assetFiles,
    htmlFiles,
    serviceWorkerSource,
    applicationSource
  });

  if (advisories.length) {
    console.log(`Performance hygiene review notes (${advisories.length}; non-blocking):`);
    for (const advisory of advisories) {
      console.log(`- ${advisory.file}:${advisory.line}: ${advisory.message}`);
    }
  }
  console.log("Limitations: this is static analysis; dynamically generated CSS/classes/functions, runtime localization, and indirect button names may be missed or flagged. console.error sites and SW/app version differences are informational because logging can be intentional and version identifiers may have separate lifecycles. Budgets are per-file on-disk bytes, not compressed/total transfer size; external CDN payloads and runtime performance are not measured.");

  if (findings.length) {
    console.error(`Performance hygiene audit failed (${findings.length} finding${findings.length === 1 ? "" : "s"}):`);
    for (const finding of findings) {
      console.error(`- ${finding.file}:${finding.line}: ${finding.message}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`Performance hygiene audit passed (${javascriptFiles.length} JavaScript, ${stylesheetFiles.length} CSS, and ${assetFiles.length} other static assets checked).`);
}

if (require.main === module) main();

module.exports = {
  MAX_ASSET_BYTES,
  MAX_SOURCE_BYTES,
  auditSources,
  collectSources,
  collectStaticAssets,
  readSource
};
