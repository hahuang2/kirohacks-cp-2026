import { describe, it, expect } from "vitest";
import { ChunkSerializer, MemoryBlockSerializer } from "../components/serializers";

// Requirements: 13.1, 13.2, 13.3, 14.1, 14.2, 14.3

describe("ChunkSerializer", () => {
  const validChunkJson = JSON.stringify({
    id: "file.ts:1-10",
    sourceLabel: "active_file",
    filePath: "/src/file.ts",
    content: "const x = 1;",
    startLine: 1,
    endLine: 10,
    tokenCount: 5,
    relevanceScore: 0.8,
    classification: "keep",
  });

  describe("deserialize — malformed JSON", () => {
    it("throws a descriptive error for invalid JSON", () => {
      expect(() => ChunkSerializer.deserialize("not valid json{")).toThrow(
        "ChunkSerializer: malformed JSON"
      );
    });

    it("throws a descriptive error for a JSON array instead of object", () => {
      expect(() => ChunkSerializer.deserialize("[]")).toThrow(
        "ChunkSerializer: expected a JSON object"
      );
    });

    it("throws a descriptive error for a JSON primitive", () => {
      expect(() => ChunkSerializer.deserialize('"hello"')).toThrow(
        "ChunkSerializer: expected a JSON object"
      );
    });
  });

  describe("deserialize — missing required fields", () => {
    it("throws when 'id' is missing", () => {
      const json = JSON.stringify({ sourceLabel: "active_file", filePath: "/f", content: "", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'id'");
    });

    it("throws when 'sourceLabel' is missing", () => {
      const json = JSON.stringify({ id: "x", filePath: "/f", content: "", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'sourceLabel'");
    });

    it("throws when 'filePath' is missing", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", content: "", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'filePath'");
    });

    it("throws when 'content' is missing", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", filePath: "/f", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'content'");
    });

    it("throws when 'startLine' is missing", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", filePath: "/f", content: "", endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'startLine'");
    });

    it("throws when 'tokenCount' is missing", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", filePath: "/f", content: "", startLine: 0, endLine: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'tokenCount'");
    });

    it("throws when 'relevanceScore' is missing", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", filePath: "/f", content: "", startLine: 0, endLine: 0, tokenCount: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'relevanceScore'");
    });
  });

  describe("deserialize — invalid field types", () => {
    it("throws when 'id' is a number instead of string", () => {
      const json = JSON.stringify({ id: 123, sourceLabel: "active_file", filePath: "/f", content: "", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'id'");
    });

    it("throws when 'sourceLabel' is an invalid value", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "invalid_label", filePath: "/f", content: "", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'sourceLabel'");
    });

    it("throws when 'startLine' is a string instead of number", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", filePath: "/f", content: "", startLine: "zero", endLine: 0, tokenCount: 0, relevanceScore: 0, classification: null });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'startLine'");
    });

    it("throws when 'classification' is an invalid string", () => {
      const json = JSON.stringify({ id: "x", sourceLabel: "active_file", filePath: "/f", content: "", startLine: 0, endLine: 0, tokenCount: 0, relevanceScore: 0, classification: "invalid" });
      expect(() => ChunkSerializer.deserialize(json)).toThrow("'classification'");
    });
  });

  describe("serialize and deserialize — round-trip", () => {
    it("round-trips a valid chunk with classification", () => {
      const deserialized = ChunkSerializer.deserialize(validChunkJson);
      const reserialized = ChunkSerializer.serialize(deserialized);
      expect(ChunkSerializer.deserialize(reserialized)).toEqual(deserialized);
    });

    it("round-trips a valid chunk with null classification", () => {
      const chunk = {
        id: "test:1-5",
        sourceLabel: "selection" as const,
        filePath: "/test.ts",
        content: "hello",
        startLine: 1,
        endLine: 5,
        tokenCount: 2,
        relevanceScore: 0.5,
        classification: null,
      };
      const json = ChunkSerializer.serialize(chunk);
      expect(ChunkSerializer.deserialize(json)).toEqual(chunk);
    });
  });
});

describe("MemoryBlockSerializer", () => {
  const validBlockJson = JSON.stringify({
    task: "Implement auth flow",
    stack: "TypeScript, React",
    constraints: ["Must use OAuth2", "No external state management"],
    known_issues: ["TODO: Add rate limiting"],
  });

  describe("deserialize — malformed JSON", () => {
    it("throws a descriptive error for invalid JSON", () => {
      expect(() => MemoryBlockSerializer.deserialize("{bad json")).toThrow(
        "MemoryBlockSerializer: malformed JSON"
      );
    });

    it("throws a descriptive error for a JSON array instead of object", () => {
      expect(() => MemoryBlockSerializer.deserialize("[1,2,3]")).toThrow(
        "MemoryBlockSerializer: expected a JSON object"
      );
    });
  });

  describe("deserialize — missing required fields", () => {
    it("throws when 'task' is missing", () => {
      const json = JSON.stringify({ stack: "TS", constraints: [], known_issues: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'task'");
    });

    it("throws when 'stack' is missing", () => {
      const json = JSON.stringify({ task: "do stuff", constraints: [], known_issues: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'stack'");
    });

    it("throws when 'constraints' is missing", () => {
      const json = JSON.stringify({ task: "do stuff", stack: "TS", known_issues: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'constraints'");
    });

    it("throws when 'known_issues' is missing", () => {
      const json = JSON.stringify({ task: "do stuff", stack: "TS", constraints: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'known_issues'");
    });
  });

  describe("deserialize — invalid field types", () => {
    it("throws when 'constraints' is not an array", () => {
      const json = JSON.stringify({ task: "x", stack: "y", constraints: "not-array", known_issues: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'constraints'");
    });

    it("throws when 'constraints' contains non-string elements", () => {
      const json = JSON.stringify({ task: "x", stack: "y", constraints: [1, 2], known_issues: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'constraints'");
    });

    it("throws when 'known_issues' is not an array", () => {
      const json = JSON.stringify({ task: "x", stack: "y", constraints: [], known_issues: "not-array" });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'known_issues'");
    });

    it("throws when 'known_issues' contains non-string elements", () => {
      const json = JSON.stringify({ task: "x", stack: "y", constraints: [], known_issues: [true, false] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'known_issues'");
    });

    it("throws when 'task' is a number instead of string", () => {
      const json = JSON.stringify({ task: 42, stack: "y", constraints: [], known_issues: [] });
      expect(() => MemoryBlockSerializer.deserialize(json)).toThrow("'task'");
    });
  });

  describe("serialize and deserialize — round-trip", () => {
    it("round-trips a valid memory block", () => {
      const deserialized = MemoryBlockSerializer.deserialize(validBlockJson);
      const reserialized = MemoryBlockSerializer.serialize(deserialized);
      expect(MemoryBlockSerializer.deserialize(reserialized)).toEqual(deserialized);
    });

    it("round-trips a memory block with empty arrays", () => {
      const block = {
        task: "",
        stack: "",
        constraints: [],
        known_issues: [],
      };
      const json = MemoryBlockSerializer.serialize(block);
      expect(MemoryBlockSerializer.deserialize(json)).toEqual(block);
    });
  });
});
