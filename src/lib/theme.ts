import { useSyncExternalStore } from "react"
import { t } from "@/i18n"

export const THEMES = [
  { id: "vice-city", accent: "#ff4fa3", secondary: "#3bd8e8", background: "#090b18" },
  { id: "miami-sunset", accent: "#ff735e", secondary: "#ffba67", background: "#171020" },
  { id: "midnight", accent: "#c6cbd8", secondary: "#778198", background: "#090a0d" },
  { id: "ocean-blue", accent: "#38cce0", secondary: "#438cff", background: "#07121d" },
  { id: "purple-night", accent: "#b777ff", secondary: "#ed5bd7", background: "#100b1b" },
  { id: "minimal-dark", accent: "#b8c2d0", secondary: "#758196", background: "#111316" },
] as const

/** Previous theme IDs remain readable for existing installations. Paws stays hidden until unlocked. */
export type Theme = (typeof THEMES)[number]["id"] | "dark" | "light" | "calm" | "paws"
export type BackgroundStyle = "solid" | "gradient" | "glow" | "ambient" | "glass"
export type FontChoice = "inter" | "schibsted" | "system"
export type LayoutDensity = "compact" | "balanced" | "spacious"

export interface AppearanceSettings {
  theme: Theme
  accent: string | null
  background: BackgroundStyle
  blur: number
  glass: number
  transparency: number
  backgroundIntensity: number
  animations: boolean
  animationSpeed: number
  hoverEffects: boolean
  fadeIn: boolean
  font: FontChoice
  fontSize: number
  headingSize: number
  letterSpacing: number
  layout: LayoutDensity
  cardRadius: number
  buttonRadius: number
  sidebarWidth: number
  cardOpacity: number
}

const APPEARANCE_KEY = "vilauncher.appearance.v1"
const THEME_KEY = "vilauncher.theme"
const PAWS_KEY = "vilauncher.paws"

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: "vice-city", accent: null, background: "ambient", blur: 24, glass: 72, transparency: 92,
  backgroundIntensity: 58, animations: true, animationSpeed: 100, hoverEffects: true, fadeIn: true,
  font: "inter", fontSize: 14, headingSize: 28, letterSpacing: 0, layout: "balanced", cardRadius: 12,
  buttonRadius: 8, sidebarWidth: 264, cardOpacity: 88,
}

function validTheme(value: unknown): value is Theme {
  return typeof value === "string" && ([...THEMES.map((item) => item.id), "dark", "light", "calm", "paws"].includes(value))
}

function readAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AppearanceSettings>
      const clamp = (value: unknown, fallback: number, min: number, max: number) => typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
      const background = ["solid", "gradient", "glow", "ambient", "glass"].includes(String(saved.background)) ? saved.background! : DEFAULT_APPEARANCE.background
      const font = ["inter", "schibsted", "system"].includes(String(saved.font)) ? saved.font! : DEFAULT_APPEARANCE.font
      const layout = ["compact", "balanced", "spacious"].includes(String(saved.layout)) ? saved.layout! : DEFAULT_APPEARANCE.layout
      return {
        ...DEFAULT_APPEARANCE, ...saved,
        theme: validTheme(saved.theme) ? saved.theme : DEFAULT_APPEARANCE.theme,
        accent: typeof saved.accent === "string" && /^#[\da-f]{6}$/i.test(saved.accent) ? saved.accent : null,
        background, font, layout,
        blur: clamp(saved.blur, DEFAULT_APPEARANCE.blur, 0, 48), glass: clamp(saved.glass, DEFAULT_APPEARANCE.glass, 0, 100),
        transparency: clamp(saved.transparency, DEFAULT_APPEARANCE.transparency, 50, 100), backgroundIntensity: clamp(saved.backgroundIntensity, DEFAULT_APPEARANCE.backgroundIntensity, 0, 100),
        animationSpeed: clamp(saved.animationSpeed, DEFAULT_APPEARANCE.animationSpeed, 50, 150), fontSize: clamp(saved.fontSize, DEFAULT_APPEARANCE.fontSize, 12, 18),
        headingSize: clamp(saved.headingSize, DEFAULT_APPEARANCE.headingSize, 22, 40), letterSpacing: clamp(saved.letterSpacing, DEFAULT_APPEARANCE.letterSpacing, -10, 20),
        cardRadius: clamp(saved.cardRadius, DEFAULT_APPEARANCE.cardRadius, 4, 24), buttonRadius: clamp(saved.buttonRadius, DEFAULT_APPEARANCE.buttonRadius, 0, 20),
        sidebarWidth: clamp(saved.sidebarWidth, DEFAULT_APPEARANCE.sidebarWidth, 220, 340), cardOpacity: clamp(saved.cardOpacity, DEFAULT_APPEARANCE.cardOpacity, 35, 100),
        animations: typeof saved.animations === "boolean" ? saved.animations : DEFAULT_APPEARANCE.animations,
        hoverEffects: typeof saved.hoverEffects === "boolean" ? saved.hoverEffects : DEFAULT_APPEARANCE.hoverEffects,
        fadeIn: typeof saved.fadeIn === "boolean" ? saved.fadeIn : DEFAULT_APPEARANCE.fadeIn,
      }
    }
    // Keep the original theme ID intact as a supported choice when migrating older installs.
    const legacy = localStorage.getItem(THEME_KEY)
    if (validTheme(legacy)) return { ...DEFAULT_APPEARANCE, theme: legacy }
  } catch { /* Private browsing and malformed old preferences use the defaults. */ }
  return { ...DEFAULT_APPEARANCE }
}

let appearance = readAppearance()
const listeners = new Set<() => void>()

function apply() {
  if (typeof document === "undefined") return
  const root = document.documentElement
  root.dataset.theme = appearance.theme
  root.dataset.background = appearance.background
  root.dataset.motion = appearance.animations ? "on" : "off"
  root.dataset.hover = appearance.hoverEffects ? "on" : "off"
  root.dataset.fade = appearance.fadeIn ? "on" : "off"
  root.style.setProperty("--appearance-blur", `${appearance.blur}px`)
  root.style.setProperty("--appearance-glass-strength", `${appearance.glass}%`)
  root.style.setProperty("--appearance-transparency", `${appearance.transparency}%`)
  root.style.setProperty("--appearance-background-intensity", `${appearance.backgroundIntensity}%`)
  root.style.setProperty("--appearance-transition", `${Math.round(150 * appearance.animationSpeed / 100)}ms`)
  root.style.setProperty("--appearance-font-size", `${appearance.fontSize}px`)
  root.style.setProperty("--appearance-heading-size", `${appearance.headingSize}px`)
  root.style.setProperty("--text-body", `${appearance.fontSize}px`)
  root.style.setProperty("--text-page", `${appearance.headingSize}px`)
  root.style.setProperty("--appearance-letter-spacing", `${appearance.letterSpacing / 100}px`)
  root.style.setProperty("--appearance-card-radius", `${appearance.cardRadius}px`)
  root.style.setProperty("--appearance-button-radius", `${appearance.buttonRadius}px`)
  root.style.setProperty("--radius-lg", `${appearance.cardRadius}px`)
  root.style.setProperty("--radius-md", `${appearance.buttonRadius}px`)
  root.style.setProperty("--appearance-sidebar-width", `${appearance.sidebarWidth}px`)
  root.style.setProperty("--appearance-card-opacity", `${appearance.cardOpacity}%`)
  const density = { compact: "0.22rem", balanced: "0.25rem", spacious: "0.29rem" }[appearance.layout]
  root.style.setProperty("--spacing", density)
  const fonts: Record<FontChoice, string> = {
    inter: '"Inter Variable", "Segoe UI Variable Text", "Segoe UI", var(--font-cjk), system-ui, sans-serif',
    schibsted: '"Schibsted Grotesk Variable", "Inter Variable", var(--font-cjk), system-ui, sans-serif',
    system: '"Segoe UI Variable Text", "Segoe UI", var(--font-cjk), system-ui, sans-serif',
  }
  root.style.setProperty("--font-sans", fonts[appearance.font])
  root.style.setProperty("--font-display", fonts[appearance.font])
  if (appearance.accent && /^#[\da-f]{6}$/i.test(appearance.accent)) {
    root.style.setProperty("--color-accent", appearance.accent)
    root.style.setProperty("--color-accent-hover", `color-mix(in srgb, ${appearance.accent}, white 10%)`)
    root.style.setProperty("--color-accent-soft", `color-mix(in srgb, ${appearance.accent} 18%, transparent)`)
    root.style.setProperty("--color-accent-selection", `color-mix(in srgb, ${appearance.accent} 34%, transparent)`)
    root.style.setProperty("--color-focus", `color-mix(in srgb, ${appearance.accent} 75%, white)`)
  } else {
    for (const token of ["--color-accent", "--color-accent-hover", "--color-accent-soft", "--color-accent-selection", "--color-focus"]) root.style.removeProperty(token)
  }
  listeners.forEach((listener) => listener())
}
apply()

export function setAppearance(patch: Partial<AppearanceSettings>) {
  appearance = { ...appearance, ...patch }
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance))
    localStorage.setItem(THEME_KEY, appearance.theme)
  } catch { /* The current session still uses the selected appearance. */ }
  apply()
}

export function resetAppearance() {
  appearance = { ...DEFAULT_APPEARANCE }
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance))
    localStorage.setItem(THEME_KEY, appearance.theme)
  } catch { /* The current session still uses the defaults. */ }
  apply()
}

export function useAppearance(): AppearanceSettings {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener) }, () => appearance, () => DEFAULT_APPEARANCE)
}

export function setTheme(theme: Theme) { setAppearance({ theme }) }
export const themeLabel = (theme: Theme) => t(`format.theme.${theme}`)

export function unlockPaws() {
  try { localStorage.setItem(PAWS_KEY, "1") } catch { /* Unlock remains active for the current session. */ }
  setTheme("paws")
}
export function pawsUnlocked() {
  try { return localStorage.getItem(PAWS_KEY) === "1" } catch { return false }
}
export function useTheme(): Theme { return useAppearance().theme }
