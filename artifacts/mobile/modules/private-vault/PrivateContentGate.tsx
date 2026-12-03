import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import { usePrivateAccess } from './PrivateAccessContext';

export default function PrivateContentGate({ children }: { children: React.ReactNode }) {
  const { unlocked } = usePrivateAccess();
  if (unlocked) return children;

  return (
    <View style={styles.root} accessibilityLabel="Private content is locked">
      <View style={styles.icon}>
        <AppIcon name="lock" size={25} color="#F4A8C3" />
      </View>
      <Text style={styles.title}>Private moments</Text>
      <Text style={styles.message}>This collection is locked.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    backgroundColor: '#0D0018',
  },
  icon: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    borderRadius: 29,
    backgroundColor: 'rgba(255,20,147,0.14)',
  },
  title: { color: '#FFE5F1', fontSize: 18, fontWeight: '800' },
  message: { marginTop: 6, color: '#CC88AA', fontSize: 13 },
});
