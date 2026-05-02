/**
 * ContextCollector — gathers raw context data from the VS Code workspace.
 *
 * Reads open editor documents, the active file, and any text selection,
 * producing an array of {@link ContextSource} objects for the pipeline.
 */

import * as vscode from "vscode";
import { ContextSource } from "../models/types";

/**
 * Collects context sources from the current VS Code workspace state.
 *
 * Priority order:
 *  1. Active text selection → label "selection"
 *  2. Active file content   → label "active_file"
 *  3. Other open files      → label "open_file"
 *
 * Shows an information notification and returns an empty array when
 * no sources are available.
 */
export class ContextCollector {
  /**
   * Collect context sources from the workspace.
   *
   * @returns An array of {@link ContextSource} objects, or an empty array
   *          if no editors/files are open.
   */
  collect(): ContextSource[] {
    const sources: ContextSource[] = [];
    const activeEditor = vscode.window.activeTextEditor;

    // 1. Check for an active text selection
    if (activeEditor && !activeEditor.selection.isEmpty) {
      const selectedText = activeEditor.document.getText(activeEditor.selection);
      if (selectedText.length > 0) {
        sources.push({
          label: "selection",
          filePath: activeEditor.document.uri.fsPath,
          content: selectedText,
          lastEdited: Date.now(),
        });
      }
    }

    // 2. Collect the active file as a whole
    if (activeEditor) {
      sources.push({
        label: "active_file",
        filePath: activeEditor.document.uri.fsPath,
        content: activeEditor.document.getText(),
        lastEdited: Date.now(),
      });
    }

    // 3. Collect all other open documents
    // Track collected file paths to avoid duplicates.
    const collectedPaths = new Set<string>();
    if (activeEditor) {
      collectedPaths.add(activeEditor.document.uri.fsPath);
    }

    const openDocuments = vscode.workspace.textDocuments.filter((doc) => {
      // Skip non-file schemes (e.g. output channels, git diffs)
      if (doc.uri.scheme !== "file") {
        return false;
      }
      // Skip already-collected file paths (dedup by fsPath)
      if (collectedPaths.has(doc.uri.fsPath)) {
        return false;
      }
      return true;
    });

    for (const doc of openDocuments) {
      collectedPaths.add(doc.uri.fsPath);
      sources.push({
        label: "open_file",
        filePath: doc.uri.fsPath,
        content: doc.getText(),
        lastEdited: Date.now(),
      });
    }

    // 4. If nothing was collected, notify the user
    if (sources.length === 0) {
      vscode.window.showInformationMessage(
        "ContextLens: No context sources available."
      );
      return [];
    }

    return sources;
  }
}
