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
      { label: 'ON THE NEXT FRAME', text: 'Each time your face appears, I remember how lucky I am to share this life with you.' },
      { label: 'WHILE IT PLAYS', text: 'The moment may pass in seconds, but the warmth of your smile stays with me all day.' },
      { label: 'BEFORE THE NEXT PHOTO', text: 'I would pause the whole world just to hear your laugh once more.' },
      { label: 'OUR STORY IN MOTION', text: 'Every picture brings me back to the same place: right beside you.' },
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
      { label: 'THE TINY DETAILS', text: 'I want to remember the smile you make right before you know I am taking a photo.' },
      { label: 'ALL IN ONE PLACE', text: 'Every frame has its own story, and somehow each one feels like home because you are in it.' },
      { label: 'MY FAVORITE COLOR', text: 'Even the brightest picture is only beautiful because I get to see you in it.' },
      { label: 'ORDINARY MAGIC', text: 'The simple moments beside you are the ones I wish I could keep forever.' },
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
      { label: 'EVERY ANGLE', text: 'The more I look, the more I notice all the little things that make you unmistakably you.' },
      { label: 'THE QUIET MOMENTS', text: 'The calm between our big adventures is where I feel most at home.' },
      { label: 'YOUR OWN LIGHT', text: 'You never need to try to shine; your kindness does that all on its own.' },
      { label: 'STILL BECOMING', text: 'I love who you are today, and I will keep cheering for every version of you.' },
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
      { label: 'TUCKED AWAY', text: 'If I could, I would leave a little reminder of my love in every pocket you own.' },
      { label: 'WHEN YOU MISS ME', text: 'Let this picture remind you that no matter the distance, I am always on your side.' },
      { label: 'SAVED FOR A RAINY DAY', text: 'Some days deserve a paper memory and a gentle reminder that you are cherished.' },
      { label: 'NEVER OUT OF PRINT', text: 'Years from now, I will still choose this moment—and you.' },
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
