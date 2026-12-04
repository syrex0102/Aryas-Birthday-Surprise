export type GalleryCategory = 'Portraits' | 'Together' | 'Keepsakes';

export interface GalleryItem {
  id: number;
  assetId: string;
  title: string;
  caption: string;
  category: GalleryCategory;
  aspect: number;
  focus?: `${number}%`;
}

export interface LoveLetter {
  id: number;
  title: string;
  content: string;
}

export interface Shayari {
  id: number;
  title: string;
  lines: string[];
  category: string;
}

export interface PrivateContentData {
  gallery: GalleryItem[];
  letters: LoveLetter[];
  shayari: Shayari[];
  homeMessage: {
    title: string;
    body: string;
    signature: string;
  };
}
