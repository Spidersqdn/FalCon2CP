# FalCon2CP – Project Summary (for AI agents / new contributors)

Last updated: 2026-12-18 (map hosting migration, staged rollout). Owner: SPD (`Spidersqdn`). Owner writes Thai; reply concise, copy-paste ready.

## 1. Purpose
Web app for helicopter mission route maps on FalconView (CADRG/RPF) charts, styled like **AirNavFlow**
(owner's other app, repo `Spidersqdn/AirNavFlow`). User draws a route **PZ → CPs → LZ**; the app draws
leg boxes (HDG / NM / time / ALT) and **TOTAL / ACTUAL / REMAIN** tables, prints true-scale maps,
exports KML/KMZ/GPX/CSV, an 8-page draft plan (**DOC PLAN**: Word/PDF/PNG with preview) and a 16:9 "Mission Overview" **SLIDE** PNG.

- Live: https://spidersqdn.github.io/FalCon2CP/ (GitHub Pages; migration to GitHub Actions, static app + maps from local Release)
- Pure static site: no build step, no npm, no backend. Data lives in the browser (localStorage / IndexedDB).
- Cloudflare Workers project `falcontocp` and R2 bucket `map` are **no longer used** (ignore their failing checks).

## 2. Files
```
index.html            whole app: CSS (lines ~6-206) + HTML (~207-340) + JS (~211-1379). Long minified-style lines.
config.js             window.CONFIG: MAP_URL, MAPS[] (map dropdown), COWORK_URL, DEFAULT_KT, PASS_HASH
sw.js                 service worker: app shell + tile cache (OSM, Esri, DEM, PMTiles ranges). APP='app-v18'
manifest.webmanifest  PWA manifest; icon.svg, icon-192/512.png
lib/                  leaflet, pmtiles, jszip, jspdf, html2canvas (lazy), fonts/ (Sarabun woff2)
icons/slide-bg.jpg    SLIDE background
tools/                local scripts (make_pmtiles.bat, make_tiles.bat, make_route_kmz.py, start.bat)
KM/README.md          knowledge documentation index
KM/PROJECT_SUMMARY.md this project summary
KM/ONLINE.md          how to build maps + put them online (FalCon2CP repo)
KM/USER_GUIDE.md      current user workflows and limitations
KM/FAQ.md             concise usage/troubleshooting answers
KM/FEEDBACK.md        feedback intake process and templates
KM/BOT_GUIDE.md       bot knowledge setup, answer rules and acceptance questions
AGENTS.md             agent rules + entry point to KM
docs/                 screenshots and previews
README.md             user guide (Thai)
```

## 3. Key code areas in index.html (search by function name)
| Area | Functions |
|---|---|
| State / save | `S` (from localStorage `routeS`), `save`, `undo`, `redo`, `snap` |
| Map login | `f2cpHash`, `f2cpOpen`, `f2cpLogin`, `f2cpBio`, `f2cpUnlock`, `f2cpProt`, `f2cpMaps` |
| Base maps | `pmLayer`, `pickMap`, `setBase` (OSM / SAT Esri / PMTiles), `tileSrc`, `mapOk` |
| Local maps (IMPORT MAP) | `lmInit`, `lmPick`, `lmAdd`, `lmDel`, `lmGrant` (IndexedDB `falcon2cp-maps`, URL `local:<name>`) |
| Leg math | `eff` (fly-by point), `legCalc`, `legs`, `timeRule`, `nmInt`, `drawTicks` |
| Terrain / ALT | `demTile`, `legMaxFt`, `legAlt`, `autoAlt`, `terrain`, `profile`, `elvDl` |
| Routes | `fixTypes`, `syncEnds`, `setRoute`, `swapRoutes`, `delAlt`, `clearAll`, `revPts`, `reverseRoute` |
| Rendering | `drawRoutes` → `render(g, readOnly, other)`, `draw`, `withAlt`, `shape`, `tipSvg` |
| Editors | `editLeg`, `editBox`/`saveBox`, `editLbl`/`saveLbl`, `setKind`, `setFly`, `setCpn`, `delPt`, `insAt`, `popForm`, `closeEd` |
| SHOW toggles / sizes | `shSet`, `setSh`, `syncShow`, `setGlob`, `setLw`, `globSizes`, `pctIn`, `pctStep` |
| Coords / Radial-DME | `ddm`, `parseCoord`, `mgrs`, `mgrsLL`, `setLL`, `llSet`, `rdUi`, `rdFill`, `rdShow`, `rdSet` |
| Place search / airports | `cwGet`, `cwDeg`, `apLoad`, `apDraw`, `setAirports`, `plLoad`, `plFind`, `srList`, `srGo`, `srPopup`, `srShow`, `srAdd` |
| Import / export | `importFile`, `parseCSV`, `parseXML`, `setPts`, `expAs`, `routesOut`, `exportKML`, `exportCSV` |
| DOC PLAN / SLIDE | `openDraft`, `draftOut`, `dfPlanDefs`, `dfWithRev`, `dfData`, `dfAps`, `dfCapturePair`, `dfBuildDocx`, `dfOpenPreview`, `dfSavePreview` (`draftF`); `openSlide`, `slMap`, `buildSlide`, `slPng`, `slShare` (`slideF`) |
| Export Map / Paper view | `prCfg`, `prRot`, `prPages`, `prUpd`, `buildPages`, `previewPages`, `naClick`, `naImage`, `pv*`, `pvPDF`, `pvPrint` |
| Raster quality | `HiRes`, `pmTileSrc`, `tileSrc`, `screenDensity`, `rasterDensity`, `tilesReady`, `captureParts`, `pageImages` |
| PWA update / cache | `verCheck` (HEAD index.html, compare ETag; `#upd` bar), `cacheInfo`, `clearCache`, `elvDl` |

### State model (`S`, saved as JSON in localStorage `routeS`)
- `S.pts` = active route points, `S.alt` = other route (primary/alternate). `setRoute` swaps them.
- Point `p`: `lat, lon, name` (`n`), `tf` (chosen kind PZ/LZ/CP), `fly:'by'`, `ltxt`/`lcol`/`loff` (label), `rdAp` (Radial/DME ref airport),
  `msc` (symbol size), per-leg overrides `ov.alt`, `ov` time, `boff` (leg box offset), `bfl` (180° DOG LEG flip), `lw` (line width), `poff`/`psc`/`ph` (NAVIGATION box).
- `S.ui`: `mode`, `style` (`anf` = NAVIGATION, `cp` = แผนที่แผนสมบูรณ์), `line`/`lineAlt`, sizes `msc/bsc/lsc/lwc/tbx`,
  `sh` (SHOW flags per style), `showMain/showAlt`, `ph`, `prRot` (route-aligned sheets), `prAll`, `pvp`.
- `S.ui.airports`: top-right Layers > AIRPORTS visibility, shared by both styles and PDF / DOC PLAN / SLIDE; defaults off for old saves.
- `S.ui.editLocked`: optional map edit lock; defaults unlocked for old saves. `setEditLock`/`syncLock` update the button next to paper-view % and redraw the screen read-only.
- Before renaming a field, grep all uses; old saved data must still load (migrate, don't break).

## 4. Features (done)
- Tap map = add point. Kind auto by order: first = PZ, last = LZ, middle = CP (`fixTypes`); user can set kind
  PZ / LZ / CP หลัก / CP สำรอง / CP หลักและสำรอง. CP numbering continues main → alternate; manual CP number.
- Point coordinates editable as **LAT/LONG** or **Radial/DME** from an airport (`rdUi`/`rdSet`) in both the label editor and waypoint list rows.
  Dragging waypoint symbols on the map is enabled only when unlocked (`🔓`) AND in **On MAP** mode (`LAT/LONG` mode locks point dragging).
- Primary + alternate route **share PZ/LZ** (`syncEnds`); separate tables; ⇄ swap roles; solid/dashed per route.
- GS (kt) → HDG, NM (whole NM), time, ALT per leg.
  - Time rule: total = NM/GS + 5 min, rounded to :x0/:x5; extra split 1/2 to last leg, 1/2 by distance; integer minutes.
  - ALT rule: max terrain on leg (AWS Terrarium DEM z12) ceil 100 ft + 500 ft; editable. Offline download via `⛰ โหลด Elevation` (z11 ~190MB / z12 ~750MB, resumable).
- DOG LEG boxes orient upright along PZ→LZ automatically (manual 180° flip optional); **BACK TRACK** reverses both routes, keeps CP numbers and resets manual flips.
- FUNCTION bar: `IMPORT`, `EXPORT ▾`, `DOC PLAN`, `SLIDE` / `UNDO` (`Ctrl+Z`), `REDO` (`Ctrl+Y`/`Ctrl+Shift+Z`), `BACK TRACK`, `CLEAR` (both routes).
- Two styles: **NAVIGATION** (AirNavFlow look, ring waypoints, LEG boxes, shared legs drawn once) and
  **แผนที่แผนสมบูรณ์** (CP plan look: PZ pink circle, CP green square, LZ yellow circle, leg boxes with triangles).
- Draggable labels, leg boxes, tables; tic marks with distance numbers (outbound black, return blue).
- Elevation profile + stats header; place search (airports + OSM names, Nominatim fallback).
- Layers (top-right map menu, AirNavFlow colors) > AIRPORTS (`AP.txt` + airfields in `สนามบิน ทบ.txt`) + `showOptions` (SHOW inputs moved from sidebar). `fitLayers` caps scroll height to the map.
- 🔓/🔒 beside paper-view % locks map editing (points, labels, LEG/DOG LEG boxes, tables and print-sheet handles); lock state persists.
- Coordinates in DDM and MGRS. Base maps: PMTiles charts, OSM, satellite (Esri).
- Paper view starts enabled by default (`pvToggle`), supports 10–400% (touch zoom-out floor via `pvMin` to avoid iPhone OOM) and two-finger pinch (`pvPinch*`/`pvEndPinch`).
- All map views share `HiRes`: source levels follow fractional zoom, device pixel ratio and paper-view percentage, clamped to the archive's native min/max. Source images are decoded directly; no JPEG re-encoding.
- Export Map uses the highest native PMTiles level and at least 300 DPI for page captures. `captureParts` splits pages into PNG parts below 16M pixels / 8192 px per canvas; pages load and capture sequentially. Preview, PDF and print reuse those parts; north arrows are separate overlays. Tile failures/timeouts stop export instead of saving incomplete pages.
- DOC PLAN maps and SLIDE PNGs are 4800×2700; DOC PLAN PDF/PNG pages use 300 DPI and lossless PNG. Their fitted map panels use native source tiles, then resample to the final panel dimensions (a fitted overview cannot preserve every source pixel). Off-screen routes use SVG for sharp high-resolution captures.
- Export Map: true scale (1:50k–1:1M), A4/A3, draggable sheets, **ตามแนวเส้นทางบิน** (route-aligned tilted sheets following the shown route), preview dialog with clickable **North arrow** per sheet (`naClick`/`naImgs`), **บันทึก PDF** and **พิมพ์** (sidebar Print button removed).
- **DOC PLAN**: 8-page A4 draft flight plan (4 pages if no alternate route) in Word `.docx` / PDF / PNG (iOS Share Sheet files-only), covering outbound primary (map + table), outbound alternate (map + table), return primary (map + table), and return alternate (map + table). Shows a preview modal (`#dfp`) of all pages before saving; maps use paper-view scale & current style; tables have CP/HDG/DIST/TIME/ALT, DDM/MGRS coordinates and auto NOTE (PZ/LZ freqs from `AD.txt`, `RADAR OSCAR CONTROL`, or `DIAMOND UHF 236.000`).
- **SLIDE**: 16:9 Mission Overview PNG (map rendered in `cp` style matching shown primary/alternate routes + table template following the shown route, or primary route if both are shown).
- PWA install, offline cache of viewed areas (`sw.js` `app-v18` persists offline toggle), auto update, iOS full-screen `--app-h`.
- Map login: app opens freely on OSM; JOG 1:250k / TPC 1:500k (`CONFIG.MAPS`) appear only after "🔑 LOGIN" (MAP section, before IMPORT MAP).
  Modal `#lock` (`f2cpOpen`), one shared password, SHA-256 in `config.js` `PASS_HASH` ("" = off; new hash: Console `f2cpHash("pw")`).
  Asked every app open; first login registers a local passkey (`f2cpPk`) for Face ID / fingerprint. `f2cpProt` blocks JOG/TPC while locked; `f2cpMaps` adds them after login. Not real security (public site).

## 5. Maps
- Online (only these two): `map250k.pmtiles` (JOG) and `map500k.pmtiles` (TPC), ~309 MB total.
  Target: `https://spidersqdn.github.io/FalCon2CP/maps/`, generated from the `falcon2cp-maps` Release in this repo.
  Migration copies byte-identical assets from DataBase, checks SHA-256, and stages a Pages artifact. The old URL is retained until verified.
  **Update:** replace asset in this repo's Release → Actions → Deploy FalCon2CP maps and app. Never commit PMTiles.
  Pages config uses the new URL only in the validated artifact; existing saved map URLs are mapped to the configured resource.
- Local only (never online): `C:\maps\map1m` (ONC), `map2m` (JNC), `map5m` (GNC), `map50k` (TLM 1:50k) →
  opened with **📁 IMPORT MAP**. Chrome/Edge keep a file handle (no copy); Safari stores one copy in IndexedDB.
- Source: `C:\PFPS\map1\rpf\<series>` (cjga, ctpc, conc, cjnc, cgnc, ctlm50; no A.TOC).
  Convert on owner's PC: OSGeo4W Shell → `C:\PFPS\map1\make_rpf.bat <folder>` → `pmtiles.exe` (in `C:\PFPS\map1\`).
  See [ONLINE.md](ONLINE.md). Conversion requires the owner's local PFPS source; online archive headers/tiles can be checked when network access permits.
- `?map=<url>` opens another PMTiles temporarily; a URL on a site not in `config.js` asks the user first (`mapOk`). `*.pmtiles` is git-ignored – never commit maps.

## 6. Place search data
`CONFIG.COWORK_URL` = `https://spidersqdn.github.io/DataBase/CoWork/` (repo DataBase, folder `CoWork/`):
`AP.txt` (airports: `ICAO|IATA|name|prov|LAT|LONG|ELEV|note`), `สนามบิน ทบ.txt` (MGRS, converted in app),
`AD.txt` (frequencies in popup and DOC PLAN NOTE), `places.json` (OSM names, built at deploy). Cached in localStorage.
To add/fix an airport: edit `CoWork/AP.txt` in DataBase repo.
`apLoad` shares airport data with search without loading places.json; caches via `cwGet` for offline reuse.
Keep separate source positions even when nearby (some are approximate). Airport pane is below route graphics.

## 7. Conventions / rules (important)
- Knowledge Markdown lives in `KM/`; keep repository `README.md` and `AGENTS.md` at the root. Update this summary when adding features or changing rules (under 200 lines).
- **Owner uses Safari (iPad/iPhone)** – test WebKit behaviour; Safari ignores `@page` margins (hence jsPDF export).
- Layout: PC sidebar fixed **390px** (same as AirNavFlow `#panel`); responsive for phone/tablet;
  phone landscape (max-height:500px) uses floating editor `#edp` instead of the side panel (`isSheet()`).
- Touch menus use `touch-action:pan-x pan-y` + double-tap guard to stop page zoom while retaining scrolling and taps.
  `menuTouchTarget` scopes Safari gesture cancellation to menus/toolbars; do not disable viewport zoom globally or change Leaflet map gestures.
- CSS class **`.ed` is taken** (leg edit grid) – don't reuse the name.
- **Type and ALT input fields were removed** on purpose; kind is automatic by order. Don't add them back.
- UI labels: English section names (`MAP`, `FUNCTION`, `SHOW PZ CPs LZ`, `SHOW DOG LEGs`, `UNDO / REDO / BACK TRACK / CLEAR`) + Thai words
  (หลัก / สำรอง, แผนที่แผนสมบูรณ์). Map font = Sarabun (TH SarabunPSK look).
- Colors: PZ `#FF66CC`, CP `#22BB33`, LZ `#FFD700`. Dark UI, gold buttons (AirNavFlow style).
- `sw.js`: bump `APP` only when `sw.js` itself changes (index.html changes reach installed apps without a bump).
  Add new lib files to `SHELL` if they must work offline.
- No build tools. Keep everything in plain files; vendor libraries into `lib/` (no CDN at runtime).
- Small focused PRs, one feature each, title in English; owner reviews and merges (owner may type "merge" on a
  Thai keyboard as "ทำพเำ").
- Git remote may show old name `falcontocp`; GitHub redirects to `Spidersqdn/FalCon2CP`.

## 8. How to test
- Local: `python -m http.server` in repo root (or `tools/start.bat`) → open http://localhost:8000.
  PMTiles needs HTTP Range (http.server is fine for viewing; online maps are on another origin with CORS).
- Headless: Playwright/Chromium works; external fetches may need the proxy. Stored file handles crash headless Chromium.
- Raster regression: `node tools/test_map_quality.cjs` with Playwright/WebKit installed. Serves local synthetic PMTiles tiles; checks Retina/paper/overzoom sampling, native PNG/PDF/print, large-page slicing, tilted sheets, DOC PLAN/SLIDE and failed tile handling. No production map or route data required.
- After merge, Pages cache ~10 min: hard reload (Ctrl+Shift+R) or add `?v=N`.

## 9. Related repos
- `Spidersqdn/DataBase` – hosts shared data (`CoWork/`), elevation and temporary legacy maps during migration.
- `Spidersqdn/AirNavFlow` (formerly `FLIGHT`) – style reference: sidebar, place search, NAVIGATION look.

## 10. Desktop App (Offline Electron)
- `desktop/`: Electron wrapper sharing root `index.html`/`lib/`/`icons/` (no impact on static Pages site).
- Local HTTP Range server (`127.0.0.1:41250`) serves bundled `map250k.pmtiles`, `map500k.pmtiles`, `elevation.pmtiles` (`CONFIG.ELEV_URL`), and `CoWork/` for 100% offline use.
- Custom `.pmtiles` via `IMPORT MAP` (copy into `maps/` or link original path) or dropping files into `maps/`; one-time login persisted per `PASS_HASH`; lightweight `FalCon2CP-update.zip` updates web+CoWork without re-downloading maps.
- Workflows: `.github/workflows/build-desktop.yml` (manual/tag → Win Portable `.zip` + NSIS `.exe`, macOS `.dmg`), `.github/workflows/build-update-pack.yml` (push `main` → `desktop-update-latest` release).

## 11. Open ideas (not started)
- A support bot can use USER_GUIDE/FAQ/FEEDBACK/BOT_GUIDE as its knowledge base. Channel, feedback storage and automation are not selected/connected yet.
- AirNavFlow could read `CoWork/AP.txt` instead of its own airport list (needs AirNavFlow repo change).
- Optional mobile APK (Capacitor) wrapper.

