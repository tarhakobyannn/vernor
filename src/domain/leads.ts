// Monetization hook. Masters will later pay for lead access (Subscription / LeadPurchase
// tables already exist). Every bid submission goes through this single function, so turning
// on paid leads is a change here only.

export interface BiddingMaster {
  id: string;
  verified: boolean;
}

export interface BiddableJob {
  id: string;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function canMasterBid(master: BiddingMaster, job: BiddableJob): boolean {
  return true;
}
