import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type MouseEvent } from "react"
import { Camera, Droplet, Eye, ImageUp, RotateCcw, Trash2 } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Toggle } from "@/components/ui/toggle"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import { analyse, hex, scoreOf, tips, verdict, TARGET_HEX, type Grid, type RGB } from "@/lib/color"

interface Find { id: number; name: string; color: RGB; score: number; thumb?: string; at: number; sample?: boolean }
interface Pick { x: number; y: number; color: RGB; score: number; de: number; mine: boolean }
type Sort = "top" | "new"

const KEY = "aqua-splash-board"
const now = Date.now()
const SAMPLES: Find[] = [
  { id: 1, name: "Pool noodle", color: [128, 204, 206], score: 94, at: now - 3e5, sample: true },
  { id: 2, name: "Mint mouthwash", color: [110, 201, 180], score: 78, at: now - 2e5, sample: true },
  { id: 3, name: "Faded denim", color: [120, 150, 180], score: 41, at: now - 1e5, sample: true },
]

const isRGB = (c: unknown): c is RGB =>
  Array.isArray(c) && c.length === 3 && c.every(n => typeof n === "number" && n >= 0 && n <= 255)

/** Keep only well-formed entries: older versions of the page stored a different shape under the same key. */
function isFind(x: unknown): x is Find {
  if (typeof x !== "object" || x === null) return false
  const f = x as Record<string, unknown>
  return typeof f.id === "number" && typeof f.name === "string" && isRGB(f.color) && typeof f.score === "number" &&
    typeof f.at === "number" && (f.thumb === undefined || (typeof f.thumb === "string" && f.thumb.startsWith("data:image/")))
}

function loadBoard(): Find[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null")
    return Array.isArray(v) ? v.filter(isFind) : SAMPLES
  } catch { return SAMPLES }
}

function tone(p: number): string {
  return p >= 80 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
    : p >= 45 ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
    : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
}

/** True on touch-first devices, where "Take photo" opens the camera. */
function useCoarsePointer(): boolean {
  const q = "(pointer: coarse)"
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const mq = matchMedia(q), on = () => setM(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return m
}

export default function App() {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [grid, setGrid] = useState<Grid | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [vision, setVision] = useState(false)
  const [error, setError] = useState("")
  const [name, setName] = useState("")
  const [board, setBoard] = useState<Find[]>(loadBoard)
  const [sort, setSort] = useState<Sort>("top")
  const [dragging, setDragging] = useState(false)
  const touch = useCoarsePointer()
  const canvas = useRef<HTMLCanvasElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(board)) } catch { /* storage unavailable */ } }, [board])

  useEffect(() => {
    const cv = canvas.current
    if (!cv || !img || !grid) return
    const s = Math.min(1, 1400 / Math.max(img.width, img.height))
    cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s)
    const cx = cv.getContext("2d")!
    cx.drawImage(img, 0, 0, cv.width, cv.height)
    if (!vision) return
    const m = document.createElement("canvas")
    m.width = grid.w; m.height = grid.h
    const mx = m.getContext("2d")!, id = mx.createImageData(grid.w, grid.h)
    grid.de.forEach((e, k) => { id.data[k * 4 + 3] = Math.round(Math.min(1, Math.max(0, (e - 8) / 14)) * 220); id.data[k * 4] = id.data[k * 4 + 1] = id.data[k * 4 + 2] = 10 })
    mx.putImageData(id, 0, 0)
    cx.drawImage(m, 0, 0, cv.width, cv.height)
  }, [img, grid, vision])

  const choose = (g: Grid, k: number, mine: boolean) =>
    setPick({ x: k % g.w, y: Math.floor(k / g.w), color: g.rgb[k], de: g.de[k], score: scoreOf(g.de[k]), mine })

  function loadFile(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith("image/")) { setError("That file isn't an image. Try a JPEG or PNG."); return }
    setError("")
    const url = URL.createObjectURL(file), im = new Image()
    im.onload = () => { const g = analyse(im); setImg(im); setGrid(g); setVision(false); choose(g, g.best, false); URL.revokeObjectURL(url) }
    im.onerror = () => { setError("Could not read that image. Try a JPEG, PNG or WebP."); URL.revokeObjectURL(url) }
    im.src = url
  }

  // Paste an image on the web (⌘V / Ctrl+V).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith("image/"))
      if (f) { e.preventDefault(); loadFile(f) }
    }
    addEventListener("paste", onPaste)
    return () => removeEventListener("paste", onPaste)
  }, [])

  function onFile(e: ChangeEvent<HTMLInputElement>) { loadFile(e.target.files?.[0]); e.target.value = "" }
  function onDrop(e: DragEvent) { e.preventDefault(); setDragging(false); loadFile(e.dataTransfer.files?.[0]) }
  const dragProps = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setDragging(true) },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false) },
    onDrop,
  }

  function onTap(e: MouseEvent<HTMLCanvasElement>) {
    if (!grid) return
    const b = e.currentTarget.getBoundingClientRect()
    const x = Math.min(grid.w - 1, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * grid.w)))
    const y = Math.min(grid.h - 1, Math.max(0, Math.floor(((e.clientY - b.top) / b.height) * grid.h)))
    choose(grid, y * grid.w + x, true)
  }

  function thumb(): string | undefined {
    if (!img || !grid || !pick) return undefined
    const t = document.createElement("canvas"); t.width = t.height = 96
    const sz = Math.min(img.width, img.height) * 0.35
    const cx = ((pick.x + 0.5) / grid.w) * img.width, cy = ((pick.y + 0.5) / grid.h) * img.height
    t.getContext("2d")!.drawImage(img, Math.max(0, Math.min(img.width - sz, cx - sz / 2)), Math.max(0, Math.min(img.height - sz, cy - sz / 2)), sz, sz, 0, 0, 96, 96)
    try { return t.toDataURL("image/jpeg", 0.7) } catch { return undefined }
  }

  function save(e: FormEvent) {
    e.preventDefault()
    if (!pick) return
    const color: RGB = [Math.round(pick.color[0]), Math.round(pick.color[1]), Math.round(pick.color[2])]
    const f: Find = { id: Date.now(), name: name.trim() || "Mystery object", color, score: pick.score, thumb: thumb(), at: Date.now() }
    setBoard(b => [...b.filter(x => !x.sample), f])
    setName("")
    if (!matchMedia("(min-width: 1024px)").matches) listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const reset = () => { setImg(null); setGrid(null); setPick(null); setVision(false) }
  const sorted = [...board].sort(sort === "top" ? (a, b) => b.score - a.score : (a, b) => b.at - a.at)
  const fileBtn = (primary: boolean) => cn(buttonVariants({ variant: primary ? "default" : "outline", size: "lg" }), "relative h-11 cursor-pointer px-4 text-sm focus-within:ring-[3px] focus-within:ring-ring/50")

  return (
    <div className="min-h-svh lg:flex lg:flex-col lg:justify-center lg:py-8">
      <header className="mx-auto flex w-full max-w-md md:max-w-2xl items-center justify-between gap-4 px-4 pt-6 lg:max-w-6xl lg:px-8 lg:pt-0">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-lg bg-aqua shadow-sm ring-1 ring-foreground/10" aria-hidden="true" />
          <div>
            <h1 className="text-base font-semibold leading-tight lg:text-lg">Aqua Splash</h1>
            <p className="text-xs text-muted-foreground lg:text-sm">Find the object near you closest to this colour.</p>
          </div>
        </div>
        <Badge variant="outline" className="shrink-0 gap-1.5 bg-background font-mono text-xs">
          <span className="size-2.5 rounded-full bg-aqua" />{TARGET_HEX}
        </Badge>
      </header>

      <main className="mx-auto grid w-full max-w-md md:max-w-2xl gap-4 px-4 py-5 lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 lg:px-8 lg:py-6">
        <Card className="@container">
          <CardHeader>
            <CardTitle className="text-base font-semibold">{img ? "Your photo" : "Start a hunt"}</CardTitle>
            <CardDescription>{img ? "Tap or click anywhere on the photo to test a different spot." : touch ? "Take a photo of something nearby." : "Upload, drag in or paste a photo of something nearby."}</CardDescription>
            {img && (
              <CardAction>
                <Button size="sm" variant="outline" onClick={reset}><RotateCcw />Start over</Button>
              </CardAction>
            )}
          </CardHeader>

          <CardContent className={cn("grid gap-5", pick && "@2xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] @2xl:gap-6")}>
            {!img ? (
              <label
                {...dragProps}
                className={cn(
                  "relative grid cursor-pointer place-items-center gap-3 rounded-lg bg-muted/40 px-6 py-12 text-center transition-colors hover:bg-muted focus-within:ring-[3px] focus-within:ring-ring/50 @2xl:py-24",
                  dragging && "bg-aqua/10 ring-2 ring-aqua",
                )}
              >
                <input type="file" accept="image/*" capture={touch ? "environment" : undefined} onChange={onFile} className="sr-only" />
                <div className="grid size-12 place-items-center rounded-full bg-aqua/20 text-aqua-ink ring-1 ring-aqua/40">
                  <Droplet className="size-5" />
                </div>
                <div className="grid gap-1">
                  <p className="text-sm font-medium">{touch ? "Snap an object" : dragging ? "Drop it here" : "Drop a photo here or click to upload"}</p>
                  <p className="text-sm text-muted-foreground">We'll find the spot closest to Aqua Splash and score it.</p>
                  {!touch && <p className="mt-1 text-xs text-muted-foreground">You can also paste an image with ⌘V or Ctrl+V.</p>}
                </div>
              </label>
            ) : (
              <div {...dragProps} className={cn("relative self-start overflow-hidden rounded-lg ring-1 ring-foreground/10", dragging && "ring-2 ring-aqua")}>
                <canvas ref={canvas} onClick={onTap} aria-label="Your photo. Tap to sample a spot." className="block h-auto max-h-[70svh] w-full cursor-crosshair object-contain" />
                {pick && grid && (
                  <span
                    className="pointer-events-none absolute size-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-md ring-1 ring-black/20 transition-all duration-300"
                    style={{ left: `${((pick.x + 0.5) / grid.w) * 100}%`, top: `${((pick.y + 0.5) / grid.h) * 100}%`, background: hex(pick.color) }}
                  />
                )}
                <Badge variant="secondary" className="absolute top-2 left-2 bg-background/90 backdrop-blur">{pick?.mine ? "Your pick" : "Best match"}</Badge>
                <Toggle size="sm" pressed={vision} onPressedChange={setVision} aria-label="Splash vision" className="absolute top-2 right-2 bg-background/90 backdrop-blur data-[pressed]:bg-foreground data-[pressed]:text-background">
                  <Eye />Splash vision
                </Toggle>
              </div>
            )}

            {pick && (
              <div className="grid content-start gap-4" aria-live="polite">
                <div className="flex items-end justify-between gap-4">
                  <div className="grid gap-1">
                    <p className="text-sm text-muted-foreground">Match</p>
                    <p className="text-4xl font-semibold tracking-tight tabular-nums @2xl:text-5xl">{pick.score}%</p>
                  </div>
                  <Badge className={cn("mb-1 border-0", tone(pick.score))}>{verdict(pick.score)}</Badge>
                </div>
                <Progress value={pick.score} aria-label="Match score" className="[&_[data-slot=progress-indicator]]:bg-aqua" />
                <div className="grid grid-cols-2 gap-2">
                  {[{ label: "Your object", c: hex(pick.color) }, { label: "Aqua Splash", c: TARGET_HEX }].map(s => (
                    <div key={s.label} className="overflow-hidden rounded-lg ring-1 ring-foreground/10">
                      <div className="h-16 @2xl:h-20" style={{ background: s.c }} />
                      <div className="px-3 py-2">
                        <p className="text-xs font-medium">{s.label}</p>
                        <p className="font-mono text-xs text-muted-foreground">{s.c}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">{tips(pick.color)} ΔE2000 {pick.de.toFixed(1)}.</p>
                <Separator />
                <form onSubmit={save} className="grid gap-2">
                  <label htmlFor="obj" className="text-sm font-medium">Save to leaderboard</label>
                  <div className="flex gap-2">
                    <Input id="obj" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. water bottle" maxLength={40} className="h-10 text-base sm:text-sm" />
                    <Button type="submit" size="lg" className="h-10 px-4">Save</Button>
                  </div>
                </form>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </CardContent>

          <CardFooter className="flex-wrap justify-end gap-2 border-t bg-muted/30 py-4">
            {touch ? (
              <>
                <label className={cn(fileBtn(false), "flex-1")}><ImageUp />Choose photo<input type="file" accept="image/*" onChange={onFile} className="sr-only" /></label>
                <label className={cn(fileBtn(true), "flex-1")}><Camera />Take photo<input type="file" accept="image/*" capture="environment" onChange={onFile} className="sr-only" /></label>
              </>
            ) : (
              <>
                <p className="mr-auto hidden text-xs text-muted-foreground sm:block">JPEG, PNG or WebP. Daylight gives the truest colour.</p>
                <label className={cn(fileBtn(true), "w-full sm:w-auto")}><ImageUp />{img ? "Try another photo" : "Upload photo"}<input type="file" accept="image/*" onChange={onFile} className="sr-only" /></label>
              </>
            )}
          </CardFooter>
        </Card>

        <div className="lg:relative lg:min-h-[420px]">
        <Card ref={listRef} className="lg:absolute lg:inset-0">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Leaderboard</CardTitle>
            <CardDescription>Your saved finds, ranked.</CardDescription>
            <CardAction>
              <Tabs value={sort} onValueChange={v => setSort(v as Sort)}>
                <TabsList>
                  <TabsTrigger value="top">Top</TabsTrigger>
                  <TabsTrigger value="new">Recent</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardAction>
          </CardHeader>
          <CardContent className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {sorted.length === 0 ? (
              <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No finds yet. Snap something and save it.</p>
            ) : (
              <ul className="divide-y">
                {sorted.map((f, i) => (
                  <li key={f.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="w-4 text-sm font-medium text-muted-foreground tabular-nums">{i + 1}</span>
                    <Avatar className="size-10 rounded-lg after:rounded-lg">
                      {f.thumb && <AvatarImage src={f.thumb} alt="" className="rounded-lg" />}
                      <AvatarFallback className="rounded-lg" style={{ background: hex(f.color) }} />
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.name}</p>
                      <p className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                        <span className="size-2 rounded-full" style={{ background: hex(f.color) }} />{hex(f.color)}
                      </p>
                    </div>
                    <Badge className={cn("border-0 tabular-nums", tone(f.score))}>{f.score}%</Badge>
                    <Button size="icon-sm" variant="ghost" aria-label={`Remove ${f.name}`} onClick={() => setBoard(b => b.filter(x => x.id !== f.id))}>
                      <Trash2 className="text-muted-foreground" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
          {board.length > 0 && (
            <CardFooter className="justify-between border-t bg-muted/30 py-3">
              <p className="text-xs text-muted-foreground">{board.some(b => b.sample) ? "Sample entries. Replaced by your first save." : `${board.length} saved on this device`}</p>
              <Button variant="ghost" size="sm" onClick={() => setBoard([])}>Clear</Button>
            </CardFooter>
          )}
        </Card>
        </div>
      </main>
    </div>
  )
}
