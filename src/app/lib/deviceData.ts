// Everything the apps keep in localStorage (food, tasks, gym history, unsynced changes) belongs to one account.
// When a different account signs in on the same device, that data has to go first, or it would show up as theirs
// and unsynced changes would be saved to their account.

const DEVICE_SUB = 'apps_sub';
const KEEP = [/^CognitoIdentityServiceProvider\./, /^active_blog_user$/, /^mock_cognito_users$/];

/** Mark this device as used by `sub`. Returns true when another account's data was cleared. */
export function claimDevice(sub: string | null, ownerSub: string | undefined): boolean {
  if (!sub) return false;
  try {
    // Before this was recorded, only the owner could have used the apps here
    const before = localStorage.getItem(DEVICE_SUB) ?? ownerSub;
    localStorage.setItem(DEVICE_SUB, sub);
    if (!before || before === sub) return false;
    const old = Object.keys(localStorage).filter(k => k !== DEVICE_SUB && !KEEP.some(re => re.test(k)));
    old.forEach(k => localStorage.removeItem(k));
    return old.length > 0;
  } catch {
    return false;
  }
}
