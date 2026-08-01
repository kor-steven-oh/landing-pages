# landing-pages
# Dotted 3D Earth

A lightweight HTML/CSS/Canvas interpretation of the interactive particle sphere at `https://3dparticlesphere.framer.website/`, redesigned as a geographically accurate dotted Earth using Natural Earth 1:110m land data.

## Open locally

Double-click `index.html`; the page works directly from `file://`.

For a local server instead:

```bash
python3 -m http.server 4173
```

## Controls

- Drag or use the arrow keys to rotate. Dragging turns the globe with the cursor: the
  surface facing you follows the pointer.
- Scroll or use `+` / `-` to zoom.
- Double-click or press `0` to reset.

## How the dots work

**Density and level of detail.** The sphere is sampled from a pool of
`POOL_PARTICLE_COUNT` (250k) pseudo-random points. Any prefix of that pool is itself a
uniform sample, so the renderer simply draws the first N: `BASE_PARTICLE_COUNT` (64k) at
the default zoom, scaled by `(INITIAL_ZOOM / zoom) ** 2` and capped at the pool size.
Zooming in adds points, zooming out drops them. The newest 20% of the active range
(`LOD_FADE_RATIO`) fades in rather than popping.

Point count alone cannot hold density under zoom — going from zoom 5 to 2 magnifies the
sphere's screen area roughly 13x while only ~36% of the points stay on the visible cap,
so matching it exactly would need millions of dots. `ZOOM_SIZE_POWER` grows the dot
radius with the zoom to cover the rest.

**On-demand land mask.** Classifying a point as land is a point-in-polygon test against
Natural Earth 1:110m; running it over the whole pool costs ~0.5s and would stall first
paint. Instead `buildMasks` fills `MASK_CHUNK` (6k) points per frame and only as far as
the current zoom actually needs, so the default view never pays for the deep detail.

**Korea.** Dots inside `KOREA_BOUNDS` are drawn in a third material colour and pulsed by
`KOREA_BLINK_SPEED`. Uniform density puts only ~4 dots there, so `KOREA_POINT_SCALE`
enlarges just those dots — the density itself is left untouched. The bounds are a bbox,
not a country outline: the 1:110m land data has no borders, so the northern edge is a
straight cut at 38.65 and Jeju is absent from the source data.

### Antimeridian handling

Rings that cross the antimeridian (Fiji, Chukotka, Antarctica) arrive with a 360-degree
jump in their longitudes. In flat lon/lat space that jump becomes a globe-wide strip, and
the even-odd test then reports *every* longitude on those latitudes as land — a visible
false ring of land dots at lat ≈ −16.5, plus inverted land/ocean across lat 65–69.

`unwrapPolygonRings` fixes this by making each ring continuous past ±180, and
`pointOnLand` tests longitude shifted by `0 / +360 / −360` so both sides of the seam still
hit. Holes must be reframed onto the *same* 360-degree frame as their outer ring, or an
unwrapped Africa-Eurasia ring silently loses the Caspian Sea.

Points worth re-checking if that code is ever touched: mid-Atlantic at lat −16.5 and the
Norwegian Sea at lat 66 must be ocean; Fiji at lon 178 *and* at lon −179.9 must both be
land, as must Chukotka on either side of the seam; and the Caspian Sea must stay a hole.

## Regenerating the land data

`assets/land-110m.js` is derived from Natural Earth 1:110m. To rebuild it:

```bash
npm install          # topojson-client + world-atlas
npm run generate:land
```

## Performance

Measured in Chrome at 2x DPR, 1280x800: p95 frame interval 16.9ms at the default zoom and
17.3ms at maximum zoom, i.e. 60fps at both ends of the LOD range.
