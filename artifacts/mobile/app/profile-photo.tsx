import React, { useCallback, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import {
  MAX_PROFILE_PHOTO_BYTES,
  formatPhotoSize,
  pickProfilePhoto,
  removeProfilePhoto,
  useProfilePhoto,
} from '@/services/profile/profilePhotoStore';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';

function ProfilePhotoScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { runWithExternalActivity } = usePrivateAccess();
  const photo = useProfilePhoto();
  const [busy, setBusy] = useState(false);

  const handleChoose = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await runWithExternalActivity('picker', () => pickProfilePhoto());
      if (!result.canceled) {
        Alert.alert('Photo saved', 'Your profile photo was updated.');
      }
    } catch (err) {
      Alert.alert(
        'Could not set photo',
        err instanceof Error ? err.message : 'The selected photo could not be saved.',
      );
    } finally {
      setBusy(false);
    }
  }, [busy, runWithExternalActivity]);

  const handleRemove = useCallback(() => {
    Alert.alert('Remove profile photo?', 'Your current profile photo will be deleted from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void removeProfilePhoto().catch(() => {
            Alert.alert('Could not remove photo', 'Please try again.');
          });
        },
      },
    ]);
  }, []);

  return (
    <LinearGradient colors={['#120422', '#1D0733', '#0B0116']} style={styles.root}>
      <View
        style={[
          styles.content,
          { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFEBF6" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>YOUR AVATAR</Text>
            <Text style={styles.title}>Profile Photo</Text>
            <Text style={styles.subtitle}>Choose a photo that feels like you</Text>
          </View>
        </View>

        <View style={styles.previewWrap}>
          <View style={styles.previewRing}>
            {photo ? (
              <Image
                source={{ uri: photo.uri }}
                style={styles.previewImage}
                contentFit="cover"
                transition={150}
              />
            ) : (
              <LinearGradient colors={['#FF4B9E', '#9333EA']} style={styles.previewFallback}>
                <Ionicons name="person" size={60} color="#FFF4FA" />
              </LinearGradient>
            )}
          </View>
          {photo ? (
            <Text style={styles.metaText}>
              {photo.fileName} · {formatPhotoSize(photo.sizeBytes)}
            </Text>
          ) : (
            <Text style={styles.metaText}>No profile photo yet</Text>
          )}
        </View>

        <TouchableOpacity
          onPress={() => void handleChoose()}
          disabled={busy}
          style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={photo ? 'Change profile photo' : 'Choose profile photo'}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="image-outline" size={18} color="#FFFFFF" />
          )}
          <Text style={styles.primaryTxt}>
            {busy ? 'Saving…' : photo ? 'Change Photo' : 'Choose Photo'}
          </Text>
        </TouchableOpacity>

        {photo ? (
          <TouchableOpacity
            onPress={handleRemove}
            style={styles.removeBtn}
            accessibilityRole="button"
            accessibilityLabel="Remove profile photo"
          >
            <Ionicons name="trash-outline" size={17} color="#FCA5A5" />
            <Text style={styles.removeTxt}>Remove Photo</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.hintCard}>
          <Ionicons name="information-circle-outline" size={16} color="#FF9CD0" />
          <Text style={styles.hintTxt}>
            JPG, PNG, WEBP or HEIC images only. Maximum size is 20 MB (
            {formatPhotoSize(MAX_PROFILE_PHOTO_BYTES)}). The photo stays in this app's private
            storage and syncs encrypted to your linked partner phone while the vault is unlocked.
          </Text>
        </View>
      </View>
    </LinearGradient>
  );
}

export default function ProfilePhotoScreen() {
  return (
    <PrivateContentGate sectionLabel="Profile Photo">
      <ProfilePhotoScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  eyebrow: {
    color: '#FFB8D3',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 2,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
  },
  title: {
    color: '#FFF8FB',
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '700',
    fontFamily: 'serif',
    letterSpacing: -0.2,
  },
  subtitle: { color: 'rgba(255, 236, 246, 0.68)', fontSize: 12.5, marginTop: 2 },
  previewWrap: { alignItems: 'center', marginTop: 22, marginBottom: 26 },
  previewRing: {
    width: 176,
    height: 176,
    borderRadius: 88,
    padding: 4,
    borderWidth: 2,
    borderColor: 'rgba(255, 176, 214, 0.55)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  previewImage: { width: '100%', height: '100%', borderRadius: 80 },
  previewFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaText: { color: '#C7A3C4', fontSize: 12.5, marginTop: 12 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 100, 170, 0.92)',
    borderRadius: 18,
    paddingVertical: 15,
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 238, 0.5)',
  },
  primaryTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  removeBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 18,
    paddingVertical: 13,
    backgroundColor: 'rgba(252, 165, 165, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(252, 165, 165, 0.28)',
  },
  removeTxt: { color: '#FCA5A5', fontSize: 14, fontWeight: '700' },
  hintCard: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
    padding: 13,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.16)',
  },
  hintTxt: { flex: 1, color: 'rgba(255, 236, 246, 0.68)', fontSize: 12, lineHeight: 18 },
});
