/**
 * Clone sandbox guard — every clone script must resolve its browser profile through this helper so it can
 * never open (or kill Chrome on) a PRODUCTION profile under .sessions/. Accounts JSON files still say
 * ".sessions/<platform>-<nick>"; here that becomes ".sessions-clone/<platform>-<nick>".
 */
export function cloneSessionPath(p: string): string {
  return p.replace(/(^|[\\/])\.sessions(?=[\\/]|$)/, '$1.sessions-clone');
}
