import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { SERIF, SectionHeading } from '@/components/gallery/shared';
import type { GalleryViewMode } from './GalleryViewContext';

type EmotionalCopy = {
  eyebrow: string;
  title: string;
  accent: string;
  note: string;
  lines: { label: string; text: string }[];
  letter: string;
};

const EMOTIONAL_COPY: Record<GalleryViewMode, EmotionalCopy> = {
  slideshow: {
    eyebrow: 'BETWEEN EVERY FRAME',
    title: 'Every time the image',
    accent: 'changes, I choose you.',
    note: 'The pictures move; the feeling that made them never does.',
    lines: [
      { label: 'WHEN YOUR SMILE APPEARS', text: 'Every new frame gives my heart another chance to fall in love with the same beautiful soul.' },
      { label: 'THE MOMENT I REPLAY', text: 'I would pause time right here, just to keep the sound of your laughter close a little longer.' },
      { label: 'AFTER THE PICTURE FADES', text: 'The screen goes dark, but the warmth you leave in me never does.' },
      { label: 'OUR STORY, STILL UNFOLDING', text: 'With every memory, I love not only who you are, but the life we are building together.' },
    ],
    letter:
      'I love how a few seconds with you can become a memory I carry all day. These frames may move, but my favorite part of every story is still you. Happy Birthday, my love.',
  },
  collage: {
    eyebrow: 'LITTLE NOTES, BIG LOVE',
    title: 'A thousand little',
    accent: 'pieces of us.',
    note: 'Different days, gathered close, all pointing back to my favorite person.',
    lines: [
      { label: 'EVERY LITTLE PIECE', text: 'All these scattered moments make one beautiful truth: my life feels whole with you in it.' },
      { label: 'THE LAUGHTER BETWEEN', text: 'I remember the giggles just before each photo; those are the moments I hold closest.' },
      { label: 'A HOME IN EVERY SQUARE', text: 'No matter where we are, when I look at you I see the place my heart belongs.' },
      { label: 'MOMENTS THAT MADE US', text: 'Each tiny picture holds a piece of my gratitude for getting to love you.' },
    ],
    letter:
      'The best parts of my life are scattered through little moments like these. Thank you for turning ordinary days into keepsakes. Happy Birthday, my love.',
  },
  masonry: {
    eyebrow: 'A CLOSER LOOK',
    title: 'There is always',
    accent: 'more to love.',
    note: 'A different angle can uncover a detail I never want to forget.',
    lines: [
      { label: 'THE WAY YOU LOOK AT ME', text: 'In every candid glance, I find the tenderness that makes the whole world feel gentle.' },
      { label: 'SMALL THINGS, ALL YOU', text: 'Your quiet kindness, bright laugh, and thoughtful heart are reasons I choose you every day.' },
      { label: 'BEYOND THE POSE', text: 'The unguarded moments are my favorite because they show the beautiful person I get to love.' },
      { label: 'MORE TO DISCOVER', text: 'The closer I look, the more reasons I find to admire and cherish every side of you.' },
    ],
    letter:
      'I could spend a lifetime finding new reasons to admire you. Thank you for letting me see every side of your heart, and for making room for me in yours.',
  },
  prints: {
    eyebrow: 'KEPT CLOSE, ALWAYS',
    title: 'Small memories',
    accent: 'to hold forever.',
    note: 'A few favorite keepsakes for the days you want to feel close to me.',
    lines: [
      { label: 'KEEP THIS CLOSE', text: 'When I cannot be right beside you, let this little picture remind you that my heart is.' },
      { label: 'A NOTE FROM ME', text: 'You are loved on ordinary days, hard days, and every day in between, more than any photo can say.' },
      { label: 'FOR THE YEARS AHEAD', text: 'I hope we look back at this one day, hand in hand, still grateful we found each other.' },
      { label: 'A LITTLE PIECE OF FOREVER', text: 'Paper may fade with time, but nothing could wear away the love I have for you.' },
    ],
    letter:
      'Keep these little reminders close, Arya. Whenever you find one, I hope it brings back the warmth of the day and the certainty that you are loved beyond words.',
  },
};

export default function EmotionalLines({ width, mode }: { width: number; mode: GalleryViewMode }) {
  const copy = EMOTIONAL_COPY[mode];

  return (
    <View style={{ width, gap: 14 }}>
      <SectionHeading eyebrow={copy.eyebrow} title={copy.title} accent={copy.accent} note={copy.note} />

      {copy.lines.map((line, index) => (
        <GlassView
          key={line.label}
          radius={24}
          intensity={40}
          tintColor={index % 2 === 0 ? 'rgba(255,90,150,0.14)' : 'rgba(150,90,255,0.14)'}
          style={styles.card}
        >
          <View style={styles.cardTop}>
            <AppIcon name="heart" size={14} color="#FF8DBA" />
            <Text style={styles.label}>{line.label}</Text>
          </View>
          <Text style={styles.text}>{line.text}</Text>
        </GlassView>
      ))}

      <GlassView radius={28} intensity={50} floating tintColor="rgba(255,120,175,0.22)" style={styles.letter}>
        <Text style={styles.letterTitle}>Dear Arya,</Text>
        <Text style={styles.letterBody}>{copy.letter}</Text>
        <Text style={styles.signature}>FOREVER YOURS, ANUP</Text>
      </GlassView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: '#FFA6C9', fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  text: { color: '#FFF3F8', fontSize: 18, lineHeight: 27, fontFamily: SERIF, fontStyle: 'italic' },
  letter: { padding: 22, gap: 12, marginTop: 4 },
  letterTitle: { color: '#FFD84D', fontSize: 24, fontFamily: SERIF, fontWeight: '700' },
  letterBody: { color: '#FFEFF6', fontSize: 15.5, lineHeight: 25 },
  signature: { color: '#FF8DBA', fontSize: 12, fontWeight: '700', letterSpacing: 2.4, marginTop: 4 },
});
