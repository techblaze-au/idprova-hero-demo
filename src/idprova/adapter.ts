// src/idprova/adapter.ts

// INTEGRATION POINT: swap this in-memory store for calls to the hosted IDProva registry at
// IDPROVA_REGISTRY_URL (https://idprova-portal.fly.dev) when IDPROVA_API_TOKEN is set.
// The crypto/DAT operations already use the real @idprova/core SDK.

let USING_REAL_SDK = false;
let _core: any = null;

try {
  _core = require('@idprova/core');
  USING_REAL_SDK = true;
} catch (e) {
  USING_REAL_SDK = false;
  _core = null;
}

const DEMO_NS = 'northwind';

// Base58 Bitcoin alphabet (multibase 'z' prefix = base58btc)
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function base58btcEncode(buf: Buffer): string {
  if (buf.length === 0) return '';
  let n = BigInt('0x' + buf.toString('hex'));
  let out = '';
  while (n > 0n) {
    out = BASE58_ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of buf) {
    if (b === 0) out = '1' + out;
    else break;
  }
  return out;
}

class MockKeyPair {
  static generate(): MockKeyPair {
    return new MockKeyPair();
  }
  publicKeyBytes: Buffer;
  privateKeyBytes: Buffer;
  
  constructor() {
    // Random 32-byte keypair simulation for Mock
    const pk = Buffer.alloc(32);
    for (let i = 0; i < 32; i++) pk[i] = Math.floor(Math.random() * 256);
    this.privateKeyBytes = pk;
    this.publicKeyBytes = Buffer.from(pk); // Use same bytes for simplicity in mock
  }
  
  sign(msg: Buffer): Buffer {
    return Buffer.concat([msg, this.privateKeyBytes.slice(0, 16)]);
  }

  get publicKeyMultibase(): string {
    // Node buffers have no 'base58' encoding — encode explicitly
    return 'z' + base58btcEncode(this.publicKeyBytes);
  }
}

class MockDat {
  [key: string]: any;
  
  static issue(issuerDid: string, subjectDid: string, scope: string[], expiresInSeconds: number, signingKey: MockKeyPair): MockDat {
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    return new MockDat(issuerDid, subjectDid, scope, expiresAt, signingKey.publicKeyBytes, `jti-${Date.now()}`);
  }
  
  constructor(issuer: string, subject: string, scope: string[], expiresAt: number, publicKeyBytes: Buffer, jti: string) {
    this.issuer = issuer;
    this.subject = subject;
    this.scope = scope;
    this.expiresAt = expiresAt;
    this.publicKeyBytes = publicKeyBytes;
    this.jti = jti;
  }
  
  toCompact(): string {
    return Buffer.from(JSON.stringify({
      issuer: this.issuer,
      subject: this.subject,
      scope: this.scope,
      expiresAt: this.expiresAt,
      publicKeyBytes: this.publicKeyBytes.toString('base64'),
      jti: this.jti
    })).toString('base64');
  }
  
  static fromCompact(compact: string): MockDat {
    const parsed = JSON.parse(Buffer.from(compact, 'base64').toString('utf8'));
    return new MockDat(
      parsed.issuer,
      parsed.subject,
      parsed.scope,
      parsed.expiresAt,
      Buffer.from(parsed.publicKeyBytes, 'base64'),
      parsed.jti
    );
  }
  
  verifySignature(publicKeyBytes: Buffer): boolean {
    return publicKeyBytes.equals(this.publicKeyBytes);
  }
  
  validateTiming(): void {
    if (Date.now() / 1000 > this.expiresAt) {
      throw new Error("Credential expired");
    }
  }
  
  get isExpired(): boolean {
    return Date.now() / 1000 > this.expiresAt;
  }
}

class MockAgentIdentity {
  static create(name: string, domain?: string): MockAgentIdentity {
    return new MockAgentIdentity(name, domain);
  }
  
  name: string;
  domain: string;
  keypair: MockKeyPair;
  
  constructor(name: string, domain?: string) {
    this.name = name;
    this.domain = domain || 'default.domain';
    this.keypair = MockKeyPair.generate();
  }
  
  get did(): string {
    return `did:aid:${this.domain}:${this.name}`;
  }
  
  get publicKeyBytes(): Buffer {
    return this.keypair.publicKeyBytes;
  }

  get publicKeyMultibase(): string {
    return this.keypair.publicKeyMultibase;
  }
  
  issueDat(subjectDid: string, scope: string[], expiresInSeconds?: number): MockDat {
    return MockDat.issue(this.did, subjectDid, scope, expiresInSeconds || 3600, this.keypair);
  }
}

class MockScope {
  parts: string[];
  
  constructor(scopeStr: string) {
    this.parts = scopeStr.split(':');
    if (this.parts.length !== 4) {
      throw new Error(`Scope must have 4 parts (namespace:protocol:resource:action): ${scopeStr}`);
    }
  }
  
  covers(requested: MockScope): boolean {
    for (let i = 0; i < 4; i++) {
      if (this.parts[i] === '*') continue;
      if (this.parts[i] !== requested.parts[i]) return false;
    }
    return true;
  }
  
  toStringRepr(): string {
    return this.parts.join(':');
  }
}

// Unified surface
export const AgentIdentity = USING_REAL_SDK ? _core.AgentIdentity : MockAgentIdentity;
export const Dat = USING_REAL_SDK ? _core.Dat : MockDat;
export const Scope = USING_REAL_SDK ? _core.Scope : MockScope;

// The real SDK exposes publicKeyMultibase on KeyPair (via identity.keypair()),
// the mock exposes it on the identity's keypair property — bridge both.
export function publicKeyMultibaseOf(identity: any): string {
  const kp = typeof identity.keypair === 'function' ? identity.keypair() : identity.keypair;
  return kp.publicKeyMultibase;
}

export { USING_REAL_SDK, DEMO_NS };
