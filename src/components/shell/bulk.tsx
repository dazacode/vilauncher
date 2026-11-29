import { AlertCircle, CheckCircle2, RefreshCw, Trash2, Wrench, X } from "lucide-react"
import { useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip } from "@/components/ui/tooltip"
import { useT } from "@/i18n"
import { allProjects, run, useAlias, useStore } from "@/lib/store"
import type { BulkKind, Project } from "@/lib/types"

/** Whether a project can be picked for a bulk action: one VILauncher installed. */
export const pickable = (p: Project) => p.installed && p.kind !== "local"

/** What of `projects` each bulk action applies to. */
export function bulkTargets(kind: BulkKind, projects: Project[]) {
  if (kind === "update") return projects.filter((p) => p.update)
  if (kind === "warm") return projects.filter((p) => pickable(p) && !p.standalone)
  return projects.filter(pickable)
}

/** "Update all", over the list, when more than one installed project has an update. */
export function UpdateAll() {
  const t = useT()
  const open = useStore((s) => s.open)
  const snap = useStore((s) => s.snap)
  const repos = useMemo(() => (snap ? bulkTargets("update", allProjects(snap)).map((p) => p.repo) : []), [snap?.custom, snap?.list])
  if (repos.length < 2 || snap?.bulk?.running) return null
  return (
    <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={() => open({ kind: "bulk", action: "update", repos })}>
      <RefreshCw /> {t("shell.bulk.updateAll", { count: repos.length })}
    </Button>
  )
}

/** The picked projects and what can be done to them. */
export function PickBar() {
  const t = useT()
  const open = useStore((s) => s.open)
  const picked = useStore((s) => s.picked)
  const clear = useStore((s) => s.clearPicks)
  const snap = useStore((s) => s.snap)
  if (!snap || picked.length === 0) return null
  const projects = allProjects(snap).filter((p) => picked.includes(p.repo))
  const actions = [
    { kind: "update", icon: <RefreshCw />, off: false },
    { kind: "warm", icon: <Wrench />, off: !snap.files.ok },
    { kind: "uninstall", icon: <Trash2 />, off: false },
  ] as const
  return (
    <div role="toolbar" aria-label={t("shell.bulk.toolbar")} className="rounded-lg border border-line bg-fill-2 px-3 pt-2.5 pb-1.5">
      <p className="truncate text-secondary font-medium text-fg">{t("shell.bulk.picked", { count: projects.length })}</p>
      <div className="-ml-2 mt-1 flex items-center gap-1">
        {actions.map(({ kind, icon, off }) => {
          const repos = bulkTargets(kind, projects).map((p) => p.repo)
          const label = t(`shell.bulk.action.${kind}`)
          return (
            <Tooltip key={kind} label={label} side="top">
              <Button variant="ghost" size="icon" aria-label={label} disabled={off || repos.length === 0 || snap.bulk?.running} onClick={() => open({ kind: "bulk", action: kind, repos })}>
                {icon}
              </Button>
            </Tooltip>
          )
        })}
        <Tooltip label={t("shell.bulk.clear")} side="top">
          <Button variant="ghost" size="icon" className="ml-auto" aria-label={t("shell.bulk.clear")} onClick={clear}>
            <X />
          </Button>
        </Tooltip>
      </div>
    </div>
  )
}

/** The queue: how far it is, what failed, and a way to stop the rest. */
export function BulkCard() {
  const t = useT()
  const alias = useAlias()
  const snap = useStore((s) => s.snap)
  const bulk = snap?.bulk
  if (!snap || !bulk) return null
  const name = (repo: string) => {
    const p = allProjects(snap).find((p) => p.repo === repo)
    return p ? alias(p).name : repo
  }
  const at = Math.min(bulk.done + bulk.failed.length + 1, bulk.total)
  const close = t(bulk.running ? "shell.bulk.stopRest" : "shell.job.dismiss")
  return (
    <div role="status" aria-live="polite" className="rounded-lg border border-line bg-fill-2 p-3">
      <div className="flex items-center gap-2">
        {bulk.running ? <Spinner className="size-4 text-accent-fg" /> : bulk.failed.length ? <AlertCircle className="size-4 shrink-0 text-bad" /> : <CheckCircle2 className="size-4 shrink-0 text-ok" />}
        <p className="min-w-0 flex-1 text-secondary font-medium text-fg">
          {bulk.running ? t(`shell.bulk.running.${bulk.kind}`, { at, total: bulk.total }) : t("shell.bulk.finished", { done: bulk.done, total: bulk.total })}
        </p>
        {(!bulk.running || bulk.waiting > 0) && (
          <Tooltip label={close} side="top">
            <button type="button" aria-label={close} onClick={() => void run({ type: "stop_bulk" })} className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-sm text-fg-3 hover:bg-fill-3 hover:text-fg">
              <X className="size-3.5" />
            </button>
          </Tooltip>
        )}
      </div>
      {bulk.failed.length > 0 && (
        <ul className="mt-1 max-h-24 overflow-y-auto pl-6 text-caption text-bad">
          {bulk.failed.map((f) => (
            <li key={f.repo}>{f.reason ? `${name(f.repo)}: ${f.reason}` : t("shell.bulk.failed", { name: name(f.repo) })}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
