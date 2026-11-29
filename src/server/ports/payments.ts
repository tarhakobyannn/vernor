// Online payment is behind an interface. Only a stub exists for now: no real gateway.

export interface ChargeRequest {
  jobId: string;
  amount: number; // whole AMD
  currency: "AMD";
}

export interface ChargeResult {
  ok: boolean;
  providerRef: string | null;
}

export interface PaymentProvider {
  readonly name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
}

/** Simulated gateway. `simulateFailure` lets the UI demo a failed payment. */
export class StubPaymentProvider implements PaymentProvider {
  readonly name = "stub";
  constructor(private readonly simulateFailure = false) {}

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (this.simulateFailure || req.amount <= 0) return { ok: false, providerRef: null };
    return { ok: true, providerRef: `STUB-${Date.now().toString(36).toUpperCase()}` };
  }
}

let provider: PaymentProvider = new StubPaymentProvider();
export const getPaymentProvider = (): PaymentProvider => provider;
export const setPaymentProvider = (p: PaymentProvider): void => {
  provider = p;
};
