import type { CampusLocation } from "../types.js";

/**
 * Demo campus coordinates. Replace with Google Maps Geocoding / Places in
 * production; the matching maths only needs lat/lng + a stable name.
 */
export const CAMPUS_LOCATIONS: Record<string, CampusLocation> = {
  Library: { name: "Library", lat: 12.9716, lng: 77.5946 },
  Canteen: { name: "Canteen", lat: 12.9813, lng: 77.5946 },
  "Main Gate": { name: "Main Gate", lat: 12.968, lng: 77.592 },
  "Hostel A": { name: "Hostel A", lat: 12.977, lng: 77.6 },
  "Hostel B": { name: "Hostel B", lat: 12.978, lng: 77.601 },
  "CS Block": { name: "CS Block", lat: 12.9735, lng: 77.596 },
  "Sports Complex": { name: "Sports Complex", lat: 12.969, lng: 77.599 }
};

export const LOCATION_NAMES = Object.keys(CAMPUS_LOCATIONS);

export const DROP_OFF_DESKS = [
  "Main Security Desk",
  "Library Help Desk"
] as const;

export function resolveLocation(input: string): CampusLocation | undefined {
  const needle = input.trim().toLowerCase();
  const key = LOCATION_NAMES.find((name) => name.toLowerCase() === needle);
  return key ? CAMPUS_LOCATIONS[key] : undefined;
}
