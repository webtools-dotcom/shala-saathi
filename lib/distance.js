const EARTH_RADIUS_KM = 6371;

/**
 * Compute straight-line (great-circle) distance in kilometers between two coordinates.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Classify a distance in km into RTE distance zones based on rules.json.
 */
export function classify(km, rules) {
  const primary = rules?.distance?.primary_radius_km ?? 1;
  const secondary = rules?.distance?.secondary_radius_km ?? 3;
  if (km <= primary) return "1km";
  if (km <= secondary) return "3km";
  return "far";
}

/**
 * Return all schools annotated with rounded distanceKm and zone, sorted ascending by distance.
 */
export function nearbySchools(home, schools, rules) {
  return schools
    .map((school) => {
      const rawKm = haversineKm(home.lat, home.lng, school.lat, school.lng);
      return {
        school,
        rawKm,
        distanceKm: Math.round(rawKm * 100) / 100,
        zone: classify(rawKm, rules),
      };
    })
    .sort((a, b) => a.rawKm - b.rawKm)
    .map(({ school, distanceKm, zone }) => ({
      ...school,
      distanceKm,
      zone,
    }));
}
