"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode4 = __toESM(require("vscode"));

// src/components/pipelineOrchestrator.ts
var vscode2 = __toESM(require("vscode"));

// src/models/config.ts
var DEFAULT_CHUNKING_CONFIG = {
  maxChunkTokens: 500
};
var DEFAULT_SCORING_CONFIG = {
  keywordWeight: 0.4,
  recencyWeight: 0.3,
  priorityWeight: 0.3
};
var DEFAULT_CLASSIFICATION_CONFIG = {
  keepThreshold: 0.7,
  dropThreshold: 0.3
};

// src/components/contextCollector.ts
var vscode = __toESM(require("vscode"));
var ContextCollector = class {
  /**
   * Collect context sources from the workspace.
   *
   * @returns An array of {@link ContextSource} objects, or an empty array
   *          if no editors/files are open.
   */
  collect() {
    const sources = [];
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor && !activeEditor.selection.isEmpty) {
      const selectedText = activeEditor.document.getText(activeEditor.selection);
      if (selectedText.length > 0) {
        sources.push({
          label: "selection",
          filePath: activeEditor.document.uri.fsPath,
          content: selectedText,
          lastEdited: Date.now()
        });
      }
    }
    if (activeEditor) {
      sources.push({
        label: "active_file",
        filePath: activeEditor.document.uri.fsPath,
        content: activeEditor.document.getText(),
        lastEdited: Date.now()
      });
    }
    const collectedPaths = /* @__PURE__ */ new Set();
    if (activeEditor) {
      collectedPaths.add(activeEditor.document.uri.fsPath);
    }
    const openDocuments = vscode.workspace.textDocuments.filter((doc) => {
      if (doc.uri.scheme !== "file") {
        return false;
      }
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
        lastEdited: Date.now()
      });
    }
    if (sources.length === 0) {
      vscode.window.showInformationMessage(
        "ContextLens: No context sources available."
      );
      return [];
    }
    return sources;
  }
};

// src/components/chunkingEngine.ts
var CODE_EXTENSIONS = /* @__PURE__ */ new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".java",
  ".c",
  ".cpp",
  ".cc",
  ".cxx",
  ".h",
  ".hpp",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".cs",
  ".swift",
  ".kt",
  ".kts",
  ".scala",
  ".sh",
  ".bash",
  ".zsh",
  ".lua",
  ".r",
  ".m",
  ".mm",
  ".pl",
  ".pm"
]);
var CODE_BOUNDARY_PATTERNS = [
  /^export\s+default\s+(?:function|class)\b/,
  /^export\s+(?:async\s+)?function\b/,
  /^export\s+(?:abstract\s+)?class\b/,
  /^export\s+(?:const|let|var)\b/,
  /^export\s+interface\b/,
  /^export\s+type\b/,
  /^export\s+enum\b/,
  /^(?:async\s+)?function\b/,
  /^(?:abstract\s+)?class\b/,
  /^(?:const|let|var)\b/,
  /^interface\b/,
  /^type\b/,
  /^enum\b/,
  /^def\b/,
  /^(?:public|private|protected)\b/,
  /^(?:static)\b/,
  /^@\w+/
];
function estimateTokens(text) {
  if (!text || text.trim().length === 0) {
    return 0;
  }
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  return Math.ceil(words.length * 1.3);
}
function isCodeFile(filePath) {
  const dotIndex = filePath.lastIndexOf(".");
  if (dotIndex === -1) {
    return false;
  }
  const ext = filePath.slice(dotIndex).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}
function isCodeBoundary(line) {
  const trimmed = line.trimStart();
  return CODE_BOUNDARY_PATTERNS.some((pattern) => pattern.test(trimmed));
}
function createChunk(lines, startLine, source) {
  const endLine = startLine + lines.length - 1;
  return {
    id: `${source.filePath}:${startLine}-${endLine}`,
    sourceLabel: source.label,
    filePath: source.filePath,
    content: lines.join("\n"),
    startLine,
    endLine,
    tokenCount: 0,
    relevanceScore: 0,
    classification: null
  };
}
function splitLineAtWordBoundaries(line, maxChunkTokens) {
  const words = line.split(/(\s+)/);
  const subLines = [];
  let current = "";
  for (const word of words) {
    const candidate = current + word;
    if (estimateTokens(candidate) > maxChunkTokens && current.length > 0) {
      subLines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) {
    subLines.push(current);
  }
  return subLines.length > 0 ? subLines : [line];
}
function splitAtLineBoundaries(lines, startLine, source, maxChunkTokens) {
  const chunks = [];
  let currentLines = [];
  let currentStart = startLine;
  for (let i = 0; i < lines.length; i++) {
    const lineTokens = estimateTokens(lines[i]);
    if (lineTokens > maxChunkTokens) {
      if (currentLines.length > 0) {
        chunks.push(createChunk(currentLines, currentStart, source));
        currentLines = [];
      }
      const subLines = splitLineAtWordBoundaries(lines[i], maxChunkTokens);
      for (const subLine of subLines) {
        chunks.push(createChunk([subLine], startLine + i, source));
      }
      currentStart = startLine + i + 1;
      continue;
    }
    const candidateLines = [...currentLines, lines[i]];
    const candidateTokens = estimateTokens(candidateLines.join("\n"));
    if (candidateTokens > maxChunkTokens && currentLines.length > 0) {
      chunks.push(createChunk(currentLines, currentStart, source));
      currentLines = [lines[i]];
      currentStart = startLine + i;
    } else {
      currentLines = candidateLines;
    }
  }
  if (currentLines.length > 0) {
    chunks.push(createChunk(currentLines, currentStart, source));
  }
  return chunks;
}
function chunkCodeFile(source, maxChunkTokens) {
  const lines = source.content.split("\n");
  const segments = [];
  let currentLines = [];
  let currentStart = 1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const isBoundary = isCodeBoundary(line);
    const isBlankLine = line.trim() === "";
    if ((isBoundary || isBlankLine) && currentLines.length > 0) {
      if (isBlankLine) {
        currentLines.push(line);
        segments.push({ lines: [...currentLines], startLine: currentStart });
        currentLines = [];
        currentStart = lineNum + 1;
      } else {
        segments.push({ lines: [...currentLines], startLine: currentStart });
        currentLines = [line];
        currentStart = lineNum;
      }
    } else {
      currentLines.push(line);
      if (currentLines.length === 1 && currentStart !== lineNum) {
        currentStart = lineNum;
      }
    }
  }
  if (currentLines.length > 0) {
    segments.push({ lines: currentLines, startLine: currentStart });
  }
  const chunks = [];
  let mergedLines = [];
  let mergedStart = segments.length > 0 ? segments[0].startLine : 1;
  for (const segment of segments) {
    const candidateLines = [...mergedLines, ...segment.lines];
    const candidateTokens = estimateTokens(candidateLines.join("\n"));
    if (candidateTokens > maxChunkTokens) {
      if (mergedLines.length > 0) {
        const mergedTokens = estimateTokens(mergedLines.join("\n"));
        if (mergedTokens > maxChunkTokens) {
          chunks.push(
            ...splitAtLineBoundaries(
              mergedLines,
              mergedStart,
              source,
              maxChunkTokens
            )
          );
        } else {
          chunks.push(createChunk(mergedLines, mergedStart, source));
        }
      }
      const segmentTokens = estimateTokens(segment.lines.join("\n"));
      if (segmentTokens > maxChunkTokens) {
        chunks.push(
          ...splitAtLineBoundaries(
            segment.lines,
            segment.startLine,
            source,
            maxChunkTokens
          )
        );
        mergedLines = [];
        mergedStart = segment.startLine + segment.lines.length;
      } else {
        mergedLines = segment.lines;
        mergedStart = segment.startLine;
      }
    } else {
      if (mergedLines.length === 0) {
        mergedStart = segment.startLine;
      }
      mergedLines = candidateLines;
    }
  }
  if (mergedLines.length > 0) {
    const mergedTokens = estimateTokens(mergedLines.join("\n"));
    if (mergedTokens > maxChunkTokens) {
      chunks.push(
        ...splitAtLineBoundaries(
          mergedLines,
          mergedStart,
          source,
          maxChunkTokens
        )
      );
    } else {
      chunks.push(createChunk(mergedLines, mergedStart, source));
    }
  }
  return chunks;
}
function chunkTextFile(source, maxChunkTokens) {
  const lines = source.content.split("\n");
  const paragraphs = [];
  let currentLines = [];
  let currentStart = 1;
  let prevWasBlank = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const isBlank = line.trim() === "";
    if (isBlank && prevWasBlank && currentLines.length > 0) {
      paragraphs.push({ lines: [...currentLines], startLine: currentStart });
      currentLines = [];
      currentStart = lineNum + 1;
      prevWasBlank = false;
    } else {
      currentLines.push(line);
      if (currentLines.length === 1 && currentStart !== lineNum) {
        currentStart = lineNum;
      }
      prevWasBlank = isBlank;
    }
  }
  if (currentLines.length > 0) {
    paragraphs.push({ lines: currentLines, startLine: currentStart });
  }
  const chunks = [];
  let mergedLines = [];
  let mergedStart = paragraphs.length > 0 ? paragraphs[0].startLine : 1;
  for (const para of paragraphs) {
    const candidateLines = [...mergedLines, ...para.lines];
    const candidateTokens = estimateTokens(candidateLines.join("\n"));
    if (candidateTokens > maxChunkTokens) {
      if (mergedLines.length > 0) {
        const mergedTokens = estimateTokens(mergedLines.join("\n"));
        if (mergedTokens > maxChunkTokens) {
          chunks.push(
            ...splitAtLineBoundaries(
              mergedLines,
              mergedStart,
              source,
              maxChunkTokens
            )
          );
        } else {
          chunks.push(createChunk(mergedLines, mergedStart, source));
        }
      }
      const paraTokens = estimateTokens(para.lines.join("\n"));
      if (paraTokens > maxChunkTokens) {
        chunks.push(
          ...splitAtLineBoundaries(
            para.lines,
            para.startLine,
            source,
            maxChunkTokens
          )
        );
        mergedLines = [];
        mergedStart = para.startLine + para.lines.length;
      } else {
        mergedLines = para.lines;
        mergedStart = para.startLine;
      }
    } else {
      if (mergedLines.length === 0) {
        mergedStart = para.startLine;
      }
      mergedLines = candidateLines;
    }
  }
  if (mergedLines.length > 0) {
    const mergedTokens = estimateTokens(mergedLines.join("\n"));
    if (mergedTokens > maxChunkTokens) {
      chunks.push(
        ...splitAtLineBoundaries(
          mergedLines,
          mergedStart,
          source,
          maxChunkTokens
        )
      );
    } else {
      chunks.push(createChunk(mergedLines, mergedStart, source));
    }
  }
  return chunks;
}
var ChunkingEngine = class {
  /**
   * Split each ContextSource into one or more ContextChunks.
   *
   * - Code files are split at function/class definition boundaries and blank lines.
   * - Text files are split at paragraph breaks (double newlines).
   * - Falls back to line-boundary splitting if a segment exceeds maxChunkTokens.
   * - Produces exactly one chunk if the source is smaller than maxChunkTokens.
   */
  chunk(sources, config) {
    const allChunks = [];
    for (const source of sources) {
      const sourceTokens = estimateTokens(source.content);
      if (sourceTokens <= config.maxChunkTokens) {
        const lines = source.content.split("\n");
        allChunks.push(createChunk(lines, 1, source));
        continue;
      }
      if (isCodeFile(source.filePath)) {
        allChunks.push(...chunkCodeFile(source, config.maxChunkTokens));
      } else {
        allChunks.push(...chunkTextFile(source, config.maxChunkTokens));
      }
    }
    return allChunks;
  }
};

// src/components/tokenEstimator.ts
function estimate(text) {
  if (!text || text.trim().length === 0) {
    return 0;
  }
  const tokens = text.split(/\s+|(?=[{}()\[\]<>:;,.!?@#$%^&*+=|/\\~`"'-])|(?<=[{}()\[\]<>:;,.!?@#$%^&*+=|/\\~`"'-])/).filter(
    (t) => t.length > 0
  );
  return Math.ceil(tokens.length * 1.3);
}
function estimateChunks(chunks) {
  for (const chunk of chunks) {
    chunk.tokenCount = estimate(chunk.content);
  }
  return chunks;
}
function totalTokens(chunks) {
  return chunks.reduce((sum, chunk) => sum + chunk.tokenCount, 0);
}
var TokenEstimator = class {
  /**
   * Estimate the token count for a piece of text.
   */
  estimate(text) {
    return estimate(text);
  }
  /**
   * Populate the `tokenCount` field on each chunk.
   * Returns the chunks with `tokenCount` populated.
   */
  estimateChunks(chunks) {
    return estimateChunks(chunks);
  }
  /**
   * Compute the total token count across all chunks.
   */
  totalTokens(chunks) {
    return totalTokens(chunks);
  }
};

// src/components/scoringEngine.ts
var SOURCE_PRIORITY = {
  selection: 1,
  active_file: 0.8,
  open_file: 0.3
};
function tokenize(text) {
  if (!text || text.trim().length === 0) {
    return /* @__PURE__ */ new Set();
  }
  const tokens = text.toLowerCase().split(/\s+/).filter((t) => t.length > 0);
  return new Set(tokens);
}
function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) {
    return 0;
  }
  let intersectionSize = 0;
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const token of smaller) {
    if (larger.has(token)) {
      intersectionSize++;
    }
  }
  const unionSize = setA.size + setB.size - intersectionSize;
  if (unionSize === 0) {
    return 0;
  }
  return intersectionSize / unionSize;
}
function buildLastEditedMap(sources) {
  const map = /* @__PURE__ */ new Map();
  for (const source of sources) {
    const existing = map.get(source.filePath);
    if (existing === void 0 || source.lastEdited > existing) {
      map.set(source.filePath, source.lastEdited);
    }
  }
  return map;
}
function computeRecencyScores(chunks, lastEditedMap) {
  const recencyMap = /* @__PURE__ */ new Map();
  if (chunks.length === 0) {
    return recencyMap;
  }
  const timestamps = [];
  for (const chunk of chunks) {
    const ts = lastEditedMap.get(chunk.filePath) ?? 0;
    timestamps.push(ts);
  }
  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);
  const range = maxTs - minTs;
  for (const chunk of chunks) {
    const ts = lastEditedMap.get(chunk.filePath) ?? 0;
    const recency = range === 0 ? 1 : (ts - minTs) / range;
    recencyMap.set(chunk.id, recency);
  }
  return recencyMap;
}
function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
function score(chunks, activeFileContent, config, sources) {
  if (chunks.length === 0) {
    return chunks;
  }
  const activeTokens = tokenize(activeFileContent);
  const lastEditedMap = buildLastEditedMap(sources);
  const recencyScores = computeRecencyScores(chunks, lastEditedMap);
  for (const chunk of chunks) {
    const chunkTokens = tokenize(chunk.content);
    const keywordScore = jaccardSimilarity(chunkTokens, activeTokens);
    const recencyScore = recencyScores.get(chunk.id) ?? 0;
    const priorityScore = SOURCE_PRIORITY[chunk.sourceLabel] ?? 0;
    const rawScore = config.keywordWeight * keywordScore + config.recencyWeight * recencyScore + config.priorityWeight * priorityScore;
    chunk.relevanceScore = clamp01(rawScore);
  }
  return chunks;
}
var ScoringEngine = class {
  /**
   * Score context chunks for relevance.
   *
   * @param chunks - The context chunks to score.
   * @param activeFileContent - The content of the active file for keyword comparison.
   * @param config - Scoring weights configuration.
   * @param sources - The original context sources (for lastEdited timestamps).
   * @returns The chunks with `relevanceScore` populated.
   */
  score(chunks, activeFileContent, config, sources) {
    return score(chunks, activeFileContent, config, sources);
  }
};

// src/components/classifier.ts
function classifyChunk(score2, keepThreshold, dropThreshold) {
  if (score2 >= keepThreshold) {
    return "keep";
  }
  if (score2 <= dropThreshold) {
    return "drop";
  }
  return "compress";
}
function classify(chunks, config) {
  let { keepThreshold, dropThreshold } = config;
  if (keepThreshold <= dropThreshold) {
    console.error(
      `Invalid classification thresholds: keepThreshold (${keepThreshold}) <= dropThreshold (${dropThreshold}). Applying defaults (0.7 / 0.3).`
    );
    keepThreshold = DEFAULT_CLASSIFICATION_CONFIG.keepThreshold;
    dropThreshold = DEFAULT_CLASSIFICATION_CONFIG.dropThreshold;
  }
  for (const chunk of chunks) {
    chunk.classification = classifyChunk(
      chunk.relevanceScore,
      keepThreshold,
      dropThreshold
    );
  }
  return chunks;
}
var Classifier = class {
  /**
   * Classify context chunks into keep/compress/drop categories.
   *
   * @param chunks - The scored context chunks to classify.
   * @param config - Classification thresholds.
   * @returns The chunks with `classification` populated.
   */
  classify(chunks, config) {
    return classify(chunks, config);
  }
};

// src/components/memoryBlockGenerator.ts
var TECHNOLOGY_KEYWORDS = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "React",
  "Angular",
  "Vue",
  "Express",
  "Node",
  "Django",
  "Flask",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "GraphQL",
  "REST",
  "CSS",
  "HTML",
  "Sass",
  "Webpack",
  "Vite",
  "esbuild"
];
var EXTENSION_TO_TECH = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".py": "Python",
  ".java": "Java",
  ".rb": "Ruby",
  ".go": "Go",
  ".rs": "Rust",
  ".css": "CSS",
  ".scss": "Sass",
  ".sass": "Sass",
  ".html": "HTML",
  ".htm": "HTML",
  ".vue": "Vue",
  ".svelte": "Svelte",
  ".php": "PHP",
  ".cs": "C#",
  ".cpp": "C++",
  ".c": "C",
  ".swift": "Swift",
  ".kt": "Kotlin",
  ".sql": "SQL",
  ".json": "JSON",
  ".yaml": "YAML",
  ".yml": "YAML",
  ".xml": "XML",
  ".md": "Markdown"
};
var IMPORT_TO_TECH = {
  express: "Express",
  pg: "PostgreSQL",
  mysql: "MySQL",
  mysql2: "MySQL",
  mongoose: "MongoDB",
  mongodb: "MongoDB",
  redis: "Redis",
  react: "React",
  "react-dom": "React",
  vue: "Vue",
  angular: "Angular",
  "@angular/core": "Angular",
  next: "Next.js",
  nuxt: "Nuxt",
  django: "Django",
  flask: "Flask",
  fastify: "Fastify",
  koa: "Koa",
  graphql: "GraphQL",
  "apollo-server": "GraphQL",
  prisma: "Prisma",
  "@prisma/client": "Prisma",
  sequelize: "Sequelize",
  typeorm: "TypeORM",
  jest: "Jest",
  mocha: "Mocha",
  vitest: "Vitest"
};
var BAD_TASK_PATTERNS = [
  /^[:{}.#@*\/\\<>[\]]/,
  /^[;,)}\]]/,
  /^\/\//,
  /^\/\*/,
  /^<!--/,
  /^\s*$/,
  /^[a-z-]+\s*:/i,
  /^--[a-z]/i,
  /^import\s/,
  /^export\s/,
  /^const\s/,
  /^let\s/,
  /^var\s/,
  /^function\s/,
  /^class\s/,
  /^interface\s/,
  /^type\s/,
  /^enum\s/
];
var CONSTRAINT_PATTERN = /\b(must|should\s+not|should not|cannot|limit|require)\b/i;
var ISSUE_PATTERN = /\b(bug|issue|TODO|FIXME|HACK)\b/i;
function extractJsDocDescription(content) {
  const jsdocMatch = content.match(/\/\*\*\s*\n?([\s\S]*?)\*\//);
  if (!jsdocMatch) {
    return null;
  }
  const body = jsdocMatch[1];
  const lines = body.split(/\r?\n/);
  const descLines = [];
  for (const line of lines) {
    const cleaned = line.replace(/^\s*\*\s?/, "").trim();
    if (cleaned.startsWith("@")) break;
    if (cleaned.length > 0) {
      descLines.push(cleaned);
    }
  }
  if (descLines.length === 0) {
    return null;
  }
  const fullDesc = descLines.join(" ");
  const sentenceMatch = fullDesc.match(/^(.+?\.)\s/);
  if (sentenceMatch) {
    return sentenceMatch[1].trim();
  }
  return descLines[0];
}
function extractMarkdownTitle(content) {
  const match = content.match(/^#\s+(.+)$/m);
  if (match && match[1].trim().length > 0) {
    return match[1].trim();
  }
  return null;
}
function extractHtmlTitle(content) {
  const patterns = [
    /<title[^>]*>([^<]+)<\/title>/i,
    /<h1[^>]*>([^<]+)<\/h1>/i,
    /<h2[^>]*>([^<]+)<\/h2>/i
  ];
  for (const pattern of patterns) {
    const match = content.match(pattern);
    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }
  return null;
}
function isMeaningfulLine(line) {
  const trimmed = line.trim();
  if (trimmed.length < 3) return false;
  return !BAD_TASK_PATTERNS.some((p) => p.test(trimmed));
}
function extractTaskFromFilePath(filePath) {
  const fileName = filePath.split("/").pop() || filePath;
  if (!fileName || fileName === filePath) return "";
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}
function extractTask(content, filePath) {
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    return extractTaskFromFilePath(filePath);
  }
  const jsdoc = extractJsDocDescription(trimmed);
  if (jsdoc) return jsdoc;
  const mdTitle = extractMarkdownTitle(trimmed);
  if (mdTitle) return mdTitle;
  const htmlTitle = extractHtmlTitle(trimmed);
  if (htmlTitle) return htmlTitle;
  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    const cleaned = line.trim();
    if (isMeaningfulLine(cleaned)) {
      const sentenceMatch = cleaned.match(/^(.+?\.)\s/);
      if (sentenceMatch) return sentenceMatch[1].trim();
      return cleaned;
    }
  }
  return extractTaskFromFilePath(filePath);
}
function extractImportTech(content) {
  const found = [];
  const esImports = content.matchAll(/import\s+.*?\s+from\s+['"]([^'"./][^'"]*)['"]/g);
  for (const match of esImports) {
    const pkg = match[1].split("/")[0];
    const scoped = match[1].startsWith("@") ? match[1].split("/").slice(0, 2).join("/") : pkg;
    const tech = IMPORT_TO_TECH[scoped] || IMPORT_TO_TECH[pkg];
    if (tech) found.push(tech);
  }
  const requires = content.matchAll(/require\s*\(\s*['"]([^'"./][^'"]*)['"]\s*\)/g);
  for (const match of requires) {
    const pkg = match[1].split("/")[0];
    const tech = IMPORT_TO_TECH[pkg];
    if (tech) found.push(tech);
  }
  const pyImports = content.matchAll(/^from\s+(\w+)\s+import/gm);
  for (const match of pyImports) {
    const tech = IMPORT_TO_TECH[match[1]];
    if (tech) found.push(tech);
  }
  return found;
}
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function extractTechKeywords(content, filePaths) {
  const found = /* @__PURE__ */ new Set();
  for (const fp of filePaths) {
    const dotIndex = fp.lastIndexOf(".");
    if (dotIndex !== -1) {
      const ext = fp.slice(dotIndex).toLowerCase();
      const tech = EXTENSION_TO_TECH[ext];
      if (tech) found.add(tech);
    }
  }
  for (const tech of extractImportTech(content)) {
    found.add(tech);
  }
  const lowerContent = content.toLowerCase();
  for (const keyword of TECHNOLOGY_KEYWORDS) {
    const lowerKeyword = keyword.toLowerCase();
    const regex = new RegExp(`\\b${escapeRegex(lowerKeyword)}\\b`);
    if (regex.test(lowerContent)) {
      found.add(keyword);
    }
  }
  return Array.from(found);
}
function cleanCommentLine(line) {
  return line.replace(/^\s*\/\/\s*/, "").replace(/^\s*\*\s*/, "").replace(/^\s*#\s*/, "").replace(/^\s*<!--\s*/, "").replace(/\s*-->\s*$/, "").trim();
}
var CODE_LINE_PATTERNS = [
  /^\s*(throw|return|if|else|for|while|switch|case)\b/,
  /^\s*(const|let|var|function|class|interface|type|enum)\b/,
  /^\s*(import|export|from)\b/,
  /[{};()=>]\s*$/,
  /^\s*\w+\s*\(/,
  // function calls: foo(
  /^\s*\w+\.\w+\s*\(/,
  // method calls: obj.method(
  /['"`]\s*\)\s*[,;]?\s*$/,
  // string argument endings: "text"),
  /^\s*query\s*\+=/,
  // SQL query building
  /^\s*cursor\./,
  // database cursor calls
  /^\s*return\s+/,
  // return statements
  /jsonify\s*\(/
  // Flask jsonify calls
];
function isCodeLine(line) {
  const trimmed = line.trim();
  return CODE_LINE_PATTERNS.some((p) => p.test(trimmed));
}
function extractConstraints(content) {
  const lines = content.split(/\r?\n/);
  const constraints = [];
  const seen = /* @__PURE__ */ new Set();
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && CONSTRAINT_PATTERN.test(trimmed) && !isCodeLine(trimmed)) {
      const cleaned = cleanCommentLine(trimmed);
      if (cleaned.length > 0 && !isCodeLine(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        constraints.push(cleaned);
      }
    }
  }
  return constraints;
}
function extractKnownIssues(content) {
  const lines = content.split(/\r?\n/);
  const issues = [];
  const seen = /* @__PURE__ */ new Set();
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && ISSUE_PATTERN.test(trimmed)) {
      const cleaned = cleanCommentLine(trimmed);
      if (cleaned.length > 0 && !seen.has(cleaned)) {
        seen.add(cleaned);
        issues.push(cleaned);
      }
    }
  }
  return issues;
}
function generate(chunks) {
  if (chunks.length === 0) {
    return {
      task: "",
      stack: "",
      constraints: [],
      known_issues: []
    };
  }
  const sortedByScore = [...chunks].sort(
    (a, b) => b.relevanceScore - a.relevanceScore
  );
  const highestScoringChunk = sortedByScore[0];
  const task = extractTask(highestScoringChunk.content, highestScoringChunk.filePath);
  const allContent = chunks.map((c) => c.content).join("\n");
  const allFilePaths = [...new Set(chunks.map((c) => c.filePath))];
  const techKeywords = extractTechKeywords(allContent, allFilePaths);
  const stack = techKeywords.join(", ");
  const constraints = extractConstraints(allContent);
  const known_issues = extractKnownIssues(allContent);
  return {
    task,
    stack,
    constraints,
    known_issues
  };
}
var MemoryBlockGenerator = class {
  generate(chunks) {
    return generate(chunks);
  }
};

// src/components/optimizedContextAssembler.ts
var MAX_SNIPPET_LINES = 12;
var MAX_SNIPPET_TOKENS = 120;
var HIGH_SIGNAL_PATTERNS = [
  // Function/method signatures
  /^\s*(export\s+)?(async\s+)?function\s+\w+/,
  /^\s*(public|private|protected)\s+(async\s+)?\w+\s*\(/,
  /^\s*async\s+\w+\s*\(/,
  /^\s*(export\s+)?class\s+\w+/,
  /^\s*(export\s+)?interface\s+\w+/,
  /^\s*def\s+\w+/,
  // Python functions
  /^\s*@app\.\w+/,
  // Flask/Express decorators
  // Important constants and config
  /^\s*(export\s+)?(const|let|var)\s+[A-Z_]{2,}\s*=/,
  // UPPER_CASE constants
  /^\s*[A-Z_]{2,}\s*=\s*/,
  // Python constants
  // Constraints and requirements (comments)
  /\/\/.*\b(must|should not|cannot|require|limit)\b/i,
  /#.*\b(must|should not|cannot|require|limit)\b/i,
  // TODOs, FIXMEs, HACKs
  /\b(TODO|FIXME|HACK|BUG)\b/,
  // Key control flow
  /^\s*throw\s+new\s+Error/,
  /^\s*if\s*\(.*\.length\s*[<>=]/,
  // validation checks
  // SQL table definitions
  /^\s*CREATE\s+TABLE/i,
  // Import statements (show dependencies)
  /^\s*import\s+.*\s+from\s+/,
  /^\s*from\s+\w+\s+import\s+/
  // Python imports
];
function extractHighSignalLines(content) {
  const lines = content.split(/\r?\n/);
  const signalLines = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const isHighSignal = HIGH_SIGNAL_PATTERNS.some((p) => p.test(trimmed));
    if (isHighSignal) {
      signalLines.push(trimmed);
    }
    if (signalLines.length >= MAX_SNIPPET_LINES) break;
  }
  const result = [];
  let tokensSoFar = 0;
  for (const line of signalLines) {
    const lineTokens = estimate(line);
    if (tokensSoFar + lineTokens > MAX_SNIPPET_TOKENS && result.length > 0) {
      break;
    }
    result.push(line);
    tokensSoFar += lineTokens;
  }
  return result;
}
function buildCompressedSnippets(compressedChunks) {
  const snippets = [];
  for (const chunk of compressedChunks) {
    const lines = extractHighSignalLines(chunk.content);
    if (lines.length === 0) continue;
    const snippetText = lines.join("\n");
    snippets.push({
      filePath: chunk.filePath,
      lines,
      tokenCount: estimate(snippetText)
    });
  }
  return snippets;
}
function assemble(keptChunks, memoryBlock, originalTotalTokens, compressedChunks) {
  const sortedChunks = [...keptChunks].sort(
    (a, b) => b.relevanceScore - a.relevanceScore
  );
  const compressedSnippets = buildCompressedSnippets(compressedChunks ?? []);
  const memoryBlockTokens = estimate(JSON.stringify(memoryBlock));
  const keptChunkTokens = sortedChunks.reduce((sum, c) => sum + c.tokenCount, 0);
  const snippetTokens = compressedSnippets.reduce((sum, s) => sum + s.tokenCount, 0);
  const totalTokens2 = memoryBlockTokens + keptChunkTokens + snippetTokens;
  const reductionPercentage = originalTotalTokens > 0 ? (originalTotalTokens - totalTokens2) / originalTotalTokens * 100 : 0;
  return {
    memoryBlock,
    keptChunks: sortedChunks,
    compressedSnippets,
    totalTokens: totalTokens2,
    originalTotalTokens,
    reductionPercentage
  };
}
var OptimizedContextAssembler = class {
  assemble(keptChunks, memoryBlock, originalTotalTokens, compressedChunks) {
    return assemble(keptChunks, memoryBlock, originalTotalTokens, compressedChunks);
  }
};

// src/components/pipelineOrchestrator.ts
var PipelineOrchestrator = class {
  constructor(deps) {
    this.contextCollector = deps?.contextCollector ?? new ContextCollector();
    this.chunkingEngine = deps?.chunkingEngine ?? new ChunkingEngine();
    this.tokenEstimator = deps?.tokenEstimator ?? new TokenEstimator();
    this.scoringEngine = deps?.scoringEngine ?? new ScoringEngine();
    this.classifier = deps?.classifier ?? new Classifier();
    this.memoryBlockGenerator = deps?.memoryBlockGenerator ?? new MemoryBlockGenerator();
    this.optimizedContextAssembler = deps?.optimizedContextAssembler ?? new OptimizedContextAssembler();
    this.chunkingConfig = deps?.chunkingConfig ?? DEFAULT_CHUNKING_CONFIG;
    this.scoringConfig = deps?.scoringConfig ?? DEFAULT_SCORING_CONFIG;
    this.classificationConfig = deps?.classificationConfig ?? DEFAULT_CLASSIFICATION_CONFIG;
  }
  /**
   * Execute the full pipeline.
   *
   * Runs each stage in order, passing outputs forward. On failure at any
   * stage, halts and shows a VS Code error notification with the stage
   * name and error message.
   *
   * @returns The complete PipelineResult on success.
   * @throws The original error after displaying the notification.
   */
  async execute() {
    let sources;
    try {
      sources = this.contextCollector.collect();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Collect": ${message}`
      );
      throw error;
    }
    let chunks;
    try {
      chunks = this.chunkingEngine.chunk(sources, this.chunkingConfig);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Chunk": ${message}`
      );
      throw error;
    }
    try {
      chunks = this.tokenEstimator.estimateChunks(chunks);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Estimate": ${message}`
      );
      throw error;
    }
    const originalTotalTokens = this.tokenEstimator.totalTokens(chunks);
    const activeFileSource = sources.find((s) => s.label === "active_file");
    const activeFileContent = activeFileSource?.content ?? "";
    try {
      chunks = this.scoringEngine.score(
        chunks,
        activeFileContent,
        this.scoringConfig,
        sources
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Score": ${message}`
      );
      throw error;
    }
    try {
      chunks = this.classifier.classify(chunks, this.classificationConfig);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Classify": ${message}`
      );
      throw error;
    }
    const keepChunks = chunks.filter((c) => c.classification === "keep");
    const compressChunks = chunks.filter((c) => c.classification === "compress");
    const compressAndDropChunks = chunks.filter(
      (c) => c.classification === "compress" || c.classification === "drop"
    );
    let memoryBlock;
    try {
      memoryBlock = this.memoryBlockGenerator.generate(compressAndDropChunks);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Generate Memory": ${message}`
      );
      throw error;
    }
    let optimizedContext;
    try {
      optimizedContext = this.optimizedContextAssembler.assemble(
        keepChunks,
        memoryBlock,
        originalTotalTokens,
        compressChunks
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode2.window.showErrorMessage(
        `ContextLens pipeline failed at stage "Assemble": ${message}`
      );
      throw error;
    }
    return {
      sources,
      chunks,
      memoryBlock,
      optimizedContext
    };
  }
};

// src/webview/sidebarWebviewProvider.ts
var vscode3 = __toESM(require("vscode"));
var SidebarWebviewProvider = class {
  constructor(_extensionUri) {
    this._extensionUri = _extensionUri;
  }
  static {
    this.viewType = "contextlens.sidebarView";
  }
  /**
   * Called by VS Code when the webview view is first made visible.
   * Sets up the webview options and HTML content.
   */
  resolveWebviewView(webviewView, _context, _token) {
    this._webviewView = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri]
    };
    webviewView.webview.html = this._getHtmlContent(webviewView.webview);
  }
  /**
   * Sends a PipelineResult to the webview for rendering.
   * If the webview is not yet available, the message is silently dropped.
   */
  postResult(result) {
    if (this._webviewView) {
      const message = {
        type: "pipelineResult",
        payload: result
      };
      this._webviewView.webview.postMessage(message);
    }
  }
  /**
   * Generates the HTML content for the webview, including CSP headers
   * and references to the webview JavaScript and CSS assets.
   */
  _getHtmlContent(webview) {
    const scriptUri = webview.asWebviewUri(
      vscode3.Uri.joinPath(this._extensionUri, "src", "webview", "main.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode3.Uri.joinPath(this._extensionUri, "src", "webview", "styles.css")
    );
    const cspSource = webview.cspSource;
    return (
      /* html */
      `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src ${cspSource};">
  <link rel="stylesheet" href="${styleUri}">
  <title>ContextLens</title>
</head>
<body>
  <div id="app">
    <div id="empty-state">
      <p>Run the <strong>Analyze Context</strong> command to inspect your context.</p>
    </div>
    <div id="results" style="display:none;">
      <section id="context-sources" class="panel">
        <h2>Context Sources</h2>
        <div id="sources-list"></div>
      </section>
      <section id="token-breakdown" class="panel">
        <h2>Token Breakdown</h2>
        <div id="token-total"></div>
        <div id="token-bars"></div>
      </section>
      <section id="optimization-results" class="panel">
        <h2>Optimization Results</h2>
        <div id="optimization-summary"></div>
        <div id="chunks-list"></div>
      </section>
      <section id="final-preview" class="panel">
        <h2>Final Context Preview</h2>
        <div id="preview-stats"></div>
        <pre id="preview-text"></pre>
      </section>
    </div>
  </div>
  <script src="${scriptUri}"></script>
</body>
</html>`
    );
  }
};

// src/extension.ts
var AUTO_REFRESH_DELAY_MS = 500;
function activate(context) {
  const provider = new SidebarWebviewProvider(context.extensionUri);
  const webviewDisposable = vscode4.window.registerWebviewViewProvider(
    SidebarWebviewProvider.viewType,
    provider
  );
  async function runPipeline() {
    const orchestrator = new PipelineOrchestrator();
    try {
      const result = await orchestrator.execute();
      provider.postResult(result);
    } catch {
    }
  }
  let refreshTimer;
  function scheduleRefresh() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
    }
    refreshTimer = setTimeout(() => {
      runPipeline();
    }, AUTO_REFRESH_DELAY_MS);
  }
  const commandDisposable = vscode4.commands.registerCommand(
    "contextlens.analyzeContext",
    runPipeline
  );
  const editorChangeDisposable = vscode4.window.onDidChangeActiveTextEditor(
    () => {
      scheduleRefresh();
    }
  );
  const saveDisposable = vscode4.workspace.onDidSaveTextDocument(() => {
    scheduleRefresh();
  });
  const openDisposable = vscode4.workspace.onDidOpenTextDocument(() => {
    scheduleRefresh();
  });
  const closeDisposable = vscode4.workspace.onDidCloseTextDocument(() => {
    scheduleRefresh();
  });
  context.subscriptions.push(
    webviewDisposable,
    commandDisposable,
    editorChangeDisposable,
    saveDisposable,
    openDisposable,
    closeDisposable
  );
}
function deactivate() {
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
