import type { ImageSourcePropType } from 'react-native';
import type { TrackId } from './soundtrackCatalog';

export interface BundledTrackAssets {
  audioAsset: number | null;
  artworkAsset: ImageSourcePropType;
}

// Keep existing Home song `assets/audio/music.m4a` untouched for Sab Tere.
export const BUNDLED_SOUNDTRACK_ASSETS: Record<TrackId, BundledTrackAssets> = {
  'sab-tere': {
    audioAsset: require('../../assets/audio/music.m4a'),
    artworkAsset: require('../../assets/artwork/sab-tere.png'),
  },
  'tum-se-hi': {
    audioAsset: require('../../assets/audio/tum-se-hi.m4a'),
    artworkAsset: require('../../assets/artwork/tum-se-hi.png'),
  },
  hawayein: {
    audioAsset: require('../../assets/audio/hawayein.m4a'),
    artworkAsset: require('../../assets/artwork/hawayein.png'),
  },
  'apna-bana-le': {
    audioAsset: require('../../assets/audio/apna-bana-le.m4a'),
    artworkAsset: require('../../assets/artwork/apna-bana-le.png'),
  },
  'o-maahi': {
    audioAsset: require('../../assets/audio/o-maahi.m4a'),
    artworkAsset: require('../../assets/artwork/o-maahi.png'),
  },
  'raatan-lambiyan': {
    audioAsset: require('../../assets/audio/raatan-lambiyan.m4a'),
    artworkAsset: require('../../assets/artwork/raatan-lambiyan.png'),
  },
  'phir-aur-kya-chahiye': {
    audioAsset: require('../../assets/audio/phir-aur-kya-chahiye.m4a'),
    artworkAsset: require('../../assets/artwork/phir-aur-kya-chahiye.png'),
  },
  heeriye: {
    audioAsset: require('../../assets/audio/heeriye.m4a'),
    artworkAsset: require('../../assets/artwork/heeriye.png'),
  },
  tera_ban_jaunga: {
    audioAsset: require('../../assets/audio/tera_ban_jaunga.m4a'),
    artworkAsset: require('../../assets/artwork/tera-ban-jaunga.png'),
  },
  aakhri_saans_ho: {
    audioAsset: require('../../assets/audio/aakhri_saans_ho.m4a'),
    artworkAsset: require('../../assets/artwork/aakhri-saans-ho.png'),
  },
  alfaaz: {
    audioAsset: require('../../assets/audio/alfaaz.m4a'),
    artworkAsset: require('../../assets/artwork/alfaaz.png'),
  },
};

export const CELEBRATION_PIANO_ASSET: number = require('../../assets/audio/happy-birthday-piano.wav');
