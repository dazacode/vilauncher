import { useEffect, useState } from "react"
import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Group, Row } from "@/components/ui/group"
import { Switch } from "@/components/ui/switch"
import { useT } from "@/i18n"
import { pawsUnlocked, resetAppearance, setAppearance, THEMES, themeLabel, useAppearance, type AppearanceSettings, type Theme } from "@/lib/theme"
import { cn } from "@/lib/utils"

const backgrounds = ["solid", "gradient", "glow", "ambient", "glass"] as const
const oldThemes = ["dark", "light", "calm"] as const
const legacyColors: Partial<Record<Theme, string>> = { dark: "#e0338a", light: "#b3236a", calm: "#5b9aa5", paws: "#e9925a" }
const themeColor = (theme: Theme) => THEMES.find((item) => item.id === theme)?.accent ?? legacyColors[theme] ?? "#ff4fa3"

export function AppearanceStudio() {
  const t = useT()
  const a = useAppearance()
  const accent = a.accent ?? themeColor(a.theme)
  const [hex, setHex] = useState(accent)
  useEffect(() => setHex(accent), [accent])
  const set = <K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]) => setAppearance({ [key]: value } as Pick<AppearanceSettings, K>)
  const themeChoices: Theme[] = [...THEMES.map((theme) => theme.id), ...oldThemes, ...(pawsUnlocked() ? ["paws" as const] : [])]

  return (
    <div className="space-y-6">
      <Group title={t("settings.appearanceStudio.title")} description={t("settings.appearanceStudio.description")} action={
        <Button size="sm" variant="ghost" onClick={resetAppearance}><RotateCcw /> {t("settings.appearanceStudio.reset")}</Button>
      }>
        <div className="p-4">
          <h3 className="mb-3 text-secondary font-semibold text-fg">{t("settings.appearanceStudio.themes")}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {themeChoices.map((theme) => {
              const color = themeColor(theme)
              return <button key={theme} type="button" aria-pressed={a.theme === theme} onClick={() => set("theme", theme)} className={cn("rounded-lg border p-3 text-left transition-colors", a.theme === theme ? "border-accent bg-accent/10" : "border-line bg-fill-1 hover:bg-fill-2")}>
                <span className="mb-2 flex gap-1.5" aria-hidden><i className="size-4 rounded-full" style={{ background: color }} /><i className="size-4 rounded-full bg-cyan-400" /><i className="size-4 rounded-full bg-fuchsia-400" /></span>
                <span className="text-secondary font-medium">{themeLabel(theme)}</span>
              </button>
            })}
          </div>
        </div>
        <Row stacked label={t("settings.appearanceStudio.accent")}>
          <div className="flex w-full flex-wrap items-center gap-2">
            <input aria-label={t("settings.appearanceStudio.accent")} type="color" value={accent} onChange={(e) => set("accent", e.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded-md border border-line bg-fill-1 p-1" />
            <input aria-label={t("settings.appearanceStudio.hex")} value={hex} placeholder={accent} onChange={(e) => { const value = e.target.value.trim(); setHex(value); if (/^#[\da-f]{6}$/i.test(value)) set("accent", value.toUpperCase()); else if (!value) set("accent", null) }} className="h-9 w-32 rounded-md border border-line bg-fill-1 px-3 font-mono text-secondary text-fg placeholder:text-fg-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25" />
            <Button size="sm" variant="ghost" onClick={() => { set("accent", null); setHex(themeColor(a.theme)) }}>{t("settings.appearanceStudio.resetAccent")}</Button>
          </div>
        </Row>
        <Row label={t("settings.appearanceStudio.background")}>
          <select value={a.background} onChange={(e) => set("background", e.target.value as AppearanceSettings["background"])} className="h-9 max-w-52 rounded-md border border-line bg-raised px-2 text-secondary text-fg">
            {backgrounds.map((background) => <option key={background} value={background}>{t(`settings.appearanceStudio.backgrounds.${background}`)}</option>)}
          </select>
        </Row>
        <RangeRow name="blur" min={0} max={48} value={a.blur} suffix="px" onChange={(v) => set("blur", v)} />
        <RangeRow name="glass" min={0} max={100} value={a.glass} suffix="%" onChange={(v) => set("glass", v)} />
        <RangeRow name="transparency" min={50} max={100} value={a.transparency} suffix="%" onChange={(v) => set("transparency", v)} />
        <RangeRow name="intensity" min={0} max={100} value={a.backgroundIntensity} suffix="%" onChange={(v) => set("backgroundIntensity", v)} />
        <Row label={t("settings.appearanceStudio.animation")}><Switch checked={a.animations} onCheckedChange={(v) => set("animations", v)} aria-label={t("settings.appearanceStudio.animation")} /></Row>
        <RangeRow name="animationSpeed" min={50} max={150} value={a.animationSpeed} suffix="%" onChange={(v) => set("animationSpeed", v)} />
        <Row label={t("settings.appearanceStudio.hover")}><Switch checked={a.hoverEffects} onCheckedChange={(v) => set("hoverEffects", v)} aria-label={t("settings.appearanceStudio.hover")} /></Row>
        <Row label={t("settings.appearanceStudio.fade")}><Switch checked={a.fadeIn} onCheckedChange={(v) => set("fadeIn", v)} aria-label={t("settings.appearanceStudio.fade")} /></Row>
      </Group>

      <Group title={t("settings.appearanceStudio.typography")}>
        <Row label={t("settings.appearanceStudio.font")}>
          <select value={a.font} onChange={(e) => set("font", e.target.value as AppearanceSettings["font"])} className="h-9 max-w-52 rounded-md border border-line bg-raised px-2 text-secondary text-fg">
            {(["inter", "schibsted", "system"] as const).map((font) => <option key={font} value={font}>{t(`settings.appearanceStudio.fonts.${font}`)}</option>)}
          </select>
        </Row>
        <RangeRow name="fontSize" min={12} max={18} value={a.fontSize} suffix="px" onChange={(v) => set("fontSize", v)} />
        <RangeRow name="headingSize" min={22} max={40} value={a.headingSize} suffix="px" onChange={(v) => set("headingSize", v)} />
        <RangeRow name="letterSpacing" min={-10} max={20} value={a.letterSpacing} suffix="" onChange={(v) => set("letterSpacing", v)} />
      </Group>

      <Group title={t("settings.appearanceStudio.layout")}>
        <Row label={t("settings.appearanceStudio.density")}>
          <select value={a.layout} onChange={(e) => set("layout", e.target.value as AppearanceSettings["layout"])} className="h-9 max-w-52 rounded-md border border-line bg-raised px-2 text-secondary text-fg">
            {(["compact", "balanced", "spacious"] as const).map((density) => <option key={density} value={density}>{t(`settings.appearanceStudio.densities.${density}`)}</option>)}
          </select>
        </Row>
        <RangeRow name="cardRadius" min={4} max={24} value={a.cardRadius} suffix="px" onChange={(v) => set("cardRadius", v)} />
        <RangeRow name="buttonRadius" min={0} max={20} value={a.buttonRadius} suffix="px" onChange={(v) => set("buttonRadius", v)} />
        <RangeRow name="sidebarWidth" min={220} max={340} value={a.sidebarWidth} suffix="px" onChange={(v) => set("sidebarWidth", v)} />
        <RangeRow name="cardOpacity" min={35} max={100} value={a.cardOpacity} suffix="%" onChange={(v) => set("cardOpacity", v)} />
      </Group>

      <section className="space-y-3">
        <h2 className="px-1 text-body font-semibold text-fg">{t("settings.appearanceStudio.preview.title")}</h2>
        <div className="grid gap-3 sm:grid-cols-[132px_minmax(0,1fr)]">
          <div className="rounded-lg border border-line bg-sidebar p-3 text-secondary text-fg-2"><div className="mb-3 size-2 rounded-full bg-accent" />{t("settings.appearanceStudio.preview.sidebar")}</div>
          <div className="rounded-lg border border-line bg-fill-1 p-4 shadow-float">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-display text-lead font-semibold text-fg">{t("settings.appearanceStudio.preview.card")}</p><p className="mt-1 text-secondary text-fg-3">{t("settings.appearanceStudio.preview.status")}</p></div><span className="rounded-full border border-ok/30 bg-ok/10 px-2.5 py-1 text-caption text-ok">{t("settings.appearanceStudio.preview.status")}</span></div>
            <Button variant="primary" size="sm" className="mt-4">{t("settings.appearanceStudio.preview.button")}</Button>
          </div>
        </div>
      </section>
    </div>
  )
}

function RangeRow({ name, min, max, value, suffix, onChange }: { name: "blur" | "glass" | "transparency" | "intensity" | "animationSpeed" | "fontSize" | "headingSize" | "letterSpacing" | "cardRadius" | "buttonRadius" | "sidebarWidth" | "cardOpacity"; min: number; max: number; value: number; suffix: string; onChange(value: number): void }) {
  const t = useT()
  const label = t(`settings.appearanceStudio.${name}`)
  return <Row label={label}>
    <label className="flex w-48 max-w-full items-center gap-3" aria-label={label}>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-accent" />
      <span className="w-12 text-right font-mono text-caption text-fg-2">{value}{suffix}</span>
    </label>
  </Row>
}
