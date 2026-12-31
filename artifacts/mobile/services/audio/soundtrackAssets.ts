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
  romantic_mashup: {
    audioAsset: require('../../assets/audio/romantic_mashup.m4a'),
    artworkAsset: require('../../assets/artwork/romantic-mashup.png'),
  },
  duniya_bhula_de: {
    audioAsset: require('../../assets/audio/duniya_bhula_de.m4a'),
    artworkAsset: require('../../assets/artwork/duniya-bhula-de.png'),
  },
  teri_aahatein: {
    audioAsset: require('../../assets/audio/teri_aahatein.m4a'),
    artworkAsset: require('../../assets/artwork/teri-aahatein.png'),
  },
  jvke_her: {
    audioAsset: require('../../assets/audio/jvke_her.m4a'),
    artworkAsset: require('../../assets/artwork/jvke-her.png'),
  },
  reflections: {
    audioAsset: require('../../assets/audio/reflections.m4a'),
    artworkAsset: require('../../assets/artwork/reflections.png'),
  },
  khat: {
    audioAsset: require('../../assets/audio/khat.ogg'),
    artworkAsset: require('../../assets/artwork/khat.png'),
  },
  perfect: {
    audioAsset: require('../../assets/audio/perfect.m4a'),
    artworkAsset: require('../../assets/artwork/perfect.png'),
  },
  soch_na_sake: {
    audioAsset: require('../../assets/audio/soch_na_sake.m4a'),
    artworkAsset: require('../../assets/artwork/soch-na-sake.png'),
  },
  tenu_sang_rakhna: {
    audioAsset: require('../../assets/audio/tenu_sang_rakhna.ogg'),
    artworkAsset: require('../../assets/artwork/tenu-sang-rakhna.png'),
  },
  sweater_weather: {
    audioAsset: require('../../assets/audio/sweater_weather.mp3'),
    artworkAsset: require('../../assets/artwork/sweater-weather.png'),
  },
  those_eyes_sped_up: {
    audioAsset: require('../../assets/audio/those_eyes_sped_up.m4a'),
    artworkAsset: require('../../assets/artwork/those-eyes-sped-up.png'),
  },
  dandelions: {
    audioAsset: require('../../assets/audio/dandelions.m4a'),
    artworkAsset: require('../../assets/artwork/dandelions.png'),
  },
};

export const CELEBRATION_PIANO_ASSET: number = require('../../assets/audio/happy-birthday-piano.wav');
