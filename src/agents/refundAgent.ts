// src/agents/refundAgent.ts

export function describeRefundAgent(): string {
  return "Refund Agent stub (scope: northwind:orders:refund:create)";
}

// Same KYA credential model, different scope. The identical credential is verifiable from
// CrewAI or AutoGen too - verification is framework-agnostic (it's just Dat + registry check).
// did:aid is chain-agnostic: this record can live off-chain (sovereign) or be anchored on-chain.
