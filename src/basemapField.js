// basemapField.js — the "own map tiles" setting (ADR-0003) and the footer
// attribution. Mounted from main.js, next to the other ground-layer options.
import {
  getBasemapSettings, setBasemapSettings, onBasemapChange,
  parseTileTemplate, attributionText,
} from "./basemap.js";
import { isolateTyping } from "./textField.js";

const HINT = "Blank = built-in basemap, no map service contacted.";

export function mountBasemapField({ anchor, attribution }) {
  const showAttribution = () => {
    if (attribution) attribution.textContent = attributionText(getBasemapSettings());
  };
  showAttribution();
  onBasemapChange(showAttribution);
  if (!anchor) return;

  const box = document.createElement("div");
  box.id = "basemapField";
  box.innerHTML = `
    <label class="opt">Own map tiles
      <input type="url" id="optTileUrl" spellcheck="false" placeholder="https://…/{z}/{x}/{y}.png" />
    </label>
    <label class="opt">Tile credit
      <input type="text" id="optTileCredit" placeholder="as your provider requires" />
    </label>
    <div id="optTileStatus" class="opt" style="opacity:.75;font-size:11px"></div>`;
  anchor.after(box);

  const url = box.querySelector("#optTileUrl");
  const credit = box.querySelector("#optTileCredit");
  const status = box.querySelector("#optTileStatus");
  const saved = getBasemapSettings();
  url.value = saved.tileUrl;
  credit.value = saved.attribution;
  status.textContent = saved.tileUrl ? "Using your tile service." : HINT;
  isolateTyping(url);
  isolateTyping(credit);

  url.addEventListener("change", () => {
    const value = url.value.trim();
    if (value && !parseTileTemplate(value)) {
      status.textContent = "Needs an http(s) URL containing {z}, {x} and {y}.";
      return;
    }
    setBasemapSettings({ tileUrl: value });
    status.textContent = value ? "Using your tile service." : HINT;
  });
  credit.addEventListener("change", () => setBasemapSettings({ attribution: credit.value }));
}
