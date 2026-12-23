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
