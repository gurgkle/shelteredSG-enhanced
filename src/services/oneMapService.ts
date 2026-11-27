import { haversineDistanceKm, SINGAPORE_BUS_STOPS } from '../data/singaporeTransitData';
import {
  BusOperator,
  ComputedBusRoute,
  OneMapPlaceInfo,
  OptimizationMode,
  RainSeverity,
  RouteLeg,
  SingaporeLocation,
  WeatherSnapshot,
} from '../types/transit';
import type { SearchSuggestion } from './transitService';
import { getBusStopArrivals } from './transitService';
import { classifyRainSeverity, sampleRainAtCoords } from './weatherService';

interface OneMapSearchResultItem {
  SEARCHVAL?: string;
  BLK_NO?: string;
  ROAD_NAME?: string;
  BUILDING?: string;
  ADDRESS?: string;
  POSTAL?: string;
  LATITUDE?: string;
  LONGITUDE?: string;
}

interface OneMapSearchResponse {
  found?: number;
  results?: OneMapSearchResultItem[];
}

export function decodePolyline(encoded: string): { lat: number; lng: number }[] {
  if (!encoded) return [];
  const points: { lat: number; lng: number }[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let b = 0;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    while (index < encoded.length) {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) break;
    }
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

export async function searchOneMapPlaces(
  query: string,
  signal?: AbortSignal
): Promise<SearchSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  try {
    const params = new URLSearchParams({
      action: 'search',
      searchVal: trimmed,
      returnGeom: 'Y',
      getAddrDetails: 'Y',
      pageNum: '1',
    });

    const resp = await fetch(`/api/onemap?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!resp.ok) return [];
    const data = (await resp.json()) as OneMapSearchResponse;
    if (!Array.isArray(data.results)) return [];

    return data.results
      .slice(0, 6)
      .map((item, idx): SearchSuggestion | null => {
        const lat = Number(item.LATITUDE);
        const lng = Number(item.LONGITUDE);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const title = item.SEARCHVAL || item.BUILDING || item.ADDRESS || trimmed;
        const nearbyStopIds = [...SINGAPORE_BUS_STOPS]
          .sort((a, b) => haversineDistanceKm({ lat, lng }, a) - haversineDistanceKm({ lat, lng }, b))
          .slice(0, 3)
          .map((s) => s.id);

        const location: SingaporeLocation = {
          id: `onemap_${item.POSTAL || idx}_${lat.toFixed(4)}_${lng.toFixed(4)}`,
          name: title,
          shortName: item.BUILDING && item.BUILDING !== 'NIL' ? item.BUILDING : title,
          category: 'Commercial',
          district: item.ROAD_NAME && item.ROAD_NAME !== 'NIL' ? item.ROAD_NAME : 'Singapore',
          region: lng < 103.79 ? 'West' : lng > 103.89 ? 'East' : lat > 1.4 ? 'North' : 'Central',
          lat,
          lng,
          nearbyStopIds,
          defaultShelterPct: 72,
        };

        return {
          id: location.id,
          title,
          subtitle: item.ADDRESS || `${item.ROAD_NAME ?? 'Singapore'} · OneMap`,
          kind: 'location',
          location,
        };
      })
      .filter((s): s is SearchSuggestion => s !== null);
  } catch {
    return [];
  }
}

export async function reverseGeocodeOneMap(
  lat: number,
  lng: number
): Promise<OneMapPlaceInfo | null> {
  try {
    const params = new URLSearchParams({
      action: 'revgeocode',
      location: `${lat.toFixed(6)},${lng.toFixed(6)}`,
      buffer: '50',
      addressType: 'All',
    });
    const resp = await fetch(`/api/onemap?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      GeocodeInfo?: Array<{
        BUILDINGNAME?: string;
        BLOCK?: string;
        ROAD?: string;
        POSTALCODE?: string;
      }>;
    };
    const first = data.GeocodeInfo?.[0];
    if (!first) return null;

    const buildingName =
      first.BUILDINGNAME && first.BUILDINGNAME !== 'NIL' ? first.BUILDINGNAME : undefined;
    const blockNo = first.BLOCK && first.BLOCK !== 'NIL' ? first.BLOCK : undefined;
    const road = first.ROAD && first.ROAD !== 'NIL' ? first.ROAD : undefined;
    const postalCode =
      first.POSTALCODE && first.POSTALCODE !== 'NIL' ? first.POSTALCODE : undefined;

    const parts = [
      buildingName,
      blockNo && road ? `Blk ${blockNo} ${road}` : road,
      postalCode ? `S(${postalCode})` : undefined,
    ].filter((p): p is string => Boolean(p));

    return {
      lat,
      lng,
      buildingName,
      blockNo,
      road,
      postalCode,
      displayLabel: parts.join(' · ') || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      source: 'onemap',
    };
  } catch {
    return null;
  }
}

export async function fetchOneMapRoute(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  routeType: 'walk' | 'drive' | 'cycle' | 'pt' = 'walk',
  signal?: AbortSignal
): Promise<unknown | null> {
  try {
    const params = new URLSearchParams({
      action: 'route',
      start: `${start.lat},${start.lng}`,
      end: `${end.lat},${end.lng}`,
      routeType,
    });
    if (routeType === 'pt') {
      params.set('mode', 'BUS');
      params.set('maxWalkDistance', '1200');
      params.set('numItineraries', '3');
    }
    const resp = await fetch(`/api/onemap?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

interface OneMapPtPoint {
  name?: string;
  lat?: number;
  lon?: number;
  stopCode?: string;
}

interface OneMapPtLeg {
  mode?: string;
  route?: string;
  routeShortName?: string;
  agencyName?: string;
  distance?: number;
  duration?: number;
  from?: OneMapPtPoint;
  to?: OneMapPtPoint;
  intermediateStops?: unknown[];
  legGeometry?: { points?: string; length?: number };
}

interface OneMapPtItinerary {
  duration?: number;
  walkTime?: number;
  transitTime?: number;
  walkDistance?: number;
  transfers?: number;
  fare?: string | number;
  legs?: OneMapPtLeg[];
}

interface OneMapPtResponse {
  plan?: {
    itineraries?: OneMapPtItinerary[];
  };
}

function mapAgencyToOperator(agencyName?: string): BusOperator {
  const upper = (agencyName ?? '').toUpperCase();
  if (upper.includes('SMRT')) return 'SMRT';
  if (upper.includes('TOWER')) return 'TTS';
  if (upper.includes('GO-AHEAD') || upper.includes('GO AHEAD')) return 'GAS';
  return 'SBST';
}

export async function fetchOneMapTransitRoutes(
  origin: SingaporeLocation,
  destination: SingaporeLocation,
  weather: WeatherSnapshot,
  mode: OptimizationMode,
  tickOffsetSec = 0,
  signal?: AbortSignal
): Promise<ComputedBusRoute[] | null> {
  if (origin.id === destination.id) return null;

  const raw = (await fetchOneMapRoute(origin, destination, 'pt', signal)) as OneMapPtResponse | null;
  const itineraries = raw?.plan?.itineraries;
  if (!Array.isArray(itineraries) || itineraries.length === 0) {
    return null;
  }

  const stopLookup = new Map(SINGAPORE_BUS_STOPS.map((s) => [s.id, s]));
  const computed: ComputedBusRoute[] = [];

  itineraries.slice(0, 4).forEach((itin, idx) => {
    const rawLegs = itin.legs ?? [];
    if (rawLegs.length === 0) return;

    const legs: RouteLeg[] = [];
    for (let i = 0; i < rawLegs.length; i++) {
      const leg = rawLegs[i];
      const legMode = (leg.mode ?? '').toUpperCase();
      const fromLat = Number(leg.from?.lat ?? origin.lat);
      const fromLng = Number(leg.from?.lon ?? origin.lng);
      const toLat = Number(leg.to?.lat ?? destination.lat);
      const toLng = Number(leg.to?.lon ?? destination.lng);
      const decodedPts = leg.legGeometry?.points
        ? decodePolyline(leg.legGeometry.points)
        : [];
      const waypoints =
        decodedPts.length >= 2
          ? decodedPts
          : [
              { lat: fromLat, lng: fromLng },
              { lat: toLat, lng: toLng },
            ];
      const distKm = Math.max(0.05, Math.round(((leg.distance ?? 200) / 1000) * 100) / 100);
      const durationMin = Math.max(1, Math.round((leg.duration ?? 120) / 60));

      if (legMode === 'WALK') {
        const nearbyStop =
          (leg.to?.stopCode ? stopLookup.get(leg.to.stopCode) : undefined) ??
          (leg.from?.stopCode ? stopLookup.get(leg.from.stopCode) : undefined);
        const shelterPct = nearbyStop?.hasShelter
          ? 86
          : i === 0
          ? origin.defaultShelterPct
          : 55;
        const midLat = (fromLat + toLat) / 2;
        const midLng = (fromLng + toLng) / 2;
        const rainSample = sampleRainAtCoords(midLat, midLng, weather);
        const walkMeters = Math.round(distKm * 1000);
        const uncoveredMeters = Math.round(walkMeters * (1 - shelterPct / 100));
        const uncoveredMinutes = Math.round(durationMin * (1 - shelterPct / 100) * 10) / 10;

        legs.push({
          id: `onemap_${idx}_walk_${i}`,
          type: 'walk',
          fromLabel: leg.from?.name || origin.shortName,
          toLabel: leg.to?.name || destination.shortName,
          fromStopCode: leg.from?.stopCode,
          toStopCode: leg.to?.stopCode,
          fromCoords: { lat: fromLat, lng: fromLng },
          toCoords: { lat: toLat, lng: toLng },
          waypoints,
          durationMin,
          distanceKm: distKm,
          shelterPct,
          shelterDescription: nearbyStop?.coveredLinkwayTo
            ? `OneMap pedestrian path · ${nearbyStop.coveredLinkwayTo}`
            : shelterPct >= 75
            ? 'OneMap pedestrian path · Covered HDB/MRT linkway'
            : 'OneMap pedestrian path · Open street walkway',
          uncoveredMeters,
          uncoveredMinutes,
          rainIntensityMmHr: rainSample.rainfallMmHr,
          rainSeverity: rainSample.severity,
        });
      } else {
        const serviceNo = leg.routeShortName || leg.route || 'BUS';
        const boardCode = leg.from?.stopCode;
        const knownBoardStop = boardCode ? stopLookup.get(boardCode) : undefined;
        const arrivals = boardCode ? getBusStopArrivals(boardCode, tickOffsetSec) : null;
        const matchedArrival = arrivals?.services.find((s) => s.serviceNo === serviceNo);
        const nextArrivalMin = matchedArrival?.nextBus.minutesAway ?? 4;

        legs.push({
          id: `onemap_${idx}_bus_${i}`,
          type: 'bus',
          fromLabel: leg.from?.name
            ? `${leg.from.name}${boardCode ? ` (${boardCode})` : ''}`
            : 'Boarding Stop',
          toLabel: leg.to?.name
            ? `${leg.to.name}${leg.to.stopCode ? ` (${leg.to.stopCode})` : ''}`
            : 'Alighting Stop',
          fromStopCode: boardCode,
          toStopCode: leg.to?.stopCode,
          fromCoords: { lat: fromLat, lng: fromLng },
          toCoords: { lat: toLat, lng: toLng },
          waypoints,
          durationMin,
          distanceKm: Math.round(distKm * 10) / 10,
          serviceNo,
          operator: mapAgencyToOperator(leg.agencyName),
          stopsCount: Math.max(2, (leg.intermediateStops?.length ?? 4) + 1),
          waitTimeMin: nextArrivalMin,
          nextArrivalMin,
          busLoad: matchedArrival?.nextBus.load ?? 'SEA',
          busType: matchedArrival?.nextBus.type ?? 'DD',
          boardingStopSheltered: knownBoardStop ? knownBoardStop.hasShelter : true,
        });
      }
    }

    const busLegs = legs.filter((l) => l.type === 'bus');
    if (busLegs.length === 0) return;

    const walkLegs = legs.filter((l) => l.type === 'walk');
    const totalDurationMin = Math.max(
      1,
      Math.round((itin.duration ?? legs.reduce((s, l) => s + l.durationMin * 60, 0)) / 60)
    );
    const totalDistanceKm =
      Math.round(legs.reduce((sum, l) => sum + l.distanceKm, 0) * 10) / 10;
    const totalWalkMeters = Math.round(
      walkLegs.reduce((sum, l) => sum + l.distanceKm * 1000, 0)
    );
    const uncoveredWalkMeters = Math.round(
      walkLegs.reduce((sum, l) => sum + (l.uncoveredMeters ?? 0), 0)
    );
    const uncoveredExposureMin =
      Math.round(walkLegs.reduce((sum, l) => sum + (l.uncoveredMinutes ?? 0), 0) * 10) / 10;
    const shelterCoveragePct =
      totalWalkMeters > 0
        ? Math.max(0, Math.min(100, Math.round((1 - uncoveredWalkMeters / totalWalkMeters) * 100)))
        : 100;
    const avgRainIntensityMmHr =
      walkLegs.length > 0
        ? Math.round(
            (walkLegs.reduce((sum, l) => sum + (l.rainIntensityMmHr ?? 0), 0) /
              walkLegs.length) *
              10
          ) / 10
        : 0;
    const peakRainMm = Math.max(0, ...walkLegs.map((l) => l.rainIntensityMmHr ?? 0));
    const peakRainSeverity: RainSeverity = classifyRainSeverity(peakRainMm);
    const serviceChain = busLegs
      .map((l) => l.serviceNo)
      .filter((s): s is string => Boolean(s));
    const transfers = Math.max(0, busLegs.length - 1);
    const nextBusMin = busLegs[0]?.nextArrivalMin ?? 4;
    const parsedFare = Number(itin.fare);
    const estimatedFareSgd =
      Number.isFinite(parsedFare) && parsedFare > 0
        ? Math.round(parsedFare * 100) / 100
        : Math.round(Math.min(2.35, 1.09 + Math.max(0, totalDistanceKm - 3.2) * 0.085) * 100) / 100;

    const rainPenalty =
      uncoveredExposureMin * (1 + avgRainIntensityMmHr / 8) +
      (uncoveredWalkMeters / 80) * (avgRainIntensityMmHr > 1 ? 1.8 : 0.3);

    let score = 0;
    if (mode === 'least_rain') {
      score = rainPenalty * 6.0 + totalDurationMin * 0.7 + totalDistanceKm * 0.4;
    } else if (mode === 'fastest') {
      score = totalDurationMin * 2.5 + totalDistanceKm * 0.3 + rainPenalty * 0.35;
    } else if (mode === 'shortest') {
      score = totalDistanceKm * 6.0 + totalDurationMin * 0.5 + rainPenalty * 0.3;
    } else {
      const rainMultiplier =
        avgRainIntensityMmHr >= 10 ? 2.6 : avgRainIntensityMmHr >= 1 ? 1.5 : 0.4;
      score = totalDurationMin * 1.3 + totalDistanceKm * 1.1 + rainPenalty * rainMultiplier;
    }

    let rainImpactNote = 'Dry walk conditions across all segments.';
    if (avgRainIntensityMmHr >= 0.5) {
      if (shelterCoveragePct >= 85) {
        rainImpactNote = `Protected via covered linkways (${shelterCoveragePct}% sheltered) despite ${avgRainIntensityMmHr} mm/hr rain.`;
      } else if (shelterCoveragePct >= 65) {
        rainImpactNote = `Moderate shelter (${shelterCoveragePct}%), ~${uncoveredWalkMeters}m exposed to ${peakRainSeverity} rain.`;
      } else {
        rainImpactNote = `High rain exposure: ${uncoveredWalkMeters}m uncovered walk in ${avgRainIntensityMmHr} mm/hr rain.`;
      }
    }

    computed.push({
      id: `onemap_route_${idx}_${serviceChain.join('_')}`,
      title: `Bus ${serviceChain.join(' → ')}`,
      source: 'onemap',
      serviceChain,
      transfers,
      totalDurationMin,
      totalDistanceKm,
      totalWalkMeters,
      uncoveredWalkMeters,
      uncoveredExposureMin,
      shelterCoveragePct,
      avgRainIntensityMmHr,
      peakRainSeverity,
      nextBusMin,
      estimatedFareSgd,
      recommendationTag: idx === 0 ? 'OneMap Live Route' : 'OneMap Alternative',
      rainImpactNote,
      score: Math.round(score * 10) / 10,
      legs,
    });
  });

  if (computed.length === 0) return null;
  computed.sort((a, b) => a.score - b.score);

  const minRain = Math.min(...computed.map((r) => r.uncoveredExposureMin));
  const minTime = Math.min(...computed.map((r) => r.totalDurationMin));
  computed.forEach((route, idx) => {
    if (idx === 0) {
      if (mode === 'least_rain') route.recommendationTag = 'Lowest Rain Exposure · OneMap';
      else if (mode === 'fastest') route.recommendationTag = 'Fastest Arrival · OneMap';
      else if (mode === 'shortest') route.recommendationTag = 'Shortest Distance · OneMap';
      else route.recommendationTag = 'Best Overall · OneMap';
    } else if (route.uncoveredExposureMin === minRain && route.uncoveredExposureMin < computed[0].uncoveredExposureMin) {
      route.recommendationTag = 'Least Rain Exposure';
    } else if (route.totalDurationMin === minTime) {
      route.recommendationTag = 'Fastest Travel Time';
    } else {
      route.recommendationTag = route.transfers === 0 ? 'Direct OneMap Route' : 'Transfer Option';
    }
  });

  return computed;
}
