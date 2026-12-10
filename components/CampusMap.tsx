"use client";

import { CAMPUS_BUILDINGS, type CampusBuilding } from "@/lib/types";

interface CampusMapProps {
  selectedBuildingId: string;
  label?: string;
}

/**
 * Interactive Google Maps campus location preview using campus coordinates.
 */
export function CampusMap({
  selectedBuildingId,
  label = "Campus location map",
}: CampusMapProps) {
  const building: CampusBuilding =
    CAMPUS_BUILDINGS.find((b) => b.id === selectedBuildingId) ??
    CAMPUS_BUILDINGS[0];

  const coords = `${building.lat},${building.lng}`;
  const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(
    coords
  )}&z=17&output=embed`;
  const externalUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    coords
  )}`;

  return (
    <div className="map-card">
      <div className="map-head">
        <div>
          <strong>Google Maps · {building.name}</strong>
          <small>
            {building.lat.toFixed(4)}° N, {building.lng.toFixed(4)}° E
          </small>
        </div>
        <a
          className="btn outline map-link"
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in Maps ↗
        </a>
      </div>
      <iframe
        title={`${label}: ${building.name}`}
        src={embedUrl}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="map-frame"
      />
    </div>
  );
}
