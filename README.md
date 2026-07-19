# IDProva KYA Hero Demo - Northwind Logistics

Agents have no scoped, revocable authority layer. This demo issues Know-Your-Agent (KYA) credentials and enforces them before tool execution in ~500 lines.

## What you'll see

```
=== IDProva KYA Hero Demo - Northwind Logistics ===
SDK mode: REAL @idprova/core
(1) Created agent identity  DID=did:aid:northwind.example:procurement-agent
(2) KYA attributes set: owner=Northwind, role=procurement, spend_limit=$5000, scope=[orders:create], expiry=90d
(3) Issued KYA credential (signed scoped DAT)  jti=dat_...  scope=[northwind:orders:order:create]
(4) LangGraph procurement agent online - place_supplier_order requires KYA verification
(5) Order $3,000 -> Verified & placed order for $3000
(6) Order $9,000 -> Denied: exceeds spend_limit ($5000)
(7) After revocation, Order $3,000 -> Denied: REVOKED in registry
=== Demo complete: 7/7 beats ===
```

## Quickstart

Requires Node >=18.

```bash
npm install
npm run demo
```

The demo runs fully offline with real cryptography by default. To additionally mirror AID registration and `jti` revocation to the live hosted registry, set the following environment variables before running:

```bash
export IDPROVA_REGISTRY_URL=https://idprova-registry.fly.dev
export IDPROVA_REGISTRY_ADMIN_TOKEN=<admin-scoped DAT, Bearer-authenticated write access>
```

`IDPROVA_REGISTRY_ADMIN_TOKEN` is required because the registry's `PUT /v1/aid/:id` and
`POST /v1/dat/revoke` are write-auth-gated. Without it, live mode fails at registration
with a 401.

## Architecture and trust boundaries

This demo intentionally separates cryptographic identity from business policy:

- **Real cryptography:** Agent identity creation (DID), KYA attribute binding, and Delegation Attestation Token (DAT) signing are handled by the real `@idprova/core` npm SDK (v0.1.3).
- **The integration seam (in-memory registry):** The spend-limit check, granted-scope check, and revocation flag are the demo's own in-memory Registry logic. This is demo business/policy logic and is not part of the core SDK.

Before any money-moving LangGraph tool executes, the verifier checks the signature, expiry/timing, registry revocation flag, scope coverage, and spend-limit.

## The 7 beats

1. **Identity creation:** Creates a decentralized agent identity (`did:aid`).
2. **Attribute binding:** Sets KYA constraints (owner, role, spend limit, scope, expiry).
3. **Credential issuance:** Issues a cryptographically signed scoped DAT.
4. **Agent online:** LangGraph procurement agent enforces KYA verification on tool calls.
5. **Valid execution:** Order under the spend limit passes verification and executes.
6. **Spend-limit denial:** Order exceeding the spend limit is denied by the registry policy.
7. **Revocation denial:** Previously valid credential is denied after being flagged as revoked.

## Beyond this demo

- **RefundAgent:** The codebase includes a `RefundAgent`. This is strictly an illustrative stub (a one-line function returning a descriptive string), not a working second agent. It shows how the exact same KYA credential model would extend to a different scope (e.g., `northwind:orders:refund:create`).
- **Interoperability:** This demo uses LangChain JS and LangGraph JS, but the signed DAT credentials are framework-agnostic and can be verified by tools built in CrewAI, AutoGen, or standalone scripts. The `did:aid` specification is chain-agnostic (off-chain sovereign or on-chain anchored).

## License

Apache License 2.0. Copyright 2026 Tech Blaze Pty Ltd. See [LICENSE](LICENSE).
