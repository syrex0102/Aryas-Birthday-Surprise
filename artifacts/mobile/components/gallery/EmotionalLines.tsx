import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GlassView } from '@/components/Glass';
import { SERIF, SectionHeading } from '@/components/gallery/shared';

const LINES = [
  { label: 'ON BAD DAYS', text: 'When the world feels heavy, I only have to think of your smile, and everything softens.' },
  { label: 'ON QUIET NIGHTS', text: 'I do not need the stars, Arya. I have looked into your eyes, and found my whole sky.' },
  { label: 'ON EVERY DAY', text: 'If I could relive one moment forever, it would be any ordinary one that has you in it.' },
  { label: 'FOR ALWAYS', text: 'These photos hold your face. My heart holds everything else about you.' },
];

export default function EmotionalLines({ width }: { width: number }) {
  return (
    <View style={{ width, gap: 14 }}>
      <SectionHeading
        eyebrow="WORDS FROM MY HEART"
        title="What these pictures"
        accent="can never say."
        note="Every frame is her. Every line below is me."
      />

      {LINES.map((line, index) => (
        <GlassView
          key={line.label}
          radius={24}
          intensity={40}
          tintColor={index % 2 === 0 ? 'rgba(255,90,150,0.14)' : 'rgba(150,90,255,0.14)'}
          style={styles.card}
        >
          <View style={styles.cardTop}>
            <Text aria-hidden style={styles.quoteMark}>“</Text>
            <Text style={styles.label}>{line.label}</Text>
          </View>
          <Text style={styles.text}>{line.text}</Text>
        </GlassView>
      ))}

      <GlassView radius={28} intensity={50} floating tintColor="rgba(255,120,175,0.22)" style={styles.letter}>
        <Text style={styles.letterTitle}>
          Dear Arya,
        </Text>
        <Text style={styles.letterBody}>
          Thank you for being the reason I smile without trying. You make ordinary days feel like festivals, and every
          small moment with you feels like a photograph I never want to lose. Happy Birthday, my love. I will keep
          choosing you, in every frame, for the rest of my life.
        </Text>
        <Text style={styles.signature}>FOREVER YOURS, ANUP</Text>
      </GlassView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 10 },
  quoteMark: { color: '#E6C889', fontFamily: SERIF, fontSize: 26, lineHeight: 26 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: '#FFA6C9', fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  text: { color: '#FFF3F8', fontSize: 18, lineHeight: 27, fontFamily: SERIF, fontStyle: 'italic' },
  letter: { padding: 22, gap: 12, marginTop: 4 },
  letterTitle: { color: '#FFD84D', fontSize: 24, fontFamily: SERIF, fontWeight: '700' },
  letterBody: { color: '#FFEFF6', fontSize: 15.5, lineHeight: 25 },
  signature: { color: '#FF8DBA', fontSize: 12, fontWeight: '700', letterSpacing: 2.4, marginTop: 4 },
});
