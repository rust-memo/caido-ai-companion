import type {
  AnalysisEvidence,
  AnalysisResult,
  TaskMode,
  Verdict,
} from "./types";

type JsonCandidate = { json: string; full: string };

export function parseAnalysisOutput(
  raw: string,
  taskMode: TaskMode,
): { answer: string; analysis?: AnalysisResult } {
  for (const candidate of jsonCandidates(raw)) {
    try {
      const parsed = JSON.parse(candidate.json) as unknown;
      const root = recordValue(parsed);
      const nested = recordValue(root["analysis"]);
      const value = hasAnalysisFields(nested) ? { ...root, ...nested } : root;
      if (!hasAnalysisFields(value)) continue;
      const readable = raw.replace(candidate.full, "").trim();
      const answer =
        firstString(value, ["answer", "response", "explanation"]) ||
        readable ||
        firstString(value, ["summary", "conclusion", "assessment"]) ||
        raw;
      return {
        answer,
        analysis: normalizedAnalysis(
          value,
          taskMode,
          raw,
          answer,
          "structured",
        ),
      };
    } catch {
      /* Try the next candidate before falling back to Markdown. */
    }
  }

  const markdown = parseMarkdownAssessment(raw, taskMode);
  if (markdown !== undefined) return { answer: raw, analysis: markdown };
  return { answer: raw, analysis: fallbackAnalysis(raw, taskMode) };
}

function normalizedAnalysis(
  value: Record<string, unknown>,
  taskMode: TaskMode,
  raw: string,
  answer: string,
  source: AnalysisResult["source"],
): AnalysisResult {
  const evidenceValue = recordValue(value["evidence"]);
  const evidence: AnalysisEvidence = {
    supporting: firstStrings(
      evidenceValue,
      ["supporting", "supportingEvidence", "for"],
      firstStrings(value, ["supportingEvidence", "supporting"]),
    ),
    contradicting: firstStrings(
      evidenceValue,
      ["contradicting", "contradictingEvidence", "against"],
      firstStrings(value, ["contradictingEvidence", "contradicting"]),
    ),
    missing: firstStrings(
      evidenceValue,
      ["missing", "missingEvidence", "needed"],
      firstStrings(value, ["missingEvidence", "missing"]),
    ),
    manualVerification: firstStrings(
      evidenceValue,
      ["manualVerification", "manual_verification", "manualChecks"],
      firstStrings(value, [
        "manualVerification",
        "manual_verification",
        "manualChecks",
      ]),
    ),
  };
  const summary =
    firstString(value, ["summary", "conclusion", "assessment"]) || answer;
  return {
    taskMode,
    verdict: normalizeVerdict(
      value["verdict"] ?? value["assessment"] ?? value["status"],
    ),
    confidence: normalizeConfidence(
      value["confidence"] ?? value["confidenceScore"] ?? value["score"],
    ),
    source,
    summary,
    explanation: answer,
    evidence,
    observations: firstStrings(value, ["observations", "findings", "facts"]),
    steps: normalizeSteps(
      value["steps"] ?? value["suggestedSteps"] ?? value["nextSteps"],
    ),
    followUpQuestions: firstStrings(value, [
      "followUpQuestions",
      "follow_up_questions",
      "questions",
    ]),
    raw,
  };
}

function parseMarkdownAssessment(
  raw: string,
  taskMode: TaskMode,
): AnalysisResult | undefined {
  const verdictText = labelValue(
    raw,
    "verdict|assessment|الحكم|التقييم|النتيجة",
  );
  const confidenceText = labelValue(
    raw,
    "confidence(?: score)?|الثقة|درجة الثقة",
  );
  if (verdictText === "" && confidenceText === "") return undefined;

  const verdict = normalizeVerdict(verdictText);
  const summary =
    labelValue(raw, "summary|conclusion|الخلاصة|الملخص") ||
    firstContentLine(raw);
  return {
    taskMode,
    verdict,
    confidence: normalizeConfidence(confidenceText),
    source: "markdown",
    summary,
    explanation: raw,
    evidence: {
      supporting: sectionItems(raw, [
        "supporting evidence",
        "evidence for",
        "أدلة مؤيدة",
      ]),
      contradicting: sectionItems(raw, [
        "contradicting evidence",
        "evidence against",
        "أدلة معارضة",
      ]),
      missing: sectionItems(raw, ["missing evidence", "أدلة ناقصة"]),
      manualVerification: sectionItems(raw, [
        "manual verification",
        "manual checks",
        "التحقق اليدوي",
        "فحوصات يدوية",
      ]),
    },
    observations: sectionItems(raw, ["observations", "findings", "ملاحظات"]),
    steps: sectionItems(raw, [
      "suggested steps",
      "next steps",
      "الخطوات المقترحة",
      "الخطوات التالية",
    ]).map((details, index) => ({
      order: index + 1,
      title: truncate(details, 72),
      details,
      manual: true,
    })),
    followUpQuestions: unique(
      raw
        .split(/\r?\n/)
        .map((line) => line.trim().replace(/^[-*+]\s+/, ""))
        .filter((line) => line.endsWith("?") || line.endsWith("؟")),
    ).slice(0, 3),
    raw,
  };
}

function fallbackAnalysis(raw: string, taskMode: TaskMode): AnalysisResult {
  const lines = cleanedLines(raw);
  const contentLines = lines.filter((line) => !/^#{1,6}\s+/.test(line));
  const bullets = contentLines
    .map((line) => /^[-*+]\s+(.+)$/.exec(line)?.[1])
    .filter((line): line is string => line !== undefined);
  const numbered = contentLines
    .map((line) => /^\d+[.)]\s+(.+)$/.exec(line)?.[1])
    .filter((line): line is string => line !== undefined);
  const manualPattern =
    /\b(test|verify|check|confirm|replay|compare|send|try|inspect)\b|اختبر|تحقق|تأكد|أعد|قارن|جرّب|افحص/i;
  const manualVerification = unique(
    [...numbered, ...bullets].filter((line) => manualPattern.test(line)),
  ).slice(0, 6);
  const stepSource = numbered.length > 0 ? numbered : manualVerification;
  const questions = unique(
    contentLines
      .filter((line) => line.endsWith("?") || line.endsWith("؟"))
      .map((line) => line.replace(/^[-*+]\s+/, "")),
  ).slice(0, 3);
  return {
    taskMode,
    verdict: "inconclusive",
    confidence: 0,
    source: "fallback",
    summary: truncate(firstContentLine(raw), 320),
    explanation: raw,
    evidence: {
      supporting: [],
      contradicting: [],
      missing: [
        "The response did not include a readable structured verdict and confidence score. Review the full answer or ask the assistant to reassess it.",
      ],
      manualVerification,
    },
    observations: unique(bullets).slice(0, 6),
    steps: unique(stepSource)
      .slice(0, 6)
      .map((details, index) => ({
        order: index + 1,
        title: truncate(details, 72),
        details,
        manual: true,
      })),
    followUpQuestions: questions,
    raw,
  };
}

function jsonCandidates(raw: string): JsonCandidate[] {
  const candidates: JsonCandidate[] = [];
  const fenced = /```(?:analysis_json|json)\s*([\s\S]*?)```/gi;
  for (const match of raw.matchAll(fenced)) {
    const json = match[1]?.trim();
    if (json !== undefined && json.length > 0)
      candidates.push({ json, full: match[0] });
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    candidates.push({ json: trimmed, full: raw });
  }
  for (const json of balancedObjects(raw)) {
    if (!candidates.some((candidate) => candidate.json === json)) {
      candidates.push({ json, full: json });
    }
  }
  return candidates;
}

function balancedObjects(raw: string): string[] {
  const result: string[] = [];
  let start = -1;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = 0; index < raw.length; index++) {
    const character = raw[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') {
      quoted = true;
      continue;
    }
    if (character === "{") {
      if (depth === 0) start = index;
      depth++;
    } else if (character === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        result.push(raw.slice(start, index + 1));
        start = -1;
      }
    }
  }
  return result;
}

function normalizeVerdict(value: unknown): Verdict {
  const source =
    typeof value === "string" || typeof value === "number" ? String(value) : "";
  const normalized = source
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (
    /^(likely_)?false_positive$/.test(normalized) ||
    /غير_صحيحة|إيجابي_كاذب/.test(normalized)
  )
    return "likely_false_positive";
  if (
    /^(likely_)?valid$|^true_positive$|^vulnerable$/.test(normalized) ||
    /مرجح_صحتها|صحيحة|ثغرة/.test(normalized)
  )
    return "likely_valid";
  return "inconclusive";
}

function normalizeConfidence(value: unknown): number {
  const source =
    typeof value === "string" || typeof value === "number" ? String(value) : "";
  const parsed =
    typeof value === "number"
      ? value
      : Number.parseFloat(source.replace(/[^\d.]+/g, ""));
  if (!Number.isFinite(parsed)) return 0;
  const percentage = parsed > 0 && parsed <= 1 ? parsed * 100 : parsed;
  return Math.round(Math.max(0, Math.min(100, percentage)));
}

function normalizeSteps(value: unknown): AnalysisResult["steps"] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (typeof item === "string")
        return {
          order: index + 1,
          title: truncate(item, 72),
          details: item,
          manual: true,
        };
      const step = recordValue(item);
      const details = firstString(step, ["details", "description", "action"]);
      return {
        order: typeof step["order"] === "number" ? step["order"] : index + 1,
        title:
          firstString(step, ["title", "name"]) ||
          truncate(details || `Step ${index + 1}`, 72),
        details,
        manual: step["manual"] !== false,
      };
    })
    .slice(0, 12);
}

function labelValue(raw: string, labels: string): string {
  const match = new RegExp(
    `(?:^|\\n)\\s*(?:#{1,6}\\s*)?(?:\\*\\*)?(?:${labels})(?:\\*\\*)?\\s*[:：-]\\s*([^\\n]+)`,
    "i",
  ).exec(raw);
  return match?.[1]?.trim().replace(/\*\*$/g, "") ?? "";
}

function sectionItems(raw: string, headings: string[]): string[] {
  const lines = raw.split(/\r?\n/);
  const items: string[] = [];
  let collecting = false;
  for (const source of lines) {
    const line = source.trim();
    const heading = line
      .replace(/^#{1,6}\s*/, "")
      .replace(/^\*\*|\*\*$/g, "")
      .replace(/:$/, "")
      .trim()
      .toLowerCase();
    if (headings.some((candidate) => heading === candidate.toLowerCase())) {
      collecting = true;
      continue;
    }
    if (collecting && /^#{1,6}\s+|^\*\*[^*]+\*\*:?$/.test(line)) break;
    if (!collecting) continue;
    const item = /^(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line)?.[1];
    if (item !== undefined && item.length > 0) items.push(item.trim());
  }
  return unique(items).slice(0, 12);
}

function hasAnalysisFields(value: Record<string, unknown>): boolean {
  return [
    "verdict",
    "confidence",
    "summary",
    "evidence",
    "observations",
    "steps",
    "assessment",
  ].some((key) => key in value);
}

function firstContentLine(raw: string): string {
  return (
    cleanedLines(raw).find(
      (line) =>
        !/^#{1,6}\s+/.test(line) &&
        !/^[-*+]\s+/.test(line) &&
        !/^\d+[.)]\s+/.test(line),
    ) ?? "The assistant returned an unstructured response."
  ).replace(/^#{1,6}\s+/, "");
}

function cleanedLines(raw: string): string[] {
  return raw
    .replace(/```[a-z0-9_-]*\s*/gi, "")
    .replace(/```/g, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function recordValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstString(value: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    if (typeof value[key] === "string" && value[key].trim().length > 0)
      return value[key].trim();
  }
  return "";
}

function firstStrings(
  value: Record<string, unknown>,
  keys: string[],
  fallback: string[] = [],
): string[] {
  for (const key of keys) {
    const result = strings(value[key]);
    if (result.length > 0) return result;
  }
  return fallback;
}

function strings(value: unknown): string[] {
  if (Array.isArray(value))
    return unique(
      value.filter((item): item is string => typeof item === "string"),
    );
  if (typeof value === "string")
    return unique(
      value.split(/\r?\n/).map((item) => item.replace(/^[-*+]\s+/, "").trim()),
    );
  return [];
}
