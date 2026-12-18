import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { checkLicenseBoundaries, extractModuleSpecifiers } from "./check-license-boundaries.ts";

const tempDirs: string[] = [];

function createFixture(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "atg-license-check-"));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, relPath);
    mkdirSync(path.dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("extractModuleSpecifiers", () => {
  it("extracts static, type-only, export, dynamic, and require specifiers", () => {
    const code = `
      import { foo } from "./foo";
      import type { Bar } from "../shared/bar";
      import "./side-effect";
      export { baz } from "@aitrafficgravity/shared";
      const dyn = await import("../../ee/pdf-reports");
      const req = require("../../../apps/web/src/db");
    `;
    const specs = extractModuleSpecifiers(code);
    expect(specs).toContain("./foo");
    expect(specs).toContain("../shared/bar");
    expect(specs).toContain("./side-effect");
    expect(specs).toContain("@aitrafficgravity/shared");
    expect(specs).toContain("../../ee/pdf-reports");
    expect(specs).toContain("../../../apps/web/src/db");
  });

  it("ignores imports that appear only in comments", () => {
    const code = `
      // import { bad } from "../../apps/web/src/db";
      /*
        export * from "../../ee/license-validator";
      */
      export const ok = "https://aitrafficgravity.com";
    `;
    expect(extractModuleSpecifiers(code)).toEqual([]);
  });
});

describe("checkLicenseBoundaries", () => {
  const baseLicenses = {
    "LICENSE-MIT": "MIT",
    "LICENSE-AGPL": "AGPL-3.0",
    "LICENSE-EE": "PROPRIETARY",
  };

  it("passes on a clean split-license workspace", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/shared/src/index.ts": `export const version = "0.1.0";\n`,
      "skills/gravity/index.ts": `import { version } from "../../packages/shared/src/index";\nexport { version };\n`,
      "apps/web/package.json": JSON.stringify({
        name: "@aitrafficgravity/web",
        dependencies: { next: "16.0.0" },
        devDependencies: { vitest: "5.0.0" },
      }),
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("fails when required split-license files are missing", () => {
    const root = createFixture({
      "LICENSE-MIT": "MIT",
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    expect(result.violations.map((v) => v.file)).toEqual(["LICENSE-AGPL", "LICENSE-EE"]);
    expect(result.violations.every((v) => v.code === "MISSING_LICENSE_FILE")).toBe(true);
  });

  it("fails when packages/db exists inside MIT packages/*", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/db/src/schema.ts": "export const bad = true;\n",
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.code === "FORBIDDEN_PACKAGES_DB")).toBe(true);
  });

  it("catches a side-effect non-MIT import immediately before an export-from statement", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/shared/src/index.ts": `import "../../../apps/web/src/db"\nexport { ok } from "./ok";\n`,
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    expect(result.violations.filter((v) => v.code === "MIT_IMPORTS_NON_MIT")).toHaveLength(1);
    expect(result.violations[0]?.specifier).toBe("../../../apps/web/src/db");
  });

  it("fails when packages/* or skills/* imports from apps/* or ee/* via relative path", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/collector-next/src/index.ts": `import { db } from "../../../apps/web/src/db";\nexport { db };\n`,
      "skills/gravity/index.ts": `export const pdf = () => import("../../ee/pdf-reports/index");\n`,
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    const importViolations = result.violations.filter((v) => v.code === "MIT_IMPORTS_NON_MIT");
    expect(importViolations).toHaveLength(2);
  });

  it("fails when packages/* imports non-MIT workspace packages by alias", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/shared/src/bad.ts": `import { x } from "@aitrafficgravity/web";\nimport { y } from "@ee/white-label";\nexport { x, y };\n`,
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    const importViolations = result.violations.filter((v) => v.code === "MIT_IMPORTS_NON_MIT");
    expect(importViolations).toHaveLength(2);
  });

  it("fails when apps/web declares GPL-3.0 or banned Hostinger runtime dependencies", () => {
    const root = createFixture({
      ...baseLicenses,
      "apps/web/package.json": JSON.stringify({
        name: "@aitrafficgravity/web",
        dependencies: {
          "@billingsdk/cli": "^1.0.0",
          puppeteer: "^24.0.0",
          playwright: "^1.50.0",
          "socket.io": "^4.8.0",
          sharp: "^0.33.0",
        },
        devDependencies: {
          "@billingsdk/react": "^1.0.0",
        },
      }),
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    expect(result.violations.filter((v) => v.code === "GPL_DEPENDENCY_DETECTED")).toHaveLength(2);
    expect(result.violations.filter((v) => v.code === "BANNED_HOSTINGER_RUNTIME_DEP")).toHaveLength(
      4,
    );
  });

  it("does not false-positive on apps-like sibling directory names", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/shared/src/index.ts": `import { helper } from "../../apps-docs/helper";\nexport { helper };\n`,
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("fails when MIT package.json declares non-MIT workspace or GPL dependencies", () => {
    const root = createFixture({
      ...baseLicenses,
      "packages/shared/package.json": JSON.stringify({
        name: "@aitrafficgravity/shared",
        dependencies: {
          "@aitrafficgravity/ingest-worker": "workspace:*",
          "@billingsdk/cli": "^1.0.0",
        },
      }),
    });

    const result = checkLicenseBoundaries(root);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.code === "MIT_DEPENDS_ON_NON_MIT")).toBe(true);
    expect(result.violations.some((v) => v.code === "GPL_DEPENDENCY_DETECTED")).toBe(true);
  });
});
