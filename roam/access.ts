// One grant per session. Any owner can revoke it, only the granting pane can renew it.
export class SessionAccess {
  private grants = new Map<
    string,
    { pane: string; expiry: ReturnType<typeof setTimeout> }
  >();
  private listeners = new Set<(session: string) => void>();

  active(session: string) {
    return this.grants.has(session);
  }

  watch(session: string, update: (pane?: string) => void) {
    const sync = (changed: string) => {
      if (changed === session) update(this.grants.get(session)?.pane);
    };
    this.listeners.add(sync);
    sync(session);
    return () => this.listeners.delete(sync);
  }

  set(session: string, pane: string, enabled: boolean) {
    const grant = this.grants.get(session);
    if (enabled === !!grant) return;
    if (grant) {
      clearTimeout(grant.expiry);
      this.grants.delete(session);
    } else {
      this.grants.set(session, { pane, expiry: this.expire(session, pane) });
    }
    for (const notify of this.listeners) notify(session);
  }

  private expire(session: string, pane: string) {
    return setTimeout(() => this.leave(session, pane), 30_000);
  }

  renew(session: string, pane: string) {
    const grant = this.grants.get(session);
    if (grant?.pane !== pane) return;
    clearTimeout(grant.expiry);
    grant.expiry = this.expire(session, pane);
  }

  leave(session: string, pane: string) {
    if (this.grants.get(session)?.pane === pane) this.set(session, pane, false);
  }
}
