// geolocation.js — browser GPS for startup position (with Thailand bounds check).
import { geoToWorld } from "./coords.js";

// P0-B1 (audit §5 "Start → Explore"): the Explore spawn. On the Chao Phraya
// at Pak Nam, just outside the VTR1 circle (10 NM around 13.765/100.538),
// at 75 m AMSL (under the Mavic's 90 m limit and clear of the advisor's 81 m
// "approaching" band) looking at the VTR1 wall ~1 km ahead, so the first
// frame shows the restricted-area hatching instead of starting inside it.
export const EXPLORE_SPAWN = Object.freeze({
  lat: 13.598, lon: 100.592, altM: 75,
  lookAt: { lat: 13.765, lon: 100.53833 },   // VTR1 centre
});

/** Yaw (rad; 0 = north, drone.teleport convention) from `from` toward `to`. */
export function yawToward(from, to) {
  const a = geoToWorld(from.lat, from.lon);
  const b = geoToWorld(to.lat, to.lon);
  return Math.atan2(-(b.x - a.x), -(b.z - a.z));
}

const TH_BOUNDS = { latMin: 5.0, latMax: 21.0, lonMin: 97.0, lonMax: 106.5 };

function inThailand(lat, lon) {
  return lat >= TH_BOUNDS.latMin && lat <= TH_BOUNDS.latMax &&
    lon >= TH_BOUNDS.lonMin && lon <= TH_BOUNDS.lonMax;
}

/**
 * Resolve startup lat/lon from browser geolocation when permitted.
 * Falls back to EXPLORE_SPAWN if denied, unavailable, or outside Thailand.
 */
export function getStartLocation() {
  return new Promise((resolve) => {
    const fallback = () => resolve({
      lat: EXPLORE_SPAWN.lat,
      lon: EXPLORE_SPAWN.lon,
      altM: EXPLORE_SPAWN.altM,
      yaw: yawToward(EXPLORE_SPAWN, EXPLORE_SPAWN.lookAt),
      source: "default",
    });

    if (!navigator.geolocation) {
      fallback();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        if (!inThailand(lat, lon)) {
          fallback();
          return;
        }
        const altM = Number.isFinite(pos.coords.altitude)
          ? Math.max(pos.coords.altitude, 50)
          : 200;
        resolve({ lat, lon, altM, source: "gps" });
      },
      () => fallback(),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 120_000 },
    );
  });
}
