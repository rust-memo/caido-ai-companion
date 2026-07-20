import { describe, expect, it } from "vitest";

import { parseAnalysisOutput } from "./analysis";

describe("structured analysis output", () => {
  it("separates the chat answer from the analysis side-panel data", () => {
    const parsed = parseAnalysisOutput(
      'Readable\n```analysis_json\n{"answer":"Use the nonce result","summary":"Needs manual proof","verdict":"inconclusive","confidence":72,"observations":["Token changes"],"evidence":{"supporting":[],"contradicting":[],"missing":["Replay"],"manualVerification":["Replay twice"]},"steps":[{"order":1,"title":"Replay","details":"Send it again","manual":true}],"followUpQuestions":["What status came back?"]}\n```',
      "SECURITY_REVIEW",
    );
    expect(parsed.answer).toBe("Use the nonce result");
    expect(parsed.analysis?.verdict).toBe("inconclusive");
    expect(parsed.analysis?.steps?.[0]?.title).toBe("Replay");
  });

  it("creates an honest side-panel fallback for an unstructured answer", () => {
    const parsed = parseAnalysisOutput(
      "The evidence is not sufficient yet.\n\n- The response returned 200.\n1. Replay the request with a different account ID.\nWhat status code came back?",
      "SECURITY_REVIEW",
    );
    expect(parsed.answer).toContain("not sufficient");
    expect(parsed.analysis?.verdict).toBe("inconclusive");
    expect(parsed.analysis?.confidence).toBe(0);
    expect(parsed.analysis?.steps?.[0]?.details).toContain("Replay");
    expect(parsed.analysis?.evidence.missing[0]).toContain(
      "structured verdict",
    );
  });
});
