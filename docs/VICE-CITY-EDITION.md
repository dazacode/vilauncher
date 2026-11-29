# Vice City Edition

This fork keeps VILauncher's existing project catalog, install/build flow, game launch, saves, graphics settings, rollback, and self-updater. The Vice City appearance layer is stored in browser local storage and does not write launcher settings to the Rust backend.

## Appearance Studio

The six new palettes are Vice City Neon, Miami Sunset, Midnight, Ocean Blue, Purple Night, and Minimal Dark. Older `dark`, `light`, and `calm` theme IDs remain readable, and the unlocked Paws theme remains available. New installs start with Vice City Neon. Theme colors and layout controls update immediately and persist under the versioned `vilauncher.appearance.v1` key. `Reset Appearance` only replaces appearance preferences.

The editor includes accent color, background treatment, blur, glass strength, transparency, glow intensity, motion, font, font and heading size, letter spacing, spacing density, radii, sidebar width, and card opacity. The operating system's `prefers-reduced-motion` setting disables animation and transitions regardless of the launcher preference.

## Repository Manager

The Repositories page registers an existing local working tree selected with the native folder picker. It accepts public GitHub HTTPS and SSH remotes with a configured upstream. It does not clone repositories; users can clone with their preferred Git client and register the result.

Checks run `git fetch` and compare the current branch with its configured upstream without changing working files. Updates require a clean worktree, including no untracked files, and use `git merge --ff-only`. Dirty or diverged repositories are skipped. Removing an entry only removes it from the launcher's list.

Repository registrations and a 100-entry update history are stored in `repository-manager.json` under the launcher's project workspace. No credentials or tokens are stored. Remote URLs containing credentials are refused, error output from Git is discarded, terminal prompts are disabled, and local paths are canonicalized and rechecked before use. Check and Update All process repositories sequentially and continue after individual failures.

The progress indicator is intentionally indeterminate: Git does not provide a reliable percentage for these fetch/merge operations through the current integration. Update history records success, skipped updates, and failures.

## Launcher updates

The existing Rust self-updater now checks releases from `Abidev3/vilauncher`. It still selects only the platform's expected asset, verifies GitHub's asset size and SHA-256 digest, and verifies the staged download again before replacing the app. Automatic checks run once after startup by default and can be disabled in Settings. Downloads and restarts always require a user action.

Windows and macOS retain the existing in-app installation path. Linux remains a link to the releases page; this fork does not add a Linux package installer. The current updater reports download state, but does not yet expose a byte-level download percentage, speed, release date, or inline changelog.

## Start locally

Install the versions pinned by the repository's package manager and start the Tauri development app:

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

The local checks are:

```sh
pnpm typecheck
pnpm build
pnpm test:ui
pnpm i18n:check
cd src-tauri
cargo fmt --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
```

## Publish a future launcher release

The existing `.github/workflows/build.yml` publishes a release when a `v*` tag is pushed. Before tagging, update the version consistently in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock`, then add non-empty release notes under the matching `## X.Y.Z` heading in `CHANGELOG.md`. Push the commit to the fork and push tag `vX.Y.Z`.

GitHub Actions builds Windows, Linux, and macOS assets and publishes the changelog section. The in-app updater installs `VILauncher.exe` on Windows and `VILauncher-macos.app.tar.gz` on macOS. Linux packages are published for manual installation. Do not create a release until the workflow completes successfully and GitHub has recorded SHA-256 digests for the assets.
