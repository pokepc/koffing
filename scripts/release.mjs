import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const pkgRelPath = "packages/koffing/package.json";
const pkgPath = resolve(rootDir, pkgRelPath);

const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const PREID_RE = /^[A-Za-z][0-9A-Za-z-]*$/;
const BUMPS = new Set([
  "major",
  "minor",
  "patch",
  "premajor",
  "preminor",
  "prepatch",
  "prerelease",
]);

function usage() {
  console.log(`Usage: pnpm release <major|minor|patch|premajor|preminor|prepatch|prerelease|SEMVER> [options]

Options:
  --preid <id>   Prerelease identifier for pre* bumps (default: beta)
  -n, --dry-run  Validate and print planned actions without modifying git or files
  -h, --help     Show this help message

Examples:
  pnpm release patch
  pnpm release minor
  pnpm release 3.0.0
  pnpm release 3.0.0-beta.1 --dry-run`);
}

function die(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function git(args, options = {}) {
  return execFileSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
}

function tagExists(tag) {
  try {
    git(["rev-parse", "-q", "--verify", `refs/tags/${tag}`]);
    return true;
  } catch {
    return false;
  }
}

function parseSemver(value) {
  const match = SEMVER_RE.exec(value);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
    build: match[5] ?? null,
  };
}

function resolveNextVersion(current, target, preid, explicitPreid) {
  const parsed = parseSemver(current);
  if (!parsed) die(`Current version "${current}" in ${pkgRelPath} is not valid semver.`);

  if (!BUMPS.has(target)) {
    const normalized = target.startsWith("v") ? target.slice(1) : target;
    if (!parseSemver(normalized)) {
      die(`Invalid version or bump "${target}". Use major, minor, patch, or valid semver.`);
    }
    return normalized;
  }

  const { major, minor, patch, prerelease } = parsed;
  switch (target) {
    case "major":
      return minor === 0 && patch === 0 && prerelease ? `${major}.0.0` : `${major + 1}.0.0`;
    case "minor":
      return patch === 0 && prerelease ? `${major}.${minor}.0` : `${major}.${minor + 1}.0`;
    case "patch":
      return prerelease ? `${major}.${minor}.${patch}` : `${major}.${minor}.${patch + 1}`;
    case "premajor":
      return `${major + 1}.0.0-${preid}.0`;
    case "preminor":
      return `${major}.${minor + 1}.0-${preid}.0`;
    case "prepatch":
      return `${major}.${minor}.${patch + 1}-${preid}.0`;
    case "prerelease": {
      if (!prerelease) return `${major}.${minor}.${patch + 1}-${preid}.0`;
      const parts = prerelease.split(".");
      if (explicitPreid && parts[0] !== preid) {
        return `${major}.${minor}.${patch}-${preid}.0`;
      }
      const last = parts[parts.length - 1];
      if (/^\d+$/.test(last)) {
        parts[parts.length - 1] = String(Number(last) + 1);
      } else {
        parts.push("0");
      }
      return `${major}.${minor}.${patch}-${parts.join(".")}`;
    }
    default:
      die(`Unsupported bump "${target}".`);
  }
}

const args = process.argv.slice(2);
let target = null;
let dryRun = false;
let preid = "beta";
let explicitPreid = false;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "-h" || arg === "--help") {
    usage();
    process.exit(0);
  } else if (arg === "-n" || arg === "--dry-run") {
    dryRun = true;
  } else if (arg === "--preid") {
    const next = args[++i];
    if (!next) die("Missing value for --preid.");
    preid = next;
    explicitPreid = true;
  } else if (arg.startsWith("--preid=")) {
    preid = arg.slice("--preid=".length);
    explicitPreid = true;
  } else if (arg.startsWith("-")) {
    die(`Unknown option "${arg}". Run with --help for usage.`);
  } else if (target === null) {
    target = arg;
  } else {
    die(`Unexpected argument "${arg}". Run with --help for usage.`);
  }
}

if (!target) {
  usage();
  process.exit(1);
}

if (!PREID_RE.test(preid)) {
  die(`Invalid prerelease identifier "${preid}".`);
}

const dirty = git(["status", "--porcelain"]).trim();
if (dirty) {
  die("Working tree is not clean. Commit or stash your changes before releasing.");
}

const branch = git(["branch", "--show-current"]).trim();
if (!branch) {
  die("Cannot release from a detached HEAD.");
}

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const currentVersion = pkg.version;
const nextVersion = resolveNextVersion(currentVersion, target, preid, explicitPreid);

if (nextVersion === currentVersion) {
  die(`Version is already ${currentVersion}.`);
}

if (tagExists(nextVersion) || tagExists(`v${nextVersion}`)) {
  die(`Git tag "${nextVersion}" already exists.`);
}

const commitMessage = `v${nextVersion}`;

if (dryRun) {
  console.log(`[dry-run] branch:  ${branch}`);
  console.log(`[dry-run] package: ${pkgRelPath} (${currentVersion} -> ${nextVersion})`);
  console.log(`[dry-run] commit:  ${commitMessage}`);
  console.log(`[dry-run] tag:     ${nextVersion} (annotated, message "${commitMessage}")`);
  process.exit(0);
}

if (branch !== "main") {
  console.warn(`Warning: releasing from branch "${branch}" (not "main").`);
}

pkg.version = nextVersion;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

git(["add", pkgRelPath], { inherit: true });
git(["commit", "-m", commitMessage], { inherit: true });
git(["tag", "-a", nextVersion, "-m", commitMessage], { inherit: true });

console.log(`\nPrepared release ${nextVersion} (${currentVersion} -> ${nextVersion}).`);
console.log(`Push to publish: git push --follow-tags`);
