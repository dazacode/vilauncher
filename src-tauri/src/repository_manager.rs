//! Safe, opt-in management of local GitHub repositories. This does not take
//! part in the launcher's catalog or project build/update workflow.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryInfo {
    pub id: String,
    pub name: String,
    pub path: String,
    pub remote: String,
    pub url: String,
    pub branch: String,
    pub upstream: String,
    pub local_commit: String,
    pub remote_commit: String,
    pub ahead: usize,
    pub behind: usize,
    pub dirty: bool,
    pub status: String,
    pub last_update: Option<u64>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub repository: String,
    pub timestamp: u64,
    pub old_commit: String,
    pub new_commit: String,
    pub commits: usize,
    pub result: String,
    pub message: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositorySnapshot {
    pub repositories: Vec<RepositoryInfo>,
    pub history: Vec<HistoryEntry>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct SavedRepositories {
    repositories: Vec<RepositoryInfo>,
    history: Vec<HistoryEntry>,
}

#[derive(Clone)]
pub struct RepositoryState(Arc<Mutex<SavedRepositories>>);

impl RepositoryState {
    pub fn load() -> Self {
        let saved = std::fs::read_to_string(store_file())
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self(Arc::new(Mutex::new(saved)))
    }
}

fn store_file() -> PathBuf {
    crate::default_workspace().join("repository-manager.json")
}

fn persist(store: &SavedRepositories) -> Result<(), String> {
    let path = store_file();
    let parent = path.parent().ok_or("storage_failed")?;
    std::fs::create_dir_all(parent).map_err(|_| "storage_failed")?;
    let temporary = path.with_extension("json.tmp");
    let text = serde_json::to_vec_pretty(store).map_err(|_| "storage_failed")?;
    std::fs::write(&temporary, text).map_err(|_| "storage_failed")?;
    if std::fs::rename(&temporary, &path).is_err() {
        // Windows does not replace an existing destination with rename.
        let _ = std::fs::remove_file(&path);
        std::fs::rename(&temporary, &path).map_err(|_| "storage_failed")?;
    }
    Ok(())
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn git(path: &Path, args: &[&str]) -> Result<Output, String> {
    Command::new("git")
        .arg("-C")
        .arg(path)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .map_err(|_| "git_unavailable".to_string())
}

fn git_text(path: &Path, args: &[&str]) -> Result<String, String> {
    let output = git(path, args)?;
    if !output.status.success() {
        return Err("git_operation_failed".into());
    }
    String::from_utf8(output.stdout)
        .map(|text| text.trim().to_owned())
        .map_err(|_| "git_operation_failed".into())
}

fn has_local_changes(path: &Path) -> Result<bool, String> {
    let output = git(path, &["status", "--porcelain=v1", "--untracked-files=all"])?;
    if !output.status.success() {
        return Err("git_operation_failed".into());
    }
    Ok(!output.stdout.is_empty())
}

fn canonical_repo(input: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(input);
    if !path.is_absolute() {
        return Err("invalid_repository".into());
    }
    let path = path.canonicalize().map_err(|_| "invalid_repository")?;
    if !path.is_dir() {
        return Err("invalid_repository".into());
    }
    let root = git_text(&path, &["rev-parse", "--show-toplevel"])?;
    let root = PathBuf::from(root)
        .canonicalize()
        .map_err(|_| "invalid_repository")?;
    if !same_path(&path, &root) {
        return Err("choose_repository_root".into());
    }
    if git_text(&path, &["rev-parse", "--is-bare-repository"])? != "false" {
        return Err("working_tree_required".into());
    }
    Ok(path)
}

fn same_path(left: &Path, right: &Path) -> bool {
    #[cfg(windows)]
    {
        left.to_string_lossy()
            .eq_ignore_ascii_case(&right.to_string_lossy())
    }
    #[cfg(not(windows))]
    {
        left == right
    }
}

/// Only public GitHub HTTPS/SSH remotes are supported. Credentials in a remote
/// are rejected so they cannot be persisted, returned to React, or shown in errors.
fn safe_github_url(raw: &str) -> Result<String, String> {
    let raw = raw.trim();
    let parts = if raw.starts_with("https://") || raw.starts_with("ssh://") {
        let parsed = url::Url::parse(raw).map_err(|_| "unsupported_github_remote")?;
        let host_ok = parsed.host_str() == Some("github.com") && parsed.port().is_none();
        let auth_ok = if parsed.scheme() == "https" {
            parsed.username().is_empty() && parsed.password().is_none()
        } else {
            parsed.username() == "git" && parsed.password().is_none()
        };
        if !host_ok
            || !auth_ok
            || parsed.query().is_some()
            || parsed.fragment().is_some()
            || !matches!(parsed.scheme(), "https" | "ssh")
        {
            return Err("unsupported_github_remote".into());
        }
        parsed
            .path()
            .trim_matches('/')
            .split('/')
            .map(str::to_owned)
            .collect::<Vec<_>>()
    } else if let Some(rest) = raw.strip_prefix("git@github.com:") {
        rest.split('/').map(str::to_owned).collect::<Vec<_>>()
    } else {
        return Err("unsupported_github_remote".into());
    };
    if parts.len() != 2 {
        return Err("unsupported_github_remote".into());
    }
    let owner = &parts[0];
    let repo = parts[1].strip_suffix(".git").unwrap_or(&parts[1]);
    let valid = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    };
    if !valid(owner) || !valid(repo) || owner == "." || repo == "." || owner == ".." || repo == ".."
    {
        return Err("unsupported_github_remote".into());
    }
    Ok(format!("https://github.com/{owner}/{repo}"))
}

fn inspect(path: &Path, fetch: bool, last_update: Option<u64>) -> Result<RepositoryInfo, String> {
    let path = canonical_repo(&path.to_string_lossy())?;
    let branch = git_text(&path, &["symbolic-ref", "--quiet", "--short", "HEAD"])
        .map_err(|_| "detached_head")?;
    let upstream = git_text(
        &path,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )
    .map_err(|_| "no_upstream")?;
    let (remote, _) = upstream.split_once('/').ok_or("no_upstream")?;
    let remote = remote.to_owned();
    if remote == "."
        || remote.is_empty()
        || remote.starts_with('-')
        || !remote
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    {
        return Err("no_upstream".into());
    }
    let raw_url = git_text(&path, &["remote", "get-url", &remote])?;
    let url = safe_github_url(&raw_url)?;
    let dirty = has_local_changes(&path)?;
    let local_commit = git_text(&path, &["rev-parse", "--verify", "HEAD"])?;
    let mut info = RepositoryInfo {
        id: path.to_string_lossy().into_owned(),
        name: path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        path: path.to_string_lossy().into_owned(),
        remote: remote.clone(),
        url,
        branch,
        upstream,
        local_commit,
        remote_commit: String::new(),
        ahead: 0,
        behind: 0,
        dirty,
        status: "unknown".into(),
        last_update,
    };
    if fetch {
        let fetched = git(&path, &["fetch", "--no-tags", &remote])?;
        if !fetched.status.success() {
            info.status = "unreachable".into();
            return Ok(info);
        }
    }
    info.remote_commit = match git_text(&path, &["rev-parse", "--verify", "@{u}"]) {
        Ok(commit) => commit,
        Err(_) => {
            info.status = if fetch { "unreachable" } else { "unknown" }.into();
            return Ok(info);
        }
    };
    let counts = git_text(
        &path,
        &["rev-list", "--left-right", "--count", "HEAD...@{u}"],
    )?;
    let mut counts = counts.split_whitespace();
    info.ahead = counts
        .next()
        .and_then(|value| value.parse().ok())
        .ok_or("git_operation_failed")?;
    info.behind = counts
        .next()
        .and_then(|value| value.parse().ok())
        .ok_or("git_operation_failed")?;
    info.status = (if dirty {
        "local_changes"
    } else if info.ahead > 0 && info.behind > 0 {
        "diverged"
    } else if info.behind > 0 {
        "update_available"
    } else if info.ahead > 0 {
        "ahead"
    } else {
        "current"
    })
    .into();
    Ok(info)
}

fn update_record(store: &mut SavedRepositories, info: RepositoryInfo) {
    if let Some(existing) = store
        .repositories
        .iter_mut()
        .find(|item| item.id == info.id)
    {
        *existing = info;
    }
}

fn add_history(
    store: &mut SavedRepositories,
    repo: &RepositoryInfo,
    old_commit: &str,
    new_commit: &str,
    commits: usize,
    result: &str,
    message: Option<&str>,
) {
    store.history.insert(
        0,
        HistoryEntry {
            id: repo.id.clone(),
            repository: repo.name.clone(),
            timestamp: now(),
            old_commit: old_commit.to_owned(),
            new_commit: new_commit.to_owned(),
            commits,
            result: result.to_owned(),
            message: message.map(str::to_owned),
        },
    );
    store.history.truncate(100);
}

fn snapshot(store: &SavedRepositories) -> RepositorySnapshot {
    RepositorySnapshot {
        repositories: store.repositories.clone(),
        history: store.history.clone(),
    }
}

#[tauri::command]
pub async fn repository_list(
    state: tauri::State<'_, RepositoryState>,
) -> Result<RepositorySnapshot, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut store = state.0.lock().map_err(|_| "repository_manager_failed")?;
        let paths = store.repositories.clone();
        for old in paths {
            let last_update = old.last_update;
            match inspect(Path::new(&old.path), false, last_update) {
                Ok(info) => update_record(&mut store, info),
                Err(code) => {
                    let mut info = old;
                    info.status = code;
                    update_record(&mut store, info);
                }
            }
        }
        persist(&store)?;
        Ok(snapshot(&store))
    })
    .await
    .map_err(|_| "repository_manager_failed".to_string())?
}

#[tauri::command]
pub async fn repository_add(
    path: String,
    state: tauri::State<'_, RepositoryState>,
) -> Result<RepositorySnapshot, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let info = inspect(Path::new(&path), false, None)?;
        let mut store = state.0.lock().map_err(|_| "repository_manager_failed")?;
        if store.repositories.iter().any(|item| item.id == info.id) {
            return Err("already_registered".into());
        }
        store.repositories.push(info);
        persist(&store)?;
        Ok(snapshot(&store))
    })
    .await
    .map_err(|_| "repository_manager_failed".to_string())?
}

#[tauri::command]
pub async fn repository_check(
    id: String,
    state: tauri::State<'_, RepositoryState>,
) -> Result<RepositorySnapshot, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut store = state.0.lock().map_err(|_| "repository_manager_failed")?;
        let old = store
            .repositories
            .iter()
            .find(|item| item.id == id)
            .cloned()
            .ok_or("repository_not_found")?;
        match inspect(Path::new(&old.path), true, old.last_update) {
            Ok(info) => update_record(&mut store, info),
            Err(code) => {
                let mut failed = old;
                failed.status = code;
                update_record(&mut store, failed);
            }
        }
        persist(&store)?;
        Ok(snapshot(&store))
    })
    .await
    .map_err(|_| "repository_manager_failed".to_string())?
}

#[tauri::command]
pub async fn repository_update(
    id: String,
    state: tauri::State<'_, RepositoryState>,
) -> Result<RepositorySnapshot, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut store = state.0.lock().map_err(|_| "repository_manager_failed")?;
        let old_info = store
            .repositories
            .iter()
            .find(|item| item.id == id)
            .cloned()
            .ok_or("repository_not_found")?;
        let path = canonical_repo(&old_info.path)?;
        let before = inspect(&path, false, old_info.last_update)?;
        if before.dirty {
            add_history(
                &mut store,
                &before,
                &before.local_commit,
                &before.local_commit,
                0,
                "skipped",
                Some("local_changes"),
            );
            persist(&store)?;
            return Err("local_changes".into());
        }
        let fresh = inspect(&path, true, old_info.last_update)?;
        update_record(&mut store, fresh.clone());
        if fresh.status == "unreachable" {
            add_history(
                &mut store,
                &fresh,
                &fresh.local_commit,
                &fresh.remote_commit,
                fresh.behind,
                "failed",
                Some("remote_unavailable"),
            );
            persist(&store)?;
            return Err("remote_unavailable".into());
        }
        if fresh.status == "diverged" {
            add_history(
                &mut store,
                &fresh,
                &fresh.local_commit,
                &fresh.remote_commit,
                fresh.behind,
                "skipped",
                Some("diverged"),
            );
            persist(&store)?;
            return Err("diverged".into());
        }
        if fresh.status == "local_changes" {
            add_history(
                &mut store,
                &fresh,
                &fresh.local_commit,
                &fresh.remote_commit,
                fresh.behind,
                "skipped",
                Some("local_changes"),
            );
            persist(&store)?;
            return Err("local_changes".into());
        }
        if fresh.status != "update_available" {
            add_history(
                &mut store,
                &fresh,
                &fresh.local_commit,
                &fresh.local_commit,
                0,
                "current",
                None,
            );
            persist(&store)?;
            return Err("no_update_available".into());
        }
        let output = git(&path, &["merge", "--ff-only", "@{u}"])?;
        if !output.status.success() {
            add_history(
                &mut store,
                &fresh,
                &fresh.local_commit,
                &fresh.remote_commit,
                fresh.behind,
                "failed",
                Some("fast_forward_failed"),
            );
            persist(&store)?;
            return Err("fast_forward_failed".into());
        }
        let updated = inspect(&path, false, Some(now()))?;
        add_history(
            &mut store,
            &updated,
            &fresh.local_commit,
            &updated.local_commit,
            fresh.behind,
            "updated",
            None,
        );
        update_record(&mut store, updated);
        persist(&store)?;
        Ok(snapshot(&store))
    })
    .await
    .map_err(|_| "repository_manager_failed".to_string())?
}

#[tauri::command]
pub async fn repository_remove(
    id: String,
    state: tauri::State<'_, RepositoryState>,
) -> Result<RepositorySnapshot, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut store = state.0.lock().map_err(|_| "repository_manager_failed")?;
        store.repositories.retain(|item| item.id != id);
        persist(&store)?;
        Ok(snapshot(&store))
    })
    .await
    .map_err(|_| "repository_manager_failed".to_string())?
}

#[tauri::command]
pub async fn repository_open_folder(
    id: String,
    state: tauri::State<'_, RepositoryState>,
) -> Result<(), String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let store = state.0.lock().map_err(|_| "repository_manager_failed")?;
        let repo = store
            .repositories
            .iter()
            .find(|item| item.id == id)
            .ok_or("repository_not_found")?;
        let path = canonical_repo(&repo.path)?;
        #[cfg(windows)]
        let result = Command::new("explorer.exe").arg(path).spawn();
        #[cfg(target_os = "macos")]
        let result = Command::new("open").arg(path).spawn();
        #[cfg(all(unix, not(target_os = "macos")))]
        let result = Command::new("xdg-open").arg(path).spawn();
        result
            .map(|_| ())
            .map_err(|_| "open_folder_failed".to_string())
    })
    .await
    .map_err(|_| "repository_manager_failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDirectory(PathBuf);

    impl Drop for TempDirectory {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn accepts_public_github_https_and_ssh_urls_without_credentials() {
        assert_eq!(
            safe_github_url("https://github.com/owner/project.git").unwrap(),
            "https://github.com/owner/project"
        );
        assert_eq!(
            safe_github_url("git@github.com:owner/project.git").unwrap(),
            "https://github.com/owner/project"
        );
        assert_eq!(
            safe_github_url("ssh://git@github.com/owner/project.git").unwrap(),
            "https://github.com/owner/project"
        );
    }

    #[test]
    fn rejects_untrusted_hosts_and_embedded_credentials() {
        assert!(safe_github_url("https://user:secret@github.com/owner/project").is_err());
        assert!(safe_github_url("https://github.com.attacker.example/owner/project").is_err());
        assert!(safe_github_url("https://example.com/owner/project").is_err());
    }

    #[test]
    fn detects_staged_and_untracked_changes_without_touching_the_worktree() {
        let temp = TempDirectory(std::env::temp_dir().join(format!(
            "vilauncher-git-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        )));
        std::fs::create_dir_all(&temp.0).unwrap();
        let path = &temp.0;
        let initialized = Command::new("git")
            .args(["init", "--quiet"])
            .arg(path)
            .status()
            .unwrap();
        assert!(initialized.success());
        for (key, value) in [
            ("user.name", "Repository Manager Test"),
            ("user.email", "test@example.invalid"),
        ] {
            assert!(Command::new("git")
                .arg("-C")
                .arg(path)
                .args(["config", key, value])
                .status()
                .unwrap()
                .success());
        }
        std::fs::write(path.join("tracked.txt"), "initial\n").unwrap();
        assert!(Command::new("git")
            .arg("-C")
            .arg(path)
            .args(["add", "tracked.txt"])
            .status()
            .unwrap()
            .success());
        assert!(has_local_changes(path).unwrap());
        assert!(Command::new("git")
            .arg("-C")
            .arg(path)
            .args(["commit", "--quiet", "-m", "initial"])
            .status()
            .unwrap()
            .success());
        assert!(!has_local_changes(path).unwrap());
        std::fs::write(path.join("untracked.txt"), "keep me\n").unwrap();
        assert!(has_local_changes(path).unwrap());
    }
}
