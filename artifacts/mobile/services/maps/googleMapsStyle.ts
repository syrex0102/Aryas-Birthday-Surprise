export interface MapStyleElement {
  featureType?: string;
  elementType?: string;
  stylers: object[];
}

/**
 * Custom Velvet Dark (midnight-purple & rose-pink) style for Google Maps SDK for Android
 * (`PROVIDER_GOOGLE`), keeping genuine road hierarchy, labels, POIs, and 3D buildings readable.
 */
export const GOOGLE_VELVET_DARK_STYLE: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#140826' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#e9d5ff' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b0316' }] },
  {
    featureType: 'administrative.country',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#f472b6' }, { weight: 1.2 }],
  },
  {
    featureType: 'administrative.province',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#a855f7' }, { weight: 0.8 }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#fbcfe8' }],
  },
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.fill',
    stylers: [{ color: '#1c0c36' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#f9a8d4' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#1a2038' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#a7f3d0' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#2b164d' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#160829' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#f5d0fe' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry',
    stylers: [{ color: '#4c1d95' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#db2777' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#701a75' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#fde68a' }],
  },
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#3b1c6e' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#090318' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#93c5fd' }],
  },
];

export const GOOGLE_MOONLIGHT_STYLE: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#f7f0fb' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#3b1661' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#e3efe8' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#ec4899' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry',
    stylers: [{ color: '#c4b5fd' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#d8cef2' }],
  },
];

export type UnifiedMapStyleId = 'standard' | 'moonlight' | 'satellite' | 'hybrid' | 'three_d';

export function resolveGoogleMapPropsForStyle(mode: UnifiedMapStyleId): {
  mapType: 'standard' | 'satellite' | 'hybrid';
  customMapStyle: MapStyleElement[] | undefined;
  showsBuildings: boolean;
} {
  switch (mode) {
    case 'satellite':
      return { mapType: 'satellite', customMapStyle: undefined, showsBuildings: false };
    case 'hybrid':
      return { mapType: 'hybrid', customMapStyle: undefined, showsBuildings: true };
    case 'moonlight':
      return {
        mapType: 'standard',
        customMapStyle: GOOGLE_MOONLIGHT_STYLE,
        showsBuildings: true,
      };
    case 'three_d':
    case 'standard':
    default:
      return {
        mapType: 'standard',
        customMapStyle: GOOGLE_VELVET_DARK_STYLE,
        showsBuildings: true,
      };
  }
}
