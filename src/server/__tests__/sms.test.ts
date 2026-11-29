import { afterEach, describe, expect, it, vi } from "vitest";
import { SmsGateSender, TwilioSmsSender } from "../ports/sms";

afterEach(() => vi.unstubAllGlobals());

describe("SMS providers", () => {
  it("SMS Gateway for Android: basic auth + textMessage body, falls back to /message", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(null, { status: url.endsWith("/messages") ? 404 : 202 });
    });
    await new SmsGateSender("user", "pass").send("+37441660526", "Vernor: 123456");
    expect(calls.map((c) => c.url)).toEqual(["https://api.sms-gate.app/3rdparty/v1/messages", "https://api.sms-gate.app/3rdparty/v1/message"]);
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("user:pass").toString("base64")}`);
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ textMessage: { text: "Vernor: 123456" }, phoneNumbers: ["+37441660526"] });
  });

  it("SMS Gateway errors are surfaced", async () => {
    vi.stubGlobal("fetch", async () => new Response("bad credentials", { status: 401 }));
    await expect(new SmsGateSender("u", "p").send("+37491234567", "x")).rejects.toThrow(/401/);
  });

  it("Twilio uses a Messaging Service SID when TWILIO_FROM starts with MG", async () => {
    let body = "";
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      body = String(init.body);
      return new Response("{}", { status: 201 });
    });
    await new TwilioSmsSender("AC1", "tok", "MG123").send("+37491234567", "hi");
    expect(new URLSearchParams(body).get("MessagingServiceSid")).toBe("MG123");
  });
});
