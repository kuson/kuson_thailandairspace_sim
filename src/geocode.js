// geocode.js — lat/lon → Province for the HUD place label. Entirely offline:
// the position never leaves the browser.
import { isProvinceDataReady, loadProvinceData, provinceAt } from "./provinceLookup.js";

function resultFor(lat, lon) {
  const province = provinceAt(lat, lon) || "—";
  return { province, label: province };
}

/**
 * Returns the result at once when the province data is loaded; otherwise
 * returns null, loads it, and calls onUpdate when done.
 */
export function lookupAdmin(lat, lon, onUpdate) {
  if (isProvinceDataReady()) return resultFor(lat, lon);
  loadProvinceData()
    .then(() => onUpdate?.(resultFor(lat, lon)))
    .catch((err) => console.warn("[provinces] lookup unavailable", err));
  return null;
}
