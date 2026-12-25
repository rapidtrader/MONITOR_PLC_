import { useEffect, useRef, useState } from 'react';
import {
  clearGoogleOverlays,
  fitBoundsWithMaxZoom,
  getGoogleMapsApiKey,
  googleMapInteractionOptions,
  loadGoogleMaps,
} from '../../utils/loadGoogleMaps';

const DEFAULT_CENTER = { lat: 28.594, lng: 77.0255 };
const DEFAULT_ZOOM = 12;
const BLINK_MS = 480;
const BLINK_HIGH = 1;
const BLINK_LOW = 0.25;

const ARROW_SVG_PATH = 'M 0 -10 L 8 9 L 0 4 L -8 9 Z';

function approxDistMeters(a, b) {
  const R = 6371000;
  const x = ((b.lng - a.lng) * Math.PI) / 180 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const y = ((b.lat - a.lat) * Math.PI) / 180;
  return Math.sqrt(x * x + y * y) * R;
}

function calcBearingDeg(a, b) {
  const r1 = (a.lat * Math.PI) / 180;
  const r2 = (b.lat * Math.PI) / 180;
  const dL = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dL) * Math.cos(r2);
  const x = Math.cos(r1) * Math.sin(r2) - Math.sin(r1) * Math.cos(r2) * Math.cos(dL);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function computeHeadingDeg(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  const last = points[points.length - 1];
  for (let i = points.length - 2; i >= 0; i -= 1) {
    if (approxDistMeters(points[i], last) >= 1.5) {
      return calcBearingDeg(points[i], last);
    }
  }
  return 0;
}

function plannedPolylineOptions(path) {
  return {
    path,
    strokeColor: '#6d28d9',
    strokeOpacity: 0.9,
    strokeWeight: 5,
    geodesic: true,
  };
}

export default function PlanVsActualMap({ plannedPolylines = [], actualTrack = [], height = 340 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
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

    clearGoogleOverlays(overlaysRef.current);

    const blinkTargets = [];
    const registerBlink = (overlay, highOpacity) => {
      if (overlay?.setOptions) {
        blinkTargets.push({ overlay, highOpacity, lowOpacity: BLINK_LOW });
      }
    };

    const bounds = new maps.LatLngBounds();
    let hasBounds = false;

    const extendPath = (path) => {
      path.forEach((pt) => {
        bounds.extend(pt);
        hasBounds = true;
      });
    };

    for (const line of plannedPolylines) {
      const path = line
        .map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      if (path.length > 1) {
        const poly = new maps.Polyline(plannedPolylineOptions(path));
        poly.setMap(map);
        overlaysRef.current.push(poly);
        registerBlink(poly, 0.9);
        extendPath(path);
      } else if (path.length === 1) {
        const marker = new maps.Marker({
          position: path[0],
          map,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 6,
            fillColor: '#a78bfa',
            fillOpacity: 0.9,
            strokeColor: '#6d28d9',
            strokeWeight: 2,
          },
        });
        overlaysRef.current.push(marker);
        registerBlink(marker, 0.9);
        extendPath(path);
      }
    }

    const actual = actualTrack
      .map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }))
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

    if (actual.length > 1) {
      const line = new maps.Polyline({
        path: actual,
        strokeColor: '#16a34a',
        strokeOpacity: 0.9,
        strokeWeight: 3,
        geodesic: true,
      });
      line.setMap(map);
      overlaysRef.current.push(line);
      registerBlink(line, 0.9);
      extendPath(actual);
    }

    if (actual.length >= 1) {
      const currentPt = actual[actual.length - 1];
      const heading = computeHeadingDeg(actual);
      const arrowMarker = new maps.Marker({
        position: currentPt,
        map,
        zIndex: 999,
        title: 'Current position',
        icon: {
          path: ARROW_SVG_PATH,
          scale: 1.7,
          rotation: heading,
          fillColor: '#ef4444',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
          anchor: new maps.Point(0, 0),
        },
      });
      overlaysRef.current.push(arrowMarker);
      blinkTargets.push({
        overlay: arrowMarker,
        isMarker: true,
        highOpacity: BLINK_HIGH,
        lowOpacity: BLINK_LOW,
      });
      if (actual.length === 1) {
        bounds.extend(currentPt);
        hasBounds = true;
      }
    }

    let blinkOn = true;
    let blinkTimer = null;
    if (blinkTargets.length) {
      blinkTimer = setInterval(() => {
        blinkOn = !blinkOn;
        for (const { overlay, isMarker, highOpacity, lowOpacity } of blinkTargets) {
          const op = blinkOn ? highOpacity : lowOpacity;
          if (overlay.getVisible?.() === false) continue;
          if (isMarker && overlay.setOpacity) {
            overlay.setOpacity(op);
          } else {
            overlay.setOptions({
              strokeOpacity: op,
              fillOpacity: op,
            });
          }
        }
      }, BLINK_MS);
    }

    if (!hasBounds) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return () => {
        if (blinkTimer) clearInterval(blinkTimer);
      };
    }

    const clearFit = fitBoundsWithMaxZoom(map, bounds, { top: 32, right: 32, bottom: 32, left: 32 }, 16);
    return () => {
      if (blinkTimer) clearInterval(blinkTimer);
      clearFit?.();
    };
  }, [plannedPolylines, actualTrack, mapsReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      window.google?.maps?.event?.trigger(map, 'resize');
    }, 120);
    return () => clearTimeout(t);
  }, [height, plannedPolylines.length, actualTrack.length, mapsReady]);

  return (
    <div className="sweep-pva-legend-wrap sweep-pva-legend-wrap--blink">
      {mapError ? (
        <p className="sweep-pva-legend" style={{ color: '#b91c1c' }}>
          {mapError}
        </p>
      ) : null}
      <div ref={containerRef} style={{ height, width: '100%' }} />
      <p className="sweep-pva-legend">
        <span className="sweep-pva-legend__planned" /> Planned route
        <span className="sweep-pva-legend__actual" /> Actual GPS track
        <span
          aria-hidden="true"
          style={{
            display: 'inline-block',
            width: 0,
            height: 0,
            marginLeft: 10,
            marginRight: 4,
            borderLeft: '5px solid transparent',
            borderRight: '5px solid transparent',
            borderBottom: '10px solid #ef4444',
            verticalAlign: 'middle',
          }}
        /> Current position
      </p>
    </div>
  );
}