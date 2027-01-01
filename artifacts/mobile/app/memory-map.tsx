import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type CameraRef,
  type MapRef,
  type PressEvent,
  type PressEventWithFeatures,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import {
  isValidMapCoordinate,
  MAP_REGIONS,
  PLACE_QUICK_PRESETS,
  type MemoryMapPin,
} from '@/services/features/expansionFeaturesModel';
import {
  buildMapStyleForMode,
  formatMapScaleLabel,
  getAttributionForMapMode,
  getZoomRangeForMapMode,
  MEMORY_MAP_PRESETS,
  type MapVisualMode,
} from '@/services/maps/memoryMapStyle';
import {
  extractSelectedFeatureInfo,
  reverseGeocodeCoordinate,
  searchVerifiedPlaces,
  type GeocodedPlaceResult,
  type SelectedMapFeatureSummary,
} from '@/services/maps/geocodingService';
import {
  buildAccuracyCirclePolygon,
  fetchForegroundDeviceLocation,
  getLocationStatusMessage,
  inspectLocationActivationState,
  openAppSettings,
  openSystemLocationSettings,
  subscribeForegroundHeading,
  type CurrentLocationSnapshot,
  type LocationActivationState,
  type LocationLookupStatus,
} from '@/services/maps/locationService';
import {
  fetchNearbyStreetLevelImagery,
  fetchStreetLevelStep,
  type StreetLevelPhoto,
} from '@/services/maps/streetLevelService';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const PIN_TINTS = ['#FF4B9E', '#F5D28A', '#7DD3FC', '#C084FC', '#34D399'] as const;

const MAP_STYLE_OPTIONS: Array<{
  id: MapVisualMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'standard', label: 'Velvet Dark', icon: 'moon' },
  { id: 'moonlight', label: 'Moonlight', icon: 'sunny' },
  { id: 'satellite', label: 'Satellite', icon: 'planet' },
  { id: 'hybrid', label: 'Hybrid', icon: 'layers' },
  { id: 'three_d', label: '3D View', icon: 'cube' },
];

const EMPTY_GEOJSON: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

interface ActiveSpotSheet {
  latitude: number;
  longitude: number;
  title: string;
  subtitle: string;
  categoryLabel: string;
  heightNote: string | null;
  sourceLabel: string;
  isBuildingOrPoi: boolean;
}

function MemoryMapContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { width: winW } = useWindowDimensions();
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const { loaded, mapPins, upsertMapPin, deleteMapPin } = useExpansionFeatures();

  const mapRef = useRef<MapRef | null>(null);
  const cameraRef = useRef<CameraRef | null>(null);
  const headingUnsubRef = useRef<(() => void) | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const skipNextDebounceRef = useRef(false);
  const sessionDismissedPromptRef = useRef(false);
  const awaitingSettingsReturnRef = useRef(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [regionId, setRegionId] = useState<'india' | 'world'>('india');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mapVisualMode, setMapVisualMode] = useState<MapVisualMode>(
    theme.isLight ? 'moonlight' : 'standard',
  );
  const [mapStyleKey, setMapStyleKey] = useState(0);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);

  const [currentZoom, setCurrentZoom] = useState(MEMORY_MAP_PRESETS.india.zoom);
  const [currentBearing, setCurrentBearing] = useState(0);
  const [currentPitch, setCurrentPitch] = useState(0);
  const [currentCenter, setCurrentCenter] = useState<[number, number]>(
    MEMORY_MAP_PRESETS.india.center,
  );

  // Foreground-only device location + manual activation popup state
  const [locationStatus, setLocationStatus] = useState<LocationLookupStatus>('idle');
  const [locationBannerMsg, setLocationBannerMsg] = useState<string | null>(null);
  const [deviceLocation, setDeviceLocation] = useState<CurrentLocationSnapshot | null>(null);
  const [deviceHeadingDeg, setDeviceHeadingDeg] = useState<number | null>(null);
  const [activationModalOpen, setActivationModalOpen] = useState(false);
  const [activationBusy, setActivationBusy] = useState(false);
  const [activationState, setActivationState] = useState<LocationActivationState | null>(null);
  const [activationFeedbackMsg, setActivationFeedbackMsg] = useState<string | null>(null);

  // Verified place search (OpenStreetMap Nominatim)
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchStatusMsg, setSearchStatusMsg] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<GeocodedPlaceResult[]>([]);

  // Active selected spot / building highlight
  const [activeSpot, setActiveSpot] = useState<ActiveSpotSheet | null>(null);
  const [highlightedFootprint, setHighlightedFootprint] = useState<GeoJSON.FeatureCollection | null>(
    null,
  );
  const [emptyHintDismissed, setEmptyHintDismissed] = useState(false);

  // Open Panoramax street imagery viewer state
  const [streetChecking, setStreetChecking] = useState(false);
  const [streetViewerOpen, setStreetViewerOpen] = useState(false);
  const [streetPhotos, setStreetPhotos] = useState<StreetLevelPhoto[]>([]);
  const [streetIndex, setStreetIndex] = useState(0);
  const [activeStreetPhoto, setActiveStreetPhoto] = useState<StreetLevelPhoto | null>(null);
  const [streetStepLoading, setStreetStepLoading] = useState(false);
  const [streetZoomScale, setStreetZoomScale] = useState(1);

  const [selectedPin, setSelectedPin] = useState<MemoryMapPin | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [placeLabel, setPlaceLabel] = useState('');
  const [dateYmd, setDateYmd] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [latStr, setLatStr] = useState('19.076');
  const [lngStr, setLngStr] = useState('72.8777');
  const [tint, setTint] = useState<string>(PIN_TINTS[0]);
  const [visibility, setVisibility] = useState<'shared' | 'private'>('shared');
  const [photoId, setPhotoId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);

  const isOffline = privateSpace?.connectionState === 'offline';

  const mapStyle = useMemo(() => buildMapStyleForMode(mapVisualMode), [mapVisualMode]);
  const zoomRange = useMemo(() => getZoomRangeForMapMode(mapVisualMode), [mapVisualMode]);
  const attributionText = useMemo(() => getAttributionForMapMode(mapVisualMode), [mapVisualMode]);

  const accuracyCircleGeoJson = useMemo(() => {
    if (!deviceLocation) return EMPTY_GEOJSON;
    return buildAccuracyCirclePolygon(
      deviceLocation.longitude,
      deviceLocation.latitude,
      deviceLocation.accuracyMeters,
    );
  }, [deviceLocation]);

  const scaleInfo = useMemo(
    () => formatMapScaleLabel(currentZoom, currentCenter[1]),
    [currentCenter, currentZoom],
  );

  const sortedPins = useMemo(
    () => [...mapPins].sort((a, b) => b.dateYmd.localeCompare(a.dateYmd)),
    [mapPins],
  );

  // Subtle icon pulse inside the "Enable Your Location" popup
  useEffect(() => {
    if (!activationModalOpen) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.12, duration: 950, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1.0, duration: 950, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [activationModalOpen, pulseAnim]);

  useEffect(() => {
    setMapVisualMode((prev) => {
      if (prev === 'standard' || prev === 'moonlight') {
        return theme.isLight ? 'moonlight' : 'standard';
      }
      return prev;
    });
  }, [theme.isLight]);

  useEffect(() => {
    return () => {
      headingUnsubRef.current?.();
      headingUnsubRef.current = null;
      searchAbortRef.current?.abort();
    };
  }, []);

  const startForegroundHeadingWatch = useCallback(async () => {
    headingUnsubRef.current?.();
    headingUnsubRef.current = null;
    const unsub = await subscribeForegroundHeading((deg) => {
      setDeviceHeadingDeg(deg);
    });
    headingUnsubRef.current = unsub;
  }, []);

  const runLiveFixAndCenter = useCallback(
    async (attemptEnableServices: boolean) => {
      setActivationBusy(true);
      setActivationFeedbackMsg(null);
      const res = await fetchForegroundDeviceLocation({
        attemptEnableServices,
        onStatus: (status, snap) => {
          setLocationStatus(status);
          setLocationBannerMsg(getLocationStatusMessage(status, snap));
          if (snap) setDeviceLocation(snap);
        },
      });
      setActivationBusy(false);

      const latest = await inspectLocationActivationState();
      setActivationState(latest);
      setLocationStatus(res.status);
      setLocationBannerMsg(res.message);

      if (res.snapshot) {
        setDeviceLocation(res.snapshot);
        if (res.snapshot.headingDeg !== null) {
          setDeviceHeadingDeg(res.snapshot.headingDeg);
        }
        void startForegroundHeadingWatch();
        setActivationModalOpen(false);
        awaitingSettingsReturnRef.current = false;
        setViewMode('map');
        cameraRef.current?.flyTo({
          center: [res.snapshot.longitude, res.snapshot.latitude],
          zoom: 15.8,
          bearing: 0,
          pitch: mapVisualMode === 'three_d' ? 50 : 20,
          duration: 900,
        });
        triggerGentleHaptic('success');
        return;
      }

      if (res.permanentlyDenied) {
        setActivationFeedbackMsg(
          'Location permission is disabled in Android App Settings. Tap Open App Settings below to grant access, or tap Not Now to continue manually.',
        );
        setActivationModalOpen(true);
        return;
      }

      if (res.needsSystemSettings) {
        setActivationFeedbackMsg(
          'Device Location is turned off in Android Settings. Tap Open Android Location Settings below, enable Location, then return to the app.',
        );
        setActivationModalOpen(true);
        return;
      }

      if (res.status === 'permission_denied') {
        setActivationFeedbackMsg(
          'Current location cannot be shown without permission. India View, World View, and manual Memory Pins remain ready.',
        );
        return;
      }

      if (res.status === 'location_unavailable' || res.status === 'error') {
        setActivationFeedbackMsg(res.message);
      }
    },
    [mapVisualMode, startForegroundHeadingWatch],
  );

  // Check foreground permission & Android location services cleanly on opening Memory Map
  useEffect(() => {
    let active = true;
    void inspectLocationActivationState().then((state) => {
      if (!active) return;
      setActivationState(state);
      if (state.needsActivationPrompt && !sessionDismissedPromptRef.current) {
        setActivationModalOpen(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Automatically recheck permissions & location services when user returns from Android Settings
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' || !awaitingSettingsReturnRef.current) return;
      awaitingSettingsReturnRef.current = false;
      void inspectLocationActivationState().then((state) => {
        setActivationState(state);
        if (!state.needsActivationPrompt) {
          void runLiveFixAndCenter(false);
        } else {
          setActivationFeedbackMsg(
            !state.granted
              ? 'Permission is still disabled in App Settings.'
              : 'Device location services are still off in Android Settings.',
          );
        }
      });
    });
    return () => sub.remove();
  }, [runLiveFixAndCenter]);

  // Debounced live place search while typing
  useEffect(() => {
    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 3) {
      searchAbortRef.current?.abort();
      if (q.length === 0) {
        setSearchResults([]);
        setSearchStatusMsg(null);
      }
      return;
    }

    const timer = setTimeout(() => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      void searchVerifiedPlaces(
        q,
        regionId === 'india' ? 'in' : undefined,
        ctrl.signal,
      ).then((res) => {
        if (res.status === 'aborted') return;
        setSearching(false);
        setSearchResults(res.results);
        if (res.status === 'offline') {
          setSearchStatusMsg('Place search requires an internet connection.');
        } else if (res.status === 'empty') {
          setSearchStatusMsg('No verified places found for that query.');
        } else {
          setSearchStatusMsg(null);
        }
      });
    }, 420);

    return () => clearTimeout(timer);
  }, [regionId, searchQuery]);

  const handleCurrentLocationTap = useCallback(async () => {
    triggerGentleHaptic('selection');
    const state = await inspectLocationActivationState();
    setActivationState(state);
    if (!state.needsActivationPrompt) {
      await runLiveFixAndCenter(false);
      return;
    }
    setActivationFeedbackMsg(null);
    setActivationModalOpen(true);
  }, [runLiveFixAndCenter]);

  const flyToPreset = useCallback((nextRegion: 'india' | 'world') => {
    setRegionId(nextRegion);
    const preset = MEMORY_MAP_PRESETS[nextRegion];
    cameraRef.current?.flyTo({
      center: preset.center,
      zoom: preset.zoom,
      bearing: 0,
      pitch: 0,
      duration: 850,
    });
  }, []);

  const flyToPin = useCallback(
    (pin: MemoryMapPin, zoom = 15) => {
      setViewMode('map');
      setSelectedPin(null);
      setTimeout(() => {
        cameraRef.current?.flyTo({
          center: [pin.longitude, pin.latitude],
          zoom,
          bearing: 0,
          pitch: mapVisualMode === 'three_d' ? 50 : 28,
          duration: 850,
        });
      }, 70);
    },
    [mapVisualMode],
  );

  const handleRecenterCamera = useCallback(() => {
    triggerGentleHaptic('selection');
    if (deviceLocation && isValidMapCoordinate(deviceLocation.latitude, deviceLocation.longitude)) {
      cameraRef.current?.flyTo({
        center: [deviceLocation.longitude, deviceLocation.latitude],
        zoom: Math.max(currentZoom, 15.2),
        bearing: 0,
        pitch: mapVisualMode === 'three_d' ? 50 : currentPitch,
        duration: 650,
      });
      setLocationBannerMsg(
        deviceLocation.isCached
          ? 'Recentered on cached device fix'
          : 'Recentered on current location',
      );
      return;
    }

    if (sortedPins.length === 1) {
      flyToPin(sortedPins[0], 14.2);
      return;
    }
    if (sortedPins.length > 1) {
      let west = sortedPins[0].longitude;
      let east = sortedPins[0].longitude;
      let south = sortedPins[0].latitude;
      let north = sortedPins[0].latitude;
      for (const p of sortedPins) {
        if (p.longitude < west) west = p.longitude;
        if (p.longitude > east) east = p.longitude;
        if (p.latitude < south) south = p.latitude;
        if (p.latitude > north) north = p.latitude;
      }
      if (east - west < 0.002 && north - south < 0.002) {
        flyToPin(sortedPins[0], 14.5);
        return;
      }
      cameraRef.current?.fitBounds([west, south, east, north], {
        padding: { top: 80, right: 64, bottom: 96, left: 64 },
        duration: 750,
      });
      return;
    }

    setLocationBannerMsg('Location is not active yet — tap Current Location or Enable Location.');
    flyToPreset(regionId);
  }, [
    currentPitch,
    currentZoom,
    deviceLocation,
    flyToPin,
    flyToPreset,
    mapVisualMode,
    regionId,
    sortedPins,
  ]);

  const handleSelectStyleMode = useCallback(
    (mode: MapVisualMode) => {
      triggerGentleHaptic('selection');
      setMapVisualMode(mode);
      if (mode === 'three_d') {
        cameraRef.current?.easeTo({
          center: currentCenter,
          zoom: Math.max(currentZoom, 15.2),
          bearing: currentBearing,
          pitch: 52,
          duration: 600,
        });
      } else if ((mode === 'satellite' || mode === 'hybrid') && currentZoom > 18.5) {
        cameraRef.current?.zoomTo(18.5, { duration: 320 });
      }
    },
    [currentBearing, currentCenter, currentZoom],
  );

  const handleTogglePitch3D = useCallback(() => {
    triggerGentleHaptic('selection');
    const nextPitch = currentPitch > 15 ? 0 : 52;
    cameraRef.current?.easeTo({
      center: currentCenter,
      zoom: nextPitch > 0 ? Math.max(currentZoom, 14.2) : currentZoom,
      bearing: currentBearing,
      pitch: nextPitch,
      duration: 450,
    });
  }, [currentBearing, currentCenter, currentPitch, currentZoom]);

  const handleRegionChange = useCallback((ev: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const state = ev.nativeEvent;
    if (Number.isFinite(state.zoom)) setCurrentZoom(state.zoom);
    if (Number.isFinite(state.bearing)) setCurrentBearing(state.bearing);
    if (Number.isFinite(state.pitch)) setCurrentPitch(state.pitch);
    if (Array.isArray(state.center) && state.center.length === 2) {
      setCurrentCenter([state.center[0], state.center[1]]);
    }
  }, []);

  const handleSearchPlaces = useCallback(async () => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchStatusMsg('Enter at least 2 characters to search.');
      return;
    }
    Keyboard.dismiss();
    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearching(true);
    setSearchStatusMsg(null);
    const res = await searchVerifiedPlaces(
      q,
      regionId === 'india' ? 'in' : undefined,
      ctrl.signal,
    );
    if (res.status === 'aborted') return;
    setSearching(false);
    setSearchResults(res.results);
    if (res.status === 'offline') {
      setSearchStatusMsg('Place search requires an internet connection.');
    } else if (res.status === 'empty') {
      setSearchStatusMsg('No matching verified places found. Try a city, road, or landmark.');
    }
  }, [regionId, searchQuery]);

  const handlePickSearchResult = useCallback(
    (place: GeocodedPlaceResult) => {
      Keyboard.dismiss();
      skipNextDebounceRef.current = true;
      setSearchQuery(place.shortLabel);
      setSearchResults([]);
      setSearchStatusMsg(null);
      setHighlightedFootprint(null);
      setActiveSpot({
        latitude: place.latitude,
        longitude: place.longitude,
        title: place.shortLabel,
        subtitle: place.displayName,
        categoryLabel: place.category ? `Search · ${place.category}` : 'Verified Place',
        heightNote: null,
        sourceLabel: place.source,
        isBuildingOrPoi: true,
      });
      cameraRef.current?.flyTo({
        center: [place.longitude, place.latitude],
        zoom: place.roadOrFeature ? 16.0 : 12.2,
        bearing: 0,
        pitch: mapVisualMode === 'three_d' ? 50 : 28,
        duration: 900,
      });
    },
    [mapVisualMode],
  );

  const handleMapTap = useCallback(
    async (ev: NativeSyntheticEvent<PressEvent | PressEventWithFeatures>) => {
      if (searchResults.length > 0) setSearchResults([]);
      const coords = ev.nativeEvent?.lngLat;
      const point = ev.nativeEvent?.point;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const [lng, lat] = coords;
      if (!isValidMapCoordinate(lat, lng)) return;

      let featureSummary: SelectedMapFeatureSummary | null = null;
      if (Array.isArray(point) && point.length === 2 && mapRef.current) {
        try {
          const queryLayers =
            mapVisualMode === 'satellite'
              ? []
              : mapVisualMode === 'hybrid'
              ? ['building', 'poi_landmarks', 'highway_name_other', 'highway_major_inner']
              : ['building-3d', 'building', 'poi_landmarks', 'highway_name_other'];
          if (queryLayers.length > 0) {
            const rendered = await mapRef.current.queryRenderedFeatures(point, {
              layers: queryLayers,
            });
            featureSummary = extractSelectedFeatureInfo(rendered as unknown[], lat, lng);
          }
        } catch {
          featureSummary = null;
        }
      }

      if (!featureSummary) {
        if (activeSpot) {
          setActiveSpot(null);
          setHighlightedFootprint(null);
        }
        return;
      }

      triggerGentleHaptic('selection');
      setHighlightedFootprint(featureSummary.highlightFeatureCollection);
      setActiveSpot({
        latitude: lat,
        longitude: lng,
        title: featureSummary.title ?? 'Checking building / street name…',
        subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        categoryLabel: featureSummary.categoryLabel,
        heightNote:
          featureSummary.heightMeters !== null
            ? `OSM height: ${featureSummary.heightMeters} m`
            : featureSummary.kind === 'building'
            ? 'Height unmapped in OSM'
            : null,
        sourceLabel: 'OpenFreeMap Vector Feature',
        isBuildingOrPoi: true,
      });

      const rev = await reverseGeocodeCoordinate(lat, lng);
      setActiveSpot((prev) => {
        if (!prev || Math.abs(prev.latitude - lat) > 0.0001) return prev;
        return {
          ...prev,
          title:
            featureSummary?.title ??
            (rev.status === 'ok' ? rev.shortLabel : 'Unnamed Building (OSM)'),
          subtitle: rev.fullDisplayName ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          sourceLabel:
            featureSummary?.title && rev.status === 'ok'
              ? 'OpenFreeMap + OSM Nominatim'
              : rev.source,
        };
      });
    },
    [activeSpot, mapVisualMode, searchResults.length],
  );

  const handleMapLongPress = useCallback(
    async (ev: NativeSyntheticEvent<PressEvent | PressEventWithFeatures>) => {
      const coords = ev.nativeEvent?.lngLat;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const [lng, lat] = coords;
      if (!isValidMapCoordinate(lat, lng)) return;
      triggerGentleHaptic('selection');
      setHighlightedFootprint(null);
      setActiveSpot({
        latitude: lat,
        longitude: lng,
        title: 'Checking verified address…',
        subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        categoryLabel: 'Pinned Map Spot',
        heightNote: null,
        sourceLabel: 'Coordinates Only',
        isBuildingOrPoi: false,
      });
      const rev = await reverseGeocodeCoordinate(lat, lng);
      setActiveSpot((prev) => {
        if (!prev || Math.abs(prev.latitude - lat) > 0.0001) return prev;
        return {
          ...prev,
          title: rev.shortLabel,
          subtitle: rev.fullDisplayName ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          sourceLabel: rev.source,
        };
      });
    },
    [],
  );

  const handleOpenStreetLevel = useCallback(
    async (targetLat?: number, targetLng?: number) => {
      const lat = targetLat ?? activeSpot?.latitude ?? selectedPin?.latitude ?? currentCenter[1];
      const lng = targetLng ?? activeSpot?.longitude ?? selectedPin?.longitude ?? currentCenter[0];
      if (!isValidMapCoordinate(lat, lng)) return;
      triggerGentleHaptic('selection');
      setSelectedPin(null);
      setStreetChecking(true);
      const result = await fetchNearbyStreetLevelImagery(lat, lng);
      setStreetChecking(false);

      if (result.status !== 'available' || !result.selected) {
        Alert.alert(
          result.status === 'offline' ? 'Street Imagery Unreachable' : 'No Open Street Imagery Here',
          result.message,
        );
        return;
      }

      setStreetPhotos(result.photos);
      setStreetIndex(0);
      setActiveStreetPhoto(result.selected);
      setStreetZoomScale(1);
      setStreetViewerOpen(true);
    },
    [activeSpot, currentCenter, selectedPin],
  );

  const handleStepStreetPhoto = useCallback(
    async (direction: 'prev' | 'next') => {
      if (!activeStreetPhoto || streetStepLoading) return;
      const targetUrl =
        direction === 'next' ? activeStreetPhoto.nextItemUrl : activeStreetPhoto.prevItemUrl;
      if (targetUrl) {
        setStreetStepLoading(true);
        const stepped = await fetchStreetLevelStep(
          targetUrl,
          activeSpot?.latitude ?? currentCenter[1],
          activeSpot?.longitude ?? currentCenter[0],
        );
        setStreetStepLoading(false);
        if (stepped) {
          setActiveStreetPhoto(stepped);
          setStreetZoomScale(1);
          return;
        }
      }

      if (streetPhotos.length > 1) {
        const delta = direction === 'next' ? 1 : -1;
        const nextIdx = (streetIndex + delta + streetPhotos.length) % streetPhotos.length;
        setStreetIndex(nextIdx);
        setActiveStreetPhoto(streetPhotos[nextIdx]);
        setStreetZoomScale(1);
      }
    },
    [activeSpot, activeStreetPhoto, currentCenter, streetIndex, streetPhotos, streetStepLoading],
  );

  const openEditor = (
    pin?: MemoryMapPin,
    initialSpot?: { lat: number; lng: number; label: string },
  ) => {
    setSelectedPin(null);
    if (pin) {
      setEditingId(pin.id);
      setTitle(pin.title);
      setPlaceLabel(pin.placeLabel);
      setDateYmd(pin.dateYmd);
      setNote(pin.note);
      setLatStr(String(pin.latitude));
      setLngStr(String(pin.longitude));
      setTint(pin.tint);
      setVisibility(pin.visibility);
      setPhotoId(pin.photoId ?? null);
    } else if (initialSpot) {
      setEditingId(null);
      setTitle('');
      setPlaceLabel(initialSpot.label);
      setDateYmd(new Date().toISOString().slice(0, 10));
      setNote('');
      setLatStr(initialSpot.lat.toFixed(6));
      setLngStr(initialSpot.lng.toFixed(6));
      setTint(PIN_TINTS[0]);
      setVisibility('shared');
      setPhotoId(null);
    } else {
      setEditingId(null);
      setTitle('');
      setPlaceLabel('');
      setDateYmd(new Date().toISOString().slice(0, 10));
      setNote('');
      setLatStr(currentCenter[1].toFixed(5));
      setLngStr(currentCenter[0].toFixed(5));
      setTint(PIN_TINTS[0]);
      setVisibility('shared');
      setPhotoId(null);
    }
    setModalOpen(true);
  };

  const handleResolveAddressInForm = async () => {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!isValidMapCoordinate(lat, lng)) {
      Alert.alert('Invalid Coordinates', 'Enter valid latitude and longitude first.');
      return;
    }
    setResolvingAddress(true);
    const outcome = await reverseGeocodeCoordinate(lat, lng);
    setResolvingAddress(false);
    if (outcome.status === 'ok') {
      setPlaceLabel(outcome.shortLabel);
    } else {
      Alert.alert(
        'Place Name Unavailable',
        'OpenStreetMap address lookup could not verify a street name here or you are offline. Keeping coordinates only.',
      );
    }
  };

  const handleSavePin = async () => {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!title.trim()) {
      Alert.alert('Title Needed', 'Give this special place memory a title.');
      return;
    }
    if (!isValidMapCoordinate(lat, lng)) {
      Alert.alert('Invalid Coordinates', 'Latitude must be -90..90 and longitude -180..180.');
      return;
    }
    setSaving(true);
    try {
      await upsertMapPin({
        id: editingId ?? undefined,
        title: title.trim(),
        placeLabel: placeLabel.trim() || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        dateYmd: dateYmd.trim() || new Date().toISOString().slice(0, 10),
        note: note.trim(),
        latitude: lat,
        longitude: lng,
        tint,
        photoId,
        visibility,
      });
      triggerGentleHaptic('success');
      setModalOpen(false);
      setActiveSpot(null);
      setHighlightedFootprint(null);
      if (viewMode === 'map') {
        cameraRef.current?.flyTo({
          center: [lng, lat],
          zoom: Math.max(currentZoom, 14.2),
          bearing: 0,
          pitch: mapVisualMode === 'three_d' ? 50 : 24,
          duration: 850,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#120526', '#210A3B', '#070210'];

  const topOverlayInset = isFullscreen ? Math.max(insets.top, 10) + 6 : 8;
  const bottomOverlayInset = Math.max(insets.bottom, 10) + 6;
  const activeHeading = deviceHeadingDeg ?? deviceLocation?.headingDeg ?? null;

  return (
    <LinearGradient colors={bg} style={styles.root}>
      {/* Compact Header (hidden during Fullscreen) */}
      {!isFullscreen && (
        <View
          style={[
            styles.header,
            { paddingTop: Math.max(insets.top, 12) + 4, borderBottomColor: theme.divider },
          ]}
        >
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            ]}
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]} numberOfLines={1}>
              NO BACKGROUND TRACKING · USER-CREATED PINS
            </Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Memory Map</Text>
          </View>
          <TouchableOpacity
            onPress={() =>
              openEditor(
                undefined,
                activeSpot
                  ? {
                      lat: activeSpot.latitude,
                      lng: activeSpot.longitude,
                      label: activeSpot.title,
                    }
                  : undefined,
              )
            }
            style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Ionicons name="pin" size={15} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>
              Pin
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {!isFullscreen && (
        <View style={styles.tabsStrip}>
          <PillSegmentedTabs
            value={viewMode}
            onChange={setViewMode}
            palette={pillPalette}
            height={38}
            accessibilityLabel="Memory map view toggle"
            items={[
              { id: 'map', label: 'Map View', count: sortedPins.length },
              { id: 'list', label: 'Accessible List' },
            ]}
          />
        </View>
      )}

      {viewMode === 'map' ? (
        <View style={styles.mapStage}>
          <MapLibreMap
            key={`map-${mapStyleKey}`}
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            light={{
              anchor: 'viewport',
              color: mapVisualMode === 'moonlight' ? '#FFF1F2' : '#FBCFE8',
              intensity: mapVisualMode === 'three_d' ? 0.55 : 0.4,
              position: [1.5, 195, 42],
            }}
            dragPan
            touchZoom
            doubleTapZoom
            doubleTapHoldZoom
            touchRotate
            touchPitch
            compass={false}
            scaleBar={false}
            attribution={false}
            logo={false}
            preferredFramesPerSecond={120}
            onWillStartLoadingMap={() => setMapLoading(true)}
            onDidFinishLoadingMap={() => {
              setMapLoading(false);
              setMapError(null);
            }}
            onDidFinishRenderingFrame={() => {
              if (mapLoading) setMapLoading(false);
            }}
            onDidFailLoadingMap={() => {
              setMapLoading(false);
              setMapError('Unable to load map tiles. Check internet connection.');
            }}
            onRegionIsChanging={handleRegionChange}
            onRegionDidChange={handleRegionChange}
            onPress={(ev) => void handleMapTap(ev)}
            onLongPress={(ev) => void handleMapLongPress(ev)}
          >
            <Camera
              ref={cameraRef}
              minZoom={zoomRange.minZoom}
              maxZoom={zoomRange.maxZoom}
              initialViewState={{
                center: MEMORY_MAP_PRESETS.india.center,
                zoom: MEMORY_MAP_PRESETS.india.zoom,
                bearing: 0,
                pitch: 0,
              }}
            />

            <GeoJSONSource id="loc-accuracy-src" data={accuracyCircleGeoJson}>
              <Layer
                id="loc-accuracy-fill"
                type="fill"
                paint={{ 'fill-color': '#3B82F6', 'fill-opacity': 0.16 }}
              />
              <Layer
                id="loc-accuracy-line"
                type="line"
                paint={{ 'line-color': '#60A5FA', 'line-width': 1.5, 'line-opacity': 0.72 }}
              />
            </GeoJSONSource>

            <GeoJSONSource
              id="selected-building-src"
              data={highlightedFootprint ?? EMPTY_GEOJSON}
            >
              <Layer
                id="selected-building-fill"
                type="fill"
                paint={{ 'fill-color': '#F472B6', 'fill-opacity': 0.34 }}
              />
              <Layer
                id="selected-building-outline"
                type="line"
                paint={{ 'line-color': '#FBCFE8', 'line-width': 2.2 }}
              />
            </GeoJSONSource>

            {deviceLocation ? (
              <Marker
                id="device-current-location"
                lngLat={[deviceLocation.longitude, deviceLocation.latitude]}
                anchor="center"
                onPress={() =>
                  setLocationBannerMsg(
                    getLocationStatusMessage('location_found', deviceLocation),
                  )
                }
              >
                <View style={styles.userLocWrap}>
                  {activeHeading !== null ? (
                    <View
                      style={[
                        styles.userHeadingCone,
                        { transform: [{ rotate: `${activeHeading}deg` }] },
                      ]}
                    >
                      <View style={styles.userHeadingPointer} />
                    </View>
                  ) : null}
                  <View style={styles.userLocHalo}>
                    <View style={styles.userLocDot} />
                  </View>
                </View>
              </Marker>
            ) : null}

            {activeSpot ? (
              <Marker
                id="active-selected-spot"
                lngLat={[activeSpot.longitude, activeSpot.latitude]}
                anchor="bottom"
                onPress={() =>
                  openEditor(undefined, {
                    lat: activeSpot.latitude,
                    lng: activeSpot.longitude,
                    label: activeSpot.title,
                  })
                }
              >
                <View style={styles.candidateMarkerWrap}>
                  <View style={styles.candidateHead}>
                    <Ionicons
                      name={activeSpot.isBuildingOrPoi ? 'business' : 'add'}
                      size={13}
                      color="#FFFFFF"
                    />
                  </View>
                  <View style={styles.candidateStem} />
                </View>
              </Marker>
            ) : null}

            {sortedPins.map((pin) => {
              const selected = selectedPin?.id === pin.id;
              return (
                <Marker
                  key={pin.id}
                  id={pin.id}
                  lngLat={[pin.longitude, pin.latitude]}
                  anchor="bottom"
                  onPress={() => setSelectedPin(pin)}
                >
                  <View style={styles.pinMarkerWrap}>
                    <View
                      style={[
                        styles.pinLabelPill,
                        {
                          borderColor: pin.tint,
                          backgroundColor: selected ? pin.tint : 'rgba(18, 6, 36, 0.9)',
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.pinLabelTxt,
                          { color: selected ? '#140524' : '#F8EBFF' },
                        ]}
                      >
                        {pin.title}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.pinDotOuter,
                        { backgroundColor: `${pin.tint}45`, borderColor: pin.tint },
                      ]}
                    >
                      <View style={[styles.pinDotInner, { backgroundColor: pin.tint }]} />
                    </View>
                  </View>
                </Marker>
              );
            })}
          </MapLibreMap>

          {/* Top Floating HUD */}
          <View style={[styles.topOverlay, { top: topOverlayInset }]}>
            <View style={styles.searchBarRow}>
              {isFullscreen ? (
                <TouchableOpacity
                  onPress={() => setIsFullscreen(false)}
                  style={styles.hudCircleBtn}
                  accessibilityLabel="Exit fullscreen map"
                >
                  <Ionicons name="contract-outline" size={18} color="#F8EBFF" />
                </TouchableOpacity>
              ) : null}
              <View style={styles.searchInputOverlay}>
                <Ionicons name="search" size={15} color="#E2C9FA" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onSubmitEditing={() => void handleSearchPlaces()}
                  placeholder="Search road, building, city, shop…"
                  placeholderTextColor="rgba(226, 201, 250, 0.65)"
                  returnKeyType="search"
                  style={styles.searchInputOverlayTxt}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      searchAbortRef.current?.abort();
                      setSearchQuery('');
                      setSearchResults([]);
                      setSearchStatusMsg(null);
                    }}
                  >
                    <Ionicons name="close-circle" size={16} color="#E2C9FA" />
                  </TouchableOpacity>
                )}
              </View>
              <TouchableOpacity
                onPress={() => void handleSearchPlaces()}
                disabled={searching}
                style={styles.searchFindOverlayBtn}
              >
                {searching ? (
                  <ActivityIndicator size="small" color="#FBCFE8" />
                ) : (
                  <Text style={{ color: '#FBCFE8', fontSize: 12.5, fontWeight: '800' }}>Find</Text>
                )}
              </TouchableOpacity>
              {isFullscreen ? (
                <TouchableOpacity
                  onPress={() =>
                    openEditor(
                      undefined,
                      activeSpot
                        ? {
                            lat: activeSpot.latitude,
                            lng: activeSpot.longitude,
                            label: activeSpot.title,
                          }
                        : undefined,
                    )
                  }
                  style={styles.hudPinMiniBtn}
                  accessibilityLabel="Drop memory pin"
                >
                  <Ionicons name="pin" size={16} color="#140524" />
                </TouchableOpacity>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hudChipsRow}
            >
              {MAP_REGIONS.map((reg) => {
                const on = reg.id === regionId;
                return (
                  <TouchableOpacity
                    key={reg.id}
                    onPress={() => flyToPreset(reg.id)}
                    style={[styles.hudChip, on && styles.hudChipActive]}
                  >
                    <Text style={[styles.hudChipTxt, on && styles.hudChipTxtActive]}>
                      {reg.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <View style={styles.hudDivider} />
              {MAP_STYLE_OPTIONS.map((opt) => {
                const active = opt.id === mapVisualMode;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => handleSelectStyleMode(opt.id)}
                    style={[styles.hudChip, active && styles.hudChipStyleActive]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={12}
                      color={active ? '#140524' : '#F5D28A'}
                    />
                    <Text style={[styles.hudChipTxt, active && styles.hudChipStyleTxtActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {searchStatusMsg ? (
              <View style={styles.searchMsgPill}>
                <Text style={{ color: '#FDE68A', fontSize: 11.5 }}>{searchStatusMsg}</Text>
              </View>
            ) : null}

            {searchResults.length > 0 ? (
              <View style={styles.searchDropdownOverlay}>
                {searchResults.map((res) => (
                  <TouchableOpacity
                    key={res.placeId}
                    onPress={() => handlePickSearchResult(res)}
                    style={styles.searchResultRowOverlay}
                  >
                    <Ionicons name="location-outline" size={15} color="#F472B6" />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{ color: '#F8EBFF', fontSize: 13, fontWeight: '700' }}
                        numberOfLines={1}
                      >
                        {res.shortLabel}
                      </Text>
                      <Text style={{ color: '#C4B5FD', fontSize: 11 }} numberOfLines={1}>
                        {res.displayName}
                      </Text>
                    </View>
                    <Text style={{ color: '#F5D28A', fontSize: 10, fontWeight: '700' }}>OSM</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {(isOffline || mapError) && (
              <View style={styles.offlineFloatingBanner}>
                <Ionicons name="cloud-offline-outline" size={15} color="#F59E0B" />
                <Text style={{ color: '#F8EBFF', fontSize: 11.5, flex: 1 }} numberOfLines={2}>
                  {mapError ?? 'Offline mode: saved Memory Pins stay accessible.'}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setMapError(null);
                    setMapLoading(true);
                    setMapStyleKey((k) => k + 1);
                  }}
                  style={styles.retryChip}
                >
                  <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '800' }}>Retry</Text>
                </TouchableOpacity>
              </View>
            )}

            {locationBannerMsg ? (
              <TouchableOpacity
                onPress={() => setLocationBannerMsg(null)}
                style={styles.statusToastPill}
              >
                <Ionicons
                  name={
                    locationStatus === 'permission_denied' ||
                    locationStatus === 'services_disabled' ||
                    locationStatus === 'error'
                      ? 'warning-outline'
                      : 'navigate-circle'
                  }
                  size={14}
                  color={
                    locationStatus === 'location_found'
                      ? '#38BDF8'
                      : locationStatus === 'permission_denied' ||
                        locationStatus === 'services_disabled'
                      ? '#F59E0B'
                      : '#F472B6'
                  }
                />
                <Text style={{ color: '#F8EBFF', fontSize: 11.5, fontWeight: '700', flex: 1 }}>
                  {locationBannerMsg}
                </Text>
                <Ionicons name="close" size={13} color="#C4B5FD" />
              </TouchableOpacity>
            ) : null}

            {mapLoading ? (
              <View style={styles.loadingPill}>
                <ActivityIndicator size="small" color="#F472B6" />
                <Text style={styles.loadingTxt}>
                  {mapVisualMode === 'satellite' || mapVisualMode === 'hybrid'
                    ? 'Loading satellite imagery…'
                    : 'Loading 3D map & terrain…'}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Right Floating Control Rail */}
          <View style={[styles.floatingControls, { top: topOverlayInset + 96 }]}>
            <TouchableOpacity
              onPress={() => void handleCurrentLocationTap()}
              style={[
                styles.floatBtn,
                deviceLocation && !deviceLocation.isCached ? styles.floatBtnActiveBlue : null,
              ]}
              accessibilityLabel="Get current device location"
            >
              {locationStatus === 'requesting_permission' ||
              locationStatus === 'obtaining_location' ? (
                <ActivityIndicator size="small" color="#38BDF8" />
              ) : (
                <Ionicons
                  name={activationState?.needsActivationPrompt ? 'locate-outline' : 'locate'}
                  size={18}
                  color={activationState?.needsActivationPrompt ? '#F5D28A' : '#38BDF8'}
                />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleRecenterCamera}
              style={styles.floatBtn}
              accessibilityLabel="Recenter map"
            >
              <Ionicons name="scan-outline" size={17} color="#F5D28A" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                cameraRef.current?.easeTo({
                  center: currentCenter,
                  zoom: currentZoom,
                  bearing: 0,
                  pitch: currentPitch,
                  duration: 340,
                })
              }
              style={styles.floatBtn}
              accessibilityLabel="Reset compass north"
            >
              <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons
                  name="compass-outline"
                  size={18}
                  color={Math.abs(currentBearing) > 2 ? '#F472B6' : '#F8EBFF'}
                  style={{ transform: [{ rotate: `${-currentBearing}deg` }] }}
                />
                {Math.abs(currentBearing) > 2 ? (
                  <Text style={styles.bearingMicroTxt}>
                    {Math.round(((currentBearing % 360) + 360) % 360)}°
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleTogglePitch3D}
              style={[styles.floatBtn, currentPitch > 15 ? styles.floatBtnActivePink : null]}
              accessibilityLabel="Toggle 2D and 3D tilt"
            >
              <Text
                style={{
                  color: currentPitch > 15 ? '#FBCFE8' : '#F8EBFF',
                  fontSize: 11,
                  fontWeight: '900',
                }}
              >
                {currentPitch > 15 ? '2D' : '3D'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleOpenStreetLevel()}
              disabled={streetChecking}
              style={styles.floatBtn}
              accessibilityLabel="Explore street-level imagery nearby"
            >
              {streetChecking ? (
                <ActivityIndicator size="small" color="#F472B6" />
              ) : (
                <Ionicons name="walk-outline" size={17} color="#FBCFE8" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                cameraRef.current?.zoomTo(Math.min(zoomRange.maxZoom, currentZoom + 1.4), {
                  duration: 280,
                })
              }
              style={styles.floatBtn}
              accessibilityLabel="Zoom in"
            >
              <Ionicons name="add" size={18} color="#F8EBFF" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                cameraRef.current?.zoomTo(Math.max(zoomRange.minZoom, currentZoom - 1.4), {
                  duration: 280,
                })
              }
              style={styles.floatBtn}
              accessibilityLabel="Zoom out"
            >
              <Ionicons name="remove" size={18} color="#F8EBFF" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setIsFullscreen((v) => !v)}
              style={styles.floatBtn}
              accessibilityLabel={isFullscreen ? 'Exit fullscreen map' : 'Enter fullscreen map'}
            >
              <Ionicons
                name={isFullscreen ? 'contract-outline' : 'expand-outline'}
                size={16}
                color="#F8EBFF"
              />
            </TouchableOpacity>
          </View>

          {/* Bottom Sheet / Selected Spot / Empty Pill + Scale & Attribution */}
          <View style={[styles.bottomOverlayWrap, { bottom: bottomOverlayInset }]}>
            {activeSpot ? (
              <View style={styles.bottomSheetCard}>
                <View style={styles.sheetTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetEyebrow}>
                      {activeSpot.categoryLabel.toUpperCase()} · {activeSpot.sourceLabel.toUpperCase()}
                    </Text>
                    <Text style={styles.sheetTitle} numberOfLines={1}>
                      {activeSpot.title}
                    </Text>
                    <Text style={styles.sheetSub} numberOfLines={2}>
                      {activeSpot.subtitle}
                    </Text>
                    {activeSpot.heightNote ? (
                      <Text style={styles.sheetMeta}>{activeSpot.heightNote}</Text>
                    ) : null}
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setActiveSpot(null);
                      setHighlightedFootprint(null);
                    }}
                    style={{ padding: 4 }}
                  >
                    <Ionicons name="close" size={18} color="#C4B5FD" />
                  </TouchableOpacity>
                </View>

                <View style={styles.sheetActionsRow}>
                  <TouchableOpacity
                    onPress={() =>
                      openEditor(undefined, {
                        lat: activeSpot.latitude,
                        lng: activeSpot.longitude,
                        label: activeSpot.title,
                      })
                    }
                    style={[styles.sheetActionBtn, { backgroundColor: '#EC4899' }]}
                  >
                    <Ionicons name="pin" size={14} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '900' }}>
                      Save Pin
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      void handleOpenStreetLevel(activeSpot.latitude, activeSpot.longitude)
                    }
                    disabled={streetChecking}
                    style={[styles.sheetActionBtn, styles.sheetActionSecondary]}
                  >
                    {streetChecking ? (
                      <ActivityIndicator size="small" color="#FBCFE8" />
                    ) : (
                      <>
                        <Ionicons name="eye-outline" size={14} color="#FBCFE8" />
                        <Text style={{ color: '#FBCFE8', fontSize: 12, fontWeight: '800' }}>
                          Street View
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : !emptyHintDismissed && sortedPins.length === 0 ? (
              <View style={styles.compactEmptyPill}>
                <Ionicons name="location-outline" size={14} color="#F5D28A" />
                <Text style={styles.compactEmptyTxt} numberOfLines={2}>
                  No pins yet · Tap any building or long-press the map to drop a memory pin
                </Text>
                <TouchableOpacity onPress={() => setEmptyHintDismissed(true)} style={{ padding: 2 }}>
                  <Ionicons name="close" size={14} color="#C4B5FD" />
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.scaleAttrRow}>
              <View style={styles.scalePill}>
                <Text style={styles.scaleTxt}>
                  {scaleInfo.scaleText} · z{currentZoom.toFixed(1)} · {scaleInfo.detailText}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => void mapRef.current?.showAttribution()}
                style={styles.attrPill}
              >
                <Text style={styles.attrTxt} numberOfLines={1}>
                  {attributionText}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : (
        /* Accessible List View */
        <ScrollView
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 28 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {!loaded ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              ]}
            >
              <Text style={{ color: theme.textSecondary }}>Loading saved places…</Text>
            </View>
          ) : sortedPins.length === 0 ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              ]}
            >
              <Ionicons name="location-outline" size={30} color={theme.goldAccent} />
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>No Memory Pins Yet</Text>
              <Text
                style={{
                  color: theme.textSecondary,
                  fontSize: 13,
                  textAlign: 'center',
                  lineHeight: 19,
                }}
              >
                Long-press any place on the map or tap Pin to save meaningful locations manually.
                Background location is never tracked.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {sortedPins.map((pin) => (
                <TouchableOpacity
                  key={pin.id}
                  onPress={() => setSelectedPin(pin)}
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.surfaceCard,
                      borderColor: theme.borderSubtle,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    },
                  ]}
                >
                  <View
                    style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: pin.tint }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                      {pin.title}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11.5 }} numberOfLines={1}>
                      {pin.placeLabel} · {pin.dateYmd} ({pin.latitude.toFixed(3)},{' '}
                      {pin.longitude.toFixed(3)})
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => flyToPin(pin)}
                    style={[
                      styles.miniNavBtn,
                      { borderColor: theme.accentBorder, backgroundColor: theme.accentSoftBg },
                    ]}
                    accessibilityLabel={`Navigate to ${pin.title}`}
                  >
                    <Ionicons name="navigate" size={14} color={theme.accentPrimary} />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {/* MANUAL LOCATION ACTIVATION POPUP ("Enable Your Location" — Velvet Dark Theme) */}
      <Modal
        visible={activationModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          sessionDismissedPromptRef.current = true;
          setActivationModalOpen(false);
        }}
      >
        <View style={styles.activationBackdrop}>
          <View style={styles.activationCard}>
            <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
              <LinearGradient colors={['#EC4899', '#8B5CF6']} style={styles.activationIconOrb}>
                <Ionicons name="navigate" size={28} color="#FFFFFF" />
              </LinearGradient>
            </Animated.View>

            <Text style={styles.activationTitle}>Enable Your Location</Text>
            <Text style={styles.activationDesc}>
              Turn on device location to show your current position on the Memory Map and help you
              explore nearby places.
            </Text>

            <View style={styles.privacyMicroBadge}>
              <Ionicons name="shield-checkmark" size={13} color="#34D399" />
              <Text style={styles.privacyMicroTxt}>
                Foreground only · Never tracked in the background
              </Text>
            </View>

            {activationFeedbackMsg ? (
              <View style={styles.activationFeedbackBox}>
                <Ionicons name="information-circle" size={15} color="#F5D28A" />
                <Text style={styles.activationFeedbackTxt}>{activationFeedbackMsg}</Text>
              </View>
            ) : null}

            <View style={styles.activationBtnStack}>
              <TouchableOpacity
                onPress={() => void runLiveFixAndCenter(true)}
                disabled={activationBusy}
                style={{ width: '100%' }}
              >
                <LinearGradient
                  colors={['#EC4899', '#9333EA']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.activationPrimaryBtn}
                >
                  {activationBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="locate" size={17} color="#FFFFFF" />
                      <Text style={styles.activationPrimaryTxt}>Enable Location</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              {activationState?.needsActivationPrompt &&
              activationState.granted &&
              !activationState.servicesEnabled ? (
                <TouchableOpacity
                  onPress={() => {
                    awaitingSettingsReturnRef.current = true;
                    void openSystemLocationSettings();
                  }}
                  style={styles.activationSettingsBtn}
                >
                  <Ionicons name="settings-outline" size={15} color="#FBCFE8" />
                  <Text style={styles.activationSettingsTxt}>Open Android Location Settings</Text>
                </TouchableOpacity>
              ) : null}

              {activationState?.permanentlyDenied ? (
                <TouchableOpacity
                  onPress={() => {
                    awaitingSettingsReturnRef.current = true;
                    void openAppSettings();
                  }}
                  style={styles.activationSettingsBtn}
                >
                  <Ionicons name="settings-outline" size={15} color="#FBCFE8" />
                  <Text style={styles.activationSettingsTxt}>Open App Settings</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={() => {
                  sessionDismissedPromptRef.current = true;
                  setActivationModalOpen(false);
                }}
                style={styles.activationNotNowBtn}
              >
                <Text style={styles.activationNotNowTxt}>Not Now</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Open Panoramax Street-Level Photographic Viewer Modal */}
      <Modal
        visible={streetViewerOpen && Boolean(activeStreetPhoto)}
        transparent={false}
        animationType="slide"
        onRequestClose={() => setStreetViewerOpen(false)}
      >
        <View style={styles.streetModalRoot}>
          <View style={[styles.streetTopBar, { paddingTop: Math.max(insets.top, 14) + 4 }]}>
            <TouchableOpacity
              onPress={() => setStreetViewerOpen(false)}
              style={styles.hudCircleBtn}
              accessibilityLabel="Close street viewer"
            >
              <Ionicons name="close" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#F472B6', fontSize: 10.5, fontWeight: '800' }}>
                {activeStreetPhoto?.source.toUpperCase()}
              </Text>
              <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }} numberOfLines={1}>
                {activeSpot?.title ??
                  (activeStreetPhoto
                    ? `${activeStreetPhoto.latitude.toFixed(5)}, ${activeStreetPhoto.longitude.toFixed(5)}`
                    : 'Street Photo')}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setStreetZoomScale((z) => (z > 1.2 ? 1 : 2))}
              style={styles.hudCircleBtn}
              accessibilityLabel="Zoom street photo"
            >
              <Ionicons
                name={streetZoomScale > 1.2 ? 'contract-outline' : 'search-outline'}
                size={18}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            maximumZoomScale={3}
            minimumZoomScale={1}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ alignItems: 'center', justifyContent: 'center' }}
            style={{ flex: 1 }}
          >
            {activeStreetPhoto ? (
              <Image
                source={{ uri: activeStreetPhoto.imageUrl }}
                style={{ width: winW * streetZoomScale, height: '100%' }}
                resizeMode="contain"
              />
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.streetBottomBar,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
          >
            <View style={styles.streetNavRow}>
              <TouchableOpacity
                onPress={() => void handleStepStreetPhoto('prev')}
                disabled={streetStepLoading}
                style={styles.streetStepBtn}
              >
                <Ionicons name="arrow-back" size={16} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
                  Step Back
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  if (!activeStreetPhoto) return;
                  setStreetViewerOpen(false);
                  openEditor(undefined, {
                    lat: activeStreetPhoto.latitude,
                    lng: activeStreetPhoto.longitude,
                    label: activeSpot?.title ?? 'Street Memory',
                  });
                }}
                style={[styles.streetStepBtn, { backgroundColor: '#EC4899', borderColor: '#EC4899' }]}
              >
                <Ionicons name="pin" size={15} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' }}>
                  Pin Here
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void handleStepStreetPhoto('next')}
                disabled={streetStepLoading}
                style={styles.streetStepBtn}
              >
                {streetStepLoading ? (
                  <ActivityIndicator size="small" color="#F472B6" />
                ) : (
                  <>
                    <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
                      Step Forward
                    </Text>
                    <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            </View>

            {activeStreetPhoto ? (
              <Text style={styles.streetCreditTxt} numberOfLines={2}>
                {activeStreetPhoto.azimuthDeg !== null
                  ? `Heading ${Math.round(activeStreetPhoto.azimuthDeg)}° · `
                  : ''}
                {activeStreetPhoto.capturedAtIso
                  ? `Captured ${activeStreetPhoto.capturedAtIso.slice(0, 10)} · `
                  : ''}
                {activeStreetPhoto.producer ? `Photo by ${activeStreetPhoto.producer} · ` : ''}
                {activeStreetPhoto.license ?? 'Open License'}
              </Text>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Pin Detail Modal */}
      <Modal
        visible={Boolean(selectedPin)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedPin(null)}
      >
        <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong },
            ]}
          >
            <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>
              {selectedPin?.title}
            </Text>
            <Text style={{ color: theme.goldAccent, fontSize: 12, fontWeight: '700' }}>
              {selectedPin?.placeLabel} · {selectedPin?.dateYmd}
            </Text>
            {selectedPin ? (
              <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                Coordinates: {selectedPin.latitude.toFixed(5)}, {selectedPin.longitude.toFixed(5)} ·{' '}
                {selectedPin.visibility === 'private' ? 'Private Pin' : 'Shared With Partner'}
              </Text>
            ) : null}
            {selectedPin?.note ? (
              <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 20 }}>
                {selectedPin.note}
              </Text>
            ) : null}
            {selectedPin?.photoId
              ? (() => {
                  const mem = galleryItems.find((g) => g.id === selectedPin.photoId);
                  return mem ? (
                    <PrivateVaultImage
                      assetId={mem.assetId}
                      style={{ width: '100%', height: 150, borderRadius: 12 }}
                    />
                  ) : null;
                })()
              : null}
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <TouchableOpacity
                onPress={() => {
                  if (selectedPin) flyToPin(selectedPin, 15.5);
                }}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}
              >
                <Text style={{ color: theme.goldAccent, fontWeight: '800', fontSize: 12.5 }}>
                  Locate
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  const target = selectedPin;
                  if (!target) return;
                  Alert.alert('Remove Pin?', target.title, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        setSelectedPin(null);
                        void deleteMapPin(target.id);
                      },
                    },
                  ]);
                }}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.dangerTint }]}
              >
                <Text style={{ color: theme.dangerText, fontWeight: '700', fontSize: 12.5 }}>
                  Delete
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => selectedPin && openEditor(selectedPin)}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.accentSoftBg }]}
              >
                <Text style={{ color: theme.accentChipText, fontWeight: '800', fontSize: 12.5 }}>
                  Edit
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSelectedPin(null)}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.accentGradient[0] }]}
              >
                <Text style={{ color: theme.textOnAccent, fontWeight: '800', fontSize: 12.5 }}>
                  Done
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Compose / Edit Pin Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.sheetBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}
        >
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong },
            ]}
          >
            <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>
                {editingId ? 'Edit Memory Pin' : 'Add Place Memory'}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {PLACE_QUICK_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.label}
                    onPress={() => {
                      setPlaceLabel(p.label);
                      setLatStr(String(p.lat));
                      setLngStr(String(p.lng));
                    }}
                    style={[
                      styles.chip,
                      { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: theme.textPrimary, fontSize: 11.5 }}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Memory title"
                placeholderTextColor={theme.placeholderText}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceInput,
                    borderColor: theme.surfaceInputBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={placeLabel}
                  onChangeText={setPlaceLabel}
                  placeholder="Place or street name"
                  placeholderTextColor={theme.placeholderText}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: theme.surfaceInput,
                      borderColor: theme.surfaceInputBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={() => void handleResolveAddressInForm()}
                  disabled={resolvingAddress}
                  style={[
                    styles.lookupBtn,
                    { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder },
                  ]}
                >
                  {resolvingAddress ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text style={{ color: theme.accentPrimary, fontSize: 11.5, fontWeight: '800' }}>
                      Lookup
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={latStr}
                  onChangeText={setLatStr}
                  placeholder="Lat (-90..90)"
                  keyboardType="numbers-and-punctuation"
                  placeholderTextColor={theme.placeholderText}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: theme.surfaceInput,
                      borderColor: theme.surfaceInputBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
                <TextInput
                  value={lngStr}
                  onChangeText={setLngStr}
                  placeholder="Lng (-180..180)"
                  keyboardType="numbers-and-punctuation"
                  placeholderTextColor={theme.placeholderText}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: theme.surfaceInput,
                      borderColor: theme.surfaceInputBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
              </View>
              <TextInput
                value={dateYmd}
                onChangeText={setDateYmd}
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor={theme.placeholderText}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceInput,
                    borderColor: theme.surfaceInputBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {PIN_TINTS.map((c) => (
                    <TouchableOpacity
                      key={c}
                      onPress={() => setTint(c)}
                      style={[
                        styles.colorCircle,
                        { backgroundColor: c, borderColor: tint === c ? '#FFFFFF' : 'transparent' },
                      ]}
                    />
                  ))}
                </View>
                <TouchableOpacity
                  onPress={() => setVisibility((v) => (v === 'shared' ? 'private' : 'shared'))}
                  style={[
                    styles.chip,
                    { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                  ]}
                >
                  <Ionicons
                    name={visibility === 'shared' ? 'people' : 'lock-closed'}
                    size={13}
                    color={theme.goldAccent}
                  />
                  <Text style={{ color: theme.textPrimary, fontSize: 11.5, fontWeight: '700' }}>
                    {visibility === 'shared' ? 'Shared' : 'Private'}
                  </Text>
                </TouchableOpacity>
              </View>

              {galleryItems.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  <TouchableOpacity
                    onPress={() => setPhotoId(null)}
                    style={[
                      styles.photoChoice,
                      {
                        borderColor: photoId === null ? theme.accentPrimary : theme.borderSubtle,
                        backgroundColor: theme.surfaceInput,
                      },
                    ]}
                  >
                    <Text style={{ color: theme.textMuted, fontSize: 10.5, fontWeight: '700' }}>
                      No Photo
                    </Text>
                  </TouchableOpacity>
                  {galleryItems.slice(0, 10).map((g) => (
                    <TouchableOpacity
                      key={g.id}
                      onPress={() => setPhotoId(g.id)}
                      style={[
                        styles.photoChoice,
                        {
                          borderColor: photoId === g.id ? theme.accentPrimary : theme.borderSubtle,
                          overflow: 'hidden',
                        },
                      ]}
                    >
                      <PrivateVaultImage
                        assetId={g.assetId}
                        style={{ width: '100%', height: '100%' }}
                      />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : null}

              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Why this place means so much…"
                placeholderTextColor={theme.placeholderText}
                multiline
                style={[
                  styles.input,
                  {
                    height: 74,
                    paddingTop: 10,
                    backgroundColor: theme.surfaceInput,
                    borderColor: theme.surfaceInputBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => setModalOpen(false)}
                  style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}
                >
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={saving}
                  onPress={() => void handleSavePin()}
                  style={[styles.ctaBtn, { flex: 1.5, backgroundColor: theme.accentGradient[0] }]}
                >
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>
                    {saving ? 'Saving…' : 'Save Pin'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function MemoryMapScreen() {
  return (
    <PrivateContentGate sectionLabel="Memory Map">
      <MemoryMapContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabsStrip: { paddingHorizontal: 14, paddingVertical: 8 },
  mapStage: {
    flex: 1,
    width: '100%',
    position: 'relative',
    backgroundColor: '#120624',
    overflow: 'hidden',
  },
  listContent: { paddingHorizontal: 16, paddingTop: 6, gap: 10 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.0 },
  title: { fontSize: 21, fontWeight: '900', fontFamily: SERIF },
  addBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  topOverlay: {
    position: 'absolute',
    left: 10,
    right: 10,
    gap: 7,
    zIndex: 10,
  },
  searchBarRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  searchInputOverlay: {
    flex: 1,
    height: 40,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.35)',
    backgroundColor: 'rgba(18, 6, 36, 0.88)',
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  searchInputOverlayTxt: { flex: 1, fontSize: 13, height: 40, color: '#F8EBFF' },
  searchFindOverlayBtn: {
    height: 40,
    paddingHorizontal: 13,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.48)',
    backgroundColor: 'rgba(88, 28, 135, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.38)',
    backgroundColor: 'rgba(18, 6, 36, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudPinMiniBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: '#F472B6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudChipsRow: { gap: 6, paddingVertical: 1, alignItems: 'center' },
  hudChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(18, 6, 36, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.32)',
  },
  hudChipActive: {
    backgroundColor: 'rgba(236, 72, 153, 0.28)',
    borderColor: '#F472B6',
  },
  hudChipStyleActive: {
    backgroundColor: '#FBCFE8',
    borderColor: '#FBCFE8',
  },
  hudChipTxt: { color: '#E9D5FF', fontSize: 11.5, fontWeight: '800' },
  hudChipTxtActive: { color: '#FBCFE8' },
  hudChipStyleTxtActive: { color: '#140524' },
  hudDivider: {
    width: 1,
    height: 18,
    backgroundColor: 'rgba(192, 132, 252, 0.35)',
    marginHorizontal: 2,
  },
  searchMsgPill: {
    backgroundColor: 'rgba(18, 6, 36, 0.9)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.35)',
  },
  searchDropdownOverlay: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.45)',
    backgroundColor: 'rgba(18, 6, 36, 0.95)',
    overflow: 'hidden',
  },
  searchResultRowOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(192, 132, 252, 0.2)',
  },
  offlineFloatingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(18, 6, 36, 0.92)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  retryChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  statusToastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(18, 6, 36, 0.9)',
    borderColor: 'rgba(56, 189, 248, 0.42)',
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  loadingPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(18, 6, 36, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.4)',
  },
  loadingTxt: { color: '#F8EBFF', fontSize: 11.5, fontWeight: '700' },
  floatingControls: {
    position: 'absolute',
    right: 10,
    gap: 7,
    zIndex: 9,
  },
  floatBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(18, 6, 36, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatBtnActiveBlue: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(12, 34, 64, 0.92)',
  },
  floatBtnActivePink: {
    borderColor: '#F472B6',
    backgroundColor: 'rgba(74, 16, 71, 0.92)',
  },
  bearingMicroTxt: { color: '#F472B6', fontSize: 8.5, fontWeight: '800', marginTop: -2 },
  bottomOverlayWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    gap: 6,
    zIndex: 10,
  },
  bottomSheetCard: {
    backgroundColor: 'rgba(20, 7, 40, 0.95)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#F472B6',
    padding: 12,
    gap: 10,
  },
  sheetTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  sheetEyebrow: { color: '#F472B6', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  sheetTitle: { color: '#F8EBFF', fontSize: 15, fontWeight: '900', fontFamily: SERIF },
  sheetSub: { color: '#D8B4FE', fontSize: 11.5, lineHeight: 16 },
  sheetMeta: { color: '#F5D28A', fontSize: 11, fontWeight: '700', marginTop: 2 },
  sheetActionsRow: { flexDirection: 'row', gap: 8 },
  sheetActionBtn: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sheetActionSecondary: {
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.45)',
  },
  compactEmptyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(18, 6, 36, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.35)',
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  compactEmptyTxt: { flex: 1, color: '#E9D5FF', fontSize: 11.5, fontWeight: '600' },
  scaleAttrRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  scalePill: {
    backgroundColor: 'rgba(18, 6, 36, 0.84)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.28)',
  },
  scaleTxt: { color: '#F5D28A', fontSize: 10.5, fontWeight: '700' },
  attrPill: {
    maxWidth: '62%',
    backgroundColor: 'rgba(18, 6, 36, 0.76)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  attrTxt: { color: 'rgba(248, 235, 255, 0.8)', fontSize: 9.5, fontWeight: '600' },
  userLocWrap: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  userHeadingCone: { position: 'absolute', width: 40, height: 40, alignItems: 'center' },
  userHeadingPointer: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 13,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: 'rgba(56, 189, 248, 0.85)',
  },
  userLocHalo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userLocDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#2563EB',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  pinMarkerWrap: { alignItems: 'center', gap: 2 },
  pinLabelPill: {
    maxWidth: 130,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9,
    borderWidth: 1.2,
  },
  pinLabelTxt: { fontSize: 10.5, fontWeight: '800' },
  pinDotOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDotInner: { width: 10, height: 10, borderRadius: 5 },
  candidateMarkerWrap: { alignItems: 'center' },
  candidateHead: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#EC4899',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateStem: { width: 2.5, height: 9, backgroundColor: '#FFFFFF' },
  activationBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 2, 16, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  activationCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#190832',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(244, 114, 182, 0.45)',
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  activationIconOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activationTitle: {
    color: '#F8EBFF',
    fontSize: 20,
    fontWeight: '900',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  activationDesc: {
    color: '#E2C9FA',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  privacyMicroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.3)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 99,
  },
  privacyMicroTxt: { color: '#A7F3D0', fontSize: 11, fontWeight: '700' },
  activationFeedbackBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.35)',
    borderRadius: 12,
    padding: 10,
    width: '100%',
  },
  activationFeedbackTxt: { color: '#FDE68A', fontSize: 12, lineHeight: 17, flex: 1 },
  activationBtnStack: { width: '100%', gap: 9, marginTop: 4 },
  activationPrimaryBtn: {
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  activationPrimaryTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  activationSettingsBtn: {
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(139, 92, 246, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  activationSettingsTxt: { color: '#FBCFE8', fontSize: 13, fontWeight: '800' },
  activationNotNowBtn: {
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activationNotNowTxt: { color: '#C4B5FD', fontSize: 13.5, fontWeight: '700' },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: '800', fontFamily: SERIF },
  miniNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: { padding: 24, borderRadius: 20, borderWidth: 1, alignItems: 'center', gap: 10 },
  ctaBtn: {
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1.5,
    gap: 12,
  },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    borderTopWidth: 1.5,
    maxHeight: '88%',
  },
  input: {
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    fontSize: 13.5,
  },
  lookupBtn: {
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
  },
  colorCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
  photoChoice: {
    width: 58,
    height: 58,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  streetModalRoot: { flex: 1, backgroundColor: '#070210' },
  streetTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: 'rgba(18, 6, 36, 0.94)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(192, 132, 252, 0.25)',
  },
  streetBottomBar: {
    backgroundColor: 'rgba(18, 6, 36, 0.95)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(192, 132, 252, 0.3)',
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 8,
  },
  streetNavRow: { flexDirection: 'row', gap: 8 },
  streetStepBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.38)',
    backgroundColor: 'rgba(59, 25, 102, 0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  streetCreditTxt: {
    color: 'rgba(226, 201, 250, 0.85)',
    fontSize: 11,
    textAlign: 'center',
  },
});
