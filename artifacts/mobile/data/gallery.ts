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
    id: 18,
    source: require('../assets/images/photo18.jpg'),
    title: 'Crimson & Jasmine',
    caption: 'Warm sunset shadow, white jasmine in your hair, and crimson silk, you look like a timeless love song come alive.',
    category: 'Portraits',
    aspect: 742 / 448,
    focus: '22%',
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
    id: 14,
    source: require('../assets/images/photo14.jpg'),
    title: 'Little Princess Arya',
    caption: 'Long before I ever held your hand, those bright little eyes already carried the sweetest magic in the world.',
    category: 'Portraits',
    aspect: 844 / 460,
    focus: '26%',
  },
  {
    id: 15,
    source: require('../assets/images/photo15.jpg'),
    title: 'Sunlit Olive Grace',
    caption: 'Olive shimmer in the afternoon sun and effortless poise, nobody wears grace the way you naturally do.',
    category: 'Portraits',
    aspect: 1024 / 768,
    focus: '16%',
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
    id: 16,
    source: require('../assets/images/photo16.jpg'),
    title: 'Timeless Monochrome',
    caption: 'A tiny bindi, soft shadows, and a profile that belongs framed in poetry rather than just a photograph.',
    category: 'Portraits',
    aspect: 1012 / 1024,
    focus: '18%',
  },
  {
    id: 12,
    source: require('../assets/images/photo12.jpg'),
    title: 'Pink Saree, Open Skies',
    caption: 'A soft pink saree, open skies, and my favorite view of all, you.',
    category: 'Portraits',
    aspect: 2350 / 1056,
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
    id: 17,
    source: require('../assets/images/photo17.jpg'),
    title: 'Royal Violet Serenade',
    caption: 'Beneath the shade of the trees in royal violet, your calm eyes hold a kindness I fall for all over again.',
    category: 'Portraits',
    aspect: 1024 / 575,
    focus: '30%',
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
    id: 13,
    source: require('../assets/images/photo13.jpg'),
    title: 'Soft Blush Sweater',
    caption: 'Even on ordinary mornings in your cozy knit sweater, your quiet little smile turns the whole room warm.',
    category: 'Portraits',
    aspect: 1024 / 576,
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
    id: 10,
    source: require('../assets/images/photo8.jpg'),
    title: 'Pink Room, Brighter Smile',
    caption: 'Glasses on, smile wide, and my whole world suddenly feels lighter. Stay this happy forever.',
    category: 'Portraits',
    aspect: 1599 / 899,
    focus: '24%',
  },
  {
    id: 19,
    source: require('../assets/images/photo19.jpg'),
    title: 'Quiet Cafe, Warmest Smile',
    caption: 'Teal paneled walls, soft cafe light, and your calm little smile behind those glasses. Sitting across from you feels like the safest, sweetest corner in the whole world.',
    category: 'Portraits',
    aspect: 1280 / 720,
    focus: '48%',
  },
  {
    id: 6,
    source: require('../assets/images/photo6.jpg'),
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
  {
    id: 20,
    source: require('../assets/images/photo20.jpg'),
    title: 'Sweetest Cheek Kiss',
    caption: 'A quiet café table, your warm arm around me, and a soft kiss that turned an ordinary afternoon into magic.',
    category: 'Together',
    aspect: 2000 / 1500,
    focus: '30%',
  },
  {
    id: 21,
    source: require('../assets/images/photo21.jpg'),
    title: 'Golden Table Smiles',
    caption: 'Side by side with the brightest smiles, soaking up the quiet joy of simply being together.',
    category: 'Together',
    aspect: 2000 / 1500,
    focus: '30%',
  },
  {
    id: 22,
    source: require('../assets/images/photo22.jpg'),
    title: 'Close As Heartbeats',
    caption: 'Shoulder to shoulder, glasses catching the café glow, and nowhere else either of us would rather be.',
    category: 'Together',
    aspect: 2000 / 1500,
    focus: '32%',
  },
];
