import { haversineDistanceKm } from '../data/singaporeTransitData';
import {
  LightningStrike,
  RainCell,
  RainSeverity,
  WeatherScenarioId,
  WeatherSnapshot,
} from '../types/transit';

/**
 * API INTEGRATION POINT (NEA / data.gov.sg):
 * Replace `getWeatherSnapshot` with live fetch calls to:
 * - https://api-open.data.gov.sg/v2/real-time/api/rainfall
 * - https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast
 * - https://api-open.data.gov.sg/v2/real-time/api/wind-speed
 */

export const WEATHER_SCENARIOS: {
  id: WeatherScenarioId;
  label: string;
  description: string;
}[] = [
  {
    id: 'nea_live',
    label: 'Live NEA Stations',
    description: 'Real-time 5-minute rainfall telemetry from NEA stations (data.gov.sg)',
  },
  {
    id: 'live_monsoon',
    label: 'Northeast Monsoon Showers',
    description: 'Heavy rain cells over Central, Bugis & Paya Lebar corridors',
  },
  {
    id: 'west_squall',
    label: 'West Coast Squall',
    description: 'Thundery showers across Jurong East, Clementi & Kent Ridge',
  },
  {
    id: 'cbd_drizzle',
    label: 'CBD & Orchard Rain',
    description: 'Passing moderate rain in Orchard, Marina Bay & Raffles Place',
  },
  {
    id: 'dry_clear',
    label: 'Fair & Dry Island-Wide',
    description: 'Clear skies across all regions (0.0 mm/hr)',
  },
];

const BASE_SCENARIOS: Record<
  Exclude<WeatherScenarioId, 'nea_live'>,
  {
    islandSummary: string;
    windSummary: string;
    cells: RainCell[];
  }
> = {
  live_monsoon: {
    islandSummary:
      'Moderate to heavy afternoon thundery showers across Central and Eastern Singapore. Sheltered linkways strongly advised around Orchard, Bugis, and Paya Lebar.',
    windSummary: 'NE 18 km/h · Gusts up to 34 km/h',
    cells: [
      {
        id: 'rc_orchard',
        areaName: 'Orchard / Tanglin',
        region: 'Central',
        lat: 1.305,
        lng: 103.831,
        radiusKm: 3.1,
        rainfallMmHr: 28.4,
        severity: 'heavy',
        forecast2Hr: 'Thundery Showers',
        windKmh: 21,
        windDirection: 'NE',
        lightningRisk: true,
      },
      {
        id: 'rc_bugis',
        areaName: 'Bugis / Kallang',
        region: 'Central',
        lat: 1.302,
        lng: 103.861,
        radiusKm: 3.4,
        rainfallMmHr: 36.2,
        severity: 'thundery',
        forecast2Hr: 'Heavy Thundery Showers',
        windKmh: 24,
        windDirection: 'NE',
        lightningRisk: true,
      },
      {
        id: 'rc_marina',
        areaName: 'Marina Bay / CBD',
        region: 'Central',
        lat: 1.281,
        lng: 103.854,
        radiusKm: 2.8,
        rainfallMmHr: 19.6,
        severity: 'moderate',
        forecast2Hr: 'Moderate Rain',
        windKmh: 22,
        windDirection: 'NE',
        lightningRisk: false,
      },
      {
        id: 'rc_paya_lebar',
        areaName: 'Paya Lebar / Geylang',
        region: 'East',
        lat: 1.318,
        lng: 103.894,
        radiusKm: 3.8,
        rainfallMmHr: 24.8,
        severity: 'heavy',
        forecast2Hr: 'Heavy Showers',
        windKmh: 19,
        windDirection: 'NE',
        lightningRisk: true,
      },
      {
        id: 'rc_tampines',
        areaName: 'Tampines / Pasir Ris',
        region: 'East',
        lat: 1.354,
        lng: 103.944,
        radiusKm: 4.0,
        rainfallMmHr: 12.2,
        severity: 'moderate',
        forecast2Hr: 'Passing Showers',
        windKmh: 17,
        windDirection: 'ENE',
        lightningRisk: false,
      },
      {
        id: 'rc_changi',
        areaName: 'Changi',
        region: 'East',
        lat: 1.357,
        lng: 103.987,
        radiusKm: 3.5,
        rainfallMmHr: 5.4,
        severity: 'light',
        forecast2Hr: 'Light Rain',
        windKmh: 20,
        windDirection: 'ENE',
        lightningRisk: false,
      },
      {
        id: 'rc_bishan',
        areaName: 'Bishan / Toa Payoh',
        region: 'Central',
        lat: 1.348,
        lng: 103.849,
        radiusKm: 3.3,
        rainfallMmHr: 14.5,
        severity: 'moderate',
        forecast2Hr: 'Showers',
        windKmh: 16,
        windDirection: 'NE',
        lightningRisk: false,
      },
      {
        id: 'rc_amk',
        areaName: 'Ang Mo Kio / Serangoon',
        region: 'North-East',
        lat: 1.366,
        lng: 103.861,
        radiusKm: 3.5,
        rainfallMmHr: 7.8,
        severity: 'light',
        forecast2Hr: 'Light Showers',
        windKmh: 15,
        windDirection: 'NE',
        lightningRisk: false,
      },
      {
        id: 'rc_woodlands',
        areaName: 'Woodlands',
        region: 'North',
        lat: 1.436,
        lng: 103.786,
        radiusKm: 3.8,
        rainfallMmHr: 1.2,
        severity: 'light',
        forecast2Hr: 'Cloudy / Drizzle',
        windKmh: 13,
        windDirection: 'NNE',
        lightningRisk: false,
      },
      {
        id: 'rc_jurong',
        areaName: 'Jurong East',
        region: 'West',
        lat: 1.333,
        lng: 103.742,
        radiusKm: 4.0,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Cloudy',
        windKmh: 14,
        windDirection: 'NE',
        lightningRisk: false,
      },
      {
        id: 'rc_clementi',
        areaName: 'Clementi / Kent Ridge',
        region: 'West',
        lat: 1.304,
        lng: 103.776,
        radiusKm: 3.5,
        rainfallMmHr: 3.6,
        severity: 'light',
        forecast2Hr: 'Light Rain',
        windKmh: 15,
        windDirection: 'NE',
        lightningRisk: false,
      },
      {
        id: 'rc_harbourfront',
        areaName: 'HarbourFront / Sentosa',
        region: 'Central',
        lat: 1.264,
        lng: 103.822,
        radiusKm: 3.0,
        rainfallMmHr: 11.4,
        severity: 'moderate',
        forecast2Hr: 'Passing Showers',
        windKmh: 19,
        windDirection: 'NE',
        lightningRisk: false,
      },
    ],
  },
  west_squall: {
    islandSummary:
      'Active Sumatra squall moving inland from the west coast. Intense downpour over Jurong East, Clementi, and NUS Kent Ridge; East remains mostly dry.',
    windSummary: 'WSW 26 km/h · Squall Gusts 46 km/h',
    cells: [
      {
        id: 'rc_jurong',
        areaName: 'Jurong East',
        region: 'West',
        lat: 1.333,
        lng: 103.742,
        radiusKm: 4.6,
        rainfallMmHr: 44.8,
        severity: 'thundery',
        forecast2Hr: 'Heavy Thundery Squall',
        windKmh: 32,
        windDirection: 'WSW',
        lightningRisk: true,
      },
      {
        id: 'rc_clementi',
        areaName: 'Clementi / Kent Ridge',
        region: 'West',
        lat: 1.304,
        lng: 103.776,
        radiusKm: 4.1,
        rainfallMmHr: 38.5,
        severity: 'thundery',
        forecast2Hr: 'Heavy Thundery Showers',
        windKmh: 28,
        windDirection: 'WSW',
        lightningRisk: true,
      },
      {
        id: 'rc_harbourfront',
        areaName: 'HarbourFront / Sentosa',
        region: 'Central',
        lat: 1.264,
        lng: 103.822,
        radiusKm: 3.4,
        rainfallMmHr: 22.0,
        severity: 'heavy',
        forecast2Hr: 'Heavy Rain',
        windKmh: 25,
        windDirection: 'SW',
        lightningRisk: true,
      },
      {
        id: 'rc_woodlands',
        areaName: 'Woodlands',
        region: 'North',
        lat: 1.436,
        lng: 103.786,
        radiusKm: 4.0,
        rainfallMmHr: 18.4,
        severity: 'moderate',
        forecast2Hr: 'Moderate Showers',
        windKmh: 21,
        windDirection: 'SW',
        lightningRisk: false,
      },
      {
        id: 'rc_orchard',
        areaName: 'Orchard / Tanglin',
        region: 'Central',
        lat: 1.305,
        lng: 103.831,
        radiusKm: 3.1,
        rainfallMmHr: 14.2,
        severity: 'moderate',
        forecast2Hr: 'Showers Spreading East',
        windKmh: 19,
        windDirection: 'WSW',
        lightningRisk: false,
      },
      {
        id: 'rc_marina',
        areaName: 'Marina Bay / CBD',
        region: 'Central',
        lat: 1.281,
        lng: 103.854,
        radiusKm: 2.9,
        rainfallMmHr: 8.6,
        severity: 'light',
        forecast2Hr: 'Light Rain',
        windKmh: 18,
        windDirection: 'SW',
        lightningRisk: false,
      },
      {
        id: 'rc_bugis',
        areaName: 'Bugis / Kallang',
        region: 'Central',
        lat: 1.302,
        lng: 103.861,
        radiusKm: 3.0,
        rainfallMmHr: 6.4,
        severity: 'light',
        forecast2Hr: 'Light Rain',
        windKmh: 16,
        windDirection: 'SW',
        lightningRisk: false,
      },
      {
        id: 'rc_bishan',
        areaName: 'Bishan / Toa Payoh',
        region: 'Central',
        lat: 1.348,
        lng: 103.849,
        radiusKm: 3.2,
        rainfallMmHr: 7.2,
        severity: 'light',
        forecast2Hr: 'Cloudy with Rain',
        windKmh: 16,
        windDirection: 'WSW',
        lightningRisk: false,
      },
      {
        id: 'rc_amk',
        areaName: 'Ang Mo Kio / Serangoon',
        region: 'North-East',
        lat: 1.366,
        lng: 103.861,
        radiusKm: 3.2,
        rainfallMmHr: 3.1,
        severity: 'light',
        forecast2Hr: 'Cloudy',
        windKmh: 14,
        windDirection: 'SW',
        lightningRisk: false,
      },
      {
        id: 'rc_paya_lebar',
        areaName: 'Paya Lebar / Geylang',
        region: 'East',
        lat: 1.318,
        lng: 103.894,
        radiusKm: 3.2,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Overcast',
        windKmh: 13,
        windDirection: 'SW',
        lightningRisk: false,
      },
      {
        id: 'rc_tampines',
        areaName: 'Tampines / Pasir Ris',
        region: 'East',
        lat: 1.354,
        lng: 103.944,
        radiusKm: 3.5,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Cloudy',
        windKmh: 12,
        windDirection: 'SW',
        lightningRisk: false,
      },
      {
        id: 'rc_changi',
        areaName: 'Changi',
        region: 'East',
        lat: 1.357,
        lng: 103.987,
        radiusKm: 3.5,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Partly Cloudy',
        windKmh: 14,
        windDirection: 'S',
        lightningRisk: false,
      },
    ],
  },
  cbd_drizzle: {
    islandSummary:
      'Localized afternoon convective shower anchored over Orchard, Marina Bay, and Bugis. Outer heartland towns remain largely dry.',
    windSummary: 'SSE 12 km/h · Light Variable Breeze',
    cells: [
      {
        id: 'rc_orchard',
        areaName: 'Orchard / Tanglin',
        region: 'Central',
        lat: 1.305,
        lng: 103.831,
        radiusKm: 2.9,
        rainfallMmHr: 16.8,
        severity: 'moderate',
        forecast2Hr: 'Moderate Rain',
        windKmh: 12,
        windDirection: 'SSE',
        lightningRisk: false,
      },
      {
        id: 'rc_marina',
        areaName: 'Marina Bay / CBD',
        region: 'Central',
        lat: 1.281,
        lng: 103.854,
        radiusKm: 3.0,
        rainfallMmHr: 21.4,
        severity: 'heavy',
        forecast2Hr: 'Brief Heavy Rain',
        windKmh: 14,
        windDirection: 'SSE',
        lightningRisk: false,
      },
      {
        id: 'rc_bugis',
        areaName: 'Bugis / Kallang',
        region: 'Central',
        lat: 1.302,
        lng: 103.861,
        radiusKm: 2.7,
        rainfallMmHr: 11.5,
        severity: 'moderate',
        forecast2Hr: 'Showers',
        windKmh: 12,
        windDirection: 'SSE',
        lightningRisk: false,
      },
      {
        id: 'rc_harbourfront',
        areaName: 'HarbourFront / Sentosa',
        region: 'Central',
        lat: 1.264,
        lng: 103.822,
        radiusKm: 2.8,
        rainfallMmHr: 4.5,
        severity: 'light',
        forecast2Hr: 'Light Drizzle',
        windKmh: 13,
        windDirection: 'S',
        lightningRisk: false,
      },
      {
        id: 'rc_bishan',
        areaName: 'Bishan / Toa Payoh',
        region: 'Central',
        lat: 1.348,
        lng: 103.849,
        radiusKm: 3.0,
        rainfallMmHr: 2.4,
        severity: 'light',
        forecast2Hr: 'Light Drizzle',
        windKmh: 11,
        windDirection: 'SSE',
        lightningRisk: false,
      },
      {
        id: 'rc_paya_lebar',
        areaName: 'Paya Lebar / Geylang',
        region: 'East',
        lat: 1.318,
        lng: 103.894,
        radiusKm: 3.0,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Cloudy',
        windKmh: 11,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_jurong',
        areaName: 'Jurong East',
        region: 'West',
        lat: 1.333,
        lng: 103.742,
        radiusKm: 3.5,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Partly Cloudy',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_clementi',
        areaName: 'Clementi / Kent Ridge',
        region: 'West',
        lat: 1.304,
        lng: 103.776,
        radiusKm: 3.2,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Partly Cloudy',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_amk',
        areaName: 'Ang Mo Kio / Serangoon',
        region: 'North-East',
        lat: 1.366,
        lng: 103.861,
        radiusKm: 3.2,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 11,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_woodlands',
        areaName: 'Woodlands',
        region: 'North',
        lat: 1.436,
        lng: 103.786,
        radiusKm: 3.5,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_tampines',
        areaName: 'Tampines / Pasir Ris',
        region: 'East',
        lat: 1.354,
        lng: 103.944,
        radiusKm: 3.5,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 12,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_changi',
        areaName: 'Changi',
        region: 'East',
        lat: 1.357,
        lng: 103.987,
        radiusKm: 3.5,
        rainfallMmHr: 0.0,
        severity: 'dry',
        forecast2Hr: 'Fair & Warm',
        windKmh: 13,
        windDirection: 'SE',
        lightningRisk: false,
      },
    ],
  },
  dry_clear: {
    islandSummary:
      'Fair and dry conditions across all Singapore regions. Zero outdoor rain exposure — routes optimize purely for travel time and distance.',
    windSummary: 'SE 11 km/h · Clear Visibility',
    cells: [
      {
        id: 'rc_orchard',
        areaName: 'Orchard / Tanglin',
        region: 'Central',
        lat: 1.305,
        lng: 103.831,
        radiusKm: 2.8,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 11,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_bugis',
        areaName: 'Bugis / Kallang',
        region: 'Central',
        lat: 1.302,
        lng: 103.861,
        radiusKm: 2.8,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 11,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_marina',
        areaName: 'Marina Bay / CBD',
        region: 'Central',
        lat: 1.281,
        lng: 103.854,
        radiusKm: 2.8,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair & Warm',
        windKmh: 12,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_paya_lebar',
        areaName: 'Paya Lebar / Geylang',
        region: 'East',
        lat: 1.318,
        lng: 103.894,
        radiusKm: 3.2,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 11,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_tampines',
        areaName: 'Tampines / Pasir Ris',
        region: 'East',
        lat: 1.354,
        lng: 103.944,
        radiusKm: 3.5,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 12,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_changi',
        areaName: 'Changi',
        region: 'East',
        lat: 1.357,
        lng: 103.987,
        radiusKm: 3.5,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 14,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_bishan',
        areaName: 'Bishan / Toa Payoh',
        region: 'Central',
        lat: 1.348,
        lng: 103.849,
        radiusKm: 3.2,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_amk',
        areaName: 'Ang Mo Kio / Serangoon',
        region: 'North-East',
        lat: 1.366,
        lng: 103.861,
        radiusKm: 3.2,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_woodlands',
        areaName: 'Woodlands',
        region: 'North',
        lat: 1.436,
        lng: 103.786,
        radiusKm: 3.5,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_jurong',
        areaName: 'Jurong East',
        region: 'West',
        lat: 1.333,
        lng: 103.742,
        radiusKm: 3.5,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 10,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_clementi',
        areaName: 'Clementi / Kent Ridge',
        region: 'West',
        lat: 1.304,
        lng: 103.776,
        radiusKm: 3.2,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 11,
        windDirection: 'SE',
        lightningRisk: false,
      },
      {
        id: 'rc_harbourfront',
        areaName: 'HarbourFront / Sentosa',
        region: 'Central',
        lat: 1.264,
        lng: 103.822,
        radiusKm: 3.0,
        rainfallMmHr: 0,
        severity: 'dry',
        forecast2Hr: 'Fair',
        windKmh: 12,
        windDirection: 'SE',
        lightningRisk: false,
      },
    ],
  },
};

export function classifyRainSeverity(mmHr: number): RainSeverity {
  if (mmHr < 0.5) return 'dry';
  if (mmHr < 10) return 'light';
  if (mmHr < 22) return 'moderate';
  if (mmHr < 34) return 'heavy';
  return 'thundery';
}

export function getWeatherSnapshot(
  scenarioId: WeatherScenarioId,
  forecastOffsetMin = 0
): WeatherSnapshot {
  const effectiveId = scenarioId === 'nea_live' ? 'live_monsoon' : scenarioId;
  const base = BASE_SCENARIOS[effectiveId];
  const scenarioMeta = WEATHER_SCENARIOS.find((s) => s.id === scenarioId) ?? WEATHER_SCENARIOS[0];

  // Subtle spatial drift & decay/intensification over forecastOffsetMin (for radar playback)
  const driftFactor = forecastOffsetMin / 60;
  const cells: RainCell[] = base.cells.map((cell, idx) => {
    if (forecastOffsetMin === 0 || scenarioId === 'dry_clear') {
      return { ...cell };
    }
    const latShift = scenarioId === 'west_squall' ? 0.008 * driftFactor : -0.01 * driftFactor;
    const lngShift = scenarioId === 'west_squall' ? 0.028 * driftFactor : -0.015 * driftFactor;
    const intensityMultiplier = Math.max(
      0.15,
      1 - driftFactor * 0.22 + Math.sin(idx + driftFactor * 2) * 0.14
    );
    const nextRain = Math.round(cell.rainfallMmHr * intensityMultiplier * 10) / 10;
    const severity = classifyRainSeverity(nextRain);
    return {
      ...cell,
      lat: cell.lat + latShift,
      lng: cell.lng + lngShift,
      rainfallMmHr: nextRain,
      severity,
      lightningRisk: nextRain >= 24,
    };
  });

  const maxRainfallMmHr = cells.reduce((max, c) => Math.max(max, c.rainfallMmHr), 0);

  return {
    scenarioId,
    scenarioLabel: scenarioMeta.label,
    updatedAtIso: new Date().toISOString(),
    islandSummary: base.islandSummary,
    maxRainfallMmHr,
    windSummary: base.windSummary,
    cells,
  };
}

export function sampleRainAtCoords(
  lat: number,
  lng: number,
  snapshot: WeatherSnapshot
): { rainfallMmHr: number; severity: RainSeverity; nearestArea: string } {
  if (snapshot.cells.length === 0) {
    return { rainfallMmHr: 0, severity: 'dry', nearestArea: 'Singapore' };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  let nearestArea = snapshot.cells[0].areaName;
  let minDist = Infinity;

  for (const cell of snapshot.cells) {
    const distKm = haversineDistanceKm({ lat, lng }, { lat: cell.lat, lng: cell.lng });
    if (distKm < minDist) {
      minDist = distKm;
      nearestArea = cell.areaName;
    }
    const influence = Math.max(0, 1 - distKm / (cell.radiusKm * 1.45));
    const weight = influence * influence + 0.02 / (distKm + 0.5);
    weightedSum += cell.rainfallMmHr * weight;
    weightTotal += weight;
  }

  const rainfallMmHr =
    weightTotal > 0 ? Math.round((weightedSum / weightTotal) * 10) / 10 : 0;

  return {
    rainfallMmHr,
    severity: classifyRainSeverity(rainfallMmHr),
    nearestArea,
  };
}

export const RAIN_INTENSITY_LEGEND = [
  { label: 'Drizzle', range: '0.5–3', hex: '#38bdf8' },
  { label: 'Light', range: '3–10', hex: '#22c55e' },
  { label: 'Moderate', range: '10–22', hex: '#eab308' },
  { label: 'Heavy', range: '22–35', hex: '#f97316' },
  { label: 'Very Heavy', range: '35–55', hex: '#ef4444' },
  { label: 'Intense', range: '55+', hex: '#a855f7' },
] as const;

export function getRainIntensityColorHex(mmHr: number): string {
  if (mmHr < 0.5) return '#94a3b8';
  if (mmHr < 3) return '#38bdf8';
  if (mmHr < 10) return '#22c55e';
  if (mmHr < 22) return '#eab308';
  if (mmHr < 35) return '#f97316';
  if (mmHr < 55) return '#ef4444';
  return '#a855f7';
}

interface DataGovStation {
  id: string;
  name: string;
  location?: { latitude?: number; longitude?: number };
}

interface DataGovReadingResponse {
  code?: number;
  data?: {
    stations?: DataGovStation[];
    readings?: Array<{
      timestamp?: string;
      data?: Array<{ stationId: string; value: number }>;
    }>;
  };
}

interface DataGovTwoHrResponse {
  code?: number;
  data?: {
    area_metadata?: Array<{
      name: string;
      label_location?: { latitude?: number; longitude?: number };
    }>;
    items?: Array<{
      timestamp?: string;
      forecasts?: Array<{ area: string; forecast: string }>;
    }>;
  };
}

interface DataGovLightningResponse {
  code?: number;
  data?: {
    records?: Array<{
      datetime?: string;
      item?: {
        readings?: Array<{
          location?: { latitude?: string | number; longitude?: string | number };
          text?: string;
          datetime?: string;
        }>;
      };
    }>;
  };
}

interface CompositeGovRainResponse {
  rainfall?: DataGovReadingResponse | null;
  twoHrForecast?: DataGovTwoHrResponse | null;
  windSpeed?: DataGovReadingResponse | null;
  windDirection?: DataGovReadingResponse | null;
  lightning?: DataGovLightningResponse | null;
  fetchedAtIso?: string;
}

function inferSingaporeRegion(
  lat: number,
  lng: number
): 'Central' | 'East' | 'West' | 'North' | 'North-East' {
  if (lng < 103.79) return 'West';
  if (lng > 103.89) return 'East';
  if (lat > 1.4) return 'North';
  if (lat > 1.35 && lng >= 103.85) return 'North-East';
  return 'Central';
}

function degreesToCompass(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return dirs[idx];
}

function estimateMmHrFromForecastText(forecast: string): number {
  const f = forecast.toLowerCase();
  if (f.includes('heavy thundery')) return 34.0;
  if (f.includes('thundery')) return 24.5;
  if (f.includes('heavy')) return 22.0;
  if (f.includes('moderate')) return 12.5;
  if (f.includes('passing showers')) return 6.5;
  if (f.includes('showers')) return 7.5;
  if (f.includes('light rain') || f.includes('light showers') || f.includes('drizzle')) return 2.4;
  return 0;
}

export async function fetchLiveRainfallSnapshot(): Promise<WeatherSnapshot | null> {
  try {
    const resp = await fetch('/api/rain?composite=1', {
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const composite = (await resp.json()) as CompositeGovRainResponse;

    const stations = composite.rainfall?.data?.stations ?? [];
    const latestRainReading = composite.rainfall?.data?.readings?.[0];
    const rainReadingMap = new Map<string, number>();
    if (latestRainReading && Array.isArray(latestRainReading.data)) {
      for (const entry of latestRainReading.data) {
        rainReadingMap.set(entry.stationId, entry.value);
      }
    }

    // Wind station mapping (NEA wind-speed is in knots -> * 1.852 for km/h)
    const windSpeedStations = composite.windSpeed?.data?.stations ?? [];
    const windSpeedValues = new Map<string, number>();
    for (const entry of composite.windSpeed?.data?.readings?.[0]?.data ?? []) {
      windSpeedValues.set(entry.stationId, entry.value);
    }
    const windDirValues = new Map<string, number>();
    for (const entry of composite.windDirection?.data?.readings?.[0]?.data ?? []) {
      windDirValues.set(entry.stationId, entry.value);
    }

    const findNearestWind = (lat: number, lng: number): { kmh: number; dir: string } => {
      let bestDist = Infinity;
      let bestId = '';
      for (const st of windSpeedStations) {
        const sLat = Number(st.location?.latitude);
        const sLng = Number(st.location?.longitude);
        if (!Number.isFinite(sLat) || !Number.isFinite(sLng)) continue;
        const d = haversineDistanceKm({ lat, lng }, { lat: sLat, lng: sLng });
        if (d < bestDist) {
          bestDist = d;
          bestId = st.id;
        }
      }
      const knots = windSpeedValues.get(bestId);
      const deg = windDirValues.get(bestId);
      return {
        kmh: Number.isFinite(knots) ? Math.round((knots as number) * 1.852) : 14,
        dir: Number.isFinite(deg) ? degreesToCompass(deg as number) : 'NE',
      };
    };

    // 2-hour area forecast mapping
    const areaMeta = composite.twoHrForecast?.data?.area_metadata ?? [];
    const areaForecastList = composite.twoHrForecast?.data?.items?.[0]?.forecasts ?? [];
    const areaForecastMap = new Map<string, string>();
    for (const f of areaForecastList) {
      areaForecastMap.set(f.area, f.forecast);
    }

    const areaPoints = areaMeta
      .map((a) => ({
        name: a.name,
        lat: Number(a.label_location?.latitude),
        lng: Number(a.label_location?.longitude),
        forecast: areaForecastMap.get(a.name) ?? 'Fair',
      }))
      .filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lng));

    const findNearestForecast = (lat: number, lng: number): string | null => {
      let bestDist = Infinity;
      let bestForecast: string | null = null;
      for (const ap of areaPoints) {
        const d = haversineDistanceKm({ lat, lng }, { lat: ap.lat, lng: ap.lng });
        if (d < bestDist) {
          bestDist = d;
          bestForecast = ap.forecast;
        }
      }
      return bestForecast;
    };

    // Lightning observations inside Singapore region
    const lightningStrikes: LightningStrike[] = [];
    for (const rec of composite.lightning?.data?.records ?? []) {
      for (const r of rec.item?.readings ?? []) {
        const lat = Number(r.location?.latitude);
        const lng = Number(r.location?.longitude);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= 1.15 &&
          lat <= 1.5 &&
          lng >= 103.55 &&
          lng <= 104.1
        ) {
          lightningStrikes.push({
            lat,
            lng,
            type: r.text ?? 'Lightning',
            datetime: r.datetime ?? rec.datetime ?? '',
          });
        }
      }
    }

    // 1. Primary cells from all live NEA rain gauges (5-min mm * 12 = mm/hr)
    const gaugeCells: RainCell[] = stations
      .map((station): RainCell | null => {
        const lat = Number(station.location?.latitude);
        const lng = Number(station.location?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const fiveMinMm = rainReadingMap.get(station.id) ?? 0;
        const mmHr = Math.round(fiveMinMm * 12 * 10) / 10;
        const wind = findNearestWind(lat, lng);
        const areaForecast = findNearestForecast(lat, lng);
        const nearStrike = lightningStrikes.some(
          (s) => haversineDistanceKm({ lat, lng }, s) <= 6.0
        );
        const severity = classifyRainSeverity(mmHr);
        return {
          id: `nea_${station.id}`,
          areaName: station.name,
          region: inferSingaporeRegion(lat, lng),
          lat,
          lng,
          radiusKm: 3.1,
          rainfallMmHr: mmHr,
          severity,
          forecast2Hr:
            areaForecast ??
            (mmHr >= 24
              ? 'Heavy Showers'
              : mmHr >= 10
              ? 'Moderate Rain'
              : mmHr >= 0.5
              ? 'Light Rain'
              : 'Dry / Fair'),
          windKmh: wind.kmh,
          windDirection: wind.dir,
          lightningRisk: mmHr >= 24 || nearStrike,
        };
      })
      .filter((c): c is RainCell => c !== null);

    // 2. Augment gaps where NEA 2-hr forecast reports active rain/showers & no nearby gauge is wetter
    const forecastCells: RainCell[] = [];
    for (const ap of areaPoints) {
      const estMmHr = estimateMmHrFromForecastText(ap.forecast);
      if (estMmHr < 0.5) continue;
      const nearbyGaugeWet = gaugeCells.some(
        (g) => haversineDistanceKm(ap, g) <= 3.2 && g.rainfallMmHr >= 0.5
      );
      if (nearbyGaugeWet) continue;

      const wind = findNearestWind(ap.lat, ap.lng);
      const nearStrike = lightningStrikes.some(
        (s) => haversineDistanceKm(ap, s) <= 6.0
      );
      forecastCells.push({
        id: `nea_2hr_${ap.name.toLowerCase().replace(/\s+/g, '_')}`,
        areaName: `${ap.name} (2-Hr Forecast)`,
        region: inferSingaporeRegion(ap.lat, ap.lng),
        lat: ap.lat,
        lng: ap.lng,
        radiusKm: 3.4,
        rainfallMmHr: estMmHr,
        severity: classifyRainSeverity(estMmHr),
        forecast2Hr: ap.forecast,
        windKmh: wind.kmh,
        windDirection: wind.dir,
        lightningRisk: ap.forecast.toLowerCase().includes('thunder') || nearStrike,
      });
    }

    const cells = [...gaugeCells, ...forecastCells];
    if (cells.length === 0) return null;

    const maxRainfallMmHr = cells.reduce((max, c) => Math.max(max, c.rainfallMmHr), 0);
    const wetGaugeCount = gaugeCells.filter((c) => c.rainfallMmHr >= 0.5).length;

    // Average wind summary across stations
    const avgWindKmh =
      gaugeCells.length > 0
        ? Math.round(
            gaugeCells.reduce((sum, c) => sum + c.windKmh, 0) / gaugeCells.length
          )
        : 14;
    const primaryWindDir = gaugeCells[0]?.windDirection ?? 'NE';

    return {
      scenarioId: 'nea_live',
      scenarioLabel: 'Live NEA Radar (data.gov.sg)',
      updatedAtIso:
        latestRainReading?.timestamp ||
        composite.fetchedAtIso ||
        new Date().toISOString(),
      islandSummary:
        wetGaugeCount > 0 || forecastCells.length > 0
          ? `Live data.gov.sg telemetry: ${wetGaugeCount} of ${gaugeCells.length} rain gauges actively recording rain (peak ${maxRainfallMmHr.toFixed(1)} mm/hr) across ${forecastCells.length + wetGaugeCount} wet sectors.`
          : `Live data.gov.sg telemetry: all ${gaugeCells.length} NEA rainfall stations currently reporting dry conditions.`,
      maxRainfallMmHr,
      windSummary: `${primaryWindDir} ${avgWindKmh} km/h · Live NEA Wind & 2-Hr Forecast`,
      cells,
      lightningStrikes,
    };
  } catch {
    return null;
  }
}
