import { useEffect, useRef, useState } from 'react';
import {
  fitBoundsWithMaxZoom,
  getGoogleMapsApiKey,
  googleMapInteractionOptions,
  loadGoogleMaps,
} from '../utils/loadGoogleMaps';

const DEFAULT_CENTER = { lat: 28.594, lng: 77.0255 };
const DEFAULT_ZOOM = 14;

function validPoint(p) {
  const lat = Number(p?.latitude ?? p?.lat);
  const lng = Number(p?.longitude ?? p?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function clearOverlays(overlays) {
  overlays.forEach((o) => {
    if (o?.setMap) o.setMap(null);
  });
  overlays.length = 0;
}

function boundsSpan(bounds) {
  if (!bounds) return 0;
  const ne = bounds.getNorthEast();
  const sw = bounds.getSouthWest();
  return Math.max(Math.abs(ne.lat() - sw.lat()), Math.abs(ne.lng() - sw.lng()));
}

/** refitKey change (device filter) → fit map once; live GPS updates only move markers (no zoom jump). */
export default function GpsTrackMap({ points = [], latestId, height = 380, refitKey = '' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const polylineRef = useRef(null);
  const lastRefitKeyRef = useRef('');
  const [mapError, setMapError] = useState('');
  const [mapsReady, setMapsReady] = useState(false);

  useEffect(() => {
    const key = getGoogleMapsApiKey();
    if (!key) {
      setMapError('Set VITE_GOOGLE_MAPS_API_KEY in frontend/.env and restart npm run dev.');
      return undefined;
    }
    let cancelled = false;
    loadGoogleMaps(key)
      .then((maps) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const map = new maps.Map(containerRef.current, {
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          mapTypeControl: true,
          streetViewControl: false,
          fullscreenControl: true,
          zoomControl: true,
          ...googleMapInteractionOptions,
        });
        mapRef.current = map;
        setMapsReady(true);
        setMapError('');
      })
      .catch((e) => {
        if (!cancelled) setMapError(e.message || 'Google Maps could not load');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps || !mapsReady) return;

    clearOverlays(overlaysRef.current);
    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    const sorted = [...points].filter(validPoint).slice(0, 200);
    if (!sorted.length) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      lastRefitKeyRef.current = '';
      return;
    }

    const bounds = new maps.LatLngBounds();
    const latLngs = [];

    sorted.forEach((p) => {
      const lat = Number(p.latitude ?? p.lat);
      const lng = Number(p.longitude ?? p.lng);
      latLngs.push({ lat, lng });
      bounds.extend({ lat, lng });

      const isLatest = latestId && (p.id === latestId || (latestId === 'live' && p.id === 'live'));
      const marker = new maps.Marker({
        position: { lat, lng },
        map,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: isLatest ? 9 : 5,
          fillColor: isLatest ? '#a78bfa' : '#60a5fa',
          fillOpacity: 0.85,
          strokeColor: isLatest ? '#7c3aed' : '#2563eb',
          strokeWeight: isLatest ? 3 : 1,
        },
      });
      const time = p.recorded_at ? new Date(p.recorded_at).toLocaleString() : '—';
      const info = new maps.InfoWindow({
        content: `<strong>${p.deviceId || 'GPS'}</strong><br/>${lat.toFixed(6)}, ${lng.toFixed(6)}<br/>${time}<br/>Speed: ${Number(p.speed ?? 0).toFixed(1)} km/h`,
      });
      marker.addListener('click', () => info.open({ map, anchor: marker }));
      overlaysRef.current.push(marker);
    });

    if (latLngs.length > 1) {
      const chronological = [...sorted]
        .sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at))
        .map((p) => ({
          lat: Number(p.latitude ?? p.lat),
          lng: Number(p.longitude ?? p.lng),
        }));
      const line = new maps.Polyline({
        path: chronological,
        strokeColor: '#6366f1',
        strokeOpacity: 0.75,
        strokeWeight: 3,
        geodesic: true,
        icons:
          chronological.length > 80
            ? [
                {
                  icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.75, scale: 2 },
                  offset: '0',
                  repeat: '12px',
                },
              ]
            : undefined,
      });
      line.setMap(map);
      polylineRef.current = line;
      overlaysRef.current.push(line);
    }

    const refitToken = String(refitKey ?? '');
    const shouldRefit = refitToken !== lastRefitKeyRef.current;
    if (!shouldRefit) return undefined;

    lastRefitKeyRef.current = refitToken;
    const last = latLngs[latLngs.length - 1];
    if (latLngs.length === 1 || boundsSpan(bounds) < 0.00008) {
      map.setCenter(last);
      map.setZoom(16);
      return undefined;
    }
    return fitBoundsWithMaxZoom(map, bounds, { top: 28, right: 28, bottom: 28, left: 28 }, 17);
  }, [points, latestId, mapsReady, refitKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapsReady) return;
    const t = setTimeout(() => {
      window.google?.maps?.event?.trigger(map, 'resize');
    }, 200);
    return () => clearTimeout(t);
  }, [height, mapsReady]);

  return (
    <div className="hmi32-gps-map-wrap">
      {mapError ? (
        <p className="hmi32-gps-map-legend" style={{ color: '#b91c1c', padding: '0.5rem 0.75rem' }}>
          {mapError}
        </p>
      ) : null}
      <div
        ref={containerRef}
        className="hmi32-gps-map"
        style={{ height, width: '100%', borderRadius: '0 0 8px 8px' }}
        aria-label="GPS track map"
      />
      <p className="hmi32-gps-map-legend">
        <span className="hmi32-gps-map-legend__dot hmi32-gps-map-legend__dot--trail" /> Track points
        <span className="hmi32-gps-map-legend__dot hmi32-gps-map-legend__dot--live" /> Latest fix
      </p>
    </div>
  );
}