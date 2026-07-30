# Dotted Earth Design System

## 1. Atmosphere & Identity

A full-viewport generative-art instrument: a geographically accurate dotted Earth floats in deep black space. The signature is the contrast between the medieval Pixelcastle instruction label and a precise digital globe whose bright warm-white continents emerge from a sparse steel-blue ocean. The live reference at `https://3dparticlesphere.framer.website/` remains the layout and interaction contract; Natural Earth 1:110m land geometry defines the new globe surface.

## 2. Color

| Role | Token | Value | Source / usage |
|---|---|---|---|
| Void | `--color-canvas` | `#000000` | Reference canvas background |
| Land particle | `--color-land` | `#eee8e2` | Bright continent dots |
| Ocean particle | `--color-ocean` | `#547080` | Recessed sea dots |
| Instruction | `--color-instruction` | `#e3dede` | Reference computed text style |
| Badge surface | `--color-badge` | `#ffffff` | Reference Framer badge surface |
| Badge ink | `--color-badge-ink` | `#111111` | Reference badge copy |
| Focus | `--color-focus` | `#ffffff` | Keyboard focus ring |
| Badge shadow / near | `--shadow-badge-near` | `rgba(0, 0, 0, 0.17)` | Reference badge elevation |
| Badge shadow / far | `--shadow-badge-far` | `rgba(0, 0, 0, 0.14)` | Reference badge elevation |

No unlisted colors appear in product code.

## 3. Typography

| Level | Size | Weight | Line height | Tracking | Usage |
|---|---:|---:|---:|---:|---|
| Instruction | `28px` | `400` | `1.2` | `0` | “Scroll & Drag” |
| Badge | `12px` | `600` | `1` | `0` | Attribution label |

- Display: `Pixelcastle`, sans-serif, using the font file exposed by the reference.
- Utility: `Arial`, sans-serif.

## 4. Spacing & Layout

- Base unit: `4px`.
- Viewport shell: `100vw × 100dvh`, clipped with no document scroll.
- Instruction offset: `10px` from the left and `9px` from the top, matching runtime geometry.
- Badge: bottom-right, `20px` inset on desktop and mobile.
- Badge width: `139px`, matching the reference runtime bounds.
- Badge anatomy: `38px` minimum height, `11px` radius, `8px` icon gap, `10px / 12px` inline padding.
- Particle projection scale: `min(viewport width, viewport height) / 2 × 1.6`.
- The canvas owns the viewport and scales to a maximum device pixel ratio of `2`.

## 5. Components

### Viewport Shell

- **Structure**: `<main>` containing the instruction, canvas, interaction layer, and attribution.
- **Variants**: responsive only.
- **States**: default and reduced-motion.
- **Accessibility**: the shell has application semantics and a concise label; the canvas is decorative.
- **Motion**: none.
- **Layout**: fixed full-viewport shell.

### Dotted Earth

- **Structure**: visible compositing canvas plus an offscreen particle canvas.
- **Variants**: desktop, tablet, and mobile derive from the same projection.
- **States**: idle rotation, dragging, zoomed, reset, reduced-motion, land/ocean/front/back depth.
- **Accessibility**: keyboard arrows rotate; `+`/`-` zoom; `0` resets; visible focus ring.
- **Motion**: continuous Y rotation, direct pointer-driven rotation, wheel/keyboard zoom.
- **Layout**: centered in the viewport.

### Attribution Badge

- **Structure**: external link with a small geometric mark and text.
- **States**: default, hover, active, focus.
- **Accessibility**: descriptive label and visible keyboard focus.
- **Motion**: micro `120ms` opacity/transform feedback.
- **Layout**: fixed bottom-right.

## 6. Motion & Interaction

| Token | Value | Usage |
|---|---|---|
| `--motion-micro` | `120ms` | Badge feedback |
| Rotation speed | `0.1 rad/s` | Reference automatic rotation |
| Drag sensitivity | `0.01 rad/px` | Reference pointer rotation |
| Wheel zoom step | `0.25` | Reference wheel interaction |
| Initial zoom | `5` | Reference component property |
| Zoom range | `2–10` | Reference component property |
| Trail | `0.3` | Reference frame persistence |
| Particle count | `8,000` | Runtime-proven balance of readable coastlines and stable 60fps |
| Sphere radius | `1.5` | Reference procedural geometry |
| Particle size | `0.035` | Reference component property |
| Particle color variance | `0.12` | Subtle per-dot material variation |
| Land alpha | `0.06 + 0.9 × frontness^1.8` | Bright front-facing continents, quiet reverse side |
| Ocean alpha | `0.02 + 0.22 × frontness^1.6` | Fine steel-blue stipple that defines the globe |
| Land point scale | `1.5` | Keeps coastlines legible at the performance-safe sample count |
| Ocean point scale | `0.65` | Keeps continents visually dominant |
| Initial orientation | `yaw 1.92rad / pitch 0.2rad` | Opens on upright Africa and Europe |
| Southern polar attenuation | Fades all particles from full at `-55°` to invisible at `-65°` | Prevents land or ocean bloom from forming a dominant polar rim |
| Projection multiplier | `0.8 × min dimension` | Reference perspective scale |
| Point-radius multiplier | `18 × DPR` | Reference raster point sizing |
| Bloom strength | `1.8` | Reference component property |
| Bloom blur | `10px × DPR` | Reference component property |
| Maximum DPR | `2` | Reference resize behavior |
| Near clip | `0.2` | Reference projection cutoff |
| Depth-size curve | `0.7 + 0.3 / (0.6 + depth × 0.3)` | Reference point perspective sizing |
| Render batching | `2 materials × 3 shades × 10 alpha levels` | Preserves 8,000 classified geographic samples with at most 60 fills per frame |

- Rendering updates only canvas pixels; DOM layout is not animated.
- `prefers-reduced-motion: reduce` freezes automatic rotation while keeping direct manipulation available.
- Double-click or the `0` key resets rotation and zoom.
- Natural Earth land polygons are sampled once during startup; every particle keeps its geographic classification while rotating.

## 7. Depth & Surface

Strategy: additive bloom on a flat black void. Front-facing land points are brightest, ocean points recede, and the reverse hemisphere is faint enough to preserve volume without ghosting continents. The particle buffer is drawn once through a `10px × DPR` blur, then drawn sharply on top. No cards, borders, or unrelated shadows are introduced.

The attribution badge uses two declared semantic shadows only: `--badge-shadow-near` (`0 1px 2px` with `--shadow-badge-near`) and `--badge-shadow-far` (`0 2px 6px` with `--shadow-badge-far`).

## 8. Accessibility Constraints & Accepted Debt

### Constraints

- WCAG 2.2 AA for visible text and controls.
- Full keyboard parity for the canvas interaction.
- `prefers-reduced-motion` freezes ambient rotation.
- Primary content never causes horizontal document scrolling at 375, 768, or 1280px.

### Accepted Debt

| Item | Location | Why accepted | Owner / Exit |
|---|---|---|---|
| Canvas particle art has no textual equivalent beyond its application label | Particle sphere | The visual is purely generative and carries no data or task-critical content | Revisit only if the sphere later represents semantic data |
