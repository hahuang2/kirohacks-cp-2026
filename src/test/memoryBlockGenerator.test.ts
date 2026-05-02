/**
 * Unit tests for MemoryBlockGenerator.
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6
 */

import { describe, it, expect } from "vitest";
import { MemoryBlockGenerator } from "../components/memoryBlockGenerator";
import { ContextChunk } from "../models/types";

const generator = new MemoryBlockGenerator();

function makeChunk(overrides: Partial<ContextChunk> & { content: string }): ContextChunk {
  return {
    id: overrides.id ?? "chunk-1",
    sourceLabel: overrides.sourceLabel ?? "open_file",
    filePath: overrides.filePath ?? "/workspace/test.ts",
    content: overrides.content,
    startLine: overrides.startLine ?? 1,
    endLine: overrides.endLine ?? 10,
    tokenCount: overrides.tokenCount ?? 50,
    relevanceScore: overrides.relevanceScore ?? 0.5,
    classification: overrides.classification ?? "compress",
  };
}

describe("MemoryBlockGenerator", () => {
  describe("empty chunk set", () => {
    it("should return empty/default memory block fields for empty input", () => {
      const block = generator.generate([]);
      expect(block.task).toBe("");
      expect(block.stack).toBe("");
      expect(block.constraints).toEqual([]);
      expect(block.known_issues).toEqual([]);
    });
  });

  describe("task extraction — JSDoc comments", () => {
    it("should extract task from JSDoc block comment", () => {
      const chunks = [
        makeChunk({
          content: [
            "/**",
            " * Authentication service for the ForkFinder restaurant app.",
            " * Handles user login, signup, and session management.",
            " */",
            "",
            "import { Pool } from 'pg';",
          ].join("\n"),
          filePath: "/workspace/auth.ts",
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("Authentication service for the ForkFinder restaurant app.");
    });

    it("should stop at @param tags in JSDoc", () => {
      const chunks = [
        makeChunk({
          content: [
            "/**",
            " * Formats a date for display.",
            " * @param date The date to format",
            " * @returns Formatted string",
            " */",
          ].join("\n"),
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("Formats a date for display.");
    });
  });

  describe("task extraction — HTML", () => {
    it("should extract title from HTML h1 tags", () => {
      const chunks = [
        makeChunk({
          content: '<html><body><h1>ForkFinder</h1><p>A restaurant app</p></body></html>',
          filePath: "/workspace/index.html",
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("ForkFinder");
    });
  });

  describe("task extraction — Markdown", () => {
    it("should extract title from Markdown heading", () => {
      const chunks = [
        makeChunk({
          content: "# ForkFinder\n\nA restaurant discovery app.",
          filePath: "/workspace/README.md",
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("ForkFinder");
    });
  });

  describe("task extraction — CSS files", () => {
    it("should not use CSS selectors like :root as task", () => {
      const chunks = [
        makeChunk({
          content: ":root {\n  --color-bg: #fff;\n  --color-text: #333;\n}",
          filePath: "/workspace/tokens.css",
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).not.toContain(":root");
      expect(block.task).toBe("Tokens");
    });
  });

  describe("task extraction — fallbacks", () => {
    it("should use first meaningful line when no JSDoc or heading", () => {
      const chunks = [
        makeChunk({
          content: "Implement user authentication flow. This handles login and signup.",
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("Implement user authentication flow.");
    });

    it("should fall back to filename when content is empty", () => {
      const chunks = [
        makeChunk({
          content: "",
          filePath: "/workspace/auth-service.ts",
          relevanceScore: 0.9,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("Auth service");
    });

    it("should use highest-scoring chunk for task", () => {
      const chunks = [
        makeChunk({
          id: "chunk-1",
          content: "Low priority content here.",
          relevanceScore: 0.3,
        }),
        makeChunk({
          id: "chunk-2",
          content: "Set up the database connection pool. Configure max connections.",
          relevanceScore: 0.6,
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.task).toBe("Set up the database connection pool.");
    });
  });

  describe("stack extraction — file extensions", () => {
    it("should detect CSS from file extension", () => {
      const chunks = [
        makeChunk({
          content: ":root { --color: red; }",
          filePath: "/workspace/styles.css",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("CSS");
    });

    it("should detect HTML from file extension", () => {
      const chunks = [
        makeChunk({
          content: "<!doctype html>",
          filePath: "/workspace/index.html",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("HTML");
    });
  });

  describe("stack extraction — import statements", () => {
    it("should detect Express from import statement", () => {
      const chunks = [
        makeChunk({
          content: "import { Request, Response } from 'express';",
          filePath: "/workspace/server.ts",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("Express");
    });

    it("should detect PostgreSQL from pg import", () => {
      const chunks = [
        makeChunk({
          content: "import { Pool } from 'pg';",
          filePath: "/workspace/db.ts",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("PostgreSQL");
    });

    it("should detect React from require statement", () => {
      const chunks = [
        makeChunk({
          content: "const React = require('react');",
          filePath: "/workspace/app.js",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("React");
    });
  });

  describe("stack extraction — content keywords", () => {
    it("should detect technology keywords in chunk content", () => {
      const chunks = [
        makeChunk({
          content: "This project uses TypeScript and React for the frontend.",
        }),
        makeChunk({
          id: "chunk-2",
          content: "The backend is built with Express and PostgreSQL.",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("TypeScript");
      expect(block.stack).toContain("React");
      expect(block.stack).toContain("Express");
      expect(block.stack).toContain("PostgreSQL");
    });

    it("should detect keywords case-insensitively", () => {
      const chunks = [
        makeChunk({ content: "We use typescript and docker for deployment." }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toContain("TypeScript");
      expect(block.stack).toContain("Docker");
    });

    it("should deduplicate technology keywords", () => {
      const chunks = [
        makeChunk({ content: "TypeScript is great. We love TypeScript." }),
      ];

      const block = generator.generate(chunks);
      const occurrences = block.stack.split("TypeScript").length - 1;
      expect(occurrences).toBe(1);
    });

    it("should return empty stack when no tech found and unknown extension", () => {
      const chunks = [
        makeChunk({
          content: "Just some plain text with no tech references.",
          filePath: "/workspace/notes.txt",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.stack).toBe("");
    });
  });

  describe("constraints extraction", () => {
    it("should extract lines containing 'must'", () => {
      const chunks = [
        makeChunk({
          content: "The API must return JSON responses.\nOther unrelated line.",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.constraints).toContain("The API must return JSON responses.");
    });

    it("should extract lines containing 'should not'", () => {
      const chunks = [
        makeChunk({
          content: "// The system should not store passwords in plain text",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.constraints.some((c) => c.includes("should not store passwords"))).toBe(true);
    });

    it("should extract lines containing 'require'", () => {
      const chunks = [
        makeChunk({
          content: "All endpoints require authentication tokens.",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.constraints).toContain("All endpoints require authentication tokens.");
    });

    it("should clean comment prefixes from constraints", () => {
      const chunks = [
        makeChunk({
          content: "// Session tokens must expire after 24 hours",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.constraints).toContain("Session tokens must expire after 24 hours");
    });

    it("should return empty constraints when no patterns match", () => {
      const chunks = [
        makeChunk({ content: "This is a plain description." }),
      ];

      const block = generator.generate(chunks);
      expect(block.constraints).toEqual([]);
    });
  });

  describe("known_issues extraction", () => {
    it("should extract and clean TODO lines", () => {
      const chunks = [
        makeChunk({
          content: "// TODO: Add rate limiting to login endpoint\nconst x = 1;",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.known_issues).toContain("TODO: Add rate limiting to login endpoint");
    });

    it("should extract and clean FIXME lines", () => {
      const chunks = [
        makeChunk({
          content: "// FIXME: Token refresh fails silently on network timeout",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.known_issues).toContain("FIXME: Token refresh fails silently on network timeout");
    });

    it("should extract HACK lines", () => {
      const chunks = [
        makeChunk({
          content: "// HACK: temporary workaround for race condition",
        }),
      ];

      const block = generator.generate(chunks);
      expect(block.known_issues.some((i) => i.includes("HACK"))).toBe(true);
    });

    it("should extract lines containing 'bug'", () => {
      const chunks = [
        makeChunk({ content: "There is a bug in the sorting algorithm." }),
      ];

      const block = generator.generate(chunks);
      expect(block.known_issues).toContain("There is a bug in the sorting algorithm.");
    });

    it("should return empty known_issues when no patterns match", () => {
      const chunks = [
        makeChunk({ content: "Everything works perfectly fine here." }),
      ];

      const block = generator.generate(chunks);
      expect(block.known_issues).toEqual([]);
    });

    it("should deduplicate known issues", () => {
      const chunks = [
        makeChunk({ content: "// TODO: fix this\n// TODO: fix this" }),
      ];

      const block = generator.generate(chunks);
      const todoCount = block.known_issues.filter((i) => i.includes("fix this")).length;
      expect(todoCount).toBe(1);
    });
  });

  describe("combined extraction — auth.ts scenario", () => {
    it("should produce the expected memory block for auth.ts content", () => {
      const chunks = [
        makeChunk({
          content: [
            "/**",
            " * Authentication service for the ForkFinder restaurant app.",
            " * Handles user login, signup, and session management.",
            " *",
            " * TODO: Add rate limiting to login endpoint",
            " * FIXME: Token refresh fails silently on network timeout",
            " */",
            "",
            "import { Request, Response } from 'express';",
            "import { Pool } from 'pg';",
            "",
            "// Session tokens must expire after 24 hours",
            "const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000;",
            "",
            "// The system should not store passwords in plain text",
          ].join("\n"),
          filePath: "/workspace/src/auth.ts",
          relevanceScore: 0.5,
        }),
      ];

      const block = generator.generate(chunks);

      // Task from JSDoc
      expect(block.task).toBe("Authentication service for the ForkFinder restaurant app.");

      // Stack from file extension + imports
      expect(block.stack).toContain("TypeScript");
      expect(block.stack).toContain("Express");
      expect(block.stack).toContain("PostgreSQL");

      // Constraints
      expect(block.constraints.some((c) => c.includes("must expire after 24 hours"))).toBe(true);
      expect(block.constraints.some((c) => c.includes("should not store passwords"))).toBe(true);

      // Known issues
      expect(block.known_issues.some((i) => i.includes("rate limiting"))).toBe(true);
      expect(block.known_issues.some((i) => i.includes("Token refresh fails"))).toBe(true);
    });
  });
});
