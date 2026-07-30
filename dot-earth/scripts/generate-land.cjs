const fs = require("node:fs");
const path = require("node:path");
const topojson = require("topojson-client");
const topology = require("world-atlas/land-110m.json");

const outputPath = path.resolve(__dirname, "..", "assets", "land-110m.js");
const land = topojson.feature(topology, topology.objects.land);
const geometry = land.features[0].geometry;
const output = {
  type: geometry.type,
  coordinates: geometry.coordinates,
};

fs.writeFileSync(
  outputPath,
  `window.__LAND_GEOMETRY__=${JSON.stringify(output)};\n`,
);
