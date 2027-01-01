import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  buildRomanticMapStyle,
  formatMapScaleLabel,
  MEMORY_MAP_ATTRIBUTION,
  MEMORY_MAP_PRESETS,
} from '@/services/maps/memoryMapStyle';
import {
  reverseGeocodeCoordinate,
  searchVerifiedPlaces,
  type GeocodedPlaceResult,
} from '@/services/maps/geocodingService';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const PIN_TINTS = ['#FF4B9E', '#F5D28A', '#7DD3FC', '#C084FC', '#34D399'] as const;

function MemoryMapContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { height: winH } = useWindowDimensions();
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const { loaded, mapPins, upsertMapPin, deleteMapPin } = useExpansionFeatures();

  const mapRef = useRef<MapRef | null>(null);
  const cameraRef = useRef<CameraRef | null>(null);

  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [regionId, setRegionId] = useState<'india' | 'world'>('india');
  const [mapExpanded, setMapExpanded] = useState(false);
  const [mapThemeMode, setMapThemeMode] = useState<'midnight' | 'moonlight'>(
    theme.isLight ? 'moonlight' : 'midnight',
  );
  const [mapStyleKey, setMapStyleKey] = useState(0);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);

  const [currentZoom, setCurrentZoom] = useState(MEMORY_MAP_PRESETS.india.zoom);
  const [currentBearing, setCurrentBearing] = useState(0);
  const [currentCenter, setCurrentCenter] = useState<[number, number]>(
    MEMORY_MAP_PRESETS.india.center,
  );

  // Verified place search (Nominatim)
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchStatusMsg, setSearchStatusMsg] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<GeocodedPlaceResult[]>([]);

  // Dropped pin candidate (long press or search pick)
  const [droppedSpot, setDroppedSpot] = useState<{
    lat: number;
    lng: number;
    label: string;
    sourceLabel: string;
  } | null>(null);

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

  const mapHeight = useMemo(() => {
    const base = mapExpanded ? Math.round(winH * 0.62) : Math.round(winH * 0.46);
    return Math.max(300, Math.min(540, base));
  }, [mapExpanded, winH]);

  const mapStyle = useMemo(
    () => buildRomanticMapStyle(mapThemeMode),
    [mapThemeMode],
  );

  const scaleInfo = useMemo(
    () => formatMapScaleLabel(currentZoom, currentCenter[1]),
    [currentCenter, currentZoom],
  );

  const sortedPins = useMemo(
    () => [...mapPins].sort((a, b) => b.dateYmd.localeCompare(a.dateYmd)),
    [mapPins],
  );

  useEffect(() => {
    setMapThemeMode(theme.isLight ? 'moonlight' : 'midnight');
  }, [theme.isLight]);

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

  const flyToPin = useCallback((pin: MemoryMapPin, zoom = 14.5) => {
    setViewMode('map');
    setSelectedPin(null);
    setTimeout(() => {
      cameraRef.current?.flyTo({
        center: [pin.longitude, pin.latitude],
        zoom,
        bearing: 0,
        pitch: 24,
        duration: 850,
      });
    }, 80);
  }, []);

  const handleRecenterOrFitPins = useCallback(() => {
    if (sortedPins.length === 1) {
      flyToPin(sortedPins[0], 13.5);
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
        flyToPin(sortedPins[0], 14);
        return;
      }
      cameraRef.current?.fitBounds([west, south, east, north], {
        padding: { top: 48, right: 48, bottom: 48, left: 48 },
        duration: 750,
      });
      return;
    }
    flyToPreset(regionId);
  }, [flyToPin, flyToPreset, regionId, sortedPins]);

  const handleRegionChange = useCallback((ev: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const state = ev.nativeEvent;
    if (Number.isFinite(state.zoom)) setCurrentZoom(state.zoom);
    if (Number.isFinite(state.bearing)) setCurrentBearing(state.bearing);
    if (Array.isArray(state.center) && state.center.length === 2) {
      setCurrentCenter([state.center[0], state.center[1]]);
    }
  }, []);

  const handleSearchPlaces = useCallback(async () => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchStatusMsg(null);
    const res = await searchVerifiedPlaces(q, regionId === 'india' ? 'in' : undefined);
    setSearching(false);
    setSearchResults(res.results);
    if (res.status === 'offline') {
      setSearchStatusMsg('Place search requires an internet connection.');
    } else if (res.status === 'empty') {
      setSearchStatusMsg('No matching verified places found. Try a city, road, or landmark name.');
    }
  }, [regionId, searchQuery]);

  const handlePickSearchResult = useCallback((place: GeocodedPlaceResult) => {
    setSearchResults([]);
    setSearchStatusMsg(null);
    setDroppedSpot({
      lat: place.latitude,
      lng: place.longitude,
      label: place.shortLabel,
      sourceLabel: place.source,
    });
    const targetZoom = place.roadOrFeature ? 15.5 : 11.8;
    cameraRef.current?.flyTo({
      center: [place.longitude, place.latitude],
      zoom: targetZoom,
      bearing: 0,
      pitch: 15,
      duration: 900,
    });
  }, []);

  const handleMapLongPress = useCallback(
    async (ev: NativeSyntheticEvent<PressEvent | PressEventWithFeatures>) => {
      const coords = ev.nativeEvent?.lngLat;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const [lng, lat] = coords;
      if (!isValidMapCoordinate(lat, lng)) return;
      triggerGentleHaptic('selection');
      setDroppedSpot({
        lat,
        lng,
        label: 'Checking verified place name…',
        sourceLabel: 'Coordinates Only',
      });
      const rev = await reverseGeocodeCoordinate(lat, lng);
      setDroppedSpot({
        lat,
        lng,
        label: rev.shortLabel,
        sourceLabel: rev.source,
      });
    },
    [],
  );

  const openEditor = (pin?: MemoryMapPin, initialSpot?: { lat: number; lng: number; label: string }) => {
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
      setDroppedSpot(null);
      if (viewMode === 'map') {
        cameraRef.current?.flyTo({
          center: [lng, lat],
          zoom: Math.max(currentZoom, 13.5),
          bearing: 0,
          pitch: 24,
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

  return (
    <LinearGradient colors={bg} style={styles.root}>
      {/* Fixed safe-area header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 14) + 6,
            borderBottomColor: theme.divider,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
          style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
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
          onPress={() => openEditor(undefined, droppedSpot ?? undefined)}
          style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
        >
          <Ionicons name="pin" size={15} color={theme.textOnAccent} />
          <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>Pin</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: 10, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PillSegmentedTabs
          value={viewMode}
          onChange={setViewMode}
          palette={pillPalette}
          height={40}
          accessibilityLabel="Memory map view toggle"
          items={[
            { id: 'map', label: 'Map View', count: sortedPins.length },
            { id: 'list', label: 'Accessible List' },
          ]}
        />

        {viewMode === 'map' ? (
          <>
            {/* Region switcher + map style toggle */}
            <View style={styles.toolbarRow}>
              <View style={{ flexDirection: 'row', gap: 8, flex: 1, flexWrap: 'wrap' }}>
                {MAP_REGIONS.map((reg) => {
                  const on = reg.id === regionId;
                  return (
                    <TouchableOpacity
                      key={reg.id}
                      onPress={() => flyToPreset(reg.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: on ? theme.accentSoftBg : theme.surfaceCard,
                          borderColor: on ? theme.accentPrimary : theme.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: on ? theme.accentChipText : theme.textSecondary,
                          fontSize: 12,
                          fontWeight: '800',
                        }}
                      >
                        {reg.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TouchableOpacity
                onPress={() =>
                  setMapThemeMode((prev) => (prev === 'midnight' ? 'moonlight' : 'midnight'))
                }
                style={[
                  styles.chip,
                  { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                ]}
              >
                <Ionicons
                  name={mapThemeMode === 'midnight' ? 'moon' : 'sunny'}
                  size={13}
                  color={theme.goldAccent}
                />
                <Text style={{ color: theme.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                  {mapThemeMode === 'midnight' ? 'Velvet Dark' : 'Moonlight'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Verified Place Search */}
            <View style={styles.searchBarRow}>
              <View
                style={[
                  styles.searchInputWrap,
                  {
                    backgroundColor: theme.surfaceInput,
                    borderColor: theme.surfaceInputBorder,
                  },
                ]}
              >
                <Ionicons name="search" size={15} color={theme.textMuted} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onSubmitEditing={() => void handleSearchPlaces()}
                  placeholder="Search city, road, or landmark…"
                  placeholderTextColor={theme.placeholderText}
                  returnKeyType="search"
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                      setSearchStatusMsg(null);
                    }}
                  >
                    <Ionicons name="close-circle" size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
              <TouchableOpacity
                onPress={() => void handleSearchPlaces()}
                disabled={searching}
                style={[styles.searchGoBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
              >
                {searching ? (
                  <ActivityIndicator size="small" color={theme.accentPrimary} />
                ) : (
                  <Text style={{ color: theme.accentPrimary, fontSize: 12.5, fontWeight: '800' }}>
                    Find
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {searchStatusMsg ? (
              <Text style={{ color: theme.textSecondary, fontSize: 11.5, paddingHorizontal: 2 }}>
                {searchStatusMsg}
              </Text>
            ) : null}

            {searchResults.length > 0 ? (
              <View
                style={[
                  styles.searchResultsCard,
                  { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong },
                ]}
              >
                {searchResults.map((res) => (
                  <TouchableOpacity
                    key={res.placeId}
                    onPress={() => handlePickSearchResult(res)}
                    style={[styles.searchResultRow, { borderBottomColor: theme.divider }]}
                  >
                    <Ionicons name="location-outline" size={15} color={theme.accentPrimary} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                        {res.shortLabel}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }} numberOfLines={1}>
                        {res.displayName}
                      </Text>
                    </View>
                    <Text style={{ color: theme.goldAccent, fontSize: 10.5, fontWeight: '700' }}>
                      OSM
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* Offline / Tile Error Status (never silently shows an empty grid) */}
            {(isOffline || mapError) && (
              <View
                style={[
                  styles.offlineBanner,
                  { backgroundColor: theme.surfaceCard, borderColor: '#F59E0B' },
                ]}
              >
                <Ionicons name="cloud-offline-outline" size={16} color="#F59E0B" />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                    {isOffline ? 'Offline Fallback Mode' : 'Map Tiles Unavailable'}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11.5 }}>
                    {mapError ??
                      'Device is offline. Cached tiles & your saved Memory Pins stay accessible.'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setMapError(null);
                    setMapLoading(true);
                    setMapStyleKey((k) => k + 1);
                  }}
                  style={[styles.retryBtn, { borderColor: '#F59E0B' }]}
                >
                  <Text style={{ color: '#F59E0B', fontSize: 11.5, fontWeight: '800' }}>Retry</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Genuine Interactive Geographical Vector Map */}
            <View
              style={[
                styles.mapViewport,
                { height: mapHeight, borderColor: theme.borderStrong },
              ]}
            >
              <MapLibreMap
                key={`map-${mapStyleKey}`}
                ref={mapRef}
                style={StyleSheet.absoluteFill}
                mapStyle={mapStyle}
                dragPan
                touchZoom
                doubleTapZoom
                doubleTapHoldZoom
                touchRotate
                touchPitch
                compass
                compassHiddenFacingNorth={false}
                compassPosition={{ top: 12, left: 12 }}
                scaleBar
                scaleBarPosition={{ top: 12, left: 60 }}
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
                  setMapError('Unable to fetch vector tiles. Check internet connection.');
                }}
                onRegionIsChanging={handleRegionChange}
                onRegionDidChange={handleRegionChange}
                onLongPress={handleMapLongPress}
              >
                <Camera
                  ref={cameraRef}
                  minZoom={1.2}
                  maxZoom={19}
                  initialViewState={{
                    center: MEMORY_MAP_PRESETS.india.center,
                    zoom: MEMORY_MAP_PRESETS.india.zoom,
                    bearing: 0,
                    pitch: 0,
                  }}
                />

                {droppedSpot ? (
                  <Marker
                    id="dropped-candidate"
                    lngLat={[droppedSpot.lng, droppedSpot.lat]}
                    anchor="bottom"
                    onPress={() => openEditor(undefined, droppedSpot)}
                  >
                    <View style={styles.candidateMarkerWrap}>
                      <View style={styles.candidateHead}>
                        <Ionicons name="add" size={14} color="#FFFFFF" />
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

              {/* Loading scrim */}
              {mapLoading ? (
                <View pointerEvents="none" style={styles.loadingPill}>
                  <ActivityIndicator size="small" color="#F472B6" />
                  <Text style={styles.loadingTxt}>Loading streets & terrain…</Text>
                </View>
              ) : null}

              {/* Floating Map Controls (Zoom +, Zoom -, Compass North Reset, Recenter Pins, Expand) */}
              <View style={styles.floatingControls}>
                <TouchableOpacity
                  onPress={() =>
                    cameraRef.current?.zoomTo(Math.min(18.5, currentZoom + 1.5), { duration: 280 })
                  }
                  style={styles.floatBtn}
                  accessibilityLabel="Zoom in"
                >
                  <Ionicons name="add" size={18} color="#F8EBFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    cameraRef.current?.zoomTo(Math.max(1.2, currentZoom - 1.5), { duration: 280 })
                  }
                  style={styles.floatBtn}
                  accessibilityLabel="Zoom out"
                >
                  <Ionicons name="remove" size={18} color="#F8EBFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    cameraRef.current?.easeTo({
                      center: currentCenter,
                      zoom: currentZoom,
                      bearing: 0,
                      pitch: 0,
                      duration: 340,
                    })
                  }
                  style={styles.floatBtn}
                  accessibilityLabel="Reset map north orientation"
                >
                  <Ionicons
                    name="compass-outline"
                    size={18}
                    color={Math.abs(currentBearing) > 2 ? '#F472B6' : '#F8EBFF'}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleRecenterOrFitPins}
                  style={styles.floatBtn}
                  accessibilityLabel="Recenter map on memory pins"
                >
                  <Ionicons name="locate-outline" size={17} color="#F5D28A" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setMapExpanded((v) => !v)}
                  style={styles.floatBtn}
                  accessibilityLabel="Toggle expanded map view"
                >
                  <Ionicons
                    name={mapExpanded ? 'contract-outline' : 'expand-outline'}
                    size={16}
                    color="#F8EBFF"
                  />
                </TouchableOpacity>
              </View>

              {/* Bottom Scale + Provider Attribution Overlay */}
              <View style={styles.bottomMapBar}>
                <View style={styles.scalePill}>
                  <Text style={styles.scaleTxt}>
                    {scaleInfo.scaleText} · z{currentZoom.toFixed(1)} · {scaleInfo.detailText}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => void mapRef.current?.showAttribution()}
                  style={styles.attrPill}
                >
                  <Text style={styles.attrTxt}>{MEMORY_MAP_ATTRIBUTION}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Long-press / Search Spot Card */}
            {droppedSpot ? (
              <View
                style={[
                  styles.droppedBar,
                  { backgroundColor: theme.surfaceCard, borderColor: '#F472B6' },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#F472B6', fontSize: 10.5, fontWeight: '800' }}>
                    SELECTED SPOT · {droppedSpot.sourceLabel.toUpperCase()}
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontSize: 13.5, fontWeight: '800' }} numberOfLines={1}>
                    {droppedSpot.label}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {droppedSpot.lat.toFixed(5)}, {droppedSpot.lng.toFixed(5)}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => openEditor(undefined, droppedSpot)}
                  style={[styles.dropCta, { backgroundColor: theme.accentGradient[0] }]}
                >
                  <Text style={{ color: theme.textOnAccent, fontSize: 12, fontWeight: '900' }}>
                    Save Pin
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setDroppedSpot(null)} style={{ padding: 4 }}>
                  <Ionicons name="close" size={18} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={{ color: theme.textMuted, fontSize: 11.5, textAlign: 'center' }}>
                Pinch to zoom · Two-finger twist to rotate · Long-press anywhere on the map to drop a pin
              </Text>
            )}
          </>
        ) : null}

        {!loaded ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={{ color: theme.textSecondary }}>Loading saved places…</Text>
          </View>
        ) : sortedPins.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="location-outline" size={30} color={theme.goldAccent} />
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>No Memory Pins Yet</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              Long-press any place on the map or tap Pin to save meaningful locations manually. Background location is never tracked.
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
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: pin.tint }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                    {pin.title}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11.5 }} numberOfLines={1}>
                    {pin.placeLabel} · {pin.dateYmd} ({pin.latitude.toFixed(3)}, {pin.longitude.toFixed(3)})
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => flyToPin(pin)}
                  style={[styles.miniNavBtn, { borderColor: theme.accentBorder, backgroundColor: theme.accentSoftBg }]}
                  accessibilityLabel={`Navigate to ${pin.title}`}
                >
                  <Ionicons name="navigate" size={14} color={theme.accentPrimary} />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Detail Modal */}
      <Modal visible={Boolean(selectedPin)} transparent animationType="fade" onRequestClose={() => setSelectedPin(null)}>
        <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>{selectedPin?.title}</Text>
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
              <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 20 }}>{selectedPin.note}</Text>
            ) : null}
            {selectedPin?.photoId ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === selectedPin.photoId);
                return mem ? <PrivateVaultImage assetId={mem.assetId} style={{ width: '100%', height: 150, borderRadius: 12 }} /> : null;
              })()
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <TouchableOpacity
                onPress={() => {
                  if (selectedPin) flyToPin(selectedPin, 15.5);
                }}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}
              >
                <Text style={{ color: theme.goldAccent, fontWeight: '800', fontSize: 12.5 }}>Locate</Text>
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
                <Text style={{ color: theme.dangerText, fontWeight: '700', fontSize: 12.5 }}>Delete</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => selectedPin && openEditor(selectedPin)}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.accentSoftBg }]}
              >
                <Text style={{ color: theme.accentChipText, fontWeight: '800', fontSize: 12.5 }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedPin(null)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.accentGradient[0] }]}>
                <Text style={{ color: theme.textOnAccent, fontWeight: '800', fontSize: 12.5 }}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Compose / Edit Pin Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.sheetBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>
                {editingId ? 'Edit Memory Pin' : 'Add Place Memory'}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {PLACE_QUICK_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.label}
                    onPress={() => {
                      setPlaceLabel(p.label);
                      setLatStr(String(p.lat));
                      setLngStr(String(p.lng));
                    }}
                    style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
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
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={placeLabel}
                  onChangeText={setPlaceLabel}
                  placeholder="Place or street name"
                  placeholderTextColor={theme.placeholderText}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
                <TouchableOpacity
                  onPress={() => void handleResolveAddressInForm()}
                  disabled={resolvingAddress}
                  style={[styles.lookupBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                >
                  {resolvingAddress ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text style={{ color: theme.accentPrimary, fontSize: 11.5, fontWeight: '800' }}>Lookup</Text>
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
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
                <TextInput
                  value={lngStr}
                  onChangeText={setLngStr}
                  placeholder="Lng (-180..180)"
                  keyboardType="numbers-and-punctuation"
                  placeholderTextColor={theme.placeholderText}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
              </View>
              <TextInput
                value={dateYmd}
                onChangeText={setDateYmd}
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />

              {/* Pin Color & Visibility */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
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
                  style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                >
                  <Ionicons name={visibility === 'shared' ? 'people' : 'lock-closed'} size={13} color={theme.goldAccent} />
                  <Text style={{ color: theme.textPrimary, fontSize: 11.5, fontWeight: '700' }}>
                    {visibility === 'shared' ? 'Shared' : 'Private'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Optional Gallery Photo Link */}
              {galleryItems.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
                    <Text style={{ color: theme.textMuted, fontSize: 10.5, fontWeight: '700' }}>No Photo</Text>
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
                      <PrivateVaultImage assetId={g.assetId} style={{ width: '100%', height: '100%' }} />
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
                style={[styles.input, { height: 74, paddingTop: 10, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setModalOpen(false)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={saving} onPress={() => void handleSavePin()} style={[styles.ctaBtn, { flex: 1.5, backgroundColor: theme.accentGradient[0] }]}>
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>{saving ? 'Saving…' : 'Save Pin'}</Text>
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
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: { paddingHorizontal: 16, gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  searchBarRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInputWrap: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  searchInput: { flex: 1, fontSize: 13, height: 40 },
  searchGoBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchResultsCard: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  retryBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
  mapViewport: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#120624',
  },
  loadingPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(18, 6, 36, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.4)',
  },
  loadingTxt: { color: '#F8EBFF', fontSize: 11.5, fontWeight: '700' },
  floatingControls: {
    position: 'absolute',
    top: 12,
    right: 10,
    gap: 7,
  },
  floatBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(18, 6, 36, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomMapBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 8,
    gap: 4,
    alignItems: 'flex-start',
  },
  scalePill: {
    backgroundColor: 'rgba(18, 6, 36, 0.82)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.25)',
  },
  scaleTxt: { color: '#F5D28A', fontSize: 10.5, fontWeight: '700' },
  attrPill: {
    backgroundColor: 'rgba(18, 6, 36, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  attrTxt: { color: 'rgba(248, 235, 255, 0.78)', fontSize: 9.5, fontWeight: '600' },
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
  droppedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.2,
  },
  dropCta: { paddingHorizontal: 12, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: '800', fontFamily: SERIF },
  miniNavBtn: { width: 32, height: 32, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { padding: 24, borderRadius: 20, borderWidth: 1, alignItems: 'center', gap: 10 },
  ctaBtn: { height: 42, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 12 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderTopWidth: 1.5, maxHeight: '88%' },
  input: { height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  lookupBtn: { height: 42, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, height: 32, borderRadius: 10, borderWidth: 1 },
  colorCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
  photoChoice: { width: 58, height: 58, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
