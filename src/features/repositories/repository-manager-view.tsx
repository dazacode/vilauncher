import { useCallback, useEffect, useMemo, useState } from "react"
import { ExternalLink, FolderOpen, GitBranch, GitCommitHorizontal, GitFork, History, Plus, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Group } from "@/components/ui/group"
import { useT } from "@/i18n"
import { addManagedRepository, checkManagedRepository, inTauri, listManagedRepositories, openManagedRepositoryFolder, openUrl, pickFolder, removeManagedRepository, updateManagedRepository } from "@/lib/api"
import type { ManagedRepository, RepositorySnapshot } from "@/lib/types"
import { cn } from "@/lib/utils"

export function RepositoryManagerView() {
  const t = useT()
  const [data, setData] = useState<RepositorySnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyAll, setBusyAll] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try { setData(await listManagedRepositories()) }
    catch { toast.error(t("settings.repositories.failed")) }
    finally { setLoading(false) }
  }, [t])
  useEffect(() => { void reload() }, [reload])

  const add = async () => {
    const path = await pickFolder(t("settings.repositories.add"))
    if (!path) return
    setBusyAll(true)
    try { setData(await addManagedRepository(path)); toast.success(t("settings.repositories.added")) }
    catch (error) { toast.error(errorText(t, error)) }
    finally { setBusyAll(false) }
  }

  const checkOne = async (repo: ManagedRepository) => {
    setBusyId(repo.id)
    try { setData(await checkManagedRepository(repo.id)) }
    catch (error) { toast.error(errorText(t, error)) }
    finally { setBusyId(null) }
  }

  const checkAll = async () => {
    if (!data) return
    setBusyAll(true)
    let next = data
    for (const repo of data.repositories) {
      try { next = await checkManagedRepository(repo.id); setData(next) }
      catch { /* One repository never interrupts the rest of this queue. */ }
    }
    setData(next)
    setBusyAll(false)
    const current = next.repositories.filter((repo) => repo.status === "current").length
    const available = next.repositories.filter((repo) => repo.status === "update_available").length
    const known = ["current", "update_available", "local_changes", "diverged", "ahead", "no_upstream"]
    const errors = next.repositories.filter((repo) => !known.includes(repo.status)).length
    const dirty = next.repositories.filter((repo) => repo.dirty).length
    toast(t("settings.repositories.checkSummary", { current, available, errors, dirty }))
  }

  const updateOne = async (repo: ManagedRepository) => {
    setBusyId(repo.id)
    try { setData(await updateManagedRepository(repo.id)); toast.success(t("settings.repositories.updated")) }
    catch (error) { toast.error(errorText(t, error)); try { setData(await listManagedRepositories()) } catch { /* Retain current details. */ } }
    finally { setBusyId(null) }
  }

  const updateAll = async () => {
    if (!data) return
    setBusyAll(true)
    let next = data
    let updated = 0, current = 0, skipped = 0, failed = 0
    for (const repo of data.repositories) {
      const fresh = next.repositories.find((entry) => entry.id === repo.id) ?? repo
      if (fresh.status === "current" || (fresh.status === "ahead" && fresh.behind === 0)) { current++; continue }
      if (fresh.dirty || ["diverged", "no_upstream", "unreachable"].includes(fresh.status)) { skipped++; continue }
      try {
        next = await updateManagedRepository(repo.id)
        setData(next)
        updated++
      } catch (error) {
        const code = errorCode(error)
        if (code === "no_update_available") current++
        else if (["local_changes", "diverged", "remote_unavailable", "no_upstream"].includes(code)) skipped++
        else failed++
        try { next = await listManagedRepositories(); setData(next) } catch { /* Keep the latest known results. */ }
      }
    }
    setData(next)
    setBusyAll(false)
    toast(t("settings.repositories.resultSummary", { updated, current, skipped, failed }))
  }

  const remove = async (repo: ManagedRepository) => {
    if (!window.confirm(t("settings.repositories.confirmRemove"))) return
    try { setData(await removeManagedRepository(repo.id)) }
    catch { toast.error(t("settings.repositories.failed")) }
  }

  const repos = data?.repositories ?? []
  const counts = useMemo(() => ({
    current: repos.filter((repo) => repo.status === "current").length,
    updates: repos.filter((repo) => repo.status === "update_available").length,
    dirty: repos.filter((repo) => repo.dirty).length,
    errors: repos.filter((repo) => !["current", "update_available", "local_changes", "diverged", "ahead", "no_upstream"].includes(repo.status)).length,
  }), [repos])

  return <div className="h-full overflow-y-auto">
    <div data-tauri-drag-region="deep" className="drag h-12" />
    <div className="mx-auto max-w-[1040px] space-y-8 px-6 pb-14 sm:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-page font-bold tracking-[-0.02em] text-fg">{t("settings.repositories.title")}</h1>
          <p className="mt-1 max-w-2xl text-body text-fg-3">{t("settings.repositories.description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!inTauri || busyAll || loading} onClick={() => void add()}><Plus /> {t("settings.repositories.add")}</Button>
          <Button size="sm" disabled={busyAll || loading || repos.length === 0} onClick={() => void checkAll()}>{busyAll ? <Spinner /> : <RefreshCw />} {t("settings.repositories.checkAll")}</Button>
          <Button size="sm" variant="primary" disabled={busyAll || loading || !repos.some((repo) => repo.status === "update_available" && !repo.dirty)} onClick={() => void updateAll()}>{busyAll ? <Spinner /> : <GitFork />} {t("settings.repositories.updateAll")}</Button>
        </div>
      </header>

      {!inTauri && <p className="rounded-lg border border-warn/25 bg-warn/10 p-4 text-secondary text-warn">{t("settings.repositories.desktopOnly")}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Summary label={t("settings.repositories.clean")} value={counts.current} tone="ok" />
        <Summary label={t("settings.repositories.available")} value={counts.updates} tone="warn" />
        <Summary label={t("settings.repositories.localChangesShort")} value={counts.dirty} tone="info" />
        <Summary label={t("settings.repositories.errorCount")} value={counts.errors} tone="bad" />
      </div>

      {loading ? <div className="grid place-items-center rounded-xl border border-line bg-fill-1 py-14"><Spinner /></div> : repos.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-line-2 bg-fill-1 px-6 py-14 text-center">
          <GitFork className="mb-3 size-7 text-accent" />
          <p className="text-body font-medium text-fg">{t("settings.repositories.noRepositories")}</p>
          <p className="mt-1 text-secondary text-fg-3">{t("settings.repositories.addHint")}</p>
        </div>
      ) : <section aria-label={t("settings.repositories.title")} className="grid gap-4">
        {repos.map((repo) => <RepositoryCard key={repo.id} repo={repo} busy={busyId === repo.id || busyAll} onCheck={() => void checkOne(repo)} onUpdate={() => void updateOne(repo)} onRemove={() => void remove(repo)} />)}
      </section>}

      <Group title={t("settings.repositories.history")}>
        {!data?.history.length ? <p className="p-4 text-secondary text-fg-3">{t("settings.repositories.noHistory")}</p> : <div className="divide-y divide-line">
          {data.history.map((entry, index) => <div key={`${entry.id}-${entry.timestamp}-${index}`} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0"><p className="text-body font-medium text-fg">{entry.repository} <span className="text-fg-3">·</span> {historyResult(t, entry.result)}</p><p className="mt-1 break-all font-mono text-caption text-fg-3">{short(entry.oldCommit)} → {short(entry.newCommit)} · {entry.commits} {t("settings.repositories.commitsBehind").toLowerCase()}</p>{entry.message && <p className="mt-1 text-caption text-fg-3">{historyMessage(t, entry.message)}</p>}</div>
            <time className="text-caption text-fg-3">{date(entry.timestamp)}</time>
          </div>)}
        </div>}
      </Group>
    </div>
  </div>
}

function RepositoryCard({ repo, busy, onCheck, onUpdate, onRemove }: { repo: ManagedRepository; busy: boolean; onCheck(): void; onUpdate(): void; onRemove(): void }) {
  const t = useT()
  const status = statusLabel(repo, t)
  const canUpdate = repo.status === "update_available" && !repo.dirty
  return <article className="min-w-0 rounded-xl border border-line bg-fill-1 p-4 shadow-float sm:p-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h2 className="break-all font-display text-lead font-semibold text-fg">{repo.name}</h2><span className={cn("rounded-full border px-2 py-0.5 text-caption", status.className)}>{busy ? t("settings.repositories.updating") : status.label}</span></div>
        <a href={repo.url} onClick={(event) => { event.preventDefault(); void openUrl(repo.url) }} className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-secondary text-accent-fg hover:underline"><span>{repo.url}</span><ExternalLink className="size-3.5 shrink-0" /></a>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button size="icon-sm" variant="ghost" title={t("settings.repositories.openGithub")} aria-label={t("settings.repositories.openGithub")} onClick={() => void openUrl(repo.url)}><ExternalLink /></Button>
        <Button size="icon-sm" variant="ghost" title={t("settings.repositories.openFolder")} aria-label={t("settings.repositories.openFolder")} onClick={() => void openManagedRepositoryFolder(repo.id).catch(() => toast.error(t("settings.repositories.failed")))}><FolderOpen /></Button>
        <Button size="icon-sm" variant="ghost" title={t("settings.repositories.remove")} aria-label={t("settings.repositories.remove")} onClick={onRemove}><Trash2 /></Button>
      </div>
    </header>

    <div className="mt-4 grid gap-x-5 gap-y-3 rounded-lg border border-line bg-fill-1 p-3 text-secondary sm:grid-cols-2 lg:grid-cols-3">
      <Info icon={<GitBranch />} label={t("settings.repositories.branch")} value={repo.branch || "—"} />
      <Info icon={<GitFork />} label={t("settings.repositories.upstream")} value={repo.upstream || t("settings.repositories.noUpstream")} />
      <Info icon={<GitCommitHorizontal />} label={t("settings.repositories.commitsBehind")} value={`${repo.behind} ↓  ${repo.ahead} ↑`} />
      <Info icon={<GitCommitHorizontal />} label={t("settings.repositories.localCommit")} value={short(repo.localCommit)} mono />
      <Info icon={<GitCommitHorizontal />} label={t("settings.repositories.remoteCommit")} value={short(repo.remoteCommit)} mono />
      <Info icon={<History />} label={t("settings.repositories.lastUpdate")} value={repo.lastUpdate ? date(repo.lastUpdate) : "—"} />
    </div>
    <p className="mt-3 break-all text-caption text-fg-3"><span className="font-medium text-fg-2">{t("settings.repositories.path")}: </span>{repo.path}</p>
    {repo.dirty && <p className="mt-3 rounded-md border border-warn/25 bg-warn/10 px-3 py-2 text-secondary text-warn">{t("settings.repositories.localChanges")}</p>}
    {repo.status === "diverged" && <p className="mt-3 rounded-md border border-bad/25 bg-bad/10 px-3 py-2 text-secondary text-bad">{t("settings.repositories.divergedHint")}</p>}
    {repo.status === "unreachable" && <p className="mt-3 rounded-md border border-line bg-fill-2 px-3 py-2 text-secondary text-fg-2">{t("settings.repositories.remoteUnavailableHint")}</p>}
    <footer className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <Button size="sm" disabled={busy} onClick={onCheck}>{busy ? <Spinner /> : <RefreshCw />} {t("settings.repositories.refresh")}</Button>
      <Button size="sm" variant="primary" disabled={busy || !canUpdate} onClick={onUpdate}>{busy ? <Spinner /> : <GitFork />} {t("settings.repositories.updateNow")}</Button>
    </footer>
  </article>
}

function Summary({ label, value, tone }: { label: string; value: number; tone: "ok" | "warn" | "info" | "bad" }) {
  const toneClass = { ok: "text-ok", warn: "text-warn", info: "text-accent-fg", bad: "text-bad" }[tone]
  return <div className="rounded-lg border border-line bg-fill-1 p-3"><p className={cn("font-display text-section font-semibold", toneClass)}>{value}</p><p className="mt-1 text-caption text-fg-3">{label}</p></div>
}

function Info({ icon, label, value, mono }: { icon: React.ReactNode; label: string; value: string; mono?: boolean }) {
  return <div className="flex min-w-0 items-start gap-2"><span className="mt-0.5 text-fg-3">{icon}</span><div className="min-w-0"><p className="text-caption text-fg-3">{label}</p><p className={cn("break-all text-secondary text-fg-2", mono && "font-mono")}>{value || "—"}</p></div></div>
}

function statusLabel(repo: ManagedRepository, t: ReturnType<typeof useT>) {
  if (repo.dirty || repo.status === "local_changes") return { label: t("settings.repositories.dirty"), className: "border-warn/25 bg-warn/10 text-warn" }
  if (repo.status === "update_available") return { label: t("settings.repositories.available"), className: "border-warn/25 bg-warn/10 text-warn" }
  if (repo.status === "current") return { label: t("settings.repositories.clean"), className: "border-ok/25 bg-ok/10 text-ok" }
  if (repo.status === "ahead") return { label: t("settings.repositories.aheadStatus"), className: "border-accent/25 bg-accent/10 text-accent-fg" }
  if (repo.status === "diverged") return { label: t("settings.repositories.diverged"), className: "border-bad/25 bg-bad/10 text-bad" }
  if (repo.status === "unreachable") return { label: t("settings.repositories.unreachable"), className: "border-line bg-fill-2 text-fg-3" }
  if (repo.status === "no_upstream") return { label: t("settings.repositories.noUpstream"), className: "border-line bg-fill-2 text-fg-3" }
  return { label: t("settings.repositories.unknown"), className: "border-line bg-fill-2 text-fg-3" }
}

function errorCode(error: unknown) { return error instanceof Error ? error.message : "git_operation_failed" }
function errorText(t: ReturnType<typeof useT>, error: unknown) {
  const code = errorCode(error)
  const key: Record<string, "localChanges" | "divergedHint" | "remoteUnavailableHint" | "unsupported" | "alreadyRegisteredHint" | "failed"> = {
    local_changes: "localChanges", diverged: "divergedHint", remote_unavailable: "remoteUnavailableHint", no_upstream: "unsupported", detached_head: "unsupported", invalid_repository: "unsupported", choose_repository_root: "unsupported", unsupported_github_remote: "unsupported", repository_not_ready: "unsupported", already_registered: "alreadyRegisteredHint",
    working_tree_required: "unsupported",
  }
  return t(`settings.repositories.${key[code] ?? "failed"}`)
}
function historyResult(t: ReturnType<typeof useT>, result: string) {
  if (result === "updated") return t("settings.repositories.updated")
  if (result === "skipped") return t("settings.repositories.skipped")
  if (result === "current") return t("settings.repositories.alreadyCurrent")
  return t("settings.repositories.failed")
}
function historyMessage(t: ReturnType<typeof useT>, message: string) {
  if (message === "local_changes") return t("settings.repositories.localChanges")
  if (message === "diverged") return t("settings.repositories.divergedHint")
  if (message === "remote_unavailable") return t("settings.repositories.remoteUnavailableHint")
  return t("settings.repositories.failed")
}
function short(commit: string) { return commit ? commit.slice(0, 10) : "—" }
function date(seconds: number) { return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(seconds * 1000)) }
