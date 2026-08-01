(() => {
  "use strict";

  const BASE_PARTICLE_COUNT = 64_000;
  const POOL_PARTICLE_COUNT = 250_000;
  // Point-in-polygon for the whole pool costs ~0.5s, so the mask is built on demand,
  // MASK_CHUNK points per frame, only as far as the current zoom actually needs.
  const MASK_CHUNK = 6_000;
  const LOD_FADE_RATIO = 0.2;
  // Dots alone cannot hold density when zoomed: the sphere's screen area grows far
  // faster than the point budget can, so the dots grow with the zoom as well.
  const ZOOM_SIZE_POWER = 1.2;
  const LONGITUDE_SHIFTS = [0, 360, -360];
  const SPHERE_RADIUS = 1.5;
  const PARTICLE_SIZE = 0.016;
  const ROTATION_SPEED = 0.1;
  const DRAG_SENSITIVITY = 0.01;
  const INITIAL_YAW = 1.92;
  const INITIAL_PITCH = 0.2;
  const INITIAL_ZOOM = 5;
  const MIN_ZOOM = 2;
  const MAX_ZOOM = 10;
  const WHEEL_STEP = 0.25;
  const BLOOM_STRENGTH = 1.8;
  const BLOOM_BLUR = 10;
  const MOTION_TRAIL = 0.3;
  const MAX_DPR = 2;
  const COLOR_VARIATION = 0.12;
  const LAND_ALPHA_BASE = 0.06;
  const LAND_ALPHA_RANGE = 0.9;
  const LAND_ALPHA_POWER = 1.8;
  const OCEAN_ALPHA_BASE = 0.02;
  const OCEAN_ALPHA_RANGE = 0.22;
  const OCEAN_ALPHA_POWER = 1.6;
  const LAND_POINT_SCALE = 1.5;
  const OCEAN_POINT_SCALE = 0.65;
  const SOUTHERN_POLAR_START = -55;
  const SOUTHERN_POLAR_END = -65;
  // ponytail: bbox instead of a country polygon — 110m land data has no borders anyway
  const KOREA_BOUNDS = { west: 125.9, east: 129.8, south: 33.0, north: 38.65 };
  const KOREA_COLOR = { r: 255, g: 92, b: 92 };
  // ponytail: uniform density leaves only ~4 dots over Korea — scale them up so they read
  const KOREA_POINT_SCALE = 2.2;
  const KOREA_BLINK_SPEED = 2.4;
  const KOREA_BLINK_FLOOR = 0.25;
  const SHADE_BUCKET_COUNT = 3;
  const ALPHA_BUCKET_COUNT = 10;
  const PROJECTION_MULTIPLIER = 0.8;
  const POINT_RADIUS_MULTIPLIER = 18;
  const NEAR_CLIP = 0.2;
  const DEPTH_SIZE_BASE = 0.7;
  const DEPTH_SIZE_RANGE = 0.3;
  const DEPTH_SIZE_OFFSET = 0.6;
  const DEPTH_SIZE_SCALE = 0.3;
  const root = document.querySelector("#particle-experience");
  const canvas = document.querySelector("#sphere-canvas");
  const particleBuffer = document.querySelector("#particle-buffer");
  const context = canvas.getContext("2d", { alpha: false });
  const particleContext = particleBuffer.getContext("2d");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rootStyle = getComputedStyle(document.documentElement);
  const landColorToken = rootStyle.getPropertyValue("--color-land").trim();
  const oceanColorToken = rootStyle.getPropertyValue("--color-ocean").trim();
  const landColor = parseHexColor(landColorToken);
  const oceanColor = parseHexColor(oceanColorToken);
  const materialColors = [oceanColor, landColor, KOREA_COLOR];
  const MATERIAL_COUNT = materialColors.length;

  if (!root || !context || !particleContext) {
    return;
  }

  const landGeometry = window.__LAND_GEOMETRY__;

  if (!landGeometry) {
    throw new Error("Land geometry was not loaded.");
  }

  const landPolygons = prepareLandPolygons(landGeometry);
  const sphere = createSpherePoints(POOL_PARTICLE_COUNT, SPHERE_RADIUS);
  const points = sphere.positions;
  const geoCoordinates = sphere.geoCoordinates;
  const landMask = new Uint8Array(POOL_PARTICLE_COUNT);
  const koreaMask = new Uint8Array(POOL_PARTICLE_COUNT);
  const shadeBuckets = createParticleShades(POOL_PARTICLE_COUNT);
  const viewport = { width: 1, height: 1, dpr: 1 };
  let maskedCount = 0;
  const state = {
    yaw: INITIAL_YAW,
    pitch: INITIAL_PITCH,
    zoom: INITIAL_ZOOM,
    autoRotation: 0,
    dragging: false,
    pointerId: null,
    pointerX: 0,
    pointerY: 0,
    previousTime: performance.now(),
  };

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function pseudoRandom(seed) {
    const value = Math.sin(seed * 12.9898) * 43758.5453123;
    return value - Math.floor(value);
  }

  function parseHexColor(value) {
    const normalized = value.replace("#", "");
    const channels =
      normalized.length === 3
        ? normalized
            .split("")
            .map((channel) => channel + channel)
            .join("")
        : normalized;
    const packed = Number.parseInt(channels, 16);

    return {
      r: (packed >> 16) & 255,
      g: (packed >> 8) & 255,
      b: packed & 255,
    };
  }

  // A ring crossing the antimeridian (Fiji, Antarctica, Eurasia's Chukotka tip) arrives
  // with a 360-degree jump in its longitudes. Left as-is it becomes a globe-wide strip in
  // flat lon/lat space and the even-odd test then calls every longitude at that latitude
  // "land" — a false ring of land dots. Unwrapping keeps each ring continuous past +-180,
  // and pointOnLand tests the shifted longitudes so both sides of the seam still hit.
  function unwrapRing(ring) {
    let offset = 0;

    return ring.map((point, index) => {
      if (index > 0) {
        const step = point[0] - ring[index - 1][0];

        if (step > 180) {
          offset -= 360;
        } else if (step < -180) {
          offset += 360;
        }
      }

      return [point[0] + offset, point[1]];
    });
  }

  function shiftRing(ring, amount) {
    return amount === 0 ? ring : ring.map((point) => [point[0] + amount, point[1]]);
  }

  function ringCenterLongitude(ring) {
    let minimum = Infinity;
    let maximum = -Infinity;

    for (const point of ring) {
      minimum = Math.min(minimum, point[0]);
      maximum = Math.max(maximum, point[0]);
    }

    return (minimum + maximum) / 2;
  }

  // Holes have to end up in the same 360-degree frame as the outer ring they punch
  // through, or an unwrapped outer ring silently loses them (the Caspian Sea).
  function unwrapPolygonRings(rings) {
    const outer = unwrapRing(rings[0]);
    const outerCenter = ringCenterLongitude(outer);
    const recenter = -360 * Math.round(outerCenter / 360);
    const framedCenter = outerCenter + recenter;

    return [
      shiftRing(outer, recenter),
      ...rings.slice(1).map((hole) => {
        const unwrapped = unwrapRing(hole);
        const offset =
          -360 * Math.round((ringCenterLongitude(unwrapped) - framedCenter) / 360);

        return shiftRing(unwrapped, offset);
      }),
    ];
  }

  function prepareLandPolygons(geometry) {
    const polygons =
      geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];

    return polygons.map((rings) => {
      const framed = unwrapPolygonRings(rings);
      const outer = framed[0];
      const longitudes = outer.map((point) => point[0]);
      const latitudes = outer.map((point) => point[1]);

      return {
        rings: framed,
        minimumLongitude: Math.min(...longitudes),
        maximumLongitude: Math.max(...longitudes),
        minimumLatitude: Math.min(...latitudes),
        maximumLatitude: Math.max(...latitudes),
      };
    });
  }

  function pointInRing(longitude, latitude, ring) {
    let inside = false;

    for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current, current += 1) {
      const currentPoint = ring[current];
      const previousPoint = ring[previous];
      const crossesLatitude =
        currentPoint[1] > latitude !== previousPoint[1] > latitude;
      const crossingLongitude =
        ((previousPoint[0] - currentPoint[0]) * (latitude - currentPoint[1])) /
          (previousPoint[1] - currentPoint[1]) +
        currentPoint[0];

      if (crossesLatitude && longitude < crossingLongitude) {
        inside = !inside;
      }
    }

    return inside;
  }

  function pointOnLand(longitude, latitude, polygons) {
    for (const polygon of polygons) {
      if (
        latitude < polygon.minimumLatitude ||
        latitude > polygon.maximumLatitude
      ) {
        continue;
      }

      for (const shift of LONGITUDE_SHIFTS) {
        const shifted = longitude + shift;

        if (
          shifted < polygon.minimumLongitude ||
          shifted > polygon.maximumLongitude
        ) {
          continue;
        }

        if (!pointInRing(shifted, latitude, polygon.rings[0])) {
          continue;
        }

        const insideHole = polygon.rings
          .slice(1)
          .some((ring) => pointInRing(shifted, latitude, ring));

        if (!insideHole) {
          return true;
        }
      }
    }

    return false;
  }

  function inKorea(longitude, latitude) {
    return (
      longitude >= KOREA_BOUNDS.west &&
      longitude <= KOREA_BOUNDS.east &&
      latitude >= KOREA_BOUNDS.south &&
      latitude <= KOREA_BOUNDS.north
    );
  }

  function buildMasks(target) {
    const limit = Math.min(POOL_PARTICLE_COUNT, target);

    for (; maskedCount < limit; maskedCount += 1) {
      const offset = maskedCount * 2;
      const longitude = geoCoordinates[offset];
      const latitude = geoCoordinates[offset + 1];
      const isLand = pointOnLand(longitude, latitude, landPolygons);
      landMask[maskedCount] = isLand ? 1 : 0;
      koreaMask[maskedCount] = isLand && inKorea(longitude, latitude) ? 1 : 0;
    }
  }

  function createSpherePoints(count, radius) {
    const positions = new Float32Array(count * 3);
    const geoCoordinates = new Float32Array(count * 2);

    for (let index = 0; index < count; index += 1) {
      const longitudeSeed = pseudoRandom(index * 3 + 1);
      const latitudeSeed = pseudoRandom(index * 3 + 2);
      const longitude = Math.PI * 2 * longitudeSeed;
      const latitude = Math.acos(2 * latitudeSeed - 1);
      const offset = index * 3;

      positions[offset] = radius * Math.sin(latitude) * Math.cos(longitude);
      positions[offset + 1] = radius * Math.sin(latitude) * Math.sin(longitude);
      positions[offset + 2] = radius * Math.cos(latitude);

      const coordinateOffset = index * 2;
      geoCoordinates[coordinateOffset] =
        (Math.atan2(positions[offset + 2], positions[offset]) * 180) / Math.PI;
      geoCoordinates[coordinateOffset + 1] =
        (-Math.asin(positions[offset + 1] / radius) * 180) / Math.PI;
    }

    return { positions, geoCoordinates };
  }

  function createParticleShades(count) {
    const output = new Uint8Array(count);

    for (let index = 0; index < count; index += 1) {
      const variationSeed = Math.sin((index + 1) * 999.123) * 43758.5453;
      const normalized = variationSeed - Math.floor(variationSeed);
      output[index] = Math.min(
        SHADE_BUCKET_COUNT - 1,
        Math.floor(normalized * SHADE_BUCKET_COUNT),
      );
    }

    return output;
  }

  function resize() {
    const bounds = root.getBoundingClientRect();
    const dpr = clamp(window.devicePixelRatio || 1, 1, MAX_DPR);
    viewport.width = Math.max(1, Math.floor(bounds.width * dpr));
    viewport.height = Math.max(1, Math.floor(bounds.height * dpr));
    viewport.dpr = dpr;

    if (canvas.width !== viewport.width || canvas.height !== viewport.height) {
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      particleBuffer.width = viewport.width;
      particleBuffer.height = viewport.height;
    }
  }

  function reset() {
    state.yaw = INITIAL_YAW;
    state.pitch = INITIAL_PITCH;
    state.zoom = INITIAL_ZOOM;
    state.autoRotation = 0;
  }

  function setZoom(delta) {
    state.zoom = clamp(state.zoom + delta, MIN_ZOOM, MAX_ZOOM);
  }

  function render(now) {
    resize();

    const elapsed = Math.min(0.05, (now - state.previousTime) / 1000);
    state.previousTime = now;

    if (!reducedMotion.matches) {
      state.autoRotation += elapsed * ROTATION_SPEED;
    }

    const fadeAlpha = 1 - (1 - clamp(MOTION_TRAIL, 0, 0.98)) * 0.9;
    context.fillStyle = `rgba(0, 0, 0, ${fadeAlpha})`;
    context.fillRect(0, 0, viewport.width, viewport.height);

    particleContext.clearRect(0, 0, viewport.width, viewport.height);

    const yaw = state.autoRotation + state.yaw;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(state.pitch);
    const sinPitch = Math.sin(state.pitch);
    const projectionScale =
      Math.min(viewport.width, viewport.height) * PROJECTION_MULTIPLIER;
    const pointRadius =
      PARTICLE_SIZE *
      viewport.dpr *
      POINT_RADIUS_MULTIPLIER *
      (INITIAL_ZOOM / state.zoom) ** ZOOM_SIZE_POWER;
    const paths = Array.from(
      { length: MATERIAL_COUNT * SHADE_BUCKET_COUNT * ALPHA_BUCKET_COUNT },
      () => new Path2D(),
    );
    const usedPaths = new Uint8Array(paths.length);
    const koreaBlink =
      KOREA_BLINK_FLOOR +
      (1 - KOREA_BLINK_FLOOR) *
        (0.5 + 0.5 * Math.sin((now / 1000) * KOREA_BLINK_SPEED));

    // Zooming in magnifies the sphere by INITIAL_ZOOM / zoom in each screen axis, so
    // matching the original dot density needs the square of that many points.
    const wantedCount = Math.min(
      POOL_PARTICLE_COUNT,
      Math.round(BASE_PARTICLE_COUNT * (INITIAL_ZOOM / state.zoom) ** 2),
    );

    if (maskedCount < wantedCount) {
      buildMasks(Math.min(wantedCount, maskedCount + MASK_CHUNK));
    }

    const activeCount = Math.min(maskedCount, wantedCount);
    const fadeStart = activeCount * (1 - LOD_FADE_RATIO);

    for (let index = 0; index < activeCount; index += 1) {
      const offset = index * 3;
      const sourceX = points[offset];
      const sourceY = points[offset + 1];
      const sourceZ = points[offset + 2];

      const rotatedX = sourceX * cosYaw + sourceZ * sinYaw;
      const yawDepth = -sourceX * sinYaw + sourceZ * cosYaw;
      const rotatedY = sourceY * cosPitch - yawDepth * sinPitch;
      const surfaceDepth = sourceY * sinPitch + yawDepth * cosPitch;
      const depth = surfaceDepth + state.zoom;

      if (depth <= NEAR_CLIP) {
        continue;
      }

      const screenX = (rotatedX * projectionScale) / depth + viewport.width / 2;
      const screenY = (rotatedY * projectionScale) / depth + viewport.height / 2;
      const depthRadius =
        pointRadius *
        (DEPTH_SIZE_BASE +
          DEPTH_SIZE_RANGE / (DEPTH_SIZE_OFFSET + depth * DEPTH_SIZE_SCALE));
      const isLand = landMask[index] === 1;
      const isKorea = koreaMask[index] === 1;
      const geographicLatitude = geoCoordinates[index * 2 + 1];
      const southernPolarFactor =
        geographicLatitude < SOUTHERN_POLAR_START
          ? clamp(
              (geographicLatitude - SOUTHERN_POLAR_END) /
                (SOUTHERN_POLAR_START - SOUTHERN_POLAR_END),
              0,
              1,
            )
          : 1;
      const radius =
        depthRadius *
        (isKorea
          ? KOREA_POINT_SCALE
          : isLand
            ? LAND_POINT_SCALE * (0.55 + southernPolarFactor * 0.45)
            : OCEAN_POINT_SCALE);
      const frontness = clamp(
        (-surfaceDepth / SPHERE_RADIUS + 1) / 2,
        0,
        1,
      );
      const baseAlpha = isLand
        ? (LAND_ALPHA_BASE + LAND_ALPHA_RANGE * frontness ** LAND_ALPHA_POWER) *
          southernPolarFactor
        : (OCEAN_ALPHA_BASE + OCEAN_ALPHA_RANGE * frontness ** OCEAN_ALPHA_POWER) *
          southernPolarFactor;
      const lodFade =
        index < fadeStart
          ? 1
          : clamp((activeCount - index) / (activeCount - fadeStart), 0, 1);
      const alpha = (isKorea ? baseAlpha * koreaBlink : baseAlpha) * lodFade;

      if (
        screenX < -radius ||
        screenX > viewport.width + radius ||
        screenY < -radius ||
        screenY > viewport.height + radius
      ) {
        continue;
      }

      const alphaBucket = Math.round(alpha * (ALPHA_BUCKET_COUNT - 1));

      if (alphaBucket === 0) {
        continue;
      }

      const materialBucket = isKorea ? 2 : isLand ? 1 : 0;
      const pathIndex =
        (materialBucket * SHADE_BUCKET_COUNT + shadeBuckets[index]) *
          ALPHA_BUCKET_COUNT +
        alphaBucket;
      const path = paths[pathIndex];
      path.moveTo(screenX + radius, screenY);
      path.arc(screenX, screenY, radius, 0, Math.PI * 2);
      usedPaths[pathIndex] = 1;
    }

    const shadeStep = COLOR_VARIATION * 255;

    for (let material = 0; material < MATERIAL_COUNT; material += 1) {
      const baseColor = materialColors[material];

      for (let shade = 0; shade < SHADE_BUCKET_COUNT; shade += 1) {
        const shadeOffset = (shade - 1) * shadeStep;

        for (let alpha = 1; alpha < ALPHA_BUCKET_COUNT; alpha += 1) {
          const pathIndex =
            (material * SHADE_BUCKET_COUNT + shade) * ALPHA_BUCKET_COUNT +
            alpha;

          if (!usedPaths[pathIndex]) {
            continue;
          }

          particleContext.fillStyle = `rgba(${clamp(baseColor.r + shadeOffset, 0, 255)}, ${clamp(baseColor.g + shadeOffset, 0, 255)}, ${clamp(baseColor.b + shadeOffset, 0, 255)}, ${alpha / (ALPHA_BUCKET_COUNT - 1)})`;
          particleContext.fill(paths[pathIndex]);
        }
      }
    }

    context.save();
    context.globalCompositeOperation = "lighter";
    context.filter = `blur(${BLOOM_BLUR * viewport.dpr}px)`;
    context.globalAlpha = clamp(0.15 + BLOOM_STRENGTH * 0.45, 0, 1);
    context.drawImage(particleBuffer, 0, 0);
    context.filter = "none";
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    context.drawImage(particleBuffer, 0, 0);
    context.restore();

    requestAnimationFrame(render);
  }

  root.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".framer-badge")) {
      return;
    }

    root.setPointerCapture(event.pointerId);
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.pointerX = event.clientX;
    state.pointerY = event.clientY;
    root.classList.add("is-dragging");
    root.focus({ preventScroll: true });
  });

  root.addEventListener("pointermove", (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) {
      return;
    }

    const deltaX = event.clientX - state.pointerX;
    const deltaY = event.clientY - state.pointerY;
    state.pointerX = event.clientX;
    state.pointerY = event.clientY;
    state.yaw -= deltaX * DRAG_SENSITIVITY;
    state.pitch = clamp(
      state.pitch + deltaY * DRAG_SENSITIVITY,
      -Math.PI / 2 + 0.01,
      Math.PI / 2 - 0.01,
    );
  });

  function endDrag(event) {
    if (event.pointerId !== state.pointerId) {
      return;
    }

    state.dragging = false;
    state.pointerId = null;
    root.classList.remove("is-dragging");

    if (root.hasPointerCapture(event.pointerId)) {
      root.releasePointerCapture(event.pointerId);
    }
  }

  root.addEventListener("pointerup", endDrag);
  root.addEventListener("pointercancel", endDrag);

  root.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      setZoom(Math.sign(event.deltaY) * WHEEL_STEP);
    },
    { passive: false },
  );

  root.addEventListener("dblclick", (event) => {
    if (!event.target.closest(".framer-badge")) {
      reset();
    }
  });

  root.addEventListener("keydown", (event) => {
    const keyActions = {
      ArrowLeft: () => {
        state.yaw += 0.12;
      },
      ArrowRight: () => {
        state.yaw -= 0.12;
      },
      ArrowUp: () => {
        state.pitch = clamp(state.pitch - 0.12, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
      },
      ArrowDown: () => {
        state.pitch = clamp(state.pitch + 0.12, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
      },
      "+": () => setZoom(-WHEEL_STEP),
      "=": () => setZoom(-WHEEL_STEP),
      "-": () => setZoom(WHEEL_STEP),
      "0": reset,
    };
    const action = keyActions[event.key];

    if (action) {
      event.preventDefault();
      action();
    }
  });

  requestAnimationFrame(render);
})();
