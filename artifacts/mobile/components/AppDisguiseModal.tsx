import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import AppIcon from '@/components/AppIcon';
import GlassGradient from '@/components/GlassGradient';
import {
  APP_DISGUISE_PRESETS,
  AppDisguise,
  getAppDisguisePreset,
  type AppDisguiseId,
} from '@/modules/app-disguise';

interface DisguiseBadgeProps {
  presetId: AppDisguiseId;
  size?: number;
}

/** Lightweight miniature rendering matching each compiled Android adaptive launcher icon. */
export function DisguiseIconPreview({ presetId, size = 48 }: DisguiseBadgeProps) {
  const radius = Math.round(size * 0.25);

  if (presetId === 'default') {
    return (
      <LinearGradient
        colors={['#FF2D95', '#7B1FA2']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.iconTileBase, { width: size, height: size, borderRadius: radius }]}
      >
        <AppIcon name="heart-filled" size={Math.round(size * 0.48)} color="#FFF5FA" />
      </LinearGradient>
    );
  }

  return (
    <View
      style={[
        styles.iconTileBase,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: getAppDisguisePreset(presetId).surfaceColor,
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 108 108">
        {presetId === 'calculator' && (
          <>
            <Rect x={24} y={20} width={60} height={68} rx={12} fill="#2B3344" />
            <Rect x={31} y={27} width={46} height={14} rx={4} fill="#94A3B8" />
            <Rect x={31} y={48} width={11} height={10} rx={3} fill="#E2E8F0" />
            <Rect x={46} y={48} width={11} height={10} rx={3} fill="#E2E8F0" />
            <Rect x={62} y={48} width={15} height={10} rx={3} fill="#FF9F0A" />
            <Rect x={31} y={62} width={11} height={10} rx={3} fill="#E2E8F0" />
            <Rect x={46} y={62} width={11} height={10} rx={3} fill="#E2E8F0" />
            <Rect x={31} y={76} width={26} height={8} rx={3} fill="#E2E8F0" />
            <Rect x={62} y={62} width={15} height={22} rx={4} fill="#FF9F0A" />
          </>
        )}
        {presetId === 'notes' && (
          <>
            <Rect x={24} y={20} width={60} height={68} rx={10} fill="#FFFFFF" />
            <Rect x={24} y={20} width={60} height={17} rx={8} fill="#F59E0B" />
            <Rect x={33} y={45} width={42} height={5} rx={2.5} fill="#CBD5E1" />
            <Rect x={33} y={56} width={35} height={5} rx={2.5} fill="#CBD5E1" />
            <Rect x={33} y={67} width={39} height={5} rx={2.5} fill="#CBD5E1" />
            <Rect x={33} y={77} width={24} height={5} rx={2.5} fill="#F59E0B" />
          </>
        )}
        {presetId === 'calendar' && (
          <>
            <Rect x={22} y={22} width={64} height={64} rx={12} fill="#FFFFFF" />
            <Rect x={22} y={22} width={64} height={19} rx={10} fill="#DC2626" />
            <Circle cx={38} cy={31} r={3} fill="#F8FAFC" />
            <Circle cx={70} cy={31} r={3} fill="#F8FAFC" />
            <Rect x={32} y={49} width={12} height={10} rx={3} fill="#334155" />
            <Rect x={48} y={49} width={12} height={10} rx={3} fill="#334155" />
            <Rect x={64} y={49} width={12} height={10} rx={3} fill="#DC2626" />
            <Rect x={32} y={64} width={12} height={10} rx={3} fill="#334155" />
            <Rect x={48} y={64} width={12} height={10} rx={3} fill="#334155" />
            <Rect x={64} y={64} width={12} height={10} rx={3} fill="#94A3B8" />
          </>
        )}
        {presetId === 'weather' && (
          <>
            <Circle cx={66} cy={39} r={16} fill="#FACC15" />
            <Circle cx={44} cy={53} r={16} fill="#FFFFFF" />
            <Circle cx={63} cy={56} r={13} fill="#FFFFFF" />
            <Circle cx={31} cy={60} r={11} fill="#FFFFFF" />
            <Rect x={30} y={54} width={45} height={17} rx={8.5} fill="#FFFFFF" />
          </>
        )}
        {presetId === 'clock' && (
          <>
            <Circle cx={54} cy={54} r={32} fill="#F8FAFC" />
            <Line
              x1={54}
              y1={54}
              x2={41}
              y2={42}
              stroke="#1E293B"
              strokeWidth={5}
              strokeLinecap="round"
            />
            <Line
              x1={54}
              y1={54}
              x2={70}
              y2={39}
              stroke="#1E293B"
              strokeWidth={4}
              strokeLinecap="round"
            />
            <Path
              d="M 54 54 L 64 71"
              stroke="#F43F5E"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <Circle cx={54} cy={54} r={3.8} fill="#F43F5E" />
          </>
        )}
        {presetId === 'simtool' && (
          <>
            <Path
              d="M 32 22 L 60 22 L 76 38 L 76 82 Q 76 86 72 86 L 36 86 Q 32 86 32 82 Z"
              fill="#F8FAFC"
            />
            <Rect x={39} y={44} width={30} height={27} rx={4.5} fill="#F59E0B" />
            <Line x1={39} y1={53} x2={69} y2={53} stroke="#78350F" strokeWidth={2.2} strokeLinecap="round" />
            <Line x1={39} y1={62} x2={69} y2={62} stroke="#78350F" strokeWidth={2.2} strokeLinecap="round" />
            <Line x1={49} y1={44} x2={49} y2={71} stroke="#78350F" strokeWidth={2.2} strokeLinecap="round" />
            <Line x1={59} y1={44} x2={59} y2={71} stroke="#78350F" strokeWidth={2.2} strokeLinecap="round" />
            <Rect x={50} y={54} width={8} height={7} rx={1.5} fill="#FEF3C7" />
          </>
        )}
        {presetId === 'files' && (
          <>
            <Path
              d="M 22 30 Q 22 25 27 25 L 44 25 L 50 32 L 81 32 Q 86 32 86 37 L 86 76 Q 86 82 80 82 L 28 82 Q 22 82 22 76 Z"
              fill="#D97706"
            />
            <Rect x={22} y={37} width={64} height={45} rx={8} fill="#FBBF24" />
            <Rect x={32} y={48} width={44} height={4.5} rx={2.25} fill="#FEF3C7" />
          </>
        )}
        {presetId === 'settings' && (
          <>
            <Circle cx={54} cy={54} r={24} fill="#E2E8F0" />
            <Rect x={48} y={20} width={12} height={68} rx={4} fill="#E2E8F0" />
            <Rect x={20} y={48} width={68} height={12} rx={4} fill="#E2E8F0" />
            <Circle cx={54} cy={54} r={11.5} fill="#334155" />
          </>
        )}
        {presetId === 'compass' && (
          <>
            <Circle cx={54} cy={54} r={30} fill="#27272A" />
            <Circle cx={54} cy={54} r={26} fill="#F4F4F5" />
            <Path d="M 54 32 L 62 54 L 46 54 Z" fill="#EF4444" />
            <Path d="M 54 76 L 62 54 L 46 54 Z" fill="#3F3F46" />
            <Circle cx={54} cy={54} r={3.5} fill="#FFFFFF" />
          </>
        )}
        {presetId === 'recorder' && (
          <>
            <Circle cx={54} cy={54} r={29} fill="#FFFFFF" />
            <Rect x={46.5} y={34} width={15} height={24} rx={7.5} fill="#EF4444" />
            <Path
              d="M 38 52 A 16 16 0 0 0 70 52"
              fill="none"
              stroke="#1E293B"
              strokeWidth={4}
              strokeLinecap="round"
            />
            <Line x1={54} y1={68} x2={54} y2={76} stroke="#1E293B" strokeWidth={4} strokeLinecap="round" />
            <Line x1={45} y1={76} x2={63} y2={76} stroke="#1E293B" strokeWidth={4} strokeLinecap="round" />
          </>
        )}
        {presetId === 'scanner' && (
          <>
            <Rect x={26} y={26} width={56} height={56} rx={10} fill="#F8FAFC" />
            <Rect x={32} y={32} width={44} height={44} rx={5} fill="#1E3A8A" />
            <Rect x={26} y={51.5} width={56} height={5} rx={2.5} fill="#38BDF8" />
            <Rect x={38} y={38} width={11} height={10} rx={2.5} fill="#F8FAFC" />
            <Rect x={59} y={38} width={11} height={10} rx={2.5} fill="#F8FAFC" />
            <Rect x={38} y={60} width={11} height={10} rx={2.5} fill="#F8FAFC" />
          </>
        )}
        {presetId === 'updater' && (
          <>
            <Circle cx={54} cy={54} r={28} fill="#FFFFFF" />
            <Circle cx={54} cy={54} r={21} fill="#0284C7" />
            <Rect x={50.5} y={38} width={7} height={22} rx={3} fill="#FFFFFF" />
            <Path d="M 54 72 L 41 56 L 67 56 Z" fill="#FFFFFF" />
          </>
        )}
      </Svg>
    </View>
  );
}

interface AppDisguiseModalProps {
  visible: boolean;
  activeId: AppDisguiseId;
  onClose: () => void;
  onApplied: (nextId: AppDisguiseId) => void;
}

export default function AppDisguiseModal({
  visible,
  activeId,
  onClose,
  onApplied,
}: AppDisguiseModalProps) {
  const [selectedId, setSelectedId] = useState<AppDisguiseId>(activeId);
  const [applyingId, setApplyingId] = useState<AppDisguiseId | null>(null);
  const [supported, setSupported] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(
    null,
  );
  const applyBusyRef = React.useRef(false);
  const wasVisibleRef = React.useRef(false);
  const latestRequestedIdRef = React.useRef<AppDisguiseId>(activeId);
  const onAppliedRef = React.useRef(onApplied);
  onAppliedRef.current = onApplied;

  useEffect(() => {
    const justOpened = visible && !wasVisibleRef.current;
    wasVisibleRef.current = visible;
    if (!visible) {
      setFeedback(null);
      return;
    }
    if (!justOpened) return;

    setSelectedId(activeId);
    latestRequestedIdRef.current = activeId;
    setFeedback(null);
    let cancelled = false;
    void AppDisguise.getState().then((state) => {
      if (cancelled || applyBusyRef.current) return;
      setSupported(state.supported);
      setSelectedId(state.activeId);
      latestRequestedIdRef.current = state.activeId;
      if (state.activeId !== activeId) {
        onAppliedRef.current(state.activeId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeId, visible]);

  const selectedPreset = getAppDisguisePreset(selectedId);
  const applying = applyingId !== null;
  const isAlreadyActive = selectedId === activeId;

  const handleSelectPreset = useCallback((targetId: AppDisguiseId) => {
    setSelectedId(targetId);
    latestRequestedIdRef.current = targetId;
    setFeedback(null);
  }, []);

  const handleConfirmDone = useCallback(async () => {
    if (applyBusyRef.current) return;
    const requestedAtStart = latestRequestedIdRef.current;
    if (requestedAtStart === activeId) {
      onClose();
      return;
    }

    const preset = getAppDisguisePreset(requestedAtStart);
    applyBusyRef.current = true;
    setApplyingId(requestedAtStart);
    setFeedback(null);
    try {
      const result = await AppDisguise.applyPreset(requestedAtStart);
      if (result.success) {
        onAppliedRef.current(result.activeId);
        // If user tapped a newer icon while previous change was finishing, keep applying up to latest
        const queuedLatest = latestRequestedIdRef.current;
        if (queuedLatest !== requestedAtStart) {
          const nextPreset = getAppDisguisePreset(queuedLatest);
          setApplyingId(queuedLatest);
          const nextResult = await AppDisguise.applyPreset(queuedLatest);
          onAppliedRef.current(nextResult.activeId);
          setSelectedId(nextResult.activeId);
          setFeedback({
            kind: nextResult.success ? 'success' : 'error',
            text: nextResult.message || `"${nextPreset.appName}" is active.`,
          });
          return;
        }
        setSelectedId(result.activeId);
        setFeedback({
          kind: 'success',
          text:
            result.message ||
            `App logo & name switched to "${preset.appName}" and saved.`,
        });
      } else {
        onAppliedRef.current(result.activeId);
        setSelectedId(result.activeId);
        setFeedback({ kind: 'error', text: result.message });
      }
    } catch {
      setFeedback({
        kind: 'error',
        text: 'Could not update the phone icon. Your previous icon remains active.',
      });
    } finally {
      applyBusyRef.current = false;
      setApplyingId(null);
    }
  }, [activeId, onClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <GlassGradient
          colors={['rgba(44, 12, 62, 0.98)', 'rgba(20, 4, 32, 0.99)']}
          style={styles.card}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerIconBadge}>
              <AppIcon name="shield" size={17} color="#FFD77A" />
            </View>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>App Logo &amp; Name</Text>
              <Text style={styles.subtitle}>
                Pick how this app looks on your phone
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close app logo and name settings"
            >
              <AppIcon name="x" size={18} color="#F7C7E3" />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Live Home-Screen Mock Preview */}
            <View style={styles.previewStage}>
              <Text style={styles.previewEyebrow}>HOME SCREEN PREVIEW</Text>
              <View style={styles.previewRow}>
                <View style={styles.ghostAppTile}>
                  <View style={styles.ghostIconFrame}>
                    <DisguiseIconPreview
                      presetId={selectedId === 'settings' ? 'clock' : 'settings'}
                      size={42}
                    />
                  </View>
                  <Text style={styles.ghostLabel}>
                    {selectedId === 'settings' ? 'Clock' : 'Settings'}
                  </Text>
                </View>

                <View style={styles.featuredAppTile}>
                  <View style={styles.featuredRing}>
                    <DisguiseIconPreview presetId={selectedId} size={58} />
                  </View>
                  <Text style={styles.featuredAppLabel} numberOfLines={1}>
                    {selectedPreset.appName}
                  </Text>
                </View>

                <View style={styles.ghostAppTile}>
                  <View style={styles.ghostIconFrame}>
                    <DisguiseIconPreview
                      presetId={selectedId === 'files' ? 'notes' : 'files'}
                      size={42}
                    />
                  </View>
                  <Text style={styles.ghostLabel}>
                    {selectedId === 'files' ? 'Notes' : 'Files'}
                  </Text>
                </View>
              </View>
              <Text style={styles.previewSubtitle}>{selectedPreset.subtitle}</Text>
            </View>

            {/* Preset Grid - tapping any logo option updates both icon & app name cleanly */}
            <Text style={styles.sectionLabel}>Choose Icon &amp; Name</Text>
            <View style={styles.grid}>
              {APP_DISGUISE_PRESETS.map((preset) => {
                const isSelected = preset.id === selectedId;
                const isCurrent = preset.id === activeId;
                const isThisApplying = applyingId === preset.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    activeOpacity={0.82}
                    onPress={() => handleSelectPreset(preset.id)}
                    style={[
                      styles.presetTile,
                      isSelected && styles.presetTileSelected,
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected, busy: isThisApplying }}
                    accessibilityLabel={`Select ${preset.appName} icon and app name. ${preset.subtitle}`}
                  >
                    <DisguiseIconPreview presetId={preset.id} size={44} />
                    <Text style={styles.presetName} numberOfLines={2}>
                      {preset.appName}
                    </Text>
                    {isThisApplying ? (
                      <ActivityIndicator size="small" color="#F5D28A" />
                    ) : isCurrent ? (
                      <View style={styles.currentBadge}>
                        <Text style={styles.currentBadgeText}>Active</Text>
                      </View>
                    ) : isSelected ? (
                      <Text style={styles.selectedHint}>Selected</Text>
                    ) : preset.id === 'default' ? (
                      <Text style={styles.presetHint}>Original</Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {!supported && Platform.OS === 'android' && (
              <View style={styles.infoBanner}>
                <AppIcon name="alert-circle" size={14} color="#FFD77A" />
                <Text style={styles.infoBannerText}>
                  Launcher alias switching works inside the compiled Android APK build.
                </Text>
              </View>
            )}

            {feedback && (
              <View
                style={[
                  styles.feedbackBanner,
                  feedback.kind === 'error' ? styles.feedbackError : styles.feedbackSuccess,
                ]}
              >
                <AppIcon
                  name={feedback.kind === 'error' ? 'alert-circle' : 'check-circle'}
                  size={15}
                  color={feedback.kind === 'error' ? '#FF9EB5' : '#5EEAD4'}
                />
                <Text style={styles.feedbackText}>{feedback.text}</Text>
              </View>
            )}

            <Text style={styles.androidNote}>
              Changes both your Android launcher icon and app name immediately without closing the app. Some launchers may take 1–2 seconds to refresh the home screen badge.
            </Text>
          </ScrollView>

          {/* Footer CTA — validates, runs native PackageManager switch, and persists only on success */}
          <TouchableOpacity
            onPress={() => void handleConfirmDone()}
            disabled={applying}
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityState={{ busy: applying }}
            accessibilityLabel={isAlreadyActive ? 'Done' : `Apply ${selectedPreset.appName} and Done`}
          >
            <LinearGradient
              colors={
                isAlreadyActive
                  ? ['#D92682', '#7E22CE']
                  : ['#FF2D95', '#C026D3']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.applyBtn}
            >
              <View pointerEvents="none" style={styles.applyBtnTopSheen} />
              {applying ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <AppIcon
                    name={isAlreadyActive ? 'check-circle' : 'shield'}
                    size={16}
                    color="#FFFFFF"
                  />
                  <Text style={styles.applyBtnText}>
                    {isAlreadyActive ? 'Done' : `Use ${selectedPreset.appName} · Done`}
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </GlassGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  iconTileBase: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 12, 0.84)',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 28,
  },
  card: {
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255, 168, 224, 0.34)',
    padding: 18,
    maxHeight: '88%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  headerIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 215, 122, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 122, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    color: '#FFF4FA',
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    color: '#D5A9C5',
    fontSize: 11.5,
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 12,
  },
  previewStage: {
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(11, 4, 22, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 234, 0.16)',
    marginBottom: 16,
  },
  previewEyebrow: {
    color: '#BFA0B8',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 12,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  ghostAppTile: {
    alignItems: 'center',
    opacity: 0.72,
    gap: 6,
  },
  ghostIconFrame: {
    borderRadius: 11,
    overflow: 'hidden',
  },
  ghostLabel: {
    color: '#CBD5E1',
    fontSize: 10,
  },
  featuredAppTile: {
    alignItems: 'center',
    gap: 7,
  },
  featuredRing: {
    padding: 4,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 140, 210, 0.68)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  featuredAppLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    maxWidth: 116,
    textAlign: 'center',
  },
  previewSubtitle: {
    color: '#D5B0CA',
    fontSize: 11,
    marginTop: 8,
    textAlign: 'center',
  },
  sectionLabel: {
    color: '#FFD7EA',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 9,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
    marginBottom: 12,
  },
  presetTile: {
    width: '31.4%',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 234, 0.14)',
    gap: 6,
  },
  presetTileSelected: {
    backgroundColor: 'rgba(255, 20, 147, 0.22)',
    borderColor: 'rgba(255, 152, 214, 0.72)',
  },
  presetName: {
    color: '#FFF4FA',
    fontSize: 10.5,
    lineHeight: 13.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  presetHint: {
    color: '#B895AE',
    fontSize: 9.5,
    fontWeight: '600',
  },
  selectedHint: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
  },
  currentBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(94, 234, 212, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.45)',
  },
  currentBadgeText: {
    color: '#99F6E4',
    fontSize: 9,
    fontWeight: '800',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 215, 122, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 122, 0.28)',
    marginBottom: 10,
  },
  infoBannerText: {
    flex: 1,
    color: '#FFE7AD',
    fontSize: 11,
    lineHeight: 15,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  feedbackSuccess: {
    backgroundColor: 'rgba(20, 184, 166, 0.16)',
    borderColor: 'rgba(94, 234, 212, 0.4)',
  },
  feedbackError: {
    backgroundColor: 'rgba(255, 70, 95, 0.18)',
    borderColor: 'rgba(255, 140, 160, 0.4)',
  },
  feedbackText: {
    flex: 1,
    color: '#FFF2FA',
    fontSize: 11.5,
    lineHeight: 16,
  },
  androidNote: {
    color: 'rgba(225, 194, 218, 0.72)',
    fontSize: 10.5,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 2,
  },
  applyBtn: {
    marginTop: 8,
    height: 50,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 240, 0.36)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  applyBtnTopSheen: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  applyBtnTextMuted: {
    color: '#C9A8BE',
  },
});
