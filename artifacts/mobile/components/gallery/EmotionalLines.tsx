import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import { SERIF, SectionHeading } from '@/components/gallery/shared';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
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
  const theme = useSanctuaryTheme();
  const eyebrowColor = theme.isLight ? theme.goldAccent : '#F5D28A';
  const cardBorder = theme.isLight ? theme.borderSubtle : 'rgba(245, 210, 138, 0.16)';
  const cardQuoteColor = theme.isLight ? theme.textPrimary : '#FFF4EA';
  const letterOuterGradient: readonly [string, string, string] = theme.isLight
    ? theme.surfaceCardStrongGradient
    : ['rgba(92, 24, 72, 0.88)', 'rgba(42, 10, 48, 0.96)', 'rgba(20, 4, 28, 0.98)'];

  return (
    <View style={{ width, gap: 14 }}>
      <SectionHeading
        eyebrow={copy.eyebrow}
        title={copy.title}
        accent={copy.accent}
        note={copy.note}
      />

      {copy.lines.map((line, index) => (
        <LinearGradient
          key={line.label}
          colors={
            theme.isLight
              ? theme.surfaceCardGradient
              : index % 2 === 0
                ? ['rgba(74, 22, 68, 0.72)', 'rgba(26, 7, 38, 0.94)']
                : ['rgba(56, 20, 74, 0.72)', 'rgba(22, 6, 36, 0.94)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.card, { borderColor: cardBorder }]}
        >
          <View style={styles.cardTop}>
            <Text style={[styles.labelStar, { color: eyebrowColor }]}>✦</Text>
            <Text style={[styles.label, { color: eyebrowColor }]}>{line.label}</Text>
          </View>
          <Text style={[styles.text, { color: cardQuoteColor }]}>“{line.text}”</Text>
        </LinearGradient>
      ))}

      <LinearGradient
        colors={letterOuterGradient}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.letterOuter,
          { borderColor: theme.isLight ? theme.borderStrong : 'rgba(245, 210, 138, 0.34)' },
        ]}
      >
        <View
          style={[
            styles.letterInner,
            { borderColor: theme.isLight ? theme.borderSubtle : 'rgba(245, 210, 138, 0.24)' },
          ]}
        >
          <View style={styles.letterCrest}>
            <View
              style={[
                styles.crestLine,
                { backgroundColor: theme.isLight ? theme.borderStrong : 'rgba(245, 210, 138, 0.34)' },
              ]}
            />
            <View
              style={[
                styles.crestSeal,
                theme.isLight && {
                  backgroundColor: theme.accentPrimary,
                  borderColor: theme.borderStrong,
                },
              ]}
            >
              <AppIcon name="heart-filled" size={13} color={theme.isLight ? theme.textOnAccent : '#FCE8D5'} />
            </View>
            <View
              style={[
                styles.crestLine,
                { backgroundColor: theme.isLight ? theme.borderStrong : 'rgba(245, 210, 138, 0.34)' },
              ]}
            />
          </View>
          <Text style={[styles.letterTitle, { color: theme.isLight ? theme.accentSecondary : '#FFF2E0' }]}>
            Dearest Arya,
          </Text>
          <Text style={[styles.letterBody, { color: theme.isLight ? theme.textPrimary : 'rgba(255, 238, 245, 0.92)' }]}>
            {copy.letter}
          </Text>
          <View style={styles.signatureRow}>
            <View
              style={[
                styles.sigDash,
                { backgroundColor: theme.isLight ? theme.goldAccent : 'rgba(245, 210, 138, 0.6)' },
              ]}
            />
            <Text style={[styles.signature, { color: eyebrowColor }]}>FOREVER YOURS, ANUP</Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 22,
    gap: 9,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.16)',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  labelStar: {
    color: '#F5D28A',
    fontSize: 9,
  },
  label: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.9,
  },
  text: {
    color: '#FFF4EA',
    fontSize: 17.5,
    lineHeight: 27,
    fontFamily: SERIF,
    fontStyle: 'italic',
  },
  letterOuter: {
    borderRadius: 26,
    padding: 6,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.34)',
  },
  letterInner: {
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 22,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.24)',
  },
  letterCrest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
  },
  crestLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 210, 138, 0.34)',
  },
  crestSeal: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#9E1F50',
    borderWidth: 1,
    borderColor: '#F5D28A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterTitle: {
    color: '#FFF2E0',
    fontSize: 25,
    fontFamily: SERIF,
    fontStyle: 'italic',
    fontWeight: '700',
  },
  letterBody: {
    color: 'rgba(255, 238, 245, 0.92)',
    fontSize: 15,
    lineHeight: 25,
  },
  signatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  sigDash: {
    width: 22,
    height: 1,
    backgroundColor: 'rgba(245, 210, 138, 0.6)',
  },
  signature: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
});
