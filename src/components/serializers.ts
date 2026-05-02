/**
 * Serializers for ContextChunk and MemoryBlock objects.
 *
 * Provides JSON serialization and deserialization with field validation,
 * ensuring round-trip fidelity for storage and transmission.
 */

import type { ContextChunk, MemoryBlock, SourceLabel, ClassificationLabel } from "../models/types";

const VALID_SOURCE_LABELS: SourceLabel[] = ["selection", "active_file", "open_file"];
const VALID_CLASSIFICATION_LABELS: ClassificationLabel[] = ["keep", "compress", "drop"];

/**
 * Serializer for ContextChunk objects.
 */
export const ChunkSerializer = {
  /**
   * Serialize a ContextChunk to a JSON string.
   */
  serialize(chunk: ContextChunk): string {
    return JSON.stringify(chunk);
  },

  /**
   * Deserialize a JSON string into a ContextChunk, validating all required fields.
   * Throws descriptive errors for malformed or missing fields.
   */
  deserialize(json: string): ContextChunk {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error("ChunkSerializer: malformed JSON — unable to parse input");
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("ChunkSerializer: expected a JSON object");
    }

    const obj = parsed as Record<string, unknown>;

    // Validate required string fields
    if (typeof obj.id !== "string") {
      throw new Error("ChunkSerializer: missing or invalid field 'id' — expected a string");
    }

    if (typeof obj.sourceLabel !== "string" || !VALID_SOURCE_LABELS.includes(obj.sourceLabel as SourceLabel)) {
      throw new Error(
        `ChunkSerializer: missing or invalid field 'sourceLabel' — expected one of ${VALID_SOURCE_LABELS.map(l => `"${l}"`).join(", ")}`
      );
    }

    if (typeof obj.filePath !== "string") {
      throw new Error("ChunkSerializer: missing or invalid field 'filePath' — expected a string");
    }

    if (typeof obj.content !== "string") {
      throw new Error("ChunkSerializer: missing or invalid field 'content' — expected a string");
    }

    // Validate required number fields
    if (typeof obj.startLine !== "number") {
      throw new Error("ChunkSerializer: missing or invalid field 'startLine' — expected a number");
    }

    if (typeof obj.endLine !== "number") {
      throw new Error("ChunkSerializer: missing or invalid field 'endLine' — expected a number");
    }

    if (typeof obj.tokenCount !== "number") {
      throw new Error("ChunkSerializer: missing or invalid field 'tokenCount' — expected a number");
    }

    if (typeof obj.relevanceScore !== "number") {
      throw new Error("ChunkSerializer: missing or invalid field 'relevanceScore' — expected a number");
    }

    // Validate classification: null or one of the valid labels
    if (obj.classification !== null) {
      if (
        typeof obj.classification !== "string" ||
        !VALID_CLASSIFICATION_LABELS.includes(obj.classification as ClassificationLabel)
      ) {
        throw new Error(
          `ChunkSerializer: invalid field 'classification' — expected null or one of ${VALID_CLASSIFICATION_LABELS.map(l => `"${l}"`).join(", ")}`
        );
      }
    }

    return {
      id: obj.id as string,
      sourceLabel: obj.sourceLabel as SourceLabel,
      filePath: obj.filePath as string,
      content: obj.content as string,
      startLine: obj.startLine as number,
      endLine: obj.endLine as number,
      tokenCount: obj.tokenCount as number,
      relevanceScore: obj.relevanceScore as number,
      classification: (obj.classification as ClassificationLabel | null),
    };
  },
};

/**
 * Serializer for MemoryBlock objects.
 */
export const MemoryBlockSerializer = {
  /**
   * Serialize a MemoryBlock to a JSON string.
   */
  serialize(block: MemoryBlock): string {
    return JSON.stringify(block);
  },

  /**
   * Deserialize a JSON string into a MemoryBlock, validating all required fields.
   * Throws descriptive errors for malformed or missing fields.
   */
  deserialize(json: string): MemoryBlock {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error("MemoryBlockSerializer: malformed JSON — unable to parse input");
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("MemoryBlockSerializer: expected a JSON object");
    }

    const obj = parsed as Record<string, unknown>;

    if (typeof obj.task !== "string") {
      throw new Error("MemoryBlockSerializer: missing or invalid field 'task' — expected a string");
    }

    if (typeof obj.stack !== "string") {
      throw new Error("MemoryBlockSerializer: missing or invalid field 'stack' — expected a string");
    }

    if (!Array.isArray(obj.constraints) || !obj.constraints.every((item: unknown) => typeof item === "string")) {
      throw new Error("MemoryBlockSerializer: missing or invalid field 'constraints' — expected an array of strings");
    }

    if (!Array.isArray(obj.known_issues) || !obj.known_issues.every((item: unknown) => typeof item === "string")) {
      throw new Error("MemoryBlockSerializer: missing or invalid field 'known_issues' — expected an array of strings");
    }

    return {
      task: obj.task as string,
      stack: obj.stack as string,
      constraints: obj.constraints as string[],
      known_issues: obj.known_issues as string[],
    };
  },
};
