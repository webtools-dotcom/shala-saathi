import { Router } from "express";
import { schools, rules } from "../lib/rules.js";
import { nearbySchools } from "../lib/distance.js";

const router = Router();

function isValidIndiaCoord(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 6 &&
    lat <= 37 &&
    lng >= 68 &&
    lng <= 98
  );
}

/**
 * Compute nearby schools and zone counts for a given home coordinate.
 * Exported for both the HTTP route and the chat agent tool.
 */
export function findSchools(lat, lng) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  const home = { lat: latNum, lng: lngNum };
  const ranked = nearbySchools(home, schools, rules);
  const counts = { "1km": 0, "3km": 0, far: 0 };

  for (const school of ranked) {
    counts[school.zone] = (counts[school.zone] || 0) + 1;
  }

  return { home, schools: ranked, counts };
}

router.get("/schools", (req, res) => {
  const rawLat = req.query.lat;
  const rawLng = req.query.lng;

  if (
    rawLat === undefined ||
    rawLng === undefined ||
    rawLat === "" ||
    rawLng === ""
  ) {
    return res
      .status(400)
      .json({ error: "Query parameters lat and lng are required." });
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);

  if (!isValidIndiaCoord(lat, lng)) {
    return res.status(400).json({
      error: "Coordinates must be valid numbers within India (lat 6..37, lng 68..98).",
    });
  }

  return res.json(findSchools(lat, lng));
});

export default router;
