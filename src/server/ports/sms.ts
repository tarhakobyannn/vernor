// SMS sending is behind an interface. Pick the provider with SMS_PROVIDER:
//   console (default) — prints codes to the server log; development only
//   smsgate           — your own SIM via the "SMS Gateway for Android" app (SMSGATE_USERNAME, SMSGATE_PASSWORD)
//   twilio            — real SMS via Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)
// TWILIO_FROM can be a phone number (+1…), an alphanumeric sender ("Vernor", where the country
// allows it) or a Messaging Service SID (MG…).

export interface SmsSender {
  /** true when messages really reach phones (false for the console sender). */
  readonly real: boolean;
  send(phoneE164: string, text: string): Promise<void>;
}

/** Development sender: prints the code to the server console instead of sending an SMS. */
export class ConsoleSmsSender implements SmsSender {
  readonly real = false;
  async send(phoneE164: string, text: string): Promise<void> {
    console.info(`[sms:dev] to ${phoneE164}: ${text}`);
  }
}

export class TwilioSmsSender implements SmsSender {
  readonly real = true;
  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly from: string,
  ) {}

  async send(phoneE164: string, text: string): Promise<void> {
    const body = new URLSearchParams({ To: phoneE164, Body: text });
    if (this.from.startsWith("MG")) body.set("MessagingServiceSid", this.from);
    else body.set("From", this.from);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.accountSid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    if (!res.ok) {
      // Never log the message text (it contains the code).
      const detail = await res.text().catch(() => "");
      throw new Error(`Twilio SMS failed: HTTP ${res.status} ${detail.slice(0, 200)}`);
    }
  }
}

/**
 * "SMS Gateway for Android" (open source, sms-gate.app): an Android phone with your own SIM sends
 * the SMS, so codes come from your own number. Cloud mode: the app gives a username/password.
 */
export class SmsGateSender implements SmsSender {
  readonly real = true;
  constructor(
    private readonly username: string,
    private readonly password: string,
    private readonly baseUrl = "https://api.sms-gate.app/3rdparty/v1",
  ) {}

  async send(phoneE164: string, text: string): Promise<void> {
    const init: RequestInit = {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.username}:${this.password}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [phoneE164] }),
    };
    // The docs show both /messages and /message; try the current one first.
    let res = await fetch(`${this.baseUrl}/messages`, init);
    if (res.status === 404 || res.status === 405) res = await fetch(`${this.baseUrl}/message`, init);
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`SMS Gateway failed: HTTP ${res.status} ${detail.slice(0, 200)}`);
    }
  }
}

function fromEnv(): SmsSender {
  if (process.env.SMS_PROVIDER === "smsgate") {
    const { SMSGATE_USERNAME: user, SMSGATE_PASSWORD: pass, SMSGATE_URL: url } = process.env;
    if (user && pass) return new SmsGateSender(user, pass, url || undefined);
    console.error("[sms] SMS_PROVIDER=smsgate but SMSGATE_USERNAME / SMSGATE_PASSWORD are missing");
  }
  if (process.env.SMS_PROVIDER === "twilio") {
    const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = process.env;
    if (sid && token && from) return new TwilioSmsSender(sid, token, from);
    console.error("[sms] SMS_PROVIDER=twilio but TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM are missing");
  }
  return new ConsoleSmsSender();
}

let sender: SmsSender | null = null;
export const getSmsSender = (): SmsSender => (sender ??= fromEnv());
export const setSmsSender = (s: SmsSender): void => {
  sender = s;
};
