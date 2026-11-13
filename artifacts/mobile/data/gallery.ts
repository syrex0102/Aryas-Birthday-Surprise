import type { ImageSourcePropType } from 'react-native';

export interface GalleryItem {
  id: number;
  source: ImageSourcePropType;
  title: string;
  caption: string;
}

export const galleryItems: GalleryItem[] = [
  {
    id: 1,
    source: require('../assets/images/photo1.jpg'),
    title: 'My Saree Queen',
    caption: 'My beautiful Arya in a stunning saree. You take my breath away every single time.',
  },
  {
    id: 2,
    source: require('../assets/images/photo2.jpg'),
    title: 'That Smile',
    caption: 'The smile that melts my heart. I would cross every ocean just to see it again.',
  },
  {
    id: 3,
    source: require('../assets/images/photo3.jpg'),
    title: 'Gorgeous Always',
    caption: 'Gorgeous as always, my love. The camera is lucky, but I am luckier.',
  },
  {
    id: 4,
    source: require('../assets/images/photo4.jpg'),
    title: 'My Garden Flower',
    caption: 'Arya in the garden, and somehow still the most beautiful flower there.',
  },
  {
    id: 5,
    source: require('../assets/images/photo5.jpg'),
    title: 'Traditional Beauty',
    caption: 'Traditional and stunning. My queen, my pride, my whole heart.',
  },
  {
    id: 6,
    source: require('../assets/images/photo6.png'),
    title: 'Anup & Arya',
    caption: 'Us, forever. Every chapter of my story has your name written on it.',
  },
  {
    id: 7,
    source: require('../assets/images/roses.png'),
    title: 'Roses for My Rose',
    caption: 'A bouquet for the girl who made my whole life bloom. Happy Birthday, Arya.',
  },
  {
    id: 8,
    source: require('../assets/images/banner.png'),
    title: 'Our Love Story',
    caption: 'Our love story is my favourite story ever told, and it is only just beginning.',
  },
];
