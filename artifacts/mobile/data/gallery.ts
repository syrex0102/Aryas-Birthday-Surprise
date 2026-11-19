import type { ImageSourcePropType } from 'react-native';

export type GalleryCategory = 'Portraits' | 'Together' | 'Keepsakes';

export interface GalleryItem {
  id: number;
  source: ImageSourcePropType;
  title: string;
  caption: string;
  category: GalleryCategory;
  /** Height divided by width of the original photo, used to keep natural proportions. */
  aspect: number;
  /** Vertical focal point used when a frame has to crop the photo, so faces stay in view. */
  focus?: `${number}%`;
}

/** Ordered as the slideshow plays them. Ids stay stable so saved likes keep working. */
export const galleryItems: GalleryItem[] = [
  {
    id: 1,
    source: require('../assets/images/photo1.jpg'),
    title: 'My Saree Queen',
    caption: 'My beautiful Arya in a stunning saree. You take my breath away every single time.',
    category: 'Portraits',
    aspect: 1920 / 1080,
  },
  {
    id: 2,
    source: require('../assets/images/photo2.jpg'),
    title: 'That Smile',
    caption: 'The smile that melts my heart. I would cross every ocean just to see it again.',
    category: 'Portraits',
    aspect: 1920 / 1080,
  },
  {
    id: 12,
    source: { uri: 'https://hebbkx1anhila5yf.public.blob.vercel-storage.com/IMG_20250616_102220-PBju6rFIHMMkWfV8h3454OQNX4o0Mx.jpg' },
    title: 'Pink Saree, Open Skies',
    caption: 'A soft pink saree, open skies, and my favorite view of all—you.',
    category: 'Portraits',
    aspect: 2350 / 1056,
  },
  {
    id: 9,
    source: require('../assets/images/photo7.jpg'),
    title: 'Under the Trees',
    caption: '27 August, 11:13 am. Sunlight, soft leaves and you, the calmest, prettiest moment of my day.',
    category: 'Portraits',
    aspect: 1280 / 720,
    focus: '42%',
  },
  {
    id: 3,
    source: require('../assets/images/photo3.jpg'),
    title: 'Gorgeous Always',
    caption: 'Gorgeous as always, my love. The camera is lucky, but I am luckier.',
    category: 'Portraits',
    aspect: 1920 / 1080,
  },
  {
    id: 4,
    source: require('../assets/images/photo4.jpg'),
    title: 'My Garden Flower',
    caption: 'Arya in the garden, and somehow still the most beautiful flower there.',
    category: 'Portraits',
    aspect: 1280 / 960,
  },
  {
    id: 10,
    source: require('../assets/images/photo8.jpg'),
    title: 'Pink Room, Brighter Smile',
    caption: 'Glasses on, smile wide, and my whole world suddenly feels lighter. Stay this happy forever.',
    category: 'Portraits',
    aspect: 1599 / 899,
    focus: '24%',
  },
  {
    id: 5,
    source: require('../assets/images/photo5.jpg'),
    title: 'Traditional Beauty',
    caption: 'Traditional and stunning. My queen, my pride, my whole heart.',
    category: 'Portraits',
    aspect: 1600 / 1200,
  },
  {
    id: 6,
    source: require('../assets/images/photo6.png'),
    title: 'Anup & Arya',
    caption: 'Us, forever. Every chapter of my story has your name written on it.',
    category: 'Together',
    aspect: 1448 / 1086,
  },
  {
    id: 11,
    source: require('../assets/images/photo9.webp'),
    title: 'Right Beside Me',
    caption: 'Your head on my shoulder is my favourite place in the world. Black and white, but full of colour.',
    category: 'Together',
    aspect: 4096 / 2304,
  },
  {
    id: 7,
    source: require('../assets/images/roses.png'),
    title: 'Roses for My Rose',
    caption: 'A bouquet for the girl who made my whole life bloom. Happy Birthday, Arya.',
    category: 'Keepsakes',
    aspect: 1,
  },
  {
    id: 8,
    source: require('../assets/images/banner.png'),
    title: 'Our Love Story',
    caption: 'Our love story is my favourite story ever told, and it is only just beginning.',
    category: 'Keepsakes',
    aspect: 1,
  },
];
