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
    expect(parsed.analysis?.source).toBe("structured");
    expect(parsed.analysis?.steps?.[0]?.title).toBe("Replay");
  });

  it("accepts ordinary JSON fences, verdict aliases, and percentage strings", () => {
    const parsed = parseAnalysisOutput(
      'Review complete.\n```json\n{"answer":"Likely authorization gap","assessment":"true positive","confidence":"87%","supportingEvidence":["A second account received the object"],"nextSteps":["Repeat with a fresh object"]}\n```',
      "FALSE_POSITIVE_CHECK",
    );
    expect(parsed.answer).toBe("Likely authorization gap");
    expect(parsed.analysis?.verdict).toBe("likely_valid");
    expect(parsed.analysis?.confidence).toBe(87);
    expect(parsed.analysis?.evidence.supporting[0]?.detail).toBe(
      "A second account received the object",
    );
  });

  it("extracts an explicit assessment from Markdown responses", () => {
    const parsed = parseAnalysisOutput(
      "## Assessment\nVerdict: likely false positive\nConfidence: 74%\n\n## Missing evidence\n- A response from another account",
      "SECURITY_REVIEW",
    );
    expect(parsed.analysis?.source).toBe("markdown");
    expect(parsed.analysis?.verdict).toBe("likely_false_positive");
    expect(parsed.analysis?.confidence).toBe(74);
    expect(parsed.analysis?.evidence.missing[0]?.detail).toBe(
      "A response from another account",
    );
  });

  it("supports the provider-neutral nested schema and optional other cards", () => {
    const parsed = parseAnalysisOutput(
      '```analysis_json\n{"displayAnswer":"Short chat answer","analysis":{"summary":"A focused review","verdict":"likely_vulnerable","confidence":0.88,"requestPurpose":"Updates an account email","observations":[{"detail":"The endpoint accepts JSON","source":"request body","evidenceType":"direct"}],"evidence":{"supporting":[],"contradicting":[],"missing":[],"manualVerification":[]},"assumptions":[],"steps":[],"reportBack":[],"followUpQuestions":[],"other1":{"title":"Protocol note","items":[{"detail":"HTTP/2 was observed"}]},"other2":{"title":"Empty","items":[]}}}\n```',
      "SECURITY_REVIEW",
    );
    expect(parsed.answer).toBe("Short chat answer");
    expect(parsed.analysis?.confidence).toBe(88);
    expect(parsed.analysis?.verdict).toBe("likely_vulnerable");
    expect(parsed.analysis?.observations?.[0]?.source).toBe("request body");
    expect(parsed.analysis?.extraSections).toHaveLength(1);
    expect(parsed.analysis?.extraSections?.[0]?.title).toBe("Protocol note");
  });

  it("creates an honest side-panel fallback for an unstructured answer", () => {
    const parsed = parseAnalysisOutput(
      "The evidence is not sufficient yet.\n\n- The response returned 200.\n1. Replay the request with a different account ID.\nWhat status code came back?",
      "SECURITY_REVIEW",
    );
    expect(parsed.answer).toContain("not sufficient");
    expect(parsed.analysis?.verdict).toBe("inconclusive");
    expect(parsed.analysis?.confidence).toBe(0);
    expect(parsed.analysis?.source).toBe("fallback");
    expect(parsed.analysis?.steps?.[0]?.details).toContain("Replay");
    expect(parsed.analysis?.evidence.missing[0]?.detail).toContain(
      "structured verdict",
    );
  });
});
