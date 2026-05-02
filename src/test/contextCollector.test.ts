import { describe, it, expect, beforeEach, vi } from "vitest";
import * as vscode from "vscode";
import { ContextCollector } from "../components/contextCollector";

/**
 * Helper to create a mock document object.
 */
function mockDocument(
  fsPath: string,
  content: string,
  scheme = "file"
): any {
  const uriString = `${scheme}://${fsPath}`;
  return {
    uri: {
      fsPath,
      scheme,
      toString: () => uriString,
    },
    getText: (range?: any) => {
      if (range) {
        // Return a substring to simulate selection text.
        // The caller controls what getText(selection) returns via the content.
        return content;
      }
      return content;
    },
  };
}

/**
 * Helper to create a mock editor with a document and selection.
 */
function mockEditor(
  doc: any,
  selectionIsEmpty: boolean,
  selectedText?: string
): any {
  const editor: any = {
    document: doc,
    selection: { isEmpty: selectionIsEmpty },
  };

  // If there's a selection, override getText to return selectedText when called with a range
  if (!selectionIsEmpty && selectedText !== undefined) {
    const originalGetText = doc.getText;
    doc.getText = (range?: any) => {
      if (range) {
        return selectedText;
      }
      return originalGetText();
    };
  }

  return editor;
}

describe("ContextCollector", () => {
  beforeEach(() => {
    // Reset mocks before each test
    vscode.window.activeTextEditor = undefined;
    vscode.workspace.textDocuments = [];
    vscode.window.showInformationMessage = vi.fn();
  });

  /**
   * Validates: Requirement 1.2
   * WHEN a text selection exists, the collector SHALL produce a ContextSource
   * with the label "selection".
   */
  it("should produce a source with label 'selection' when text is selected", () => {
    const doc = mockDocument("/workspace/main.ts", "full file content");
    const editor = mockEditor(doc, false, "selected text");

    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [doc];

    const collector = new ContextCollector();
    const sources = collector.collect();

    const selectionSource = sources.find((s) => s.label === "selection");
    expect(selectionSource).toBeDefined();
    expect(selectionSource!.content).toBe("selected text");
    expect(selectionSource!.filePath).toBe("/workspace/main.ts");
    expect(selectionSource!.label).toBe("selection");
  });

  /**
   * Validates: Requirement 1.2
   * When the selection is empty, no "selection" source should be produced.
   */
  it("should NOT produce a 'selection' source when selection is empty", () => {
    const doc = mockDocument("/workspace/main.ts", "full file content");
    const editor = mockEditor(doc, true);

    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [doc];

    const collector = new ContextCollector();
    const sources = collector.collect();

    const selectionSource = sources.find((s) => s.label === "selection");
    expect(selectionSource).toBeUndefined();
  });

  /**
   * Validates: Requirement 1.3
   * WHEN an active editor file exists, the collector SHALL produce a
   * ContextSource with the label "active_file".
   */
  it("should produce a source with label 'active_file' for the active editor", () => {
    const doc = mockDocument("/workspace/app.ts", "const x = 42;");
    const editor = mockEditor(doc, true);

    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [doc];

    const collector = new ContextCollector();
    const sources = collector.collect();

    const activeSource = sources.find((s) => s.label === "active_file");
    expect(activeSource).toBeDefined();
    expect(activeSource!.content).toBe("const x = 42;");
    expect(activeSource!.filePath).toBe("/workspace/app.ts");
  });

  /**
   * Validates: Requirement 1.4
   * The collector SHALL collect all other open file contents as
   * ContextSources with the label "open_file".
   */
  it("should produce sources with label 'open_file' for other open documents", () => {
    const activeDoc = mockDocument("/workspace/active.ts", "active content");
    const openDoc1 = mockDocument("/workspace/utils.ts", "util content");
    const openDoc2 = mockDocument("/workspace/helpers.ts", "helper content");

    const editor = mockEditor(activeDoc, true);
    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [activeDoc, openDoc1, openDoc2];

    const collector = new ContextCollector();
    const sources = collector.collect();

    const openSources = sources.filter((s) => s.label === "open_file");
    expect(openSources).toHaveLength(2);
    expect(openSources.map((s) => s.filePath)).toContain("/workspace/utils.ts");
    expect(openSources.map((s) => s.filePath)).toContain(
      "/workspace/helpers.ts"
    );
    expect(openSources[0].content).toBe("util content");
    expect(openSources[1].content).toBe("helper content");
  });

  /**
   * Validates: Requirement 1.4
   * Non-file scheme documents (e.g. output channels) should be excluded.
   */
  it("should exclude non-file scheme documents from open_file sources", () => {
    const activeDoc = mockDocument("/workspace/active.ts", "active content");
    const outputDoc = mockDocument("output:channel", "log output", "output");

    const editor = mockEditor(activeDoc, true);
    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [activeDoc, outputDoc];

    const collector = new ContextCollector();
    const sources = collector.collect();

    const openSources = sources.filter((s) => s.label === "open_file");
    expect(openSources).toHaveLength(0);
  });

  /**
   * Validates: Requirement 1.5
   * IF no editor files are open and no text selection exists, THEN the
   * collector SHALL display a notification and return an empty array.
   */
  it("should show notification and return empty array when no sources available", () => {
    vscode.window.activeTextEditor = undefined;
    vscode.workspace.textDocuments = [];

    const collector = new ContextCollector();
    const sources = collector.collect();

    expect(sources).toEqual([]);
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      "ContextLens: No context sources available."
    );
  });

  /**
   * Validates: Requirements 1.1, 1.2, 1.3, 1.4
   * Full scenario: selection + active file + open files all collected together.
   */
  it("should collect selection, active_file, and open_file sources together", () => {
    const activeDoc = mockDocument("/workspace/main.ts", "main file content");
    const openDoc = mockDocument("/workspace/lib.ts", "lib content");

    const editor = mockEditor(activeDoc, false, "my selection");
    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [activeDoc, openDoc];

    const collector = new ContextCollector();
    const sources = collector.collect();

    // Should have: selection, active_file, open_file
    expect(sources).toHaveLength(3);

    const labels = sources.map((s) => s.label);
    expect(labels).toContain("selection");
    expect(labels).toContain("active_file");
    expect(labels).toContain("open_file");

    // Selection comes first, then active_file, then open_file
    expect(sources[0].label).toBe("selection");
    expect(sources[1].label).toBe("active_file");
    expect(sources[2].label).toBe("open_file");
  });

  /**
   * Validates: Requirement 1.1
   * Each source should have a lastEdited timestamp.
   */
  it("should assign a lastEdited timestamp to each source", () => {
    const doc = mockDocument("/workspace/file.ts", "content");
    const editor = mockEditor(doc, true);

    vscode.window.activeTextEditor = editor;
    vscode.workspace.textDocuments = [doc];

    const before = Date.now();
    const collector = new ContextCollector();
    const sources = collector.collect();
    const after = Date.now();

    for (const source of sources) {
      expect(source.lastEdited).toBeGreaterThanOrEqual(before);
      expect(source.lastEdited).toBeLessThanOrEqual(after);
    }
  });
});
