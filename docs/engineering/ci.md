# Continuous integration and preview packaging

## Current scope

`Package preview` is the first cross-platform delivery gate. It runs on pushes to `main`, pull requests, and explicit manual dispatch. A Linux quality job must pass before native packages are built for:

- Linux x86_64 on Ubuntu 22.04.
- Windows x86_64 on the current GitHub-hosted Windows image.
- macOS Apple Silicon on `macos-15` and Intel on `macos-15-intel`, matching the Release workflow.

Each macOS preview builds and smoke-tests on its target architecture. The Intel job can run
independently of ARM64 runner capacity. The core language checks use the same `macos-15` image
as the Apple Silicon preview.

The workflow uploads unsigned Windows/Linux and ad-hoc-signed macOS short-lived workflow artifacts plus a SHA-256 manifest for every target. It does not create a Git tag or GitHub Release and does not receive signing, notarization, updater, or publishing credentials.

After bundling, each target launches its freshly built native executable against a disposable Git repository containing both tracked and untracked changes. The process must remain alive for a six-second observation window and is then terminated as a process tree. The launcher gives Linux a disposable XDG application profile so its temporary repository cannot enter an installed user's recent-project state. Linux runs under a temporary Xvfb display; Windows and macOS run directly on their hosted runners. An early exit fails the target and reports bounded stdout/stderr diagnostics.

The quality job checks TypeScript, builds the frontend, runs all script tests, checks Rust formatting,
installs the Linux desktop development libraries, and tests/lints the complete Cargo workspace.
Native watcher tests are explicitly run with `--ignored`; being ignored in the default unit suite
must not remove them from CI acceptance. Workspace and desktop application tests are required in
addition to Git-core tests. The Windows packaging job also runs `asterlyn-workspace` tests natively
before bundling, including the stable Win32 opened-file identity checks used by reviewed workspace
mutations.

Before creating a stable `v*.*.*` tag, the release candidate must pass the same locked all-target
lint command used by CI: `cargo clippy --workspace --locked --all-targets -- -D warnings`. A passing
build or test suite is not a substitute for this gate. If a published tag fails before GitHub Release
creation, retain that tag as failed release evidence, land the correction on `main`, and publish a new
patch version rather than moving the existing tag.

Use the workflow's pinned toolchain explicitly for local preflight, rather than assuming the
default Rust installation matches CI. The current gate is
`cargo +1.98.1 clippy --workspace --locked --all-targets -- -D warnings`; run formatting with the
same toolchain. This includes standalone plugin-host targets, not only the desktop application.

The [2026-10-23 preview run](https://github.com/guozhiqiang123/asterlyn/actions/runs/39921378520)
passed tests but failed this lint gate after diagnostic trace arguments were added to three Tauri
commands. The `0.1.20` preflight adds scoped argument-count exceptions at those command boundaries,
where Tauri injects runtime/window state; the command payload and behavior stay unchanged.
It also simplifies equivalent/nested branches in the standalone Gradle task decoder so every
workspace target passes the pinned lint policy. No workspace-wide lint exception is introduced.

Local macOS preflight for `0.1.20` passed with Rust `1.98.1`: locked all-target Clippy, formatting,
477 workspace tests (six existing environment/live-release tests ignored), version/tag consistency,
frontend check/build, all 1,292 script tests, and standalone plugin-template verification. The hosted
workflow still owns native Linux watcher execution and the four-target packaging/publication gate;
local macOS results do not substitute for those jobs.

Release SBOM validation derives its expected Rust manifest count from Cargo workspace metadata and
adds the frontend manifest. Adding or removing a workspace crate must not require a second
hard-coded package count in the workflow.

## Trust boundary

- Workflow permissions are limited to repository-content read access.
- Checkout credentials are removed before project-controlled build scripts run.
- Pull requests use `pull_request`, never the privileged `pull_request_target` event.
- External actions are pinned to immutable commit hashes. The adjacent version comments document the reviewed upstream release.
- Dependency installation uses `npm ci` and Cargo's committed lock file.
- Preview and release publication remain separate. The preview workflow is read-only. The Release workflow is also read-only while testing and packaging; only its final tag-only publication job receives `contents: write`.
- Commercial signing and notarization credentials are intentionally absent. The release workflow fails if a macOS package acquires a certificate-backed authority or if a Windows installer is anything other than `NotSigned`.

## In-application Release updates

Asterlyn performs one non-blocking startup check and exposes the same state through Settings. The
native boundary reads the fixed official GitHub latest-Release API, rejects drafts, prereleases,
malformed versions, and repository-external URLs, compares the tag with the packaged Cargo version,
and selects at most one package for the compiled operating system and architecture. A missing
Release or unavailable network is a visible checked error in Settings, not evidence that the
current build is latest. Preview workflow artifacts are not Releases and never appear as updates.

Installation is always user-confirmed. The renderer cannot provide a URL, path, digest, command, or
version. Immediately before downloading, the native boundary reloads the Release and revalidates
the selected package. It requires a safe filename, a bounded non-zero size, the official Release
download prefix, and GitHub's SHA-256 asset digest; the complete local file must match both the byte
count and digest before a platform installer is started. The macOS and AppImage flows stage a
replacement and retain a rollback copy during the exact swap; Windows uses the published NSIS
installer and Debian uses an operating-system-authorized package installation. The complete threat
model, restart behavior, and limitations are recorded in [`in-app-update-plan.md`](in-app-update-plan.md).

## Evidence policy

A green matrix proves that compilation, bundling, and bounded process-liveness smoke checks succeeded on the named hosted-runner images. It does not prove that the window painted correctly or that user interaction worked. Before an artifact becomes a release candidate, record its hash and perform a launch/workflow smoke test on real hardware or a declared equivalent interactive environment. macOS artifacts use ad-hoc signing only to preserve bundle integrity and are not notarized; every public Release must disclose that limitation and the supported System Settings approval path.

When a pinned action is updated, review its release notes and source provenance, change the hash and version comment together, and treat the resulting workflow run as new acceptance evidence.

## Zero-cost GitHub Release

`Release` implements the accepted first-version distribution policy without commercial platform certificates. A manual dispatch from `main` is a complete rehearsal: it runs the release quality gates, generates dependency evidence, builds every package, verifies platform signing policy, launches every native executable, stages exact public assets, and uploads short-lived workflow artifacts, but it cannot publish. A `v*.*.*` tag whose commit is reachable from `origin/main` runs the same graph and enables the final publication job. The tag must exactly match the synchronized versions in the npm lock/package metadata, Tauri configuration, and every first-party Cargo package.

The public package set is:

- Linux x86_64: AppImage, Debian package, and RPM package.
- Windows x86_64: one unsigned NSIS installer. PowerShell must report `NotSigned`; an unexpected Authenticode signature fails the job.
- macOS Apple Silicon and Intel: one DMG per architecture. `APPLE_SIGNING_IDENTITY=-` requests ad-hoc signing; `codesign --verify --deep --strict` must pass, `Signature=adhoc` must be present, and any certificate authority fails the job. No notarization request is made.

Every target performs a bounded native-process smoke test and publishes a target-specific SHA-256 manifest. The publication job downloads all four target sets plus CycloneDX manifests for the frontend and every Cargo workspace package, verifies every package against its originating manifest, emits one combined `SHA256SUMS`, and only then creates the GitHub Release. Release notes disclose Windows' unknown-publisher warning and macOS' unnotarized first-launch approval requirement in English and Chinese.

The only write authority is the tag-only `publish` job's ephemeral GitHub token. No Apple certificate, Apple account, Windows certificate, updater private key, or persistent checkout credential enters the workflow. A later move to Developer ID/notarization or Windows Authenticode is a policy change, not a secret-injection shortcut: update this document, the workflow assertions, user-facing release notes, and clean-machine acceptance evidence together.

This policy accepts installation friction in exchange for zero certificate cost. It does not represent ad-hoc signing as Apple trust, and support instructions must use the operating system's visible approval UI rather than removing quarantine attributes. In-app installation preserves those warnings and requires explicit confirmation; the GitHub asset digest detects download corruption or substitution outside matching Release metadata but is not an independent authority if the repository itself is compromised.

## Accepted packaging evidence — 2026-09-08

The [`Package preview` run 34197199295](https://github.com/guozhiqiang123/asterlyn/actions/runs/34197199295) passed from source commit `234d6115a0d22986ef2bbe8f936f01816f98b887`:

- Quality gates passed in 36 seconds.
- macOS Apple Silicon packaging passed in 2 minutes 58 seconds.
- macOS Intel packaging passed in 3 minutes 8 seconds.
- Windows x86_64 packaging passed in 4 minutes 13 seconds.
- Linux x86_64 packaging passed in 5 minutes 54 seconds.
- GitHub retained 13 non-expired workflow artifacts: nine package/application archives and four target-specific SHA-256 manifests.

**Conclusion: improved.** Clean hosted runners can compile and package the same revision for all four target combinations, and every target publishes a checksum manifest. This accepts the M1 cross-platform compilation and packaging gate. It does not accept real-device launch behavior, signing, notarization, updater behavior, or release publication; those remain separate gates.

The immediately preceding run exposed one workflow-only defect: package creation succeeded on every target, but checksum manifests were written below a hidden directory that artifact upload ignored. Moving those manifests to a non-hidden CI output directory resolved the failure without changing application or package content.

## Accepted native process smoke evidence — 2026-09-08

The [`Package preview` run 34199137559](https://github.com/guozhiqiang123/asterlyn/actions/runs/34199137559) passed from source commit `29cd7e1aa0ee671cd0e73bd23197576e65d3d08c`:

- Delivery-script tests passed, including expected acceptance of a live process, rejection with diagnostics for an early exit, and disposable-repository fixture verification.
- Linux x86_64 launched under Xvfb and remained alive for the full 6,000 ms observation window.
- Windows x86_64 launched directly and remained alive for the full 6,000 ms observation window.
- The bundled macOS Apple Silicon executable launched directly and remained alive for the full 6,000 ms observation window.
- The bundled macOS Intel executable launched directly and remained alive for the full 6,000 ms observation window.
- All four jobs subsequently regenerated and uploaded their package checksum manifests.

**Conclusion: improved.** The delivery matrix now rejects native binaries that are missing or terminate during startup on their target hosted environment. The smoke launcher invokes processes without a shell, bounds captured diagnostics, terminates the process tree, and removes its temporary repository.

This evidence is intentionally narrower than an interactive smoke test. It does not prove window painting, focus/accessibility behavior, installed-package integration, or the open → inspect → stage → commit workflow on Windows and macOS. The next delivery action is an interactive test of installed artifacts on those platforms or a documented equivalent environment.
