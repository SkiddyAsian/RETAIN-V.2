import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoBook } from "../src/server/seed";

const banned = [/nate\s*higgers/i, /\bagenci\b/i, /shawn\s*mao/i];

function files(dir: string, match: RegExp): string[] {
  return readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return files(path, match);
    return match.test(entry.name) ? [path] : [];
  });
}

describe("demo names", () => {
  it("keeps offensive placeholder names out of seed and practice files", () => {
    const paths = [
      "../src/server/seed.ts",
      "../src/domain/directory-seed.ts",
      "../src/domain/licensing-seed.ts",
      ...files("../public", /\.(csv|json|txt)$/),
    ];
    const blob = [demoBook().map((row) => `${row.clientName} ${row.writingAgent} ${row.notes}`).join("\n"), ...paths.map((path) => readFileSync(new URL(path, import.meta.url), "utf8"))].join("\n");
    for (const pattern of banned) expect(blob).not.toMatch(pattern);
  });
});
