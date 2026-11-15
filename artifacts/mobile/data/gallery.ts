import type { ImageSourcePropType } from 'react-native';

export type GalleryCategory = 'Portraits' | 'Together' | 'Keepsakes';

export interface GalleryItem {
  id: number;
  source: ImageSourcePropType;
  title: string;
  caption: string;
  category: GalleryCategory;
}

export const galleryItems: GalleryItem[] = [
  {
    id: 1,
    source: require('../assets/images/photo1.jpg'),
    title: 'My Saree Queen',
    caption: 'My beautiful Arya in a stunning saree. You take my breath away every single time.',
    category: 'Portraits',
  },
  {
    id: 2,
    source: require('../assets/images/photo2.jpg'),
    title: 'That Smile',
    caption: 'The smile that melts my heart. I would cross every ocean just to see it again.',
    category: 'Portraits',
  },
  {
    id: 3,
    source: require('../assets/images/photo3.jpg'),
    title: 'Gorgeous Always',
    caption: 'Gorgeous as always, my love. The camera is lucky, but I am luckier.',
    category: 'Portraits',
  },
  {
    id: 4,
    source: require('../assets/images/photo4.jpg'),
    title: 'My Garden Flower',
    caption: 'Arya in the garden, and somehow still the most beautiful flower there.',
    category: 'Portraits',
  },
  {
    id: 5,
    source: require('../assets/images/photo5.jpg'),
    title: 'Traditional Beauty',
    caption: 'Traditional and stunning. My queen, my pride, my whole heart.',
    category: 'Portraits',
  },
  {
    id: 6,
    source: require('../assets/images/photo6.png'),
    title: 'Anup & Arya',
    caption: 'Us, forever. Every chapter of my story has your name written on it.',
    category: 'Together',
  },
  {
    id: 7,
    source: require('../assets/images/roses.png'),
    title: 'Roses for My Rose',
    caption: 'A bouquet for the girl who made my whole life bloom. Happy Birthday, Arya.',
    category: 'Keepsakes',
  },
  {
    id: 8,
    source: require('../assets/images/banner.png'),
    title: 'Our Love Story',
    caption: 'Our love story is my favourite story ever told, and it is only just beginning.',
    category: 'Keepsakes',
  },
  {
    id: 9,
    source: require('../assets/images/memory9.jpg'),
    title: 'A Little Daydream',
    caption: 'A little smile, a favorite outfit, and a moment I never want to forget.',
    category: 'Portraits',
  },
  {
    id: 10,
    source: require('../assets/images/memory10.jpg'),
    title: 'Golden Hour Glow',
    caption: 'The kind of sunshine that follows you long after the day is done.',
    category: 'Portraits',
  },
];
