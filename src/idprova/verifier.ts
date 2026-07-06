// src/idprova/verifier.ts

import { Dat, Scope } from './adapter';
import { Registry } from './registry';

export type VerifyRequest = {
  credentialCompact: string;
  requestedScope: string;
  amount: number;
};

export type VerifyResult = {
  allowed: boolean;
  reason: string;
};

export class Verifier {
  private registry: Registry;

  constructor(registry: Registry) {
    this.registry = registry;
  }

  verify(req: VerifyRequest): VerifyResult {
    let dat;
    try {
      dat = Dat.fromCompact(req.credentialCompact);
    } catch (e) {
      return { allowed: false, reason: 'invalid credential' };
    }

    const record = this.registry.get(dat.subject);
    if (!record) {
      return { allowed: false, reason: 'unknown agent' };
    }

    if (!dat.verifySignature(record.publicKeyBytes)) {
      return { allowed: false, reason: 'signature invalid / impostor' };
    }

    try {
      dat.validateTiming();
    } catch (e) {
      return { allowed: false, reason: 'credential expired' };
    }

    if (this.registry.isRevoked(record.did)) {
      return { allowed: false, reason: 'REVOKED in registry' };
    }

    const requested = new Scope(req.requestedScope);
    const hasScope = record.grantedScopes.some(s => new Scope(s).covers(requested));
    if (!hasScope) {
      return { allowed: false, reason: `scope not permitted: ${req.requestedScope}` };
    }

    if (req.amount > record.spendLimit) {
      return { allowed: false, reason: `exceeds spend_limit ($${record.spendLimit})` };
    }

    return { allowed: true, reason: 'verified: in-scope and within limit' };
  }
}
