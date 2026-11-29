// SMS sending is behind an interface so a real Armenian provider can be plugged in later
// without touching the auth code.

export interface SmsSender {
  send(phoneE164: string, text: string): Promise<void>;
}

/** Development sender: prints the code to the server console instead of sending an SMS. */
export class ConsoleSmsSender implements SmsSender {
  async send(phoneE164: string, text: string): Promise<void> {
    console.info(`[sms:dev] to ${phoneE164}: ${text}`);
  }
}

let sender: SmsSender = new ConsoleSmsSender();
export const getSmsSender = (): SmsSender => sender;
export const setSmsSender = (s: SmsSender): void => {
  sender = s;
};
