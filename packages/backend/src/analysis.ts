import type { AnalysisEvidence, AnalysisResult, TaskMode } from "./types";

export function parseAnalysisOutput(
  raw: string,
  taskMode: TaskMode,
): { answer: string; analysis?: AnalysisResult } {
  const fenced = /```analysis_json\s*([\s\S]*?)```/i.exec(raw);
  const candidate = fenced?.[1] ?? (raw.trim().startsWith("{") ? raw : "");
  if (candidate.length === 0)
    return { answer: raw, analysis: fallbackAnalysis(raw, taskMode) };
  try {
    const value = JSON.parse(candidate) as Record<string, unknown>;
    const answer =
      stringValue(value["answer"]) || raw.replace(fenced?.[0] ?? "", "").trim();
    const evidenceValue = recordValue(value["evidence"]);
    const evidence: AnalysisEvidence = {
      supporting: strings(evidenceValue["supporting"]),
      contradicting: strings(evidenceValue["contradicting"]),
      missing: strings(evidenceValue["missing"]),
      manualVerification: strings(evidenceValue["manualVerification"]),
    };
    const verdict =
      value["verdict"] === "likely_valid" ||
      value["verdict"] === "likely_false_positive"
        ? value["verdict"]
        : "inconclusive";
    const confidenceValue =
      typeof value["confidence"] === "number" ? value["confidence"] : 0;
    const steps = Array.isArray(value["steps"])
      ? value["steps"].map((item, index) => {
          const step = recordValue(item);
          return {
            order:
              typeof step["order"] === "number" ? step["order"] : index + 1,
            title: stringValue(step["title"]) || `Step ${index + 1}`,
            details: stringValue(step["details"]),
            manual: step["manual"] !== false,
          };
        })
      : [];
    return {
      answer: answer || stringValue(value["summary"]) || raw,
      analysis: {
        taskMode,
        verdict,
        confidence: Math.max(0, Math.min(100, confidenceValue)),
        summary: stringValue(value["summary"]) || answer,
        explanation: answer,
        evidence,
        observations: strings(value["observations"]),
        steps,
        followUpQuestions: strings(value["followUpQuestions"]),
        raw,
      },
    };
  } catch {
    return { answer: raw, analysis: fallbackAnalysis(raw, taskMode) };
  }
}

function fallbackAnalysis(raw: string, taskMode: TaskMode): AnalysisResult {
  const lines = raw
    .replace(/```[a-z0-9_-]*\s*/gi, "")
    .replace(/```/g, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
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
  const summarySource =
    contentLines.find(
      (line) => !/^[-*+]\s+/.test(line) && !/^\d+[.)]\s+/.test(line),
    ) ?? "The assistant returned an unstructured response.";
  const summary = truncate(summarySource.replace(/^#{1,6}\s+/, ""), 320);
  return {
    taskMode,
    verdict: "inconclusive",
    confidence: 0,
    summary,
    explanation: raw,
    evidence: {
      supporting: [],
      contradicting: [],
      missing: [
        "The response did not include a validated structured verdict; review the full answer and collect manual evidence.",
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
function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}
