(() => {
  "use strict";

  const PARTICLE_COUNT = 8_000;
  const SPHERE_RADIUS = 1.5;
  const PARTICLE_SIZE = 0.035;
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

  if (!root || !context || !particleContext) {
    return;
  }

  const landGeometry = window.__LAND_GEOMETRY__;

  if (!landGeometry) {
    throw new Error("Land geometry was not loaded.");
  }

  const landPolygons = prepareLandPolygons(landGeometry);
  const sphere = createSpherePoints(PARTICLE_COUNT, SPHERE_RADIUS);
  const points = sphere.positions;
  const landMask = createLandMask(sphere.geoCoordinates, landPolygons);
  const shadeBuckets = createParticleShades(PARTICLE_COUNT);
  const viewport = { width: 1, height: 1, dpr: 1 };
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

  function prepareLandPolygons(geometry) {
    const polygons =
      geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];

    return polygons.map((rings) => {
      const outer = rings[0];
      const longitudes = outer.map((point) => point[0]);
      const latitudes = outer.map((point) => point[1]);

      return {
        rings,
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
        longitude < polygon.minimumLongitude ||
        longitude > polygon.maximumLongitude ||
        latitude < polygon.minimumLatitude ||
        latitude > polygon.maximumLatitude
      ) {
        continue;
      }

      if (!pointInRing(longitude, latitude, polygon.rings[0])) {
        continue;
      }

      const insideHole = polygon.rings
        .slice(1)
        .some((ring) => pointInRing(longitude, latitude, ring));

      if (!insideHole) {
        return true;
      }
    }

    return false;
  }

  function createLandMask(coordinates, polygons) {
    const output = new Uint8Array(PARTICLE_COUNT);

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
      const offset = index * 2;
      output[index] = pointOnLand(
        coordinates[offset],
        coordinates[offset + 1],
        polygons,
      )
        ? 1
        : 0;
    }

    return output;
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
    const pointRadius = PARTICLE_SIZE * viewport.dpr * POINT_RADIUS_MULTIPLIER;
    const paths = Array.from(
      { length: 2 * SHADE_BUCKET_COUNT * ALPHA_BUCKET_COUNT },
      () => new Path2D(),
    );
    const usedPaths = new Uint8Array(paths.length);

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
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
      const geographicLatitude = sphere.geoCoordinates[index * 2 + 1];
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
        (isLand
          ? LAND_POINT_SCALE * (0.55 + southernPolarFactor * 0.45)
          : OCEAN_POINT_SCALE);
      const frontness = clamp(
        (-surfaceDepth / SPHERE_RADIUS + 1) / 2,
        0,
        1,
      );
      const alpha = isLand
        ? (LAND_ALPHA_BASE + LAND_ALPHA_RANGE * frontness ** LAND_ALPHA_POWER) *
          southernPolarFactor
        : (OCEAN_ALPHA_BASE + OCEAN_ALPHA_RANGE * frontness ** OCEAN_ALPHA_POWER) *
          southernPolarFactor;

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

      const materialBucket = isLand ? 1 : 0;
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

    for (let material = 0; material < 2; material += 1) {
      const baseColor = material === 1 ? landColor : oceanColor;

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
    state.yaw += deltaX * DRAG_SENSITIVITY;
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
        state.yaw -= 0.12;
      },
      ArrowRight: () => {
        state.yaw += 0.12;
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
