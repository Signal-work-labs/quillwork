# Dependency and container checks

The Security checks workflow runs on PRs, pushes to main, weekly, and manually.
Each job fails on audit errors; the package audits report known advisories in
the committed lockfiles, including development dependencies. The container jobs
build both Dockerfiles on ARM64, assert the image architecture matches production,
and scan their saved images (OS and application packages). The base and builder
images retain their existing tags with the corresponding official multi-platform
OCI digest pinned, so CI and subsequent builds use the same base manifests.
Dependabot proposes Dockerfile tag/digest updates. OS packages installed during
builds are still resolved by the distribution, and the candidate scan covers them.
Grype prints findings and exits non-zero for HIGH or CRITICAL severity, including
unfixed findings. No ignore lists or continue-on-error settings are used.

Dependabot proposes version updates weekly for both lockfile ecosystems, Docker
base images and pinned GitHub Actions. Review these PRs before merging. Native
Dependabot security-alert/security-update settings and branch protection are
separate GitHub repository controls; this change does not modify them.

The scanner image is pinned to the published official Grype OCI digest. Review
and refresh that digest periodically, and keep the database update check enabled.
Reference: https://oss.anchore.com/docs/guides/vulnerability/scan-targets/
and https://oss.anchore.com/docs/guides/vulnerability/filter-results/.

For a blocked advisory, update the affected locked dependency or base image,
verify the upstream release, and rerun the PR. If no patched release exists,
leave the check failing rather than silently bypass it. These checks detect
known vulnerabilities; they do not prove the absence of undiscovered flaws.


## December 23, 2026: base image remediation

The previous frontend image scan found fixable vulnerabilities in Alpine libraries
and extra modules shipped with the full Nginx image. Use the official stable
Nginx 1.30.9 Alpine 3.24 slim variant (the frontend needs only static files and
the built-in reverse proxy) and apply signed Alpine updates from its existing
repositories. The ARM64 candidate smoke check validates its proxy config and
static entry point. Alpine's published ARM64 package index and security database
contain, among others, the fixes for CVE-2026-111497, CVE-2026-94265,
CVE-2026-125350, CVE-2026-75803 and CVE-2026-4738:
https://dl-cdn.alpinelinux.org/alpine/v3.24/main/aarch64/ and
https://secdb.alpinelinux.org/v3.24/main.json.

The backend Debian trixie scan also reported high/critical advisories without
a vendor fix, e.g. CVE-2026-151129 and CVE-2026-151128 in perl-base.
https://security-tracker.debian.org/tracker/source-package/perl lists these as
vulnerable. The candidate now uses official Python 3.13.18 Alpine 3.24 (same
Python version), with signed distro updates and UID/GID 1000 retained. All
locked native Python dependencies and Ruff have ARM64 musllinux wheels.
The ARM64 pipeline verifies imports and legacy timezone aliases on the production
image, applies migrations to a disposable isolated Postgres, then runs the
entire existing test suite in a separate CI-only derivative. Production remains
the default target and excludes test tooling. Do not merge if either tests or
vulnerability scans fail. No exceptions are added.
