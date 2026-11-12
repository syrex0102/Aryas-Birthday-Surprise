import type { ExtendedLetter, ExtendedShayari } from './extendedRomance';

export const FINAL_COUNT = 500;

const titleOpeners = [
  'A Love Letter About',
  'Counting the Ways I Adore',
  'Sweet Nothings About',
  'A Gentle Ode to',
  'Butterflies Because of',
  'A Thousand Thanks for',
  'Heart Full of',
  'Cherishing',
  'Lost in Thoughts of',
  'Always Missing',
  'Pages Written for',
  'Blushing Over',
  'A Lullaby for',
  'Soft Whispers of',
  'Forever Enchanted by',
  'A Toast to',
  'Falling Deeper Into',
  'Hand in Hand with',
  'A Wish Upon a Star for',
  'Under the Same Sky as',
  'Still Dreaming of',
  'Every Heartbeat for',
  'Sealed With Love for',
];

const titleSubjects = [
  'your birthday glow',
  'the way you blush',
  'your goodnight texts',
  'our coffee dates',
  'your precious heart',
  'the dimple in your smile',
  'our favourite place',
  'your caring words',
  'the way you hug me',
  'your sparkling laugh',
  'our evening chats',
  'your tiny habits',
  'the promises we keep',
  'your gentle soul',
  'our shared playlists',
  'the way you dream',
  'your shining eyes',
  'our sweet arguments',
  'your tender voice',
  'the day we met',
  'our happily ever after',
  'your lovely name',
];

const openings = [
  'My beautiful Arya,',
  'To my heart,',
  'My precious one,',
  'Hello, my sunshine,',
  'To my birthday girl,',
  'My one and only,',
  'Dear love of my life,',
  'My sweetheart,',
];

const memories = [
  'Today I caught myself smiling at nothing, and then I realised I was thinking about the way you tilt your head when you are curious.',
  'I remember the first time you called me by a silly nickname, and how my heart decided right then that it belonged to you.',
  'Every message from you feels like a tiny gift I get to unwrap again and again.',
  'There was a moment last week when you laughed so freely that the whole world seemed to pause and listen.',
  'I love the way your voice softens when you are sleepy and still trying to talk to me.',
  'When I close my eyes, I can still see the exact way the light fell on your face that evening.',
  'You once told me something small about your childhood, and I have kept it safe in my heart ever since.',
  'Your excitement over little things, a good song, a sweet treat, a pretty sky, is one of my favourite things in the world.',
  'I keep a quiet list in my mind of every time you made me feel truly special, and it grows longer every day.',
  'The way you remember tiny details about my day makes me feel more cared for than I can explain.',
  'I still think about how natural it felt the very first time we talked for hours without noticing the time.',
  'Some of my happiest hours have been spent doing absolutely nothing, as long as I was doing it with you.',
  'Watching you get ready for something you are proud of fills me with a pride of my own.',
  'Whenever I hear you hum a song under your breath, I fall for you all over again.',
  'I have noticed that my favourite days are simply the days I get to hear your voice.',
  'You have a way of saying my name that makes it sound like the nicest word in any language.',
  'I think about the way you hold my hand, a little tighter when you are nervous, and it melts me every time.',
  'Even your sleepy, grumpy mornings are moments I would never trade for anything.',
  'The first time you shared your dreams with me, I knew I wanted to be there to watch every one of them come true.',
  'I love how you light up when you talk about the people you love; it shows me how big your heart really is.',
  'Every photo of you I have is a little window into the happiest parts of my life.',
  'I remember wishing on a falling star once, and now I am quite sure that wish was you.',
  'You make even the longest days feel shorter, simply by being at the end of them.',
  'There is a softness in the way you care for others that I admire more than I ever say out loud.',
  'I still replay the sound of your laugh in my head on the days I miss you the most.',
];

const wishes = [
  'On your birthday, I wish you a year as gentle and as bright as the love you give.',
  'May this new year of your life be full of laughter, good surprises, and dreams that finally come true.',
  'I hope you always know how deeply you are cherished, today and every ordinary day after.',
  'May every step you take this year lead you somewhere that makes your heart happy.',
  'I wish you peace on the hard days, joy on the easy ones, and me beside you through all of them.',
  'May you keep shining exactly the way you are, without ever dimming your light for anyone.',
  'I hope this year gives back to you even a small part of the happiness you have given me.',
  'May your mornings be calm, your evenings be warm, and your heart always feel at home.',
  'I wish you courage for every new beginning and comfort for every goodbye.',
  'May you always find reasons to smile, and may I be one of them every single day.',
  'I hope you never forget how strong, kind, and wonderful you truly are.',
  'May all the love you pour into the world come back to you a hundred times over.',
  'I wish you a year of adventures, cosy nights, and moments worth remembering forever.',
  'May your heart stay soft, your dreams stay big, and your laughter stay loud.',
  'I hope every candle on your cake carries a wish that finds its way to you.',
  'May this birthday be the start of your most beautiful chapter yet.',
  'I wish you good health, sweet sleep, and endless reasons to feel proud of yourself.',
  'May you always feel safe, seen, and loved exactly as you are.',
  'I hope that whenever you feel alone, you remember there is someone who loves you endlessly.',
  'May the year ahead treat you with all the tenderness you deserve.',
  'I wish you a lifetime of birthdays, and I hope I get to celebrate every one of them with you.',
];

const closings = [
  'Forever and always yours, Anup.',
  'With every beat of my heart, Anup.',
  'Loving you more each day, Anup.',
  'Your forever person, Anup.',
  'Endlessly yours, Anup.',
  'With all the love in the world, Anup.',
  'Happy birthday, my love. Anup.',
];

const shayariTitleOpeners = [
  'Dil Ki Dhadkan Ka',
  'Pyaar Bhara',
  'Tere Ishq Ka',
  'Chaahat Ka',
  'Hamesha Wala',
  'Mehboob Ka',
  'Rangon Bhara',
  'Saanjh Ka',
  'Chaandni Jaisa',
  'Nayi Subah Ka',
  'Teri Aankhon Ka',
  'Mere Khwaab Ka',
  'Dua Mein Maanga',
  'Sukoon Wala',
  'Rooh Ka',
  'Ishq Mein Dooba',
  'Janamdin Ka',
  'Sitaaron Se Saja',
  'Komal Sa',
  'Gehra Sa',
  'Dilkash',
  'Rehmat Bhara',
  'Khamosh Sa',
];

const shayariTitleEndings = [
  'Pyaar',
  'Ishq',
  'Chaahat',
  'Zindagi',
  'Dhadkan',
  'Kahaani',
  'Roshni',
  'Mehfil',
  'Baarish',
  'Jhalak',
  'Raat',
  'Subah',
  'Khushboo',
  'Asar',
  'Rang',
  'Sargam',
  'Wada',
  'Sukoon-e-Dil',
  'Ibaadat',
  'Nasha',
  'Sehra',
  'Shabnam',
];

const images = [
  'teri pyaari si hansi',
  'teri meethi baatein',
  'tera masoom chehra',
  'teri chamakti aankhen',
  'teri komal awaaz',
  'tera pyaar bhara saath',
  'teri har ek adaa',
];

const openingCouplets = [
  ['{image} jab yaad aaye, dil mehak jaata hai,', 'Har udaas lamha bhi chehak jaata hai,'],
  ['{image} ne meri duniya ko rangeen kiya,', 'Har khwaab ko mere haseen kiya,'],
  ['{image} se jagmagaati hai meri har subah,', 'Tere bina adhoori lagti hai har jagah,'],
  ['{image} ka jaadu kuchh aisa chal gaya,', 'Patthar sa dil bhi pighal gaya,'],
  ['{image} mein dhoondh li maine apni jannat,', 'Tujhse hi hai meri har ek mannat,'],
  ['{image} ko dekhun toh waqt thahar jaaye,', 'Dil bas tujhko hi dekhta reh jaaye,'],
  ['{image} se hi saja hai mera har pal,', 'Tu hi mera aaj, tu hi mera kal,'],
  ['{image} ne sikhaaya mujhe muskurana,', 'Har gham ko hans ke bhool jaana,'],
  ['{image} jaise phoolon pe shabnam ki boond,', 'Ya sooni raahon mein mile koi sukoon,'],
  ['{image} ki kasam, tu hi meri aarzoo,', 'Har dua mein maangi bas teri justajoo,'],
  ['{image} se raushan hai dil ka aangan,', 'Tere naam se dhadakta hai yeh mann,'],
  ['{image} mein chhupi hai meri saari duniya,', 'Tu hi meri dhoop, tu hi meri chhaiyan,'],
  ['{image} ne chura liya mera chain-o-qaraar,', 'Ab toh bas tujhse hai mujhko pyaar,'],
  ['{image} ke aage chaand bhi feeka lage,', 'Tere bina har mausam seekha lage,'],
  ['{image} jab bhi saamne aa jaaye,', 'Dil ka har armaan muskura jaaye,'],
  ['{image} se baandh li maine apni dor,', 'Tere bina na koi shaam, na koi bhor,'],
  ['{image} hai meri kavita ka pehla lafz,', 'Tujh pe hi khatam ho meri har nazm,'],
  ['{image} ne bhar diye zindagi mein rang,', 'Ab har safar ho bas tere sang,'],
  ['{image} ki chhaon mein beete umr saari,', 'Tu hi hai meri sabse pyaari yaari,'],
  ['{image} ko dil ne apna khuda maana,', 'Tere ishq mein hi khud ko pehchaana,'],
  ['{image} se mehki hai yeh saari fiza,', 'Tu hi meri raahat, tu hi meri dawa,'],
  ['{image} pe likh doon main saari ghazalein,', 'Tere liye hi sajaa doon sab mehfilein,'],
  ['{image} mein doob kar kho jaana chaahun,', 'Har janam tera hi ho jaana chaahun,'],
  ['{image} ki baarish mein bheeg gaya dil,', 'Tujhme hi mili mujhe meri manzil,'],
  ['{image} ne jagaaye mere soye armaan,', 'Tu hi meri dhadkan, tu hi meri jaan,'],
];

const closingCouplets = [
  ['Arya, tere janamdin pe bas yahi dua hai,', 'Tu sada muskuraaye, yahi meri iltija hai.'],
  ['Saalgirah mubarak ho meri jaan-e-jaan,', 'Tujh pe nichhaavar hai mera saara jahaan.'],
  ['Har saal yeh din aaye khushiyaan leke,', 'Tu hanse yun hi, saare gham bhool ke.'],
  ['Tere bina adhoora hai har ek sapna,', 'Tu hi hai meri, tu hi hai apna.'],
  ['Chaand sitaare bhi aaj jhuk ke kahein,', 'Arya jaisi koi aur kahin na rahe.'],
  ['Meri har saans pe likha hai tera naam,', 'Tujhse hi shuru, tujh pe hi tamaam.'],
  ['Rab se maangi thi ek pyaari si dua,', 'Usne tujhe bhej ke har gham choo kiya.'],
  ['Tere hothon pe yun hi khile muskaan,', 'Tu hi meri izzat, tu hi meri shaan.'],
  ['Zindagi ke har mod pe saath nibhaunga,', 'Tere liye har janam laut aaunga.'],
  ['Mohabbat ki is kitaab ka har panna tera,', 'Har lafz mein basa hai bas pyaar mera.'],
  ['Phoolon si mehke teri har ek raah,', 'Poori ho tere dil ki har ek chaah.'],
  ['Tu hai toh roshan hai yeh dil ka jahaan,', 'Tere bina sooni hai har ek dastaan.'],
  ['Na koi shikwa, na koi gila hai,', 'Tujhe paake mujhe sab kuchh mila hai.'],
  ['Teri khushi mein hi hai meri khushi,', 'Tu hi meri duniya, tu hi zindagi.'],
  ['Har janamdin pe yahi waada karta hoon,', 'Tujhe kal se zyada pyaar karta hoon.'],
  ['Aasmaan ke saare taare tod laaun,', 'Teri ek muskaan pe sab kuchh lutaaun.'],
  ['Tere ishq mein hi meri ibaadat hai,', 'Tu hi meri sabse pyaari aadat hai.'],
  ['Khuda kare tujhe kabhi koi gham na mile,', 'Teri raahon mein bas khushiyon ke phool khile.'],
  ['Dil ki har dhadkan yahi gungunaaye,', 'Arya, tu hamesha mere paas reh jaaye.'],
  ['Mere khwaabon ki tu hi taabeer hai,', 'Tu hi meri sabse haseen taqdeer hai.'],
  ['Saalon saal yun hi saath chalte rahein,', 'Ek doosre ke dil mein palte rahein.'],
];

const categories = ['Mohabbat', 'Ishq', 'Husn', 'Pyaar', 'Yaad', 'Ehsaas', 'Intezaar', 'Wafa', 'Jashn', 'Dua'];

function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

// Pool pairs (23 x 22 titles, 25 x 21 content) are coprime, so every index below
// FINAL_COUNT maps to a unique title and unique content combination.
export function createFinalLetters(startId: number): ExtendedLetter[] {
  return Array.from({ length: FINAL_COUNT }, (_, index) => ({
    id: startId + index,
    title: capitalize(
      `${titleOpeners[index % titleOpeners.length]} ${titleSubjects[index % titleSubjects.length]}`,
    ),
    content: [
      openings[index % openings.length],
      memories[index % memories.length],
      wishes[index % wishes.length],
      closings[index % closings.length],
    ].join('\n\n'),
  }));
}

export function createFinalShayari(startId: number): ExtendedShayari[] {
  return Array.from({ length: FINAL_COUNT }, (_, index) => {
    const image = images[index % images.length];
    const opening = openingCouplets[index % openingCouplets.length];
    const closing = closingCouplets[index % closingCouplets.length];

    return {
      id: startId + index,
      title: `${shayariTitleOpeners[index % shayariTitleOpeners.length]} ${
        shayariTitleEndings[index % shayariTitleEndings.length]
      }`,
      category: categories[(index * 7) % categories.length],
      lines: [...opening.map((line) => capitalize(line.replace('{image}', image))), ...closing],
    };
  });
}
