import { generateKeyPairSync, sign, verify, randomUUID, createPublicKey } from 'node:crypto';
import { canonical } from './canonical.js';

/**
 * Key providers. The freeze: hardware-backed Android Keystore/StrongBox, when available, protects
 * keys and signs grants. It does NOT run LLMs and does not by itself guarantee stolen-device security.
 *
 * SoftwareKeyProvider is for development and CI ONLY and always reports hardwareBacked=false.
 * AndroidKeystoreProvider is an adapter contract: it must be backed by a signed Android app
 * (Termux alone cannot reach StrongBox). It refuses to operate until a bridge is supplied.
 */
export class SoftwareKeyProvider {
  constructor() {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    this.privateKey = privateKey;
    this.publicKey = publicKey;
    this.hardwareBacked = false;
    this.kind = 'software-ed25519-dev';
  }
  sign(bytes) { return sign(null, bytes, this.privateKey).toString('base64'); }
  publicKeyPem() { return this.publicKey.export({ type: 'spki', format: 'pem' }); }
}

export class AndroidKeystoreProvider {
  /**
   * @param {{ sign(bytes:Buffer):Promise<string>|string, publicKeyPem():string, attestation():object,
   *           userAuthenticated():boolean, deviceLocked():boolean }} bridge
   */
  constructor(bridge) {
    if (!bridge) throw new Error('AndroidKeystoreProvider requires a signed-app bridge; not available in this build');
    this.bridge = bridge;
    this.kind = 'android-keystore';
    const att = bridge.attestation?.() ?? {};
    this.hardwareBacked = att.securityLevel === 'STRONGBOX' || att.securityLevel === 'TRUSTED_ENVIRONMENT';
  }
  sign(bytes) {
    if (!this.bridge.deviceLocked() || !this.bridge.userAuthenticated()) {
      throw new Error('device lock + fresh user authentication required before signing');
    }
    return this.bridge.sign(bytes);
  }
  publicKeyPem() { return this.bridge.publicKeyPem(); }
}

/**
 * Central Sentry: issues and checks signed, time-limited, single-use, revocable grants.
 */
export class Sentry {
  constructor({ keyProvider, ledger, clock = () => Date.now(), defaultTtlMs = 5 * 60_000 }) {
    this.keys = keyProvider;
    this.ledger = ledger;
    this.clock = clock;
    this.defaultTtlMs = defaultTtlMs;
    this.revoked = new Set();
    this.consumed = new Set();
    this.publicKey = createPublicKey(keyProvider.publicKeyPem());
    // Restart safety: a grant consumed or revoked before a crash stays consumed/revoked.
    for (const e of ledger?.entries ?? []) {
      if (e.type === 'GRANT_CONSUMED') this.consumed.add(e.data.grantId);
      if (e.type === 'GRANT_REVOKED') this.revoked.add(e.data.grantId);
    }
  }

  issue({ taskId, instanceId, action, resource, policyDecisionId, ttlMs }) {
    const now = this.clock();
    const grant = {
      grantId: randomUUID(),
      taskId, instanceId, action, resource, policyDecisionId,
      notBefore: now,
      expiresAt: now + (ttlMs ?? this.defaultTtlMs),
      keyKind: this.keys.kind,
      hardwareBacked: this.keys.hardwareBacked,
    };
    const signature = this.keys.sign(Buffer.from(canonical(grant)));
    this.ledger?.append({ type: 'GRANT_ISSUED', actor: 'SENTRY', data: { taskId, grant } });
    return { grant, signature };
  }

  revoke(grantId, reason = 'revoked') {
    this.revoked.add(grantId);
    this.ledger?.append({ type: 'GRANT_REVOKED', actor: 'SENTRY', data: { grantId, reason } });
  }

  /** Check a signed grant against a concrete request. Consumes it on success (single use). */
  check(signed, { taskId, instanceId, action, resource }) {
    const fail = (reason) => {
      this.ledger?.append({ type: 'GRANT_REJECTED', actor: 'SENTRY', data: { taskId, instanceId, action, reason } });
      return { ok: false, reason };
    };
    if (!signed?.grant || !signed?.signature) return fail('no grant presented');
    const { grant, signature } = signed;
    const valid = verify(null, Buffer.from(canonical(grant)), this.publicKey, Buffer.from(signature, 'base64'));
    if (!valid) return fail('bad signature');
    if (this.revoked.has(grant.grantId)) return fail('grant revoked');
    if (this.consumed.has(grant.grantId)) return fail('grant already used');
    const now = this.clock();
    if (now < grant.notBefore || now > grant.expiresAt) return fail('grant expired or not yet valid');
    if (grant.taskId !== taskId || grant.instanceId !== instanceId || grant.action !== action || grant.resource !== resource) {
      return fail('grant scope mismatch');
    }
    this.consumed.add(grant.grantId);
    this.ledger?.append({ type: 'GRANT_CONSUMED', actor: 'SENTRY', data: { taskId, grantId: grant.grantId } });
    return { ok: true, grant };
  }
}
