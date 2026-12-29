#!/usr/bin/env node
/**
 * Cross-platform helper for staging files inside os.tmpdir() so that
 * chrome-devtools-mcp upload_file / take_screenshot work without custom
 * --workspace flags, including on Windows where os.tmpdir() may use 8.3
 * short paths.
 *
 * Usage:
 *   node stage_for_devtools_upload.mjs mkdir [tag]
 *   node stage_for_devtools_upload.mjs stage <file1> [file2 ...]
 *   node stage_for_devtools_upload.mjs cleanup <stageDir>
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const STAGE_PREFIX = 'devtools-upload-';

function fail(message) {
  process.stderr.write(`ERROR: ${message}\n`);
  process.exit(1);
}

function getTmpRoot() {
  return os.tmpdir();
}

function sanitizeTag(rawTag) {
  if (!rawTag) return '';
  return rawTag.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
}

function uniqueDestName(dir, originalName) {
  const ext = path.extname(originalName);
  const base = path.basename(originalName, ext);
  let candidate = originalName;
  let counter = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${base}_${counter}${ext}`;
    counter += 1;
  }
  return candidate;
}

function handleMkdir(args) {
  if (args.length > 1) {
    fail('mkdir accepts at most one optional tag argument.');
  }
  const tmpRoot = getTmpRoot();
  const tag = sanitizeTag(args[0]);
  const prefix = tag ? `${STAGE_PREFIX}${tag}-` : STAGE_PREFIX;
  const suffix = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const stageDir = path.join(tmpRoot, `${prefix}${suffix}`);
  fs.mkdirSync(stageDir, { recursive: true });
  process.stdout.write(`${JSON.stringify({ tmpRoot, stageDir }, null, 2)}\n`);
}

function handleStage(sourceArgs) {
  if (sourceArgs.length === 0) {
    fail('stage requires at least one source file path.');
  }

  // Validate all inputs before creating any temp directory.
  const validated = sourceArgs.map((rawPath) => {
    const resolved = path.resolve(rawPath);
    if (!fs.existsSync(resolved)) {
      fail(`Source file does not exist: ${resolved}`);
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      fail(`Source path is not a regular file: ${resolved}`);
    }
    return { source: resolved, originalName: path.basename(resolved), size: stat.size };
  });

  const tmpRoot = getTmpRoot();
  const suffix = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const stageDir = path.join(tmpRoot, `${STAGE_PREFIX}${suffix}`);
  fs.mkdirSync(stageDir, { recursive: true });

  const files = validated.map((item) => {
    const name = uniqueDestName(stageDir, item.originalName);
    const stagedPath = path.join(stageDir, name);
    fs.copyFileSync(item.source, stagedPath);
    return {
      source: item.source,
      name,
      stagedPath,
      size: item.size,
    };
  });

  process.stdout.write(`${JSON.stringify({ tmpRoot, stageDir, files }, null, 2)}\n`);
}

function handleCleanup(args) {
  if (args.length !== 1) {
    fail('cleanup requires exactly one stageDir argument.');
  }

  const tmpRootReal = fs.realpathSync(getTmpRoot());
  const targetInput = path.resolve(args[0]);
  if (!fs.existsSync(targetInput)) {
    process.stdout.write(`${JSON.stringify({ cleaned: false, reason: 'not_found', stageDir: targetInput }, null, 2)}\n`);
    return;
  }

  const targetReal = fs.realpathSync(targetInput);
  const rel = path.relative(tmpRootReal, targetReal);
  const dirName = path.basename(targetReal);

  // Strict guard: refuse to delete anything outside os.tmpdir() or without our prefix.
  if (
    !rel ||
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    !dirName.startsWith(STAGE_PREFIX) ||
    path.dirname(rel) !== '.'
  ) {
    fail(`Refusing to delete unsafe directory: ${targetReal}`);
  }

  fs.rmSync(targetReal, { recursive: true, force: true });
  process.stdout.write(`${JSON.stringify({ cleaned: true, stageDir: targetReal }, null, 2)}\n`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'mkdir') {
  handleMkdir(rest);
} else if (command === 'stage') {
  handleStage(rest);
} else if (command === 'cleanup') {
  handleCleanup(rest);
} else {
  fail('Usage: node stage_for_devtools_upload.mjs <mkdir|stage|cleanup> ...');
}
