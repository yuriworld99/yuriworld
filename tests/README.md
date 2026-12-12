# Regression checks

Run `node tests/regression.cjs` from a checkout with Node 18+. No packages, credentials or network are needed. Exit 0 means static checks passed, not that browser behavior is verified.

## Manual acceptance (pending)
Use a test environment and disposable accounts; do not write test data to production.
- [ ] Registration, login, logout, password recovery.
- [ ] Catalog search, filters, details, ratings, comments and recommendations.
- [ ] Library states, profiles, follows, blocks and privacy.
- [ ] Wall, posts, replies, reactions, reposts, notifications and reports.
- [ ] Admin permissions and moderation; verify anonymous and third-party access is denied where appropriate.
- [ ] PWA install, navigation, cache refresh and offline fallback on desktop and Android.
- [ ] Compare Supabase usage before and after changes.

Record commit, browser, environment, expected/actual result and evidence. Do not merge if critical regressions remain. Static checks cannot validate dynamic references, RLS or database RPC behavior.
