const COLUMN_COUNT = 25;
const WAVE_DURATION_MS = 1500;

const curtain = document.querySelector(".pixel-curtain");
const grid = document.querySelector(".pixel-curtain__grid");
const replayButton = document.querySelector(".replay");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let resizeFrame = 0;

function buildPixelGrid() {
  const cellSize = window.innerWidth / COLUMN_COUNT;
  const rowCount = Math.ceil(window.innerHeight / cellSize);
  const centerColumn = (COLUMN_COUNT - 1) / 2;
  const centerRow = (rowCount - 1) / 2;
  const maxDistance = Math.hypot(centerColumn, centerRow);
  const fragment = document.createDocumentFragment();

  for (let row = 0; row < rowCount; row += 1) {
    for (let column = 0; column < COLUMN_COUNT; column += 1) {
      const element = document.createElement("div");
      const distance = Math.hypot(
        column - centerColumn,
        row - centerRow
      );
      const delay = Math.round(
        (distance / maxDistance) * WAVE_DURATION_MS
      );

      element.className = "pixel-curtain__pixel";
      element.style.setProperty("--pixel-delay", `${delay}ms`);
      fragment.append(element);
    }
  }

  grid.style.gridTemplateRows = `repeat(${rowCount}, 1fr)`;
  grid.replaceChildren(fragment);
  curtain.classList.add("is-ready");
}

function playReveal() {
  if (reduceMotion.matches) {
    curtain.classList.remove("is-running");
    return;
  }

  curtain.classList.remove("is-running");
  void curtain.offsetWidth;
  curtain.classList.add("is-running");
}

function rebuildAfterResize() {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    buildPixelGrid();
    playReveal();
  });
}

replayButton.addEventListener("click", () => {
  buildPixelGrid();
  playReveal();
});

window.addEventListener("resize", rebuildAfterResize, { passive: true });
reduceMotion.addEventListener("change", () => {
  buildPixelGrid();
  playReveal();
});

buildPixelGrid();
requestAnimationFrame(() => requestAnimationFrame(playReveal));
