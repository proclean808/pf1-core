import { Ledger } from './ledger.js';
import { InstanceRegistry } from './instances.js';
import { WorktreeLocks } from './worktree.js';
import { Policy } from './policy.js';
import { Sentry, SoftwareKeyProvider } from './sentry.js';
import { Kernel } from './kernel.js';
import { Conductor } from './conductor.js';

export * from './states.js';
export * from './roles.js';
export * from './redact.js';
export * from './canonical.js';
export { Ledger, InstanceRegistry, WorktreeLocks, Policy, Sentry, SoftwareKeyProvider, Kernel, Conductor };
export { AndroidKeystoreProvider } from './sentry.js';
export { verify, VERDICT } from './verifier.js';
export { DECISION, RESTRICTED_CLASSES } from './policy.js';

/** Wire a full stack from one ledger path. Re-calling with the same path = restart/recovery. */
export function boot({ ledgerPath, keyProvider = new SoftwareKeyProvider(), targetPerProvider = 4, clock } = {}) {
  const ledger = new Ledger(ledgerPath);
  const registry = new InstanceRegistry({ targetPerProvider, ledger });
  const locks = new WorktreeLocks({ ledger });
  const policy = new Policy({ registry, ledger, locks });
  const sentry = new Sentry({ keyProvider, ledger, clock });
  const kernel = new Kernel({ ledger, registry, policy, sentry, locks });
  const conductor = new Conductor({ ledger });
  return { ledger, registry, locks, policy, sentry, kernel, conductor };
}
