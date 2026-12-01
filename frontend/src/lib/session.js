// Where the sign-in (the session token) is kept in the browser.
//
// PER_TAB = true  → each browser tab has its own sign-in (sessionStorage). A new tab starts signed out,
//                   so several accounts can be open side by side in one browser (for presenting the
//                   system: the SK Chairperson in one tab, a KK Member in another). Closing the tab
//                   signs that account out.
// PER_TAB = false → one sign-in shared by every tab and kept after the browser closes (localStorage),
//                   as before. Signing in on one tab then signs every tab in as that account.
export const PER_TAB = true;

const KEY = 'esk-token';
const store = () => (PER_TAB ? window.sessionStorage : window.localStorage);

export const getToken = () => { try { return store().getItem(KEY); } catch { return null; } };
export const setToken = (t) => { try { store().setItem(KEY, t); } catch { /* storage unavailable (private mode) */ } };
export const clearToken = () => { try { store().removeItem(KEY); } catch { /* storage unavailable */ } };

// A sign-in left in the shared storage by the earlier version would otherwise sign every new tab in
// as that account; it is cleared once when the per-tab sign-in is on.
if (PER_TAB) { try { window.localStorage.removeItem(KEY); } catch { /* storage unavailable */ } }
