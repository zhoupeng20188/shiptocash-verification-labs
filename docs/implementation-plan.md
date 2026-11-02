# Implementation plan

1. Build the pinned Astro/Node fixture and persist orders with atomic SQLite transactions.
2. Verify raw-body signatures, strict order fields, duplicate/replayed notifications and terminal revocation.
3. Bind short-lived download links to a fixed private artifact and durable entitlement.
4. Add HTTP verification through the actual production build, including restart, storage failure and an isolated public-canary anti-example.
5. Run verification and record sanitized evidence, package versions and source hashes; add CI.
6. Publish the independent repository and verify the remote commit, then link the website articles to that commit.

This implements the scope confirmed in chat. The writing-plans skill is not installed locally; this explicit plan records its equivalent steps without introducing another approval round.
