import { createFinalLetters, createFinalShayari } from './finalRomance';

export type ExtendedLetter = {
  id: number;
  title: string;
  content: string;
};

export type ExtendedShayari = {
  id: number;
  title: string;
  category: string;
  lines: string[];
};

const letterTitleOpeners = [
  'A Promise for',
  'A Small Thank You for',
  'A Thought About',
  'The Warmth of',
  'The Beauty in',
  'The Joy of',
  'The Calm You Bring to',
  'A Wish for',
  'The Life We Share in',
  'The Light You Leave in',
  'A Memory I Keep of',
  'The Hope I Find in',
  'The Magic Hidden in',
  'The Courage to Dream of',
  'The Home I Find in',
  'The Story I Love of',
  'The Sweetness of',
  'The Quiet Wonder of',
  'The Future We Imagine in',
  'The Gentle Grace of',
];

const letterTitleEndings = [
  'ordinary afternoons',
  'slow Sunday mornings',
  'the sound of your laugh',
  'our little rituals',
  'the plans we make',
  'the moments between words',
  'your kind heart',
  'the roads still ahead',
  'a shared cup of chai',
  'your thoughtful questions',
  'the songs we remember',
  'the way you listen',
  'the dreams you carry',
  'the warmth of coming home',
  'our next adventure',
];

const letterOpenings = [
  'My dearest Arya,',
  'My love,',
  'Dear Arya,',
  'To my favourite person,',
  'My darling,',
  'Beloved Arya,',
  'To the one who feels like home,',
  'My sweetest love,',
  'Dearest heart,',
  'To my always,',
];

const letterMoments = [
  'I keep thinking about how the smallest moments become brighter when I get to share them with you.',
  'The sound of your voice has a way of making even a busy day feel gentle again.',
  'Whenever we laugh together, I am reminded that happiness can be wonderfully simple.',
  'I love how being beside you makes silence feel every bit as warm as conversation.',
  'Your thoughtful way of seeing the world keeps teaching me to notice what is good.',
  'Somehow, your presence turns an ordinary room into the place I most want to be.',
  'I treasure the tiny stories we collect without even realising they will matter so much.',
  'The way you listen makes me feel understood, accepted, and safe enough to be myself.',
  'Even on an unremarkable day, one thought of you gives my heart something to celebrate.',
  'I admire how much care you bring to the people and dreams that matter to you.',
  'There is a quiet kind of courage in the way you keep choosing hope.',
  'I still smile when I remember the little jokes that only the two of us understand.',
  'Your kindness never asks for attention, and that is one reason it means so much.',
  'With you, a simple walk or a shared cup of chai can become a favourite memory.',
  'I love that we can be playful one minute and honest about everything the next.',
  'You make room for my imperfect days while reminding me of the person I can become.',
  'The care you put into the little details says more than a grand gesture ever could.',
  'Every new chapter feels less daunting because I know we can meet it side by side.',
  'I feel lucky that the person I most enjoy talking to is also the person I love most.',
  'Your smile is still one of my favourite reminders that good things find their way to us.',
];

const letterDetails = [
  'Thank you for the patience you give me when I need a moment and the laughter you bring when I need a lift.',
  'I want to keep making space for your ambitions, celebrating your wins, and sitting with you through the harder days.',
  'May I always remember to say the kind things out loud, not just assume you already know them.',
  'I hope our days keep holding new places to explore and familiar comforts to return to.',
  'I promise to listen with an open heart, especially when the words are difficult to find.',
  'You never have to be anything other than yourself to be cherished by me.',
  'I am grateful for the trust between us and for every honest conversation that has helped it grow.',
  'I hope I keep earning the quiet confidence you place in us, one thoughtful choice at a time.',
  'Thank you for making tenderness feel strong and commitment feel like a gift.',
  'I want to keep learning the ways you feel loved and meeting you there with care.',
  'Even when life gets loud, I will keep looking for small ways to make you feel seen.',
  'I admire your dreams, and I want to be one of the people who helps you reach them.',
  'Let us keep making traditions of our own, stitched together from meals, music, and laughter.',
  'I will keep choosing honesty, gentleness, and the kind of love that makes room for both of us.',
  'Whatever the next season brings, I want us to face it with patience and a hand to hold.',
];

const letterClosings = [
  'All my love, Anup.',
  'Always on your side, Anup.',
  'With all my heart, Anup.',
  'Forever grateful for you, Anup.',
  'Yours, in every season, Anup.',
  'With love, today and always, Anup.',
  'Still choosing you, Anup.',
  'A thousand times yours, Anup.',
  'With tenderness, Anup.',
  'Your biggest admirer, Anup.',
  'Here for every chapter, Anup.',
  'With the warmest hug, Anup.',
  'And then, still more love, Anup.',
  'Holding your hand in spirit, Anup.',
  'Love, beyond all the words, Anup.',
];

const shayariTitleOpeners = [
  'Tere Naam Ka',
  'Dil Se Nikla',
  'Chaand Se Aage',
  'Khwaabon Mein Basa',
  'Ishq Ka Narm',
  'Teri Hansi Jaisa',
  'Meri Duaon Ka',
  'Do Dilon Ka',
  'Shaam Mein Khilta',
  'Tere Qareeb Ka',
  'Mohabbat Ka Meetha',
  'Aankhon Mein Thehra',
  'Yaadon Se Mehka',
  'Wafa Ka Roshan',
  'Teri Raahon Ka',
  'Dhadkan Mein Goonjta',
  'Pyaar Se Likha',
  'Sukoon Bhara',
  'Har Din Naya',
  'Rooh Ko Chhoota',
];

const shayariTitleEndings = [
  'Gulab',
  'Khwaab',
  'Paighaam',
  'Ehsaas',
  'Aitbaar',
  'Sukoon',
  'Ujala',
  'Iqraar',
  'Intezaar',
  'Nagma',
  'Afsana',
  'Muskaan',
  'Armaan',
  'Nazrana',
  'Rishta',
];

const romanticImages = [
  'teri muskaan',
  'teri aankhon ki roshni',
  'teri baaton ki mithaas',
  'teri zulfon ki khushboo',
  'tera narm sa lehja',
  'teri hansi ki goonj',
  'tera saath',
  'teri yaadon ka rang',
  'tera naam',
  'teri wafa',
  'teri khamosh si nazar',
  'tera pyaara sa andaaz',
  'teri duaon ka asar',
  'tera khilta hua chehra',
  'teri mohabbat',
];

const shayariVerses = [
  [
    '{image} se meri shaam roshan ho jaati hai,',
    'Khamosh dhadkan bhi ek dhun gaa jaati hai,',
    'Jab zikr tera aaye meri har dua mein,',
    'Umeed meri phir se muskura jaati hai.',
  ],
  [
    '{image} ka asar dil par kuchh aisa chhaaya,',
    'Har be-rang lamha bhi gulzaar nazar aaya,',
    'Manzil ki fikr ab humko sataati nahin,',
    'Jab raaste ne tera saath paaya.',
  ],
  [
    '{image} ko sochun toh chaand yaad aaye,',
    'Chaand ko dekhoon toh tera khayaal aaye,',
    'Yeh kaisa silsila hai mere dil ke saath,',
    'Har khoobsurat cheez mein tu nazar aaye.',
  ],
  [
    '{image} se har mausam naya lagta hai,',
    'Sookha sa din bhi barsaat sa lagta hai,',
    'Tera saath ho toh mushkil kya hai,',
    'Har imtihaan bhi saugaat sa lagta hai.',
  ],
  [
    '{image} ko dil ne dua banaaya hai,',
    'Har sajde mein tera naam aaya hai,',
    'Manga nahin kuchh aur humne khuda se,',
    'Tera saath hi sabse haseen paaya hai.',
  ],
  [
    '{image} se raaton ko sitaaron ka pata mila,',
    'Bhatke hue dil ko kinaaron ka pata mila,',
    'Tere ek saath ne itna karam kiya,',
    'Mujhko mere hi armaanon ka pata mila.',
  ],
  [
    '{image} pe dil apna vaar baithe,',
    'Hum apni har khushi tumhaare naam kar baithe,',
    'Mohabbat ka hisaab humse na poochho,',
    'Hum har janam ka ikraar kar baithe.',
  ],
  [
    '{image} ho toh safar aasaan lagta hai,',
    'Har ek mod par armaan lagta hai,',
    'Duniya ki bheed mein bhi mere dil ko,',
    'Tera haath hi mera jahaan lagta hai.',
  ],
  [
    '{image} mere lafzon mein dhal jaati hai,',
    'Sookhi ghazal bhi tarannum paa jaati hai,',
    'Tera naam jo aa jaaye misre ke baad,',
    'Har baat mohabbat ban jaati hai.',
  ],
  [
    '{image} se dil ko qarar aata hai,',
    'Har gham bhi kuchh kam nazar aata hai,',
    'Tu paas ho toh lagta hai mujhko,',
    'Khuda meri sun kar muskuraata hai.',
  ],
  [
    '{image} ne mausam ko mehekna sikhaaya,',
    'Patjhad ko bhi phoolon sa lagna sikhaaya,',
    'Tere ishq ne aisa kamaal kar diya,',
    'Dil ne har haal mein jeena sikhaaya.',
  ],
  [
    '{image} ko maine khat mein sajaaya,',
    'Har lafz ke saath tera aks banaaya,',
    'Jab padh ke dekha toh jaana maine,',
    'Dil ne toh bas tera naam likhaaya.',
  ],
  [
    '{image} ke saaye mein shaam dhalti rahi,',
    'Meri har fikr dheere se pighalti rahi,',
    'Tere hone ka ehsaas kaafi tha,',
    'Zindagi phir se khoobsurat lagti rahi.',
  ],
  [
    '{image} se bandhi hai dor meri,',
    'Tujhse hi hai har bhor meri,',
    'Jitna bhi likh loon ishq pe tere,',
    'Kam hi rahegi guftagu meri.',
  ],
  [
    '{image} ho toh khwaab sanwar jaate hain,',
    'Dil ke andhere bhi nikhar jaate hain,',
    'Teri ek nazar ki narmi se dekho,',
    'Toote hue hausle jud jaate hain.',
  ],
  [
    '{image} ka rang dil pe utar aaya,',
    'Har raasta ghar tak laut aaya,',
    'Tujhko paake samjha hai maine,',
    'Ishq ne mujhko mujhse milaya.',
  ],
  [
    '{image} se meri subah muskaati hai,',
    'Teri yaad hawa ban chhoo jaati hai,',
    'Tu door sahi, par dil ke andar,',
    'Teri aahat har pal aati hai.',
  ],
  [
    '{image} ko lafzon mein kaise bayaan karein,',
    'Dil ki is daulat ka kaise hisaab karein,',
    'Jis ghadi mein tera naam na aaye,',
    'Us ghadi ko hum kaise apna karein.',
  ],
  [
    '{image} se khilti hai raah meri,',
    'Tere sang poori har chaah meri,',
    'Zindagi ke har mod pe bas,',
    'Tujh tak jaati hai nigaah meri.',
  ],
  [
    '{image} ne dil ko itna sambhaala,',
    'Har gham ke baad diya ujala,',
    'Meri duniya chhoti si sahi,',
    'Us duniya ka tu hai rakhwaala.',
  ],
];

const categories = [
  'Mohabbat',
  'Ishq',
  'Husn',
  'Pyaar',
  'Yaad',
  'Ehsaas',
  'Intezaar',
  'Wafa',
  'Jashn',
  'Dua',
];

const BASE_GENERATED_COUNT = 300;
const EXTRA_COUNT = 550;

const extraLetterTitleOpeners = [
  'Grateful for',
  'Dreaming Aloud About',
  'Falling Again for',
  'Quiet Notes on',
  'A Love Song for',
  'Soft Reminders of',
  'Midnight Thoughts on',
  'Golden Hours with',
  'Little Prayers for',
  'Handwritten Hopes for',
  'Everyday Magic in',
  'Holding On to',
  'Smiling Because of',
  'Celebrating',
  'Forever Thankful for',
  'A Birthday Wish for',
  'Whispers About',
  'Starlit Words for',
  'Love Notes on',
  'Treasuring',
  'Rainy Day Thoughts of',
  'A Heartbeat for',
  'Moonlit Memories of',
  'Sunrise Letters for',
  'Falling Asleep Thinking of',
  'Tender Words for',
  'A Bouquet of Words for',
  'Saving a Page for',
  'Writing Poems About',
  'Endlessly Proud of',
  'Daydreams About',
  'A Candle Lit for',
  'Keeping Safe',
  'Small Miracles in',
  'Coming Home to',
  'Always Choosing',
  'Wrapped Up in',
];

const extraLetterTitleSubjects = [
  'your morning voice',
  'our late-night talks',
  'your gentle hands',
  'the way you say my name',
  'our first hello',
  'your brave heart',
  'the light in your eyes',
  'our silly inside jokes',
  'your sleepy smile',
  'the poems you inspire',
  'our quiet walks',
  'your sweet stubbornness',
  'the stars we share',
  'your favourite songs',
  'our future home',
  'your midnight messages',
  'the way you care',
  'our long phone calls',
  'your beautiful mind',
  'the colours you bring',
  'our rainy evenings',
  'your soft laughter',
  'the moments we steal',
  'your endless kindness',
  'our birthday wishes',
  'your dreamy eyes',
  'the little notes we leave',
  'your warm hugs',
  'our forever',
];

const extraLetterMemories = [
  'I was thinking today about the first time you trusted me with something that mattered to you, and how carefully I wanted to hold it.',
  'Some evenings I replay our conversations in my head just to hear your words again.',
  'I love the version of me that shows up when you are around: softer, braver, and a little more hopeful.',
  'Every time you send me something small and silly, my whole day quietly rearranges itself around that smile.',
  'I noticed again how you light up when you talk about the things you care about, and I could not look away.',
  'There are songs I can no longer hear without thinking of you, and I would not trade a single one of them.',
  'Some of my favourite memories are not big occasions at all, just ordinary hours that you made unforgettable.',
  'When the world feels heavy, I remember your voice telling me it will be okay, and somehow it is.',
  'I keep finding little pieces of you in my day: a colour, a phrase, a joke only you would make.',
  'I love how you make plans sound like adventures and adventures feel like home.',
  'Watching you be kind to others when you think no one is noticing has made me fall for you all over again.',
  'Even our comfortable silences feel full, as if our hearts are still talking when we are not.',
  'I remember the way you laughed until you could not breathe, and I wished I could keep that sound forever.',
  'You have a way of turning my worries into something smaller and my hopes into something bigger.',
  'Whenever I see the moon, I think about how the same sky holds both of us, no matter the distance.',
  'I still get a little nervous before seeing you, the good kind of nervous that tells me this is real.',
];

const extraLetterReflections = [
  'You have taught me that love is not only a feeling but a thousand small choices made with care.',
  'Loving you has made me more patient, more honest, and more grateful for each day.',
  'I do not need a perfect life; I only need a life where I get to keep choosing you.',
  'You are the calm in my noise and the colour in my quiet.',
  'With you I have learned that being understood is one of the rarest gifts in the world.',
  'Your heart is the gentlest place I know, and I am honoured to have a home in it.',
  'I used to think magic only lived in stories, and then I met you.',
  'You make the future feel less like a question and more like a promise.',
  'Every day with you reminds me that the best things in life are often the simplest.',
  'You never asked me to change, yet loving you has made me want to grow.',
  'Whatever is good in who I have become carries a little of your name.',
];

const extraLetterPromises = [
  'I promise to keep celebrating you on the big days and the quiet ones alike.',
  'I promise to hold your hand a little tighter whenever life gets uncertain.',
  'I promise to keep making you laugh, even if it means telling the same terrible jokes.',
  'I promise to be your safe place, your loudest cheerleader, and your softest landing.',
  'I promise to keep learning you, chapter by chapter, for as long as you let me.',
  'I promise to remember that your happiness matters to me as much as my own.',
  'I promise to keep writing to you until the words run out, and then to keep loving you anyway.',
];

const extraShayariTitleOpeners = [
  'Teri Yaad Ka',
  'Mere Dil Ka',
  'Saanson Mein Basa',
  'Baarish Jaisa',
  'Sitaaron Wala',
  'Chandni Raat Ka',
  'Meetha Sa',
  'Gulabi Shaam Ka',
  'Bekaraar Dil Ka',
  'Tera Mera',
  'Khushboo Bhara',
  'Pehli Nazar Ka',
  'Anokha Sa',
  'Rangeen',
  'Suhana',
  'Dil Ki Kalam Ka',
  'Jaadui',
  'Masoom Sa',
  'Roshan Raaton Ka',
  'Mehka Hua',
  'Saath Chalne Ka',
  'Thandi Hawa Jaisa',
  'Muskurata',
  'Dhoop Jaisa',
  'Halki Si Baarish Ka',
  'Jannat Jaisa',
  'Chamakta',
  'Bheega Bheega',
  'Nazuk Sa',
  'Sapnon Wala',
  'Sachcha',
  'Pyaara Sa',
  'Dil Mein Chhupa',
  'Lafzon Mein Likha',
  'Subah Ka',
  'Phoolon Jaisa',
  'Anmol',
];

const extraShayariTitleEndings = [
  'Safar',
  'Tohfa',
  'Sapna',
  'Geet',
  'Waada',
  'Ishaara',
  'Jahaan',
  'Mausam',
  'Lamha',
  'Raaz',
  'Kinaara',
  'Sitaara',
  'Chaand',
  'Fasaana',
  'Silsila',
  'Jazbaa',
  'Saath',
  'Pal',
  'Dariya',
  'Aasmaan',
  'Junoon',
  'Qaraar',
  'Deewanapan',
  'Taraana',
  'Bandhan',
  'Saahil',
  'Noor',
  'Andaaz',
  'Qissa',
];

const extraRomanticImages = [
  'teri chaahat',
  'tera ehsaas',
  'teri awaaz',
  'teri nazar',
  'tera chehra',
  'teri khushboo',
  'tera pyaar',
  'teri baahen',
  'teri adaa',
  'tera khayaal',
  'teri dhadkan',
];

const extraOpeningCouplets = [
  ['{image} se roshan hai meri har ek raat,', 'Chaand bhi sharma jaaye dekh ke yeh baat,'],
  ['{image} mein kho kar main khud ko bhool gaya,', 'Jo dil kabhi na jhuka, tere aage jhuk gaya,'],
  ['{image} ke bina adhoori si lagti hai shaam,', 'Har dhadkan pe likha hai bas tera hi naam,'],
  ['{image} jab bhi yaad aaye, mausam badal jaaye,', 'Sookhe pedon pe bhi naye phool khil jaayein,'],
  ['{image} ne mujhe jeene ka matlab sikhaaya,', 'Andheri raahon mein bhi ek diya jalaaya,'],
  ['{image} mein hai woh jaadu jo lafzon mein na aaye,', 'Dil kuchh kehna chaahe par zubaan ruk jaaye,'],
  ['{image} se hi toh mera har din sajta hai,', 'Tere bina yeh jahaan bhi soona lagta hai,'],
  ['{image} ko chhoo kar hawa jab guzarti hai,', 'Meri tanhaai bhi phir se muskuraati hai,'],
  ['{image} ki ek jhalak ko taras jaata hoon,', 'Teri galiyon mein baar baar aa jaata hoon,'],
  ['{image} mein basi hai meri saari khushi,', 'Tere sang hi poori hai meri zindagi,'],
  ['{image} jaise sitaaron ki chamak ho koi,', 'Ya sooni raaton mein mehakti mehak ho koi,'],
  ['{image} ke saaye mein sukoon milta hai,', 'Har murjhaaya sa phool phir se khilta hai,'],
  ['{image} ka zikr ho toh dil machal jaata hai,', 'Har gham ka mausam pal mein badal jaata hai,'],
];

const extraClosingCouplets = [
  ['Arya, tu hi meri dua, tu hi meri ibaadat,', 'Tujhse hi roshan hai meri har ek chaahat.'],
  ['Chaahe duniya ruk jaaye ya waqt thahar jaaye,', 'Yeh dil tera tha, tera hi reh jaaye.'],
  ['Har janam mein bas tera hi saath maangun,', 'Tere naam ki hi main har raat dua maangun.'],
  ['Tu muskuraaye toh lagta hai jahaan mera hai,', 'Har subah, har shaam, bas pyaar tera hai.'],
  ['Lafz kam pad jaate hain tujhe bayaan karne mein,', 'Umr beet jaaye bas tujhe pyaar karne mein.'],
  ['Mere khwaabon ki rani, meri kahaani tu,', 'Is dil ki har dhadkan ki zubaani tu.'],
  ['Tere bina adhoori hai yeh saari kahaani,', 'Tu hi hai meri sabse pyaari nishaani.'],
  ['Janamdin mubarak ho meri jaan, meri shaan,', 'Tujh par hi qurbaan hai mera har armaan.'],
  ['Bas itni si guzaarish hai us rab se meri,', 'Har khushi ho tere naam, har muskaan teri.'],
];

function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

// Pool sizes are pairwise coprime, so by the Chinese Remainder Theorem each index
// below their product maps to a unique combination (no duplicate titles or content).
function createExtraLetters(startId: number): ExtendedLetter[] {
  return Array.from({ length: EXTRA_COUNT }, (_, index) => ({
    id: startId + index,
    title: capitalize(
      `${extraLetterTitleOpeners[index % extraLetterTitleOpeners.length]} ${
        extraLetterTitleSubjects[index % extraLetterTitleSubjects.length]
      }`,
    ),
    content: [
      letterOpenings[(index * 3) % letterOpenings.length],
      extraLetterMemories[index % extraLetterMemories.length],
      `${extraLetterReflections[index % extraLetterReflections.length]} ${
        extraLetterPromises[index % extraLetterPromises.length]
      }`,
      letterClosings[(index * 4) % letterClosings.length],
    ].join('\n\n'),
  }));
}

function createExtraShayari(startId: number): ExtendedShayari[] {
  return Array.from({ length: EXTRA_COUNT }, (_, index) => {
    const image = extraRomanticImages[index % extraRomanticImages.length];
    const opening = extraOpeningCouplets[index % extraOpeningCouplets.length];
    const closing = extraClosingCouplets[index % extraClosingCouplets.length];

    return {
      id: startId + index,
      title: `${extraShayariTitleOpeners[index % extraShayariTitleOpeners.length]} ${
        extraShayariTitleEndings[index % extraShayariTitleEndings.length]
      }`,
      category: categories[(index * 3) % categories.length],
      lines: [...opening.map((line) => capitalize(line.replace('{image}', image))), ...closing],
    };
  });
}

function ensureUniqueContent<T>(label: string, items: T[], key: (item: T) => string) {
  const seen = new Set<string>();
  for (const item of items) {
    const value = key(item).trim().toLocaleLowerCase();
    if (seen.has(value)) {
      throw new Error(`Duplicate ${label} content found`);
    }
    seen.add(value);
  }
}

function ensureUniqueTitles<T extends { title: string }>(
  label: string,
  existingTitles: string[],
  generated: T[],
): T[] {
  const seen = new Set(existingTitles.map((title) => title.trim().toLocaleLowerCase()));

  for (const item of generated) {
    const normalized = item.title.trim().toLocaleLowerCase();
    if (seen.has(normalized)) {
      throw new Error(`Duplicate ${label} title: "${item.title}"`);
    }
    seen.add(normalized);
  }

  return generated;
}

export function createExtendedLetters(existingTitles: string[]): ExtendedLetter[] {
  const letters = Array.from({ length: BASE_GENERATED_COUNT }, (_, index) => {
    const title = `${letterTitleOpeners[index % letterTitleOpeners.length]} ${
      letterTitleEndings[Math.floor(index / letterTitleOpeners.length)]
    }`;
    const moment = letterMoments[index % letterMoments.length];
    const detail = letterDetails[Math.floor(index / letterMoments.length)];
    const promise = letterDetails[(index * 7 + 3) % letterDetails.length];
    const closing = letterClosings[(index * 11) % letterClosings.length];

    return {
      id: index + 201,
      title,
      content: `${letterOpenings[index % letterOpenings.length]}\n\n${moment}\n\n${detail} ${promise}\n\n${closing}`,
    };
  });

  const all = [
    ...letters,
    ...createExtraLetters(201 + BASE_GENERATED_COUNT),
    ...createFinalLetters(201 + BASE_GENERATED_COUNT + EXTRA_COUNT),
  ];
  ensureUniqueContent('letter', all, (letter) => letter.content);
  return ensureUniqueTitles('letter', existingTitles, all);
}

export function createExtendedShayari(existingTitles: string[]): ExtendedShayari[] {
  const poems = Array.from({ length: BASE_GENERATED_COUNT }, (_, index) => {
    const verse = shayariVerses[index % shayariVerses.length];
    const image = romanticImages[Math.floor(index / shayariVerses.length)];
    const title = `${shayariTitleOpeners[index % shayariTitleOpeners.length]} ${
      shayariTitleEndings[Math.floor(index / shayariTitleOpeners.length)]
    }`;

    return {
      id: index + 201,
      title,
      category: categories[index % categories.length],
      lines: verse.map((line) => line.replace('{image}', image)),
    };
  });

  const all = [
    ...poems,
    ...createExtraShayari(201 + BASE_GENERATED_COUNT),
    ...createFinalShayari(201 + BASE_GENERATED_COUNT + EXTRA_COUNT),
  ];
  ensureUniqueContent('shayari', all, (poem) => poem.lines.join('\n'));
  return ensureUniqueTitles('shayari', existingTitles, all);
}
