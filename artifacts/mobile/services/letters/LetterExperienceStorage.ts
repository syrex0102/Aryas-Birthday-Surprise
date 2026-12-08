import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrivateVault } from '@/modules/private-vault/src';
import {
  createEmptyLetterExperienceState,
  parseLetterExperienceState,
  type LetterExperienceState,
} from './letterExperienceModel';

const LETTER_EXPERIENCE_STORAGE_KEY = 'arya-private-vault-letter-experience-v1';
const LETTER_EXPERIENCE_AAD = 'arya-private-vault-letter-experience-aad-v1';

let writeQueue: Promise<void> = Promise.resolve();

export async function loadLetterExperienceState(): Promise<LetterExperienceState> {
  await writeQueue.catch(() => undefined);
  const ciphertext = await AsyncStorage.getItem(LETTER_EXPERIENCE_STORAGE_KEY);
  if (!ciphertext) {
    return createEmptyLetterExperienceState();
  }
  try {
    const plaintext = await PrivateVault.decryptText(ciphertext, LETTER_EXPERIENCE_AAD);
    return parseLetterExperienceState(plaintext);
  } catch (error) {
    console.warn('Letter reading preferences could not be decrypted cleanly; keeping defaults:', error);
    return createEmptyLetterExperienceState();
  }
}

export function saveLetterExperienceState(state: LetterExperienceState): Promise<void> {
  const task = writeQueue
    .catch(() => undefined)
    .then(async () => {
      const plaintext = JSON.stringify(state);
      const ciphertext = await PrivateVault.encryptText(plaintext, LETTER_EXPERIENCE_AAD);
      await AsyncStorage.setItem(LETTER_EXPERIENCE_STORAGE_KEY, ciphertext);
    });
  writeQueue = task;
  return task;
}
