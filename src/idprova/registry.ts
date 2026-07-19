import { Dat } from './adapter';

export type KyaRecord = {
  did: string;
  owner: string;
  role: string;
  spendLimit: number;
  grantedScopes: string[];
  expiresAt: number;
  revoked: boolean;
  publicKeyBytes: Buffer;
  publicKeyMultibase: string;
  credentialCompact: string;
};

// Base58 Bitcoin alphabet
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function base58btcEncode(buffer: Buffer): string {
  const digits: number[] = [];
  let leadingZeros = 0;
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] === 0) {
      leadingZeros++;
    } else {
      break;
    }
  }

  for (let i = 0; i < buffer.length; i++) {
    let carry = buffer[i];
    for (let j = 0; j < digits.length; j++) {
      const b = digits[j];
      carry += b << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }

  let output = '';
  for (let k = 0; k < leadingZeros; k++) {
    output += '1';
  }
  for (let k = digits.length - 1; k >= 0; k--) {
    output += BASE58_ALPHABET[digits[k]];
  }
  return output;
}

function stripDidPrefix(did: string): string {
  if (did.startsWith('did:aid:')) {
    return did.slice('did:aid:'.length);
  }
  if (did.startsWith('did:idprova:')) {
    return did.slice('did:idprova:'.length);
  }
  return did;
}

export class Registry {
  private records: Map<string, KyaRecord> = new Map();

  private get baseUrl(): string {
    const url = process.env.IDPROVA_REGISTRY_URL || '';
    return url.endsWith('/') ? url.slice(0, -1) : url;
  }

  private get isLiveMode(): boolean {
    return !!process.env.IDPROVA_REGISTRY_URL;
  }

  private get authHeaders(): Record<string, string> {
    const token = process.env.IDPROVA_REGISTRY_ADMIN_TOKEN;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeout: number
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      return res;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async register(record: KyaRecord): Promise<void> {
    // Local business/policy layer (both modes keep the KyaRecord here).
    this.records.set(record.did, record);

    if (this.isLiveMode) {
      const stripped = stripDidPrefix(record.did);
      const localDid = record.did;

      const publicKeyMultibase = record.publicKeyMultibase || ('z' + base58btcEncode(record.publicKeyBytes));

      const aidDocument = {
        '@context': ['https://www.w3.org/ns/did/v1'],
        id: localDid,
        controller: localDid,
        verificationMethod: [
          {
            id: `${localDid}#key-ed25519`,
            type: 'Ed25519VerificationKey2020',
            controller: localDid,
            publicKeyMultibase,
          },
        ],
        authentication: [`${localDid}#key-ed25519`],
      };

      const res = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/aid/${encodeURIComponent(stripped)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...this.authHeaders },
          body: JSON.stringify(aidDocument),
        },
        6000
      );

      if (res.status !== 200 && res.status !== 201) {
        const bodyText = await res.text();
        throw new Error(
          `Registry AID registration failed with status ${res.status}: ${bodyText}`
        );
      }
    }
  }

  get(did: string): KyaRecord | undefined {
    return this.records.get(did);
  }

  all(): KyaRecord[] {
    return Array.from(this.records.values());
  }

  // Kept SYNCHRONOUS to satisfy the strictly sync contract of `verifier.ts`.
  // In LIVE mode revoke() sets this local flag too, so post-revoke the demo
  // denies correctly without changing verifier.ts. For the authoritative
  // server-side state, use isRevokedRemote().
  isRevoked(did: string): boolean {
    const r = this.records.get(did);
    return r ? r.revoked : false;
  }

  async revoke(did: string): Promise<void> {
    const r = this.records.get(did);

    if (!r) {
      return; // mirror mock's no-op-on-missing
    }

    r.revoked = true;

    if (this.isLiveMode) {
      const dat = Dat.fromCompact(r.credentialCompact);
      const jti = dat.jti;

      // jti-only revoke: token-based revoke 400s because the server can't
      // resolve the SDK's did:aid: issuer; jti-only returns 200.
      const res = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/dat/revoke`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this.authHeaders },
          body: JSON.stringify({
            jti,
            reason: 'demo',
            revoked_by: 'registry-admin',
          }),
        },
        6000
      );

      if (res.status < 200 || res.status >= 300) {
        const bodyText = await res.text();
        throw new Error(
          `Registry revoke failed with status ${res.status}: ${bodyText}`
        );
      }
    }
  }

  // Authoritative server-side revocation check (GET /v1/dat/revoked/:jti).
  // Falls back to the local flag on any network / non-2xx error.
  async isRevokedRemote(did: string): Promise<boolean> {
    if (!this.isLiveMode) {
      return this.isRevoked(did);
    }

    const r = this.records.get(did);
    if (!r) {
      return false;
    }

    try {
      const dat = Dat.fromCompact(r.credentialCompact);
      const jti = dat.jti;

      const res = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/dat/revoked/${encodeURIComponent(jti)}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
        },
        6000
      );

      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Registry isRevokedRemote failed with status ${res.status}`);
      }

      const data = (await res.json()) as { revoked?: boolean };
      return !!data.revoked;
    } catch {
      // Fall back to local record on network / non-2xx error.
      return r.revoked;
    }
  }

  // NOTE: Do NOT wire into verifier.ts's decision path. The live /v1/dat/verify
  // returns {valid:false,"error":"issuer AID not found: did:aid:..."} for
  // SDK-issued DATs, because the SDK issues did:aid: issuers but the registry
  // only resolves did:idprova: AIDs. Exposed here for demonstration only.
  async verifyLive(
    compactDat: string,
    requiredScope: string
  ): Promise<{
    valid: boolean;
    issuer?: string;
    subject?: string;
    scopes?: string[];
    jti?: string;
    error?: string;
  }> {
    const res = await this.fetchWithTimeout(
      `${this.baseUrl}/v1/dat/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: compactDat,
          scope: requiredScope,
        }),
      },
      6000
    );

    const text = await res.text();
    try {
      const json = JSON.parse(text) as {
        valid?: boolean;
        issuer?: string;
        subject?: string;
        scopes?: string[];
        jti?: string;
        error?: string;
      };
      return {
        valid: !!json.valid,
        issuer: json.issuer,
        subject: json.subject,
        scopes: json.scopes,
        jti: json.jti,
        error: json.error,
      };
    } catch {
      return { valid: false, error: text };
    }
  }
}
