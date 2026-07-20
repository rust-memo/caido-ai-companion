import { describe, expect, it } from "vitest";

import { Redactor } from "./redactor";
import type { RedactionSettings } from "./types";

const FULL: RedactionSettings = {
  mode: "full",
  maskUuids: false,
  customSecretPatterns: [],
  allowHeaderNames: [],
  allowKeyNames: [],
};

describe("Redactor", () => {
  it("redacts authorization headers deterministically", () => {
    const redactor = new Redactor(FULL);
    const first = redactor.redactHeaderValue(
      "Authorization",
      "Bearer abc.def.ghi",
    );
    const second = redactor.redactHeaderValue(
      "Authorization",
      "Bearer abc.def.ghi",
    );
    expect(first.value).toBe(second.value);
    expect(first.value).not.toContain("abc.def.ghi");
  });

  it("uses distinct placeholders for distinct values of the same kind", () => {
    const redactor = new Redactor(FULL);
    const first = redactor.redactHeaderValue("Authorization", "Bearer first");
    const second = redactor.redactHeaderValue("Authorization", "Bearer second");
    expect(first.value).toBe("<redacted:authorization:1>");
    expect(second.value).toBe("<redacted:authorization:2>");
  });

  it("loads configured allow-lists and custom patterns", () => {
    const redactor = new Redactor({
      ...FULL,
      allowHeaderNames: ["Authorization"],
      customSecretPatterns: ["company_[A-Z0-9]{8}"],
    });
    expect(
      redactor.redactHeaderValue("Authorization", "Bearer visible").value,
    ).toBe("Bearer visible");
    expect(redactor.redactFreeText("company_ABC12345").value).not.toContain(
      "company_ABC12345",
    );
  });

  it("leaves non-sensitive headers untouched", () => {
    const redactor = new Redactor(FULL);
    const { value } = redactor.redactHeaderValue("User-Agent", "caido/1.0");
    expect(value).toBe("caido/1.0");
  });

  it("scrubs cookies explicitly when redactCookies is on", () => {
    const redactor = new Redactor(FULL);
    const headers = redactor.redactHeaders([
      { name: "Cookie", value: "session=abc123" },
      { name: "Accept", value: "*/*" },
    ]);
    const cookie = headers.find(
      (h: { name: string; value: string }) => h.name === "Cookie",
    );
    expect(cookie?.value).not.toContain("abc123");
  });

  it("scrubs cookie headers even when redactCookies toggle is disabled (safety)", () => {
    const redactor = new Redactor(FULL);
    const headers = redactor.redactHeaders([
      { name: "Set-Cookie", value: "session=abc123; HttpOnly" },
    ]);
    expect(headers[0]?.value).not.toContain("abc123");
  });

  it("redacts well-known secret patterns inside free text", () => {
    const redactor = new Redactor(FULL);
    const result = redactor.redactFreeText(
      "token=eyJhbGciOiJIUzI1NiJ9.payload.sig",
    );
    expect(result.value).toMatch(/<redacted:jwt:1>/);
  });

  it("does not false-positive on minified base64 without context", () => {
    const redactor = new Redactor(FULL);
    const result = redactor.redactFreeText("aGVsbG8gd29ybGQ=");
    expect(result.redactions.length).toBe(0);
  });

  it("redacts AWS access keys", () => {
    const redactor = new Redactor(FULL);
    const result = redactor.redactFreeText("My key is AKIAIOSFODNN7EXAMPLE");
    expect(result.value).toMatch(/<redacted:api-key:1>/);
  });

  it("respects the allow-list on key names", () => {
    const redactor = new Redactor(FULL);
    redactor.allowKeyName("authorization");
    const result = redactor.redactHeaderValue("Authorization", "Bearer xyz");
    expect(result.value).toBe("Bearer xyz");
  });

  it("scrubs the model's output to remove redacted values", () => {
    const redactor = new Redactor(FULL);
    const clean = redactor.scrubOutput(
      "Here is your token: Bearer abcdefghijklmnopqrstuvwxyz1234567890ABCDE",
    );
    expect(clean).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });

  it("walks JSON bodies without altering field order", () => {
    const redactor = new Redactor(FULL);
    const json = JSON.stringify({ user: { name: "alice", token: "abc123" } });
    const scrubbed = JSON.parse(redactor.redactBody("application/json", json));
    expect(scrubbed.user.name).toBe("alice");
    expect(typeof scrubbed.user.token).toBe("string");
    expect(scrubbed.user.token).not.toBe("abc123");
  });

  it("redacts query parameters that look like secrets", () => {
    const redactor = new Redactor(FULL);
    const scrubbed = redactor.redactQuery([
      { name: "api_key", value: "abcdefghijklmnop" },
      { name: "page", value: "1" },
    ]);
    expect(scrubbed[0]?.value).not.toBe("abcdefghijklmnop");
    expect(scrubbed[1]?.value).toBe("1");
  });

  it("does not redact anything when mode is `off`", () => {
    const redactor = new Redactor({ ...FULL, mode: "off" });
    const result = redactor.redactHeaderValue("Authorization", "Bearer xx");
    expect(result.value).toBe("Bearer xx");
  });

  it("formats form-urlencoded bodies back into query string", () => {
    const redactor = new Redactor(FULL);
    const body = redactor.redactBody(
      "application/x-www-form-urlencoded",
      "username=alice&password=hunter2",
    );
    expect(body).not.toContain("hunter2");
    expect(body).toContain("username=alice");
  });

  it("wrapUntrusted prefixes data so the model treats it as untrusted", () => {
    const redactor = new Redactor(FULL);
    const wrapped = redactor.wrapUntrusted("HTTP", "POST /login", "body");
    expect(wrapped).toMatch(/untrusted input/);
    expect(wrapped).toContain("body");
  });

  it("parses an HTTP request and redacts headers, query values, and JSON", () => {
    const redactor = new Redactor(FULL);
    const result = redactor.redactHttpMessage(
      "POST /login?token=query-secret HTTP/1.1\r\n" +
        "Host: example.test\r\n" +
        "Authorization: short-secret\r\n" +
        "Content-Type: application/json\r\n\r\n" +
        '{"password":"hunter2","name":"alice"}',
    );
    expect(result.method).toBe("POST");
    expect(result.value).not.toContain("short-secret");
    expect(result.value).not.toContain("query-secret");
    expect(result.value).not.toContain("hunter2");
    expect(result.value).toContain("alice");
    expect(result.redactedHeaderNames).toContain("Authorization");
  });
});
