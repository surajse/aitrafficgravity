import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type ViolationCode =
  | "MISSING_LICENSE_FILE"
  | "FORBIDDEN_PACKAGES_DB"
  | "MIT_IMPORTS_NON_MIT"
  | "MIT_DEPENDS_ON_NON_MIT"
  | "GPL_DEPENDENCY_DETECTED"
  | "BANNED_HOSTINGER_RUNTIME_DEP";

export interface LicenseViolation {
  code: ViolationCode;
  file: string;
  message: string;
  specifier?: string;
}

export interface LicenseAuditResult {
  ok: boolean;
  scannedFiles: number;
  violations: LicenseViolation[];
}

export interface LicenseAuditOptions {
  requireRootLicenseFiles?: boolean;
}

const REQUIRED_LICENSE_FILES = ["LICENSE-MIT", "LICENSE-AGPL", "LICENSE-EE"] as const;
const MIT_ROOTS = ["packages", "skills"] as const;
const NON_MIT_PACKAGE_NAMES = new Set<string>([
  "@aitrafficgravity/web",
  "@aitrafficgravity/ingest-worker",
  "@aitrafficgravity/ee",
]);
const BANNED_GPL_PREFIXES = ["@billingsdk/"] as const;
const BANNED_GPL_EXACT = new Set<string>(["@billingsdk/cli", "billingsdk"]);
const BANNED_HOSTINGER_RUNTIME_DEPS = new Set<string>([
  "puppeteer",
  "puppeteer-core",
  "playwright",
  "playwright-core",
  "@playwright/test",
  "socket.io",
  "socket.io-client",
  "sharp",
]);
const IGNORED_DIRS = new Set<string>([
  "node_modules",
  "dist",
  "build",
  ".next",
  ".turbo",
  ".wrangler",
  "coverage",
  ".git",
]);
const SOURCE_EXTENSIONS = new Set<string>([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);

const ALL_DEP_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;
const RUNTIME_DEP_SECTIONS = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

interface PackageJsonShape {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function toPosixRelative(rootDir: string, targetPath: string): string {
  return path.relative(rootDir, targetPath).split(path.sep).join("/");
}

function isInsideDir(targetPath: string, baseDir: string): boolean {
  const rel = path.relative(baseDir, targetPath);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function isBannedGplPackage(pkgName: string): boolean {
  if (BANNED_GPL_EXACT.has(pkgName)) {
    return true;
  }
  return BANNED_GPL_PREFIXES.some((prefix) => pkgName.startsWith(prefix));
}

function isNonMitWorkspaceSpecifier(specifier: string): boolean {
  if (NON_MIT_PACKAGE_NAMES.has(specifier)) {
    return true;
  }
  for (const name of NON_MIT_PACKAGE_NAMES) {
    if (specifier.startsWith(`${name}/`)) {
      return true;
    }
  }
  return (
    specifier === "apps" ||
    specifier.startsWith("apps/") ||
    specifier === "ee" ||
    specifier.startsWith("ee/") ||
    specifier === "@ee" ||
    specifier.startsWith("@ee/") ||
    specifier === "@apps" ||
    specifier.startsWith("@apps/")
  );
}

/**
 * Strips line and block comments while preserving string literals so specifiers
 * and URLs inside quotes are not corrupted and commented examples do not cause
 * false positives.
 */
function stripComments(source: string): string {
  let result = "";
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      result += ch;
      i += 1;
      while (i < len) {
        const cur = source[i];
        result += cur;
        if (cur === "\\" && i + 1 < len) {
          i += 1;
          result += source[i];
        } else if (cur === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len) {
        if (source[i] === "*" && source[i + 1] === "/") {
          i += 2;
          break;
        }
        if (source[i] === "\n") {
          result += "\n";
        }
        i += 1;
      }
      continue;
    }

    result += ch;
    i += 1;
  }

  return result;
}

export function extractModuleSpecifiers(source: string): string[] {
  const cleaned = stripComments(source);
  const specifiers = new Set<string>();
  const patterns: RegExp[] = [
    /\b(?:import|export)\s+(?:type\s+)?[\w*{}\s,$]+?\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null = pattern.exec(cleaned);
    while (match !== null) {
      const captured = match[1];
      if (captured !== undefined && captured.length > 0) {
        specifiers.add(captured);
      }
      match = pattern.exec(cleaned);
    }
  }

  return [...specifiers];
}

function collectFiles(dir: string, predicate: (filePath: string) => boolean): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (IGNORED_DIRS.has(entry)) {
      continue;
    }
    const fullPath = path.join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      files.push(...collectFiles(fullPath, predicate));
    } else if (stats.isFile() && predicate(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

function readPackageJson(pkgPath: string): PackageJsonShape | null {
  if (!existsSync(pkgPath)) {
    return null;
  }
  const raw = readFileSync(pkgPath, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  return parsed as PackageJsonShape;
}

function getDepNames(
  pkg: PackageJsonShape,
  sections: readonly (keyof PackageJsonShape)[],
): Array<{ section: keyof PackageJsonShape; name: string }> {
  const result: Array<{ section: keyof PackageJsonShape; name: string }> = [];
  for (const section of sections) {
    const map = pkg[section];
    if (map && typeof map === "object") {
      for (const name of Object.keys(map)) {
        result.push({ section, name });
      }
    }
  }
  return result;
}

export function checkLicenseBoundaries(
  rootDir: string,
  options: LicenseAuditOptions = {},
): LicenseAuditResult {
  const resolvedRoot = path.resolve(rootDir);
  const requireRootLicenseFiles = options.requireRootLicenseFiles ?? true;
  const violations: LicenseViolation[] = [];
  let scannedFiles = 0;

  if (requireRootLicenseFiles) {
    for (const licenseFile of REQUIRED_LICENSE_FILES) {
      if (!existsSync(path.join(resolvedRoot, licenseFile))) {
        violations.push({
          code: "MISSING_LICENSE_FILE",
          file: licenseFile,
          message: `Required split-license file "${licenseFile}" is missing at repository root.`,
        });
      }
    }
  }

  const packagesDbDir = path.join(resolvedRoot, "packages", "db");
  if (existsSync(packagesDbDir)) {
    violations.push({
      code: "FORBIDDEN_PACKAGES_DB",
      file: "packages/db",
      message:
        "MIT directory packages/db is forbidden. Keep the AGPL Drizzle schema strictly inside apps/web/src/db.",
    });
  }

  const appsDir = path.join(resolvedRoot, "apps");
  const eeDir = path.join(resolvedRoot, "ee");

  for (const mitRoot of MIT_ROOTS) {
    const mitRootDir = path.join(resolvedRoot, mitRoot);
    if (!existsSync(mitRootDir)) {
      continue;
    }

    const sourceFiles = collectFiles(mitRootDir, (filePath) =>
      SOURCE_EXTENSIONS.has(path.extname(filePath)),
    );
    for (const filePath of sourceFiles) {
      scannedFiles += 1;
      const content = readFileSync(filePath, "utf8");
      const specifiers = extractModuleSpecifiers(content);
      const relFile = toPosixRelative(resolvedRoot, filePath);

      for (const specifier of specifiers) {
        if (specifier.startsWith(".")) {
          const target = path.resolve(path.dirname(filePath), specifier);
          if (isInsideDir(target, appsDir) || isInsideDir(target, eeDir)) {
            violations.push({
              code: "MIT_IMPORTS_NON_MIT",
              file: relFile,
              specifier,
              message: `MIT file "${relFile}" imports non-MIT path "${specifier}" (${toPosixRelative(resolvedRoot, target)}).`,
            });
          }
        } else if (isNonMitWorkspaceSpecifier(specifier)) {
          violations.push({
            code: "MIT_IMPORTS_NON_MIT",
            file: relFile,
            specifier,
            message: `MIT file "${relFile}" imports non-MIT module "${specifier}".`,
          });
        }
      }
    }

    const pkgFiles = collectFiles(
      mitRootDir,
      (filePath) => path.basename(filePath) === "package.json",
    );
    for (const pkgFile of pkgFiles) {
      scannedFiles += 1;
      const pkg = readPackageJson(pkgFile);
      if (!pkg) {
        continue;
      }
      const relFile = toPosixRelative(resolvedRoot, pkgFile);
      for (const { section, name } of getDepNames(pkg, ALL_DEP_SECTIONS)) {
        if (isNonMitWorkspaceSpecifier(name)) {
          violations.push({
            code: "MIT_DEPENDS_ON_NON_MIT",
            file: relFile,
            specifier: name,
            message: `MIT manifest "${relFile}" (${section}) declares non-MIT dependency "${name}".`,
          });
        }
        if (isBannedGplPackage(name)) {
          violations.push({
            code: "GPL_DEPENDENCY_DETECTED",
            file: relFile,
            specifier: name,
            message: `MIT manifest "${relFile}" (${section}) declares banned GPL-3.0 dependency "${name}".`,
          });
        }
      }
    }
  }

  const webPkgPath = path.join(resolvedRoot, "apps", "web", "package.json");
  const webPkg = readPackageJson(webPkgPath);
  if (webPkg) {
    scannedFiles += 1;
    const relWebPkg = toPosixRelative(resolvedRoot, webPkgPath);
    for (const { section, name } of getDepNames(webPkg, ALL_DEP_SECTIONS)) {
      if (isBannedGplPackage(name)) {
        violations.push({
          code: "GPL_DEPENDENCY_DETECTED",
          file: relWebPkg,
          specifier: name,
          message: `apps/web manifest (${section}) declares banned GPL-3.0 dependency "${name}". Use MIT Tailwind + Radix/shadcn components instead.`,
        });
      }
    }
    for (const { section, name } of getDepNames(webPkg, RUNTIME_DEP_SECTIONS)) {
      if (BANNED_HOSTINGER_RUNTIME_DEPS.has(name)) {
        violations.push({
          code: "BANNED_HOSTINGER_RUNTIME_DEP",
          file: relWebPkg,
          specifier: name,
          message: `apps/web manifest (${section}) declares banned Hostinger Business runtime dependency "${name}".`,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    scannedFiles,
    violations,
  };
}

function isExecutedDirectly(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) {
    return false;
  }
  return path.resolve(entryArg) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
  const result = checkLicenseBoundaries(process.cwd());
  if (!result.ok) {
    console.error(
      `\n[check:licenses] FAILED with ${result.violations.length} violation(s) (${result.scannedFiles} file(s) scanned):`,
    );
    for (const v of result.violations) {
      console.error(`  - [${v.code}] ${v.file}: ${v.message}`);
    }
    process.exit(1);
  }
  console.log(
    `[check:licenses] PASS — split-license & Hostinger runtime boundaries clean (${result.scannedFiles} file(s) scanned).`,
  );
}
