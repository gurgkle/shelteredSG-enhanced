import 'leaflet/dist/leaflet.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CloudRain,
  Layers,
  LocateFixed,
  MapPin,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  haversineDistanceKm,
  SINGAPORE_BUS_STOPS,
  SINGAPORE_LOCATIONS,
} from '../data/singaporeTransitData';
import { reverseGeocodeOneMap } from '../services/oneMapService';
import { getRainIntensityColorHex, RAIN_INTENSITY_LEGEND } from '../services/weatherService';
import {
  BusStop,
  ComputedBusRoute,
  OneMapPlaceInfo,
  OneMapTileStyle,
  RainCell,
  SingaporeLocation,
  WeatherSnapshot,
} from '../types/transit';

interface SingaporeTransitMapProps {
  weather: WeatherSnapshot;
  origin?: SingaporeLocation | null;
  destination?: SingaporeLocation | null;
  selectedRoute?: ComputedBusRoute | null;
  selectedStopId?: string | null;
  onSelectStop?: (stop: BusStop) => void;
  onSetOriginFromMap?: (location: SingaporeLocation) => void;
  onSetDestinationFromMap?: (location: SingaporeLocation) => void;
  radarFocusMode?: boolean;
  heightClass?: string;
}

const SINGAPORE_CENTER: [number, number] = [1.322, 103.845];
const SINGAPORE_BOUNDS: L.LatLngBoundsExpression = [
  [1.225, 103.62],
  [1.468, 104.01],
];

const ONEMAP_TILE_STYLES: { id: OneMapTileStyle; label: string }[] = [
  { id: 'Default', label: 'Default' },
  { id: 'Grey', label: 'Grey' },
  { id: 'Night', label: 'Night' },
  { id: 'Original', label: 'Original' },
];

function getOneMapTileUrl(style: OneMapTileStyle): string {
  return `https://www.onemap.gov.sg/maps/tiles/${style}/{z}/{x}/{y}.png`;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function rainIntensityToRgba(mmHr: number): [number, number, number, number] {
  if (mmHr < 0.25) return [0, 0, 0, 0];

  const stops: Array<{ v: number; c: [number, number, number, number] }> = [
    { v: 0.25, c: [56, 189, 248, 52] },   // Drizzle: sky cyan
    { v: 3.0, c: [34, 197, 94, 112] },    // Light: emerald green
    { v: 10.0, c: [234, 179, 8, 142] },   // Moderate: amber yellow
    { v: 22.0, c: [249, 115, 22, 165] },  // Heavy: vivid orange
    { v: 35.0, c: [239, 68, 68, 184] },   // Very heavy: crimson red
    { v: 60.0, c: [168, 85, 247, 202] },  // Intense / thundery: purple-magenta
  ];

  if (mmHr >= stops[stops.length - 1].v) {
    return stops[stops.length - 1].c;
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (mmHr <= s1.v) {
      const t = Math.max(0, Math.min(1, (mmHr - s0.v) / (s1.v - s0.v)));
      return [
        lerpChannel(s0.c[0], s1.c[0], t),
        lerpChannel(s0.c[1], s1.c[1], t),
        lerpChannel(s0.c[2], s1.c[2], t),
        lerpChannel(s0.c[3], s1.c[3], t),
      ];
    }
  }
  return [0, 0, 0, 0];
}

class RainRadarCanvasLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private cells: RainCell[] = [];

  constructor(cells: RainCell[] = []) {
    super();
    this.cells = cells;
  }

  setCells(cells: RainCell[]): void {
    this.cells = cells;
    this.redraw();
  }

  onAdd(map: L.Map): this {
    const canvas = document.createElement('canvas');
    canvas.className = 'leaflet-layer';
    canvas.style.position = 'absolute';
    canvas.style.pointerEvents = 'none';
    this.canvas = canvas;

    const pane = map.getPane('rainPane') ?? map.getPanes().overlayPane;
    pane.appendChild(canvas);

    map.on('moveend zoomend resize', this.redraw, this);
    this.redraw();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('moveend zoomend resize', this.redraw, this);
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    return this;
  }

  redraw = (): void => {
    const map = this._map;
    const canvas = this.canvas;
    if (!map || !canvas) return;

    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) return;

    const topLeftLayerPt = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeftLayerPt);

    const step = 4;
    const gw = Math.max(1, Math.ceil(size.x / step));
    const gh = Math.max(1, Math.ceil(size.y / step));

    if (canvas.width !== gw || canvas.height !== gh) {
      canvas.width = gw;
      canvas.height = gh;
    }
    canvas.style.width = `${size.x}px`;
    canvas.style.height = `${size.y}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const wetCells = this.cells.filter((c) => c.rainfallMmHr >= 0.25);
    if (wetCells.length === 0) {
      ctx.clearRect(0, 0, gw, gh);
      return;
    }

    const rowLats = new Float64Array(gh);
    for (let gy = 0; gy < gh; gy++) {
      rowLats[gy] = map.containerPointToLatLng([0, gy * step + step * 0.5]).lat;
    }
    const colLngs = new Float64Array(gw);
    for (let gx = 0; gx < gw; gx++) {
      colLngs[gx] = map.containerPointToLatLng([gx * step + step * 0.5, 0]).lng;
    }

    // Precompute influence radii in km
    const activeStations = this.cells.map((c) => ({
      lat: c.lat,
      lng: c.lng,
      rain: c.rainfallMmHr,
      maxR: c.radiusKm * 1.55,
      maxR2: (c.radiusKm * 1.55) * (c.radiusKm * 1.55),
    }));

    const img = ctx.createImageData(gw, gh);
    const data = img.data;

    for (let gy = 0; gy < gh; gy++) {
      const lat = rowLats[gy];
      for (let gx = 0; gx < gw; gx++) {
        const lng = colLngs[gx];
        let weightedRain = 0;
        let weightSum = 0;

        for (let i = 0; i < activeStations.length; i++) {
          const st = activeStations[i];
          const dLatKm = (lat - st.lat) * 110.57;
          const dLngKm = (lng - st.lng) * 111.29;
          const d2 = dLatKm * dLatKm + dLngKm * dLngKm;
          if (d2 >= st.maxR2) continue;
          const t = 1 - Math.sqrt(d2) / st.maxR;
          const w = t * t;
          weightedRain += st.rain * w;
          weightSum += w;
        }

        if (weightSum <= 0) continue;
        const mmHr = weightedRain / Math.max(weightSum, 0.36);
        if (mmHr < 0.25) continue;

        const [r, g, b, a] = rainIntensityToRgba(mmHr);
        const idx = (gy * gw + gx) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = a;
      }
    }

    ctx.putImageData(img, 0, 0);
  };
}

function placeInfoToLocation(info: OneMapPlaceInfo): SingaporeLocation {
  const nearbyStopIds = [...SINGAPORE_BUS_STOPS]
    .sort((a, b) => haversineDistanceKm(info, a) - haversineDistanceKm(info, b))
    .slice(0, 3)
    .map((s) => s.id);

  const shortTitle =
    info.buildingName ||
    (info.blockNo && info.road ? `Blk ${info.blockNo} ${info.road}` : info.road) ||
    info.displayLabel;

  return {
    id: `map_${info.lat.toFixed(4)}_${info.lng.toFixed(4)}`,
    name: info.displayLabel,
    shortName: shortTitle,
    category: 'Commercial',
    district: info.road ?? 'Singapore',
    region:
      info.lng < 103.79
        ? 'West'
        : info.lng > 103.89
        ? 'East'
        : info.lat > 1.4
        ? 'North'
        : 'Central',
    lat: info.lat,
    lng: info.lng,
    nearbyStopIds,
    defaultShelterPct: 70,
  };
}

export const SingaporeTransitMap: React.FC<SingaporeTransitMapProps> = ({
  weather,
  origin,
  destination,
  selectedRoute,
  selectedStopId,
  onSelectStop,
  onSetOriginFromMap,
  onSetDestinationFromMap,
  radarFocusMode = false,
  heightClass = 'h-[620px]',
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const rainCanvasLayerRef = useRef<RainRadarCanvasLayer | null>(null);
  const rainLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [tileStyle, setTileStyle] = useState<OneMapTileStyle>(
    radarFocusMode ? 'Grey' : 'Default'
  );
  const [zoomLevel, setZoomLevel] = useState<number>(radarFocusMode ? 12 : 13);
  const [showRainLayer, setShowRainLayer] = useState(true);
  const [showShelterLayer, setShowShelterLayer] = useState(!radarFocusMode);
  const [showAllStops, setShowAllStops] = useState(!radarFocusMode);
  const [inspectedPlace, setInspectedPlace] = useState<OneMapPlaceInfo | null>(null);
  const [isGeocodingClick, setIsGeocodingClick] = useState(false);

  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;
  const allowMapClickPick = Boolean(onSetOriginFromMap || onSetDestinationFromMap);
  const allowMapClickPickRef = useRef(allowMapClickPick);
  allowMapClickPickRef.current = allowMapClickPick;

  const routeStopIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedRoute) {
      selectedRoute.legs.forEach((leg) => {
        if (leg.fromStopCode) ids.add(leg.fromStopCode);
        if (leg.toStopCode) ids.add(leg.toStopCode);
      });
    }
    return ids;
  }, [selectedRoute]);

  // Initialize Leaflet map once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: SINGAPORE_CENTER,
      zoom: radarFocusMode ? 12 : 13,
      minZoom: 11,
      maxZoom: 19,
      maxBounds: [
        [1.14, 103.54],
        [1.51, 104.12],
      ],
      maxBoundsViscosity: 0.85,
      zoomControl: false,
      attributionControl: false,
    });

    // Dedicated panes for crisp layer stacking
    map.createPane('rainPane');
    map.getPane('rainPane')!.style.zIndex = '350';
    map.createPane('routePane');
    map.getPane('routePane')!.style.zIndex = '420';
    map.createPane('stopsPane');
    map.getPane('stopsPane')!.style.zIndex = '460';
    map.createPane('pinsPane');
    map.getPane('pinsPane')!.style.zIndex = '490';

    const tileLayer = L.tileLayer(
      getOneMapTileUrl(radarFocusMode ? 'Grey' : 'Default'),
      {
        minZoom: 11,
        maxZoom: 19,
        detectRetina: false,
      }
    ).addTo(map);

    const rainCanvasLayer = new RainRadarCanvasLayer([]).addTo(map);
    const rainLayer = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);
    const stopsLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    rainCanvasLayerRef.current = rainCanvasLayer;
    rainLayerRef.current = rainLayer;
    routeLayerRef.current = routeLayer;
    stopsLayerRef.current = stopsLayer;
    markersLayerRef.current = markersLayer;

    setZoomLevel(map.getZoom());

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    map.on('click', async (e: L.LeafletMouseEvent) => {
      if (!allowMapClickPickRef.current) return;
      const { lat, lng } = e.latlng;
      setIsGeocodingClick(true);

      const oneMapInfo = await reverseGeocodeOneMap(lat, lng);
      if (oneMapInfo) {
        setInspectedPlace(oneMapInfo);
        setIsGeocodingClick(false);
        return;
      }

      // Graceful local fallback using nearest Singapore landmark & bus stop road
      const nearestStop = [...SINGAPORE_BUS_STOPS].sort(
        (a, b) => haversineDistanceKm({ lat, lng }, a) - haversineDistanceKm({ lat, lng }, b)
      )[0];
      const nearestLoc = [...SINGAPORE_LOCATIONS].sort(
        (a, b) => haversineDistanceKm({ lat, lng }, a) - haversineDistanceKm({ lat, lng }, b)
      )[0];

      const fallbackRoad = nearestStop?.roadName ?? nearestLoc?.district ?? 'Singapore';
      setInspectedPlace({
        lat,
        lng,
        road: fallbackRoad,
        buildingName: `Near ${nearestLoc?.shortName ?? nearestStop?.name ?? 'Singapore'}`,
        displayLabel: `Near ${nearestLoc?.shortName ?? nearestStop?.name} · ${fallbackRoad}`,
        source: 'local',
      });
      setIsGeocodingClick(false);
    });

    if (radarFocusMode) {
      map.fitBounds(SINGAPORE_BOUNDS, { padding: [24, 24] });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      rainCanvasLayerRef.current = null;
      rainLayerRef.current = null;
      routeLayerRef.current = null;
      stopsLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [radarFocusMode]);

  // Update OneMap tile style when user switches basemap
  useEffect(() => {
    if (tileLayerRef.current) {
      tileLayerRef.current.setUrl(getOneMapTileUrl(tileStyle));
    }
  }, [tileStyle]);

  // Auto-fit bounds when origin / destination / selectedRoute changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || radarFocusMode) return;

    if (origin && destination) {
      const pts: L.LatLngExpression[] = [
        [origin.lat, origin.lng],
        [destination.lat, destination.lng],
      ];
      if (selectedRoute) {
        selectedRoute.legs.forEach((leg) => {
          pts.push([leg.fromCoords.lat, leg.fromCoords.lng]);
          pts.push([leg.toCoords.lat, leg.toCoords.lng]);
          leg.waypoints?.forEach((wp) => pts.push([wp.lat, wp.lng]));
        });
      }
      const bounds = L.latLngBounds(pts);
      map.fitBounds(bounds, {
        padding: [56, 56],
        maxZoom: 16,
        animate: true,
        duration: 0.45,
      });
    } else if (origin) {
      map.setView([origin.lat, origin.lng], 15, { animate: true });
    }
  }, [
    origin?.id,
    origin?.lat,
    origin?.lng,
    destination?.id,
    destination?.lat,
    destination?.lng,
    selectedRoute?.id,
    radarFocusMode,
  ]);

  // Render color-ramped Rain Radar Canvas + interactive station/lightning markers
  useEffect(() => {
    const canvasLayer = rainCanvasLayerRef.current;
    const group = rainLayerRef.current;
    if (!group || !canvasLayer) return;

    group.clearLayers();

    if (!showRainLayer) {
      canvasLayer.setCells([]);
      return;
    }

    canvasLayer.setCells(weather.cells);

    const wetCells = weather.cells.filter((c) => c.rainfallMmHr >= 0.5);
    const dryCells = weather.cells.filter((c) => c.rainfallMmHr < 0.5);

    // Subtle NEA station pins for dry stations when in radar focus mode
    if (radarFocusMode && weather.scenarioId === 'nea_live') {
      dryCells.forEach((cell) => {
        L.circleMarker([cell.lat, cell.lng], {
          pane: 'rainPane',
          radius: 2.5,
          color: '#64748b',
          weight: 1,
          fillColor: '#cbd5e1',
          fillOpacity: 0.45,
        })
          .bindTooltip(
            `<div class="text-xs font-medium text-slate-900">${cell.areaName}</div>
             <div class="text-[11px] font-mono text-slate-600 mt-0.5">0.0 mm/hr · ${cell.forecast2Hr}</div>`,
            { className: 'sheltered-leaflet-tooltip', direction: 'top' }
          )
          .addTo(group);
      });
    }

    // Color-matched hover targets for wet gauges/areas (no floating mm/hr text clutter)
    wetCells.forEach((cell) => {
      const colorHex = getRainIntensityColorHex(cell.rainfallMmHr);
      L.circleMarker([cell.lat, cell.lng], {
        pane: 'rainPane',
        radius: radarFocusMode ? 7 : 6,
        color: '#ffffff',
        weight: 1.5,
        opacity: 0.85,
        fillColor: colorHex,
        fillOpacity: 0.9,
      })
        .bindTooltip(
          `<div class="text-xs font-semibold text-slate-900">${cell.areaName} (${cell.region})</div>
           <div class="text-[11px] font-mono text-slate-700 mt-0.5 flex items-center gap-1.5">
             <span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${colorHex};"></span>
             ${cell.rainfallMmHr.toFixed(1)} mm/hr · ${cell.forecast2Hr}
           </div>
           <div class="text-[11px] text-slate-500 mt-0.5">${cell.windDirection} ${cell.windKmh} km/h</div>`,
          { className: 'sheltered-leaflet-tooltip', direction: 'top', offset: [0, -4] }
        )
        .addTo(group);
    });

    // Live NEA lightning observation indicators
    if (radarFocusMode && weather.lightningStrikes && weather.lightningStrikes.length > 0) {
      weather.lightningStrikes.slice(0, 20).forEach((strike) => {
        const boltIcon = L.divIcon({
          className: 'leaflet-div-icon',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
          html: `<div style="width:18px;height:18px;border-radius:9999px;background:#fef08a;border:1.5px solid #ca8a04;color:#854d0e;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,0.25);">⚡</div>`,
        });
        L.marker([strike.lat, strike.lng], {
          pane: 'pinsPane',
          icon: boltIcon,
        })
          .bindTooltip(
            `<div class="text-xs font-semibold text-amber-800">${strike.type}</div>
             <div class="text-[11px] font-mono text-slate-600">NEA Lightning Observation</div>`,
            { className: 'sheltered-leaflet-tooltip', direction: 'top' }
          )
          .addTo(group);
      });
    }
  }, [weather, showRainLayer, radarFocusMode]);

  // Render Selected Bus Route geometry
  useEffect(() => {
    const group = routeLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (!selectedRoute) return;

    selectedRoute.legs.forEach((leg) => {
      const pts: [number, number][] = (
        leg.waypoints && leg.waypoints.length >= 2
          ? leg.waypoints
          : [leg.fromCoords, leg.toCoords]
      ).map((p) => [p.lat, p.lng]);

      if (leg.type === 'walk') {
        const isSheltered = (leg.shelterPct ?? 0) >= 75;
        const walkColor = isSheltered ? '#15803d' : '#d97706';
        const underColor = isSheltered ? '#bbf7d0' : '#fef3c7';

        L.polyline(pts, {
          pane: 'routePane',
          color: underColor,
          weight: 8,
          opacity: 0.65,
          lineCap: 'round',
        }).addTo(group);

        const walkLine = L.polyline(pts, {
          pane: 'routePane',
          color: walkColor,
          weight: 4,
          opacity: 0.95,
          dashArray: '7 6',
          lineCap: 'round',
        }).addTo(group);

        walkLine.bindTooltip(
          `<div class="text-xs font-semibold">${isSheltered ? 'Sheltered Walk' : 'Uncovered Walk'}</div>
           <div class="text-[11px] text-slate-600 mt-0.5">${leg.durationMin} min · ${Math.round(
             leg.distanceKm * 1000
           )}m · ${leg.shelterPct ?? 0}% covered</div>`,
          { className: 'sheltered-leaflet-tooltip', sticky: true }
        );
      } else {
        // White road casing + crisp transit blue line
        L.polyline(pts, {
          pane: 'routePane',
          color: '#ffffff',
          weight: 8.5,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        const busLine = L.polyline(pts, {
          pane: 'routePane',
          color: '#1d4ed8',
          weight: 4.5,
          opacity: 0.98,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        busLine.bindTooltip(
          `<div class="text-xs font-semibold text-slate-900">Bus ${leg.serviceNo} (${leg.operator})</div>
           <div class="text-[11px] text-slate-600 mt-0.5">${leg.fromLabel} → ${leg.toLabel}</div>
           <div class="text-[11px] font-mono text-blue-700 mt-0.5">${leg.durationMin} min · ${leg.distanceKm.toFixed(1)} km</div>`,
          { className: 'sheltered-leaflet-tooltip', sticky: true }
        );

        // Bus service badge centered along the leg
        const midIdx = Math.floor(pts.length / 2);
        const midPt = pts[midIdx];
        if (midPt && leg.serviceNo) {
          const svcIcon = L.divIcon({
            className: 'leaflet-div-icon',
            iconSize: [44, 22],
            iconAnchor: [22, 11],
            html: `<div style="background:#0f172a;color:#ffffff;border:2px solid #ffffff;border-radius:6px;padding:1px 6px;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;text-align:center;box-shadow:0 2px 6px rgba(15,23,42,0.35);white-space:nowrap;">${leg.serviceNo}</div>`,
          });
          L.marker(midPt, {
            pane: 'pinsPane',
            icon: svcIcon,
            interactive: false,
          }).addTo(group);
        }
      }
    });
  }, [selectedRoute]);

  // Render Bus Stops Layer
  useEffect(() => {
    const group = stopsLayerRef.current;
    if (!group) return;
    group.clearLayers();

    const knownIds = new Set(SINGAPORE_BUS_STOPS.map((s) => s.id));

    SINGAPORE_BUS_STOPS.forEach((stop) => {
      const isRouteStop = routeStopIds.has(stop.id);
      const isSelected = selectedStopId === stop.id;
      if (!showAllStops && !isRouteStop && !isSelected) return;

      if (showShelterLayer && stop.hasShelter) {
        L.circleMarker([stop.lat, stop.lng], {
          pane: 'stopsPane',
          radius: isRouteStop || isSelected ? 11 : 8,
          color: '#15803d',
          weight: 1,
          opacity: 0.75,
          fillColor: '#16a34a',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(group);
      }

      const marker = L.circleMarker([stop.lat, stop.lng], {
        pane: 'stopsPane',
        radius: isSelected ? 7 : isRouteStop ? 6 : 4.5,
        color: isSelected || isRouteStop ? '#ffffff' : stop.hasShelter ? '#15803d' : '#d97706',
        weight: isRouteStop || isSelected ? 2 : 1.5,
        fillColor: isSelected
          ? '#1d4ed8'
          : isRouteStop
          ? '#0f172a'
          : stop.hasShelter
          ? '#ffffff'
          : '#fef3c7',
        fillOpacity: 1,
      }).addTo(group);

      marker.bindTooltip(
        `<div class="text-xs font-semibold text-slate-900">${stop.name} <span class="font-mono text-slate-500">${stop.id}</span></div>
         <div class="text-[11px] text-slate-600 mt-0.5">${
           stop.hasShelter
             ? `Sheltered · ${stop.coveredLinkwayTo ?? 'Covered roof'}`
             : 'Unsheltered roadside stop'
         }</div>
         <div class="text-[11px] font-mono text-blue-700 mt-0.5">Bus: ${stop.services
           .slice(0, 6)
           .join(', ')}${stop.services.length > 6 ? '…' : ''}</div>`,
        { className: 'sheltered-leaflet-tooltip', direction: 'top', offset: [0, -6] }
      );

      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectStopRef.current?.(stop);
      });
    });

    // Also render any OneMap-returned boarding/alighting stop not in our static directory
    if (selectedRoute) {
      selectedRoute.legs.forEach((leg) => {
        if (leg.type !== 'bus') return;
        const endpoints = [
          { code: leg.fromStopCode, coords: leg.fromCoords, label: leg.fromLabel },
          { code: leg.toStopCode, coords: leg.toCoords, label: leg.toLabel },
        ];
        endpoints.forEach((ep) => {
          if (ep.code && knownIds.has(ep.code)) return;
          const marker = L.circleMarker([ep.coords.lat, ep.coords.lng], {
            pane: 'stopsPane',
            radius: 6,
            color: '#ffffff',
            weight: 2,
            fillColor: '#0f172a',
            fillOpacity: 1,
          }).addTo(group);
          marker.bindTooltip(
            `<div class="text-xs font-semibold text-slate-900">${ep.label}</div>`,
            { className: 'sheltered-leaflet-tooltip', direction: 'top' }
          );
        });
      });
    }
  }, [showAllStops, showShelterLayer, routeStopIds, selectedStopId, selectedRoute]);

  // Render Origin (A), Destination (B), and Inspected Pin
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (origin) {
      const originIcon = L.divIcon({
        className: 'leaflet-div-icon',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#2563eb;border:2.5px solid #ffffff;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(37,99,235,0.4);">A</div>`,
      });
      L.marker([origin.lat, origin.lng], {
        pane: 'pinsPane',
        icon: originIcon,
      })
        .bindTooltip(
          `<div class="text-xs font-semibold">${origin.shortName}</div><div class="text-[11px] text-slate-500">Start Location</div>`,
          { className: 'sheltered-leaflet-tooltip', direction: 'top', offset: [0, -12] }
        )
        .addTo(group);
    }

    if (destination) {
      const destIcon = L.divIcon({
        className: 'leaflet-div-icon',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0f172a;border:2.5px solid #ffffff;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(15,23,42,0.38);">B</div>`,
      });
      L.marker([destination.lat, destination.lng], {
        pane: 'pinsPane',
        icon: destIcon,
      })
        .bindTooltip(
          `<div class="text-xs font-semibold">${destination.shortName}</div><div class="text-[11px] text-slate-500">Destination</div>`,
          { className: 'sheltered-leaflet-tooltip', direction: 'top', offset: [0, -12] }
        )
        .addTo(group);
    }

    if (inspectedPlace) {
      const pinIcon = L.divIcon({
        className: 'leaflet-div-icon',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#ffffff;border:4px solid #2563eb;box-shadow:0 2px 8px rgba(15,23,42,0.35);"></div>`,
      });
      L.marker([inspectedPlace.lat, inspectedPlace.lng], {
        pane: 'pinsPane',
        icon: pinIcon,
        interactive: false,
      }).addTo(group);
    }
  }, [origin, destination, inspectedPlace]);

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const handleFitOrReset = () => {
    const map = mapRef.current;
    if (!map) return;

    if (!radarFocusMode && origin && destination) {
      const pts: L.LatLngExpression[] = [
        [origin.lat, origin.lng],
        [destination.lat, destination.lng],
      ];
      selectedRoute?.legs.forEach((leg) => {
        pts.push([leg.fromCoords.lat, leg.fromCoords.lng]);
        pts.push([leg.toCoords.lat, leg.toCoords.lng]);
        leg.waypoints?.forEach((wp) => pts.push([wp.lat, wp.lng]));
      });
      map.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 16 });
    } else {
      map.fitBounds(SINGAPORE_BOUNDS, { padding: [24, 24] });
    }
  };

  return (
    <div
      className={`relative w-full ${heightClass} bg-slate-100 border border-slate-200 rounded-xl overflow-hidden select-none`}
    >
      {/* Top-left map layer toggles + OneMap basemap style switcher */}
      <div className="absolute top-3 left-3 z-[500] flex flex-wrap items-center gap-2 max-w-[calc(100%-64px)]">
        <div className="flex flex-wrap items-center gap-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setShowRainLayer((v) => !v)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              showRainLayer
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <CloudRain className="w-3.5 h-3.5" />
            Rain Radar
          </button>
          <button
            type="button"
            onClick={() => setShowShelterLayer((v) => !v)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              showShelterLayer
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Shelters
          </button>
          <button
            type="button"
            onClick={() => setShowAllStops((v) => !v)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              showAllStops
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Bus Stops
          </button>
        </div>

        {/* OneMap Tile Style Selector */}
        <div
          role="group"
          aria-label="OneMap basemap style"
          className="hidden sm:flex items-center gap-0.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg p-1 shadow-sm"
        >
          {ONEMAP_TILE_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              onClick={() => setTileStyle(style.id)}
              className={`px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tileStyle === style.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {style.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top-right zoom & focus controls */}
      <div className="absolute top-3 right-3 z-[500] flex flex-col gap-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg p-1 shadow-sm">
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoom in map"
          className="w-8 h-8 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Zoom out map"
          className="w-8 h-8 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitOrReset}
          aria-label="Fit route or reset Singapore view"
          title={!radarFocusMode && origin && destination ? 'Fit journey' : 'Reset Singapore view'}
          className="w-8 h-8 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>

      {/* Leaflet Real OneMap Viewport */}
      <div
        ref={mapContainerRef}
        className="w-full h-full"
        aria-label="Interactive OneMap Singapore Bus Route and Rain Radar Map"
      />

      {/* Clicked Map Location Inspector (OneMap Reverse Geocode) */}
      {(inspectedPlace || isGeocodingClick) && allowMapClickPick && (
        <div className="absolute bottom-14 left-3 z-[500] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg p-3 shadow-md max-w-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {isGeocodingClick
                    ? 'Looking up OneMap address…'
                    : inspectedPlace?.displayLabel}
                </div>
                {inspectedPlace && !isGeocodingClick && (
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                    {inspectedPlace.lat.toFixed(5)}, {inspectedPlace.lng.toFixed(5)} ·{' '}
                    {inspectedPlace.source === 'onemap' ? 'OneMap' : 'SG Grid'}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInspectedPlace(null)}
              aria-label="Close map pin inspector"
              className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {inspectedPlace && !isGeocodingClick && (
            <div className="flex items-center gap-2 mt-2.5">
              {onSetOriginFromMap && (
                <button
                  type="button"
                  onClick={() => {
                    onSetOriginFromMap(placeInfoToLocation(inspectedPlace));
                    setInspectedPlace(null);
                  }}
                  className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  Set Start
                </button>
              )}
              {onSetDestinationFromMap && (
                <button
                  type="button"
                  onClick={() => {
                    onSetDestinationFromMap(placeInfoToLocation(inspectedPlace));
                    setInspectedPlace(null);
                  }}
                  className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Set End
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom Legend & OneMap Attribution Bar */}
      <div className="absolute bottom-3 left-3 right-3 z-[500] flex flex-wrap items-center justify-between gap-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {!radarFocusMode && (
            <>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-3.5 h-1 bg-blue-700 inline-block rounded-full" />
                Bus Route
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-3.5 h-0.5 border-b-2 border-dashed border-emerald-700 inline-block" />
                Sheltered Walk
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-3.5 h-0.5 border-b-2 border-dashed border-amber-600 inline-block" />
                Uncovered Walk
              </span>
            </>
          )}

          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="text-slate-700 font-medium">Rain Intensity</span>
            <span className="text-[10px] font-mono text-slate-500">Light</span>
            <span
              aria-label="Rain intensity color gradient from light cyan-green through yellow-orange to intense red-purple"
              className="w-28 sm:w-36 h-2.5 rounded-sm inline-block border border-slate-300/60"
              style={{
                background:
                  'linear-gradient(90deg, #38bdf8 0%, #22c55e 22%, #eab308 46%, #f97316 68%, #ef4444 85%, #a855f7 100%)',
              }}
            />
            <span className="text-[10px] font-mono text-slate-500">Intense</span>
          </div>

          {radarFocusMode && (
            <div className="hidden lg:flex items-center gap-2.5 text-[10px] text-slate-600 font-mono tabular-nums">
              {RAIN_INTENSITY_LEGEND.map((stop) => (
                <span key={stop.label} className="flex items-center gap-1 whitespace-nowrap">
                  <span
                    className="w-2 h-2 rounded-[2px] inline-block"
                    style={{ backgroundColor: stop.hex }}
                  />
                  {stop.label} ({stop.range})
                </span>
              ))}
            </div>
          )}
        </div>
        <span className="text-slate-500 font-mono tabular-nums whitespace-nowrap">
          Zoom {zoomLevel} · OneMap SLA · {allowMapClickPick ? 'Click map or stop' : 'Hover stations'}
        </span>
      </div>
    </div>
  );
};
