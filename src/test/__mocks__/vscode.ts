/**
 * Mock for the vscode module used in tests.
 * This provides stub implementations of VS Code APIs
 * so that extension code can be tested outside the extension host.
 */

export const window = {
  activeTextEditor: undefined as any,
  visibleTextEditors: [] as any[],
  showInformationMessage: (() => {}) as any,
  showErrorMessage: (() => {}) as any,
  showWarningMessage: (() => {}) as any,
  registerWebviewViewProvider: (() => ({ dispose: () => {} })) as any,
};

export const workspace = {
  textDocuments: [] as any[],
};

export const commands = {
  registerCommand: (() => ({ dispose: () => {} })) as any,
};

export const Uri = {
  file: (path: string) => ({ fsPath: path, scheme: "file" }),
  parse: (uri: string) => ({ fsPath: uri, scheme: "file" }),
  joinPath: (base: { fsPath: string }, ...segments: string[]) => ({
    fsPath: [base.fsPath, ...segments].join("/"),
    scheme: "file",
  }),
};

export enum ViewColumn {
  One = 1,
  Two = 2,
  Three = 3,
}

export class Range {
  constructor(
    public readonly startLine: number,
    public readonly startCharacter: number,
    public readonly endLine: number,
    public readonly endCharacter: number
  ) {}
}

export class Position {
  constructor(
    public readonly line: number,
    public readonly character: number
  ) {}
}

export class Selection extends Range {
  constructor(
    public readonly anchor: Position,
    public readonly active: Position
  ) {
    super(anchor.line, anchor.character, active.line, active.character);
  }

  get isEmpty(): boolean {
    return (
      this.anchor.line === this.active.line &&
      this.anchor.character === this.active.character
    );
  }
}
