import { describe, it, expect, vi } from "vitest";
import { Classifier } from "../components/classifier";
import { ContextChunk, SourceLabel, ClassificationLabel } from "../models/types";
import { ClassificationConfig, DEFAULT_CLASSIFICATION_CONFIG } from "../models/config";

/**
 * Unit tests for Classifier.
 * Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5
 */

const classifier = new Classifier();

function makeChunk(
  id: string,
  relevanceScore: number,
  sourceLabel: SourceLabel = "open_file"
): ContextChunk {
  return {
    id,
    sourceLabel,
    filePath: `/workspace/${id}.ts`,
    content: "some content",
    startLine: 1,
    endLine: 10,
    tokenCount: 10,
    relevanceScore,
    classification: null,
  };
}

describe("Classifier", () => {
  describe("threshold classification rules", () => {
    /**
     * Validates: Requirement 5.2
     * Score at or above keepThreshold → "keep"
     */
    it('should assign "keep" when score equals keepThreshold', () => {
      const chunk = makeChunk("c1", 0.7);
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("keep");
    });

    it('should assign "keep" when score is above keepThreshold', () => {
      const chunk = makeChunk("c1", 0.9);
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("keep");
    });

    /**
     * Validates: Requirement 5.3
     * Score at or below dropThreshold → "drop"
     */
    it('should assign "drop" when score equals dropThreshold', () => {
      const chunk = makeChunk("c1", 0.3);
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("drop");
    });

    it('should assign "drop" when score is below dropThreshold', () => {
      const chunk = makeChunk("c1", 0.1);
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("drop");
    });

    /**
     * Validates: Requirement 5.4
     * Score between dropThreshold and keepThreshold → "compress"
     */
    it('should assign "compress" when score is between thresholds', () => {
      const chunk = makeChunk("c1", 0.5);
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("compress");
    });

    /**
     * Validates: Requirement 5.1
     * Each chunk gets exactly one classification label.
     */
    it("should assign exactly one label to each chunk", () => {
      const chunks = [
        makeChunk("c1", 0.9),
        makeChunk("c2", 0.5),
        makeChunk("c3", 0.1),
      ];
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };

      const classified = classifier.classify(chunks, config);

      for (const chunk of classified) {
        expect(chunk.classification).not.toBeNull();
        expect(["keep", "compress", "drop"]).toContain(chunk.classification);
      }
      expect(classified[0].classification).toBe("keep");
      expect(classified[1].classification).toBe("compress");
      expect(classified[2].classification).toBe("drop");
    });
  });

  describe("boundary values", () => {
    /**
     * Validates: Requirements 5.2, 5.3
     * Score exactly at keepThreshold → "keep"; score exactly at dropThreshold → "drop"
     */
    it("should handle score exactly at keepThreshold boundary", () => {
      const config: ClassificationConfig = { keepThreshold: 0.65, dropThreshold: 0.25 };
      const chunk = makeChunk("c1", 0.65);

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("keep");
    });

    it("should handle score exactly at dropThreshold boundary", () => {
      const config: ClassificationConfig = { keepThreshold: 0.65, dropThreshold: 0.25 };
      const chunk = makeChunk("c1", 0.25);

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("drop");
    });

    it("should handle score just above dropThreshold as compress", () => {
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };
      const chunk = makeChunk("c1", 0.31);

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("compress");
    });

    it("should handle score just below keepThreshold as compress", () => {
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };
      const chunk = makeChunk("c1", 0.69);

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("compress");
    });

    it("should handle score of 0.0", () => {
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };
      const chunk = makeChunk("c1", 0.0);

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("drop");
    });

    it("should handle score of 1.0", () => {
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };
      const chunk = makeChunk("c1", 1.0);

      const [classified] = classifier.classify([chunk], config);

      expect(classified.classification).toBe("keep");
    });
  });

  describe("invalid thresholds", () => {
    /**
     * Validates: Requirement 5.5
     * If keepThreshold <= dropThreshold, log error and apply defaults (0.7 / 0.3).
     */
    it("should apply defaults when keepThreshold equals dropThreshold", () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const chunks = [
        makeChunk("c1", 0.8),  // above default keep (0.7) → keep
        makeChunk("c2", 0.5),  // between defaults → compress
        makeChunk("c3", 0.2),  // below default drop (0.3) → drop
      ];
      const config: ClassificationConfig = { keepThreshold: 0.5, dropThreshold: 0.5 };

      const classified = classifier.classify(chunks, config);

      // Should have logged an error
      expect(consoleSpy).toHaveBeenCalledOnce();
      expect(consoleSpy.mock.calls[0][0]).toContain("Invalid classification thresholds");

      // Should use defaults (0.7 / 0.3)
      expect(classified[0].classification).toBe("keep");
      expect(classified[1].classification).toBe("compress");
      expect(classified[2].classification).toBe("drop");

      consoleSpy.mockRestore();
    });

    it("should apply defaults when keepThreshold is less than dropThreshold", () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const chunks = [
        makeChunk("c1", 0.7),  // at default keep (0.7) → keep
        makeChunk("c2", 0.3),  // at default drop (0.3) → drop
      ];
      const config: ClassificationConfig = { keepThreshold: 0.2, dropThreshold: 0.8 };

      const classified = classifier.classify(chunks, config);

      expect(consoleSpy).toHaveBeenCalledOnce();
      expect(consoleSpy.mock.calls[0][0]).toContain("Invalid classification thresholds");

      // Should use defaults (0.7 / 0.3)
      expect(classified[0].classification).toBe("keep");
      expect(classified[1].classification).toBe("drop");

      consoleSpy.mockRestore();
    });
  });

  describe("edge cases", () => {
    it("should return empty array for empty chunks input", () => {
      const config: ClassificationConfig = { keepThreshold: 0.7, dropThreshold: 0.3 };
      const classified = classifier.classify([], config);

      expect(classified).toHaveLength(0);
    });
  });
});
