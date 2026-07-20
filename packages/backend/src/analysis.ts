import type { AnalysisEvidence, AnalysisResult, TaskMode } from "./types";

export function parseAnalysisOutput(
  raw: string,
  taskMode: TaskMode,
): { answer: string; analysis?: AnalysisResult } {
  const fenced = /```analysis_json\s*([\s\S]*?)```/i.exec(raw);
  const candidate = fenced?.[1] ?? (raw.trim().startsWith("{") ? raw : "");
  if (candidate.length === 0) return { answer: raw };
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
    return { answer: raw };
  }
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
