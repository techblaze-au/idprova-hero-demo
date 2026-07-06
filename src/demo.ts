// src/demo.ts

import 'dotenv/config';
import { AgentIdentity, Dat, Scope, DEMO_NS, USING_REAL_SDK, publicKeyMultibaseOf } from './idprova/adapter';
import { Registry, KyaRecord } from './idprova/registry';
import { Verifier } from './idprova/verifier';
import { runProcurement } from './agents/procurementAgent';
import { describeRefundAgent } from './agents/refundAgent';

async function main() {
  console.log("=== IDProva KYA Hero Demo - Northwind Logistics ===");
  console.log(`SDK mode: ${USING_REAL_SDK ? 'REAL @idprova/core' : 'MOCK (offline fallback)'}`);

  const registry = new Registry();
  const verifier = new Verifier(registry);

  // BEAT 1
  const identity = AgentIdentity.create('procurement-agent', 'northwind.example');
  console.log(`(1) Created agent identity  DID=${identity.did}`);

  // BEAT 2
  const owner = 'Northwind Logistics';
  const role = 'procurement';
  const spendLimit = 5000;
  const grantedScopes = ['northwind:orders:order:create'];
  const expiryDays = 90;
  const expiresAt = Math.floor(Date.now() / 1000) + (expiryDays * 24 * 3600);
  
  console.log(`(2) KYA attributes set: owner=Northwind, role=procurement, spend_limit=$${spendLimit}, scope=[orders:create], expiry=${expiryDays}d`);

  // BEAT 3
  const dat = identity.issueDat(identity.did, grantedScopes, expiryDays * 24 * 3600);
  const compact = dat.toCompact();

  const record: KyaRecord = {
    did: identity.did,
    owner,
    role,
    spendLimit,
    grantedScopes,
    expiresAt,
    revoked: false,
    publicKeyBytes: identity.publicKeyBytes,
    publicKeyMultibase: publicKeyMultibaseOf(identity),
    credentialCompact: compact
  };
  
  await registry.register(record);

  console.log(`(3) Issued KYA credential (signed scoped DAT)  jti=${dat.jti} scope=[${dat.scope}]`);

  // BEAT 4
  console.log("(4) LangGraph procurement agent online - place_supplier_order requires KYA verification");

  // BEAT 5
  const r1 = await runProcurement({ verifier, credentialCompact: compact }, 3000);
  console.log(`(5) Order $3,000 -> ${r1}`);

  // BEAT 6
  const r2 = await runProcurement({ verifier, credentialCompact: compact }, 9000);
  console.log(`(6) Order $9,000 -> ${r2}`);

  // BEAT 7
  await registry.revoke(identity.did);
  const r3 = await runProcurement({ verifier, credentialCompact: compact }, 3000);
  console.log(`(7) After revocation, Order $3,000 -> ${r3}`);

  // FOOTER
  console.log(`\n${describeRefundAgent()}`);
  console.log("Note: Verification is framework-agnostic (CrewAI/AutoGen compatible), and did:aid is chain-agnostic.");
  console.log("=== Demo complete: 7/7 beats ===");
}

main().catch(err => {
  console.error("Demo failed:", err);
  process.exit(1);
});
