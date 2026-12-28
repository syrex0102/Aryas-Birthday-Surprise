import React, { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type AlertButton,
  type AlertOptions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type AppDialog = {
  id: number;
  title?: string;
  message?: string;
  buttons: AlertButton[];
  cancelable: boolean;
  onDismiss?: () => void;
  icon?: ComponentProps<typeof Ionicons>['name'];
};

let nextId = 1;
let enqueueDialog: ((dialog: AppDialog) => void) | null = null;
let queuedDialogs: AppDialog[] = [];
const nativeAlert = Alert.alert.bind(Alert);

/**
 * Show a beautiful in-app popup in the Arya style instead of the plain system
 * alert box. Works from anywhere, even outside React components.
 */
export function showAppDialog(
  title?: string | null,
  message?: string | null,
  buttons?: AlertButton[],
  options?: AlertOptions,
): void {
  const dialog: AppDialog = {
    id: nextId++,
    title: title ?? undefined,
    message: message ?? undefined,
    buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }],
    cancelable: options?.cancelable ?? true,
    onDismiss: options?.onDismiss,
  };
  if (enqueueDialog) {
    enqueueDialog(dialog);
  } else {
    queuedDialogs.push(dialog);
  }
}

/**
 * Ask a yes/no question with the premium Arya card. Resolves true when the
 * user taps the confirm button, false on cancel or dismiss.
 */
export function showPremiumPrompt(options: {
  icon?: ComponentProps<typeof Ionicons>['name'];
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog: AppDialog = {
      id: nextId++,
      title: options.title,
      message: options.message,
      icon: options.icon ?? 'heart',
      cancelable: true,
      buttons: [
        {
          text: options.cancelText ?? 'Not now',
          style: 'cancel',
          onPress: () => resolve(false),
        },
        {
          text: options.confirmText ?? 'Allow',
          onPress: () => resolve(true),
        },
      ],
      onDismiss: () => resolve(false),
    };
    if (enqueueDialog) {
      enqueueDialog(dialog);
    } else {
      queuedDialogs.push(dialog);
    }
  });
}

// Route every Alert.alert call in the app through the premium in-app dialog.
try {
  (Alert as unknown as { alert: typeof Alert.alert }).alert = (
    title,
    message,
    buttons,
    options,
  ) => {
    if (!enqueueDialog && queuedDialogs.length === 0) {
      // Host is not mounted yet; keep the fallback only for the first frame.
      nativeAlert(title ?? '', message ?? undefined, buttons, options);
      return;
    }
    showAppDialog(title, message, buttons, options);
  };
} catch {
  // If the runtime freezes Alert, calls keep using the system dialog.
}

export function AppDialogHost() {
  const [queue, setQueue] = useState<AppDialog[]>([]);
  const fade = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;
  const current = queue[0] ?? null;

  useEffect(() => {
    enqueueDialog = (dialog) => setQueue((prev) => [...prev, dialog]);
    if (queuedDialogs.length > 0) {
      const pending = queuedDialogs;
      queuedDialogs = [];
      setQueue((prev) => [...prev, ...pending]);
    }
    return () => {
      enqueueDialog = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    fade.setValue(0);
    scale.setValue(0.92);
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 16,
        stiffness: 190,
        mass: 0.8,
        useNativeDriver: true,
      }),
    ]).start();
  }, [current?.id, fade, scale, current]);

  useEffect(() => {
    if (!current) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (current.cancelable) dismissCurrent(true);
      return true;
    });
    return () => sub.remove();
  }, [current]);

  const dismissCurrent = (runDismiss = false) => {
    const dialog = current;
    if (!dialog) return;
    if (runDismiss) dialog.onDismiss?.();
    Animated.timing(fade, {
      toValue: 0,
      duration: 140,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setQueue((prev) => prev.filter((entry) => entry.id !== dialog.id));
    });
  };

  const pressButton = (button: AlertButton) => {
    const dialog = current;
    if (!dialog) return;
    try {
      if (button.onPress) (button.onPress as () => void)();
      else if (dialog.onDismiss) dialog.onDismiss();
    } finally {
      dismissCurrent(false);
    }
  };

  if (!current) return null;

  const buttons = current.buttons;
  const stacked = buttons.length !== 2;
  const title = current.title?.trim();
  const message = current.message?.trim();

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => { if (current.cancelable) dismissCurrent(true); }}>
      <Animated.View style={[styles.backdrop, { opacity: fade }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (current.cancelable) dismissCurrent(true);
          }}
        />
        <Animated.View style={[styles.cardWrap, { transform: [{ scale }] }]}>
          <LinearGradient
            colors={['#2B0D45', '#190826', '#12051D']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.card}
          >
            <View pointerEvents="none" style={styles.glowOne} />
            <View pointerEvents="none" style={styles.glowTwo} />

            <View style={styles.emblem}>
              <LinearGradient
                colors={['#FF7DBF', '#C135D6']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.emblemFill}
              >
                <Ionicons name={current.icon ?? 'heart'} size={17} color="#FFF6FB" />
              </LinearGradient>
            </View>

            {!!title && <Text style={styles.title}>{title}</Text>}
            {!!message && <Text style={styles.message}>{message}</Text>}

            <View style={styles.divider} />

            <View style={[styles.buttonRow, stacked && styles.buttonColumn]}>
              {buttons.map((button, idx) => {
                const destructive = button.style === 'destructive';
                const cancel = button.style === 'cancel';
                const primary = !destructive && !cancel;
                return (
                  <TouchableOpacity
                    key={`${button.text ?? 'btn'}-${idx}`}
                    activeOpacity={0.86}
                    onPress={() => pressButton(button)}
                    style={[
                      styles.button,
                      stacked && styles.buttonFull,
                      primary && styles.buttonPrimary,
                      cancel && styles.buttonCancel,
                      destructive && styles.buttonDanger,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={button.text ?? 'OK'}
                  >
                    {primary ? (
                      <LinearGradient
                        colors={['#FF4D9A', '#B02BD6']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.buttonText,
                        cancel && styles.buttonTextCancel,
                        destructive && styles.buttonTextDanger,
                      ]}
                      numberOfLines={1}
                    >
                      {button.text ?? 'OK'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </LinearGradient>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 1, 12, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 28,
    shadowColor: '#FF4D9A',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  card: {
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 218, 0.42)',
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    overflow: 'hidden',
    alignItems: 'center',
  },
  glowOne: {
    position: 'absolute',
    top: -55,
    right: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255, 77, 154, 0.2)',
  },
  glowTwo: {
    position: 'absolute',
    bottom: -70,
    left: -40,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(123, 31, 162, 0.24)',
  },
  emblem: {
    width: 48,
    height: 48,
    borderRadius: 24,
    padding: 2,
    borderWidth: 1,
    borderColor: 'rgba(255, 220, 240, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    marginBottom: 14,
  },
  emblemFill: {
    flex: 1,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#FFF6FB',
    fontSize: 22,
    lineHeight: 27,
    fontFamily: SERIF,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    color: '#E7C9DF',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  divider: {
    height: 1,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(255, 190, 230, 0.14)',
    marginTop: 18,
    marginBottom: 14,
  },
  buttonRow: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    gap: 10,
  },
  buttonColumn: {
    flexDirection: 'column',
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    overflow: 'hidden',
    borderWidth: 1,
  },
  buttonFull: {
    flex: 0,
    alignSelf: 'stretch',
  },
  buttonPrimary: {
    borderColor: 'rgba(255, 210, 236, 0.5)',
  },
  buttonCancel: {
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderColor: 'rgba(255, 200, 234, 0.22)',
  },
  buttonDanger: {
    backgroundColor: 'rgba(225, 29, 72, 0.2)',
    borderColor: 'rgba(255, 120, 150, 0.5)',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  buttonTextCancel: {
    color: '#E3C7DD',
  },
  buttonTextDanger: {
    color: '#FFB3C4',
  },
});
