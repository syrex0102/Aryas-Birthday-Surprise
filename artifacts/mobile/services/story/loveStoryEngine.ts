/**
 * Original cooperative romantic visual story engine for Project Arya:
 * "Moonlit Promise" — 3 chapters, branching cooperative choices,
 * unlockable starlight secret scene, and 3 distinct endings.
 *
 * Existing letters and Shayari are completely untouched.
 */
import type { AvatarExpression, AvatarPose } from '@/services/avatars/avatarModel';

export const STORY_ID = 'moonlit-promise' as const;

export type StoryBackdropId = 'cafe' | 'sunset_pier' | 'blossom_garden' | 'starlight_rooftop' | 'rain_window';

export interface StoryChoice {
  id: string;
  label: string;
  subtitle: string;
  nextSceneId: string;
  affinityBonus: number;
  unlockSceneId?: string;
}

export interface StoryScene {
  id: string;
  chapterId: string;
  backdrop: StoryBackdropId;
  title: string;
  speaker: 'narrator' | 'anup' | 'arya' | 'both';
  dialogue: string;
  anupExpression: AvatarExpression;
  anupPose: AvatarPose;
  aryaExpression: AvatarExpression;
  aryaPose: AvatarPose;
  choices?: readonly StoryChoice[];
  nextSceneId?: string;
  endingId?: StoryEndingId;
}

export interface StoryChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  firstSceneId: string;
}

export type StoryEndingId = 'golden_forever' | 'starlight_secret' | 'cozy_horizon';

export interface StoryEnding {
  id: StoryEndingId;
  title: string;
  description: string;
  badge: string;
}

export const STORY_CHAPTERS: ReadonlyArray<StoryChapter> = [
  {
    id: 'ch1',
    number: 1,
    title: 'The Quiet Corner',
    subtitle: 'Where evening light slows down the whole world',
    firstSceneId: 'ch1-s1',
  },
  {
    id: 'ch2',
    number: 2,
    title: 'Petals After Dusk',
    subtitle: 'A secret walk through lantern-lit paths',
    firstSceneId: 'ch2-s1',
  },
  {
    id: 'ch3',
    number: 3,
    title: 'Under the Same Sky',
    subtitle: 'One promise carried forward together',
    firstSceneId: 'ch3-s1',
  },
] as const;

export const STORY_ENDINGS: Record<StoryEndingId, StoryEnding> = {
  golden_forever: {
    id: 'golden_forever',
    title: 'Golden Hour Forever',
    description: 'You both chose warmth, patience, and laughter. The sky held its amber glow just a little longer for the two of you.',
    badge: 'ROMANTIC ENDING',
  },
  starlight_secret: {
    id: 'starlight_secret',
    title: 'Constellation of Two',
    description: 'Your rare unanimity unlocked the hidden rooftop constellation. Two stars drifted closer and stayed side by side.',
    badge: 'SECRET ENDING',
  },
  cozy_horizon: {
    id: 'cozy_horizon',
    title: 'Quiet Harbor',
    description: 'Through gentle compromise and understanding, you found the calmest rhythm—safe, unhurried, and completely yours.',
    badge: 'TENDER ENDING',
  },
};

export const STORY_SCENES: Record<string, StoryScene> = {
  'ch1-s1': {
    id: 'ch1-s1',
    chapterId: 'ch1',
    backdrop: 'cafe',
    title: 'Warm Lights & Soft Rain',
    speaker: 'narrator',
    dialogue: 'Outside the teal-painted café window, monsoon clouds softened the evening sky into violet and rose. Inside, two warm cups waited between quiet laughter.',
    anupExpression: 'smile',
    anupPose: 'sit',
    aryaExpression: 'shy',
    aryaPose: 'sit',
    nextSceneId: 'ch1-s2',
  },
  'ch1-s2': {
    id: 'ch1-s2',
    chapterId: 'ch1',
    backdrop: 'cafe',
    title: 'The First Joint Choice',
    speaker: 'both',
    dialogue: 'The rain finally eased to a silver mist. How should the two of you begin this evening together?',
    anupExpression: 'happy',
    anupPose: 'sit',
    aryaExpression: 'smile',
    aryaPose: 'sit',
    choices: [
      {
        id: 'walk_pier',
        label: 'Walk to the Sunset Pier',
        subtitle: 'Catch the last golden reflections on the water',
        nextSceneId: 'ch1-s3a',
        affinityBonus: 2,
      },
      {
        id: 'stay_rain',
        label: 'Stay & Share One Song',
        subtitle: 'Listen closely while rain traces the window',
        nextSceneId: 'ch1-s3b',
        affinityBonus: 2,
      },
    ],
  },
  'ch1-s3a': {
    id: 'ch1-s3a',
    chapterId: 'ch1',
    backdrop: 'sunset_pier',
    title: 'Ripples of Amber',
    speaker: 'anup',
    dialogue: '“Every color in the sky reminds me how calm the world feels whenever you stand right beside me.”',
    anupExpression: 'love',
    anupPose: 'relaxed',
    aryaExpression: 'happy',
    aryaPose: 'wave',
    nextSceneId: 'ch2-s1',
  },
  'ch1-s3b': {
    id: 'ch1-s3b',
    chapterId: 'ch1',
    backdrop: 'rain_window',
    title: 'Between Two Earphones',
    speaker: 'arya',
    dialogue: '“Keep this song saved for us. Whenever we miss a moment like this, we can press play and come right back.”',
    anupExpression: 'calm',
    anupPose: 'sit',
    aryaExpression: 'love',
    aryaPose: 'heart',
    nextSceneId: 'ch2-s1',
  },
  'ch2-s1': {
    id: 'ch2-s1',
    chapterId: 'ch2',
    backdrop: 'blossom_garden',
    title: 'Lanterns in the Garden',
    speaker: 'narrator',
    dialogue: 'Paper lanterns floated lazily above jasmine vines and velvet roses. Fireflies traced gentle spirals around both of your hands.',
    anupExpression: 'excited',
    anupPose: 'relaxed',
    aryaExpression: 'happy',
    aryaPose: 'relaxed',
    nextSceneId: 'ch2-s2',
  },
  'ch2-s2': {
    id: 'ch2-s2',
    chapterId: 'ch2',
    backdrop: 'blossom_garden',
    title: 'A Keepsake for Later',
    speaker: 'both',
    dialogue: 'At the garden arch sits a small wooden wishing table. What do you seal together inside tonight’s memory?',
    anupExpression: 'smile',
    anupPose: 'heart',
    aryaExpression: 'smile',
    aryaPose: 'heart',
    choices: [
      {
        id: 'lantern_wish',
        label: 'Release a Sky Lantern',
        subtitle: 'Write one shared wish and watch it rise',
        nextSceneId: 'ch2-s3',
        affinityBonus: 3,
        unlockSceneId: 'ch3-secret',
      },
      {
        id: 'press_flower',
        label: 'Press a Jasmine Blossom',
        subtitle: 'Keep a quiet token tucked inside a letter',
        nextSceneId: 'ch2-s3',
        affinityBonus: 2,
      },
    ],
  },
  'ch2-s3': {
    id: 'ch2-s3',
    chapterId: 'ch2',
    backdrop: 'blossom_garden',
    title: 'Quiet Promise',
    speaker: 'both',
    dialogue: 'Neither of you needed grand speeches—just a steady promise that every future chapter will still leave space for gentle moments like this.',
    anupExpression: 'love',
    anupPose: 'hug',
    aryaExpression: 'love',
    aryaPose: 'hug',
    nextSceneId: 'ch3-s1',
  },
  'ch3-s1': {
    id: 'ch3-s1',
    chapterId: 'ch3',
    backdrop: 'starlight_rooftop',
    title: 'Above the Sleeping City',
    speaker: 'narrator',
    dialogue: 'From the rooftop balcony, every distant streetlamp looked like a tiny gold ember beneath an endless midnight canvas.',
    anupExpression: 'calm',
    anupPose: 'relaxed',
    aryaExpression: 'calm',
    aryaPose: 'relaxed',
    nextSceneId: 'ch3-s2',
  },
  'ch3-s2': {
    id: 'ch3-s2',
    chapterId: 'ch3',
    backdrop: 'starlight_rooftop',
    title: 'The Final Promise',
    speaker: 'both',
    dialogue: 'The night is still young. How will you close this chapter together?',
    anupExpression: 'love',
    anupPose: 'heart',
    aryaExpression: 'love',
    aryaPose: 'heart',
    choices: [
      {
        id: 'count_stars',
        label: 'Name a Constellation for Us',
        subtitle: 'Unlock the secret starlight ending',
        nextSceneId: 'ch3-end-secret',
        affinityBonus: 3,
      },
      {
        id: 'golden_toast',
        label: 'Promise to Return Next Sunset',
        subtitle: 'Seal the golden hour ending',
        nextSceneId: 'ch3-end-golden',
        affinityBonus: 2,
      },
      {
        id: 'quiet_hold',
        label: 'Sit Quietly Until Dawn',
        subtitle: 'Reach the cozy harbor ending',
        nextSceneId: 'ch3-end-cozy',
        affinityBonus: 2,
      },
    ],
  },
  'ch3-end-secret': {
    id: 'ch3-end-secret',
    chapterId: 'ch3',
    backdrop: 'starlight_rooftop',
    title: 'Constellation of Two',
    speaker: 'both',
    dialogue: 'You traced two bright stars with a fingertip and named them together. From tonight on, no matter how far apart two screens may be, the same sky belongs to both of you.',
    anupExpression: 'love',
    anupPose: 'hug',
    aryaExpression: 'love',
    aryaPose: 'hug',
    endingId: 'starlight_secret',
  },
  'ch3-end-golden': {
    id: 'ch3-end-golden',
    chapterId: 'ch3',
    backdrop: 'sunset_pier',
    title: 'Golden Hour Forever',
    speaker: 'both',
    dialogue: 'You both promised to keep coming back to this quiet warmth—through busy days, new cities, and every birthday still waiting ahead.',
    anupExpression: 'happy',
    anupPose: 'heart',
    aryaExpression: 'happy',
    aryaPose: 'heart',
    endingId: 'golden_forever',
  },
  'ch3-end-cozy': {
    id: 'ch3-end-cozy',
    chapterId: 'ch3',
    backdrop: 'cafe',
    title: 'Quiet Harbor',
    speaker: 'both',
    dialogue: 'Soft silence, warm hands, and a calm smile carried you both gently toward morning—proof that the sweetest adventures are simply feeling at home together.',
    anupExpression: 'calm',
    anupPose: 'sit',
    aryaExpression: 'sleepy',
    aryaPose: 'sit',
    endingId: 'cozy_horizon',
  },
};

export interface CooperativeDecisionResult {
  status: 'waiting' | 'matched' | 'needs_consensus' | 'resolved';
  resolvedChoiceId: string | null;
  rule: 'unanimous' | 'joint_agreement' | 'compromise' | null;
}

/**
 * Pure cooperative decision evaluator: NEVER lets one partner silently override
 * the other player's selection.
 */
export function evaluateCooperativeDecision(params: {
  choiceA: string | null;
  choiceB: string | null;
  alreadyResolvedChoiceId?: string | null;
  alreadyResolvedRule?: string | null;
}): CooperativeDecisionResult {
  if (params.alreadyResolvedChoiceId) {
    return {
      status: 'resolved',
      resolvedChoiceId: params.alreadyResolvedChoiceId,
      rule: (params.alreadyResolvedRule as CooperativeDecisionResult['rule']) ?? 'joint_agreement',
    };
  }
  if (!params.choiceA || !params.choiceB) {
    return { status: 'waiting', resolvedChoiceId: null, rule: null };
  }
  if (params.choiceA === params.choiceB) {
    return { status: 'matched', resolvedChoiceId: params.choiceA, rule: 'unanimous' };
  }
  return { status: 'needs_consensus', resolvedChoiceId: null, rule: null };
}

export function getSceneById(sceneId: string): StoryScene {
  return STORY_SCENES[sceneId] ?? STORY_SCENES['ch1-s1'];
}

export function getChapterForScene(sceneId: string): StoryChapter {
  const scene = getSceneById(sceneId);
  return STORY_CHAPTERS.find((c) => c.id === scene.chapterId) ?? STORY_CHAPTERS[0];
}
