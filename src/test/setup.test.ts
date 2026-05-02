import { describe, it, expect } from "vitest";
import fc from "fast-check";

describe("Project setup", () => {
  it("should run vitest tests", () => {
    expect(true).toBe(true);
  });

  it("should have fast-check available", () => {
    fc.assert(
      fc.property(fc.integer(), (n) => {
        return typeof n === "number";
      })
    );
  });

  it("should be able to import the vscode mock", async () => {
    const vscode = await import("vscode");
    expect(vscode.window).toBeDefined();
    expect(vscode.workspace).toBeDefined();
    expect(vscode.commands).toBeDefined();
  });
});
