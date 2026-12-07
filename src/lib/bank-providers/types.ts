export type NormalizedBankTransaction = {
  externalId: string;
  transactionDate: Date;
  description: string;
  reference: string | null;
  amount: number;
  currency: "NGN";
};

export type BankProvider = {
  id: string;
  createConsent(input: { businessId: string; redirectUrl: string }): Promise<{ authorizationUrl: string }>;
  exchangeAuthorization(input: { code: string }): Promise<{ accessToken: string; providerAccountId: string }>;
  fetchTransactions(input: {
    accessToken: string;
    providerAccountId: string;
    from: Date;
    to: Date;
  }): Promise<NormalizedBankTransaction[]>;
  verifyWebhook(input: { rawBody: string; signature: string; timestamp: string }): boolean;
};
