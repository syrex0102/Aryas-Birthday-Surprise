import { createExtendedLetters } from './extendedRomance';

export interface LoveLetter {
  id: number;
  title: string;
  content: string;
}

const originalLoveLetters: LoveLetter[] = [
  {
    id: 1,
    title: "The Day I Found You",
    content: "My dearest Arya,\n\nI still remember the first moment I saw you. Time seemed to slow down, and the whole world faded away. In that one moment, I realized that my heart had been searching for you my whole life.\n\nHappy Birthday, my love."
  },
  {
    id: 2,
    title: "Your Smile",
    content: "Dear Arya,\n\nYour smile is the most beautiful thing I have ever seen. It lights up the darkest rooms and makes every ordinary moment feel extraordinary. Whenever you smile at me, I forget every worry I ever had.\n\nYou are my sunshine, always and forever."
  },
  {
    id: 3,
    title: "Morning Thoughts",
    content: "My darling Arya,\n\nEvery single morning, the very first thought in my mind is you. Before the world wakes up, before any noise begins — there is only your face, your voice, your laughter. You are the reason I look forward to every new day.\n\nWith all my love, always."
  },
  {
    id: 4,
    title: "You Complete Me",
    content: "Dearest Arya,\n\nBefore you, I was a story without an ending. You came into my life and completed me in ways I never imagined possible. Every part of me that felt empty is now overflowing with your love.\n\nThank you for being my everything."
  },
  {
    id: 5,
    title: "In Your Eyes",
    content: "My love,\n\nWhen I look into your eyes, I see my entire future reflected back at me. Those eyes hold a universe of warmth, kindness, and love. I could spend a thousand lifetimes just looking into them and still feel breathless.\n\nYou are my whole world, Arya."
  },
  {
    id: 6,
    title: "Your Laugh",
    content: "Beautiful Arya,\n\nYour laugh is the most magical sound in the world. It is wild and free and completely uninhibited. Every time I hear it, my heart does a little jump, and I know with absolute certainty that I want to hear it every single day for the rest of my life.\n\nLove you to the moon and back."
  },
  {
    id: 7,
    title: "Missing You",
    content: "My heart,\n\nEvery moment we are apart feels like an eternity. I count the seconds until I see you again. Distance means nothing when someone means everything — and you mean everything to me, Arya.\n\nComing back to you is always the best part of my day."
  },
  {
    id: 8,
    title: "A Promise",
    content: "Dearest Arya,\n\nI promise to hold your hand through every storm. I promise to wipe every tear, to celebrate every victory, and to love you through every season of life. My love for you is not a feeling — it is a decision I make every single day.\n\nForever yours."
  },
  {
    id: 9,
    title: "You Are My Home",
    content: "My darling,\n\nHome is not a place for me anymore. Home is wherever you are. Whether we are in a busy city or a quiet room, as long as I am with you, I am exactly where I belong.\n\nYou are my safe place, my peace, my home — Arya."
  },
  {
    id: 10,
    title: "The Little Things",
    content: "My love, Arya,\n\nIt's the little things you do that I love most. The way you laugh at your own jokes. The way you get excited over small things. The way you look at me when you think I am not watching. These little moments are my whole world.\n\nI cherish every single one."
  },
  {
    id: 11,
    title: "Stars and You",
    content: "Dearest Arya,\n\nI used to look at stars and think they were beautiful. Then I met you, and now every star pales in comparison to your radiance. You outshine every constellation in the sky.\n\nYou are my favorite star, shining brightest in my universe."
  },
  {
    id: 12,
    title: "Growing Old With You",
    content: "My forever,\n\nI think about us growing old together and my heart fills with warmth. Imagine us, years from now, still laughing at the same things, still holding hands, still choosing each other. That is the future I want.\n\nWith you, forever is not long enough."
  },
  {
    id: 13,
    title: "Your Kindness",
    content: "Beautiful Arya,\n\nYour kindness is one of the most beautiful things about you. The way you care for others, the gentleness you show to everyone around you — it makes me fall in love with you more deeply every single day.\n\nYou make the world a kinder place just by being in it."
  },
  {
    id: 14,
    title: "Butterflies",
    content: "My love,\n\nAfter all this time, you still give me butterflies. Even seeing your name light up on my phone makes my heart skip a beat. I never imagined I could feel this way — but with you, everything feels brand new every single day.\n\nYou are my forever butterflies."
  },
  {
    id: 15,
    title: "My Greatest Adventure",
    content: "Dearest Arya,\n\nLove with you is the greatest adventure of my life. Every day brings something new, something beautiful, something to be grateful for. I would choose this adventure over any other in the world.\n\nLet's keep exploring this beautiful life together."
  },
  {
    id: 16,
    title: "You Bring Out My Best",
    content: "My darling,\n\nSince you came into my life, I have become a better person. You inspire me to be more patient, more loving, more courageous. Your belief in me makes me believe in myself.\n\nThank you for making me the best version of myself, Arya."
  },
  {
    id: 17,
    title: "This Birthday",
    content: "My dearest Arya,\n\nToday the world is celebrating the day you were born, and I am the luckiest person alive because you chose to share your life with me. Happy Birthday, my love. Today is about you — the most wonderful person I know.\n\nMay this year bring you everything you deserve."
  },
  {
    id: 18,
    title: "Your Strength",
    content: "Beloved Arya,\n\nI am in awe of your strength every single day. You face challenges with grace, you rise after every fall, and you never stop moving forward. Watching you inspires me more than you will ever know.\n\nYou are the strongest, most beautiful soul I know."
  },
  {
    id: 19,
    title: "Perfect Imperfections",
    content: "My love,\n\nI love every part of you — including all the parts you think are flaws. Your perfect imperfections are what make you uniquely, wonderfully you. I would not change a single thing about you.\n\nYou are perfectly made, Arya, exactly as you are."
  },
  {
    id: 20,
    title: "Our Silence",
    content: "Dearest Arya,\n\nI love that we can sit together in complete silence and it feels like the most comfortable conversation in the world. No words needed. Your presence alone fills my heart entirely.\n\nWith you, silence is never empty — it is full of love."
  },
  {
    id: 21,
    title: "The Way You Care",
    content: "My darling,\n\nThe way you take care of the people you love is breathtaking. You notice every little thing, remember every detail, and show up fully for everyone around you. I feel so incredibly lucky to be loved by someone like you.\n\nYou are one in a billion, Arya."
  },
  {
    id: 22,
    title: "Forever Is Not Enough",
    content: "Beloved Arya,\n\nI used to think forever was a long time. Now I think forever is not nearly long enough to love you the way you deserve to be loved. I want more than forever with you.\n\nEvery moment with you is a gift I will always treasure."
  },
  {
    id: 23,
    title: "Your Voice",
    content: "My love,\n\nYour voice is my favorite sound. Whether you're whispering, laughing, or just saying my name — it is the sweetest melody I have ever heard. I would listen to you talk forever and never grow tired of it.\n\nYou are my favorite song, Arya."
  },
  {
    id: 24,
    title: "Chosen by Heart",
    content: "Dearest Arya,\n\nOut of all the people in the world, my heart found you and chose you. Not by chance, not by logic — but by something deeper than either. My heart recognized yours before my mind even caught up.\n\nI choose you, every single day."
  },
  {
    id: 25,
    title: "My Safe Harbor",
    content: "My darling,\n\nIn the storms of life, you are my safe harbor. When everything feels uncertain, I come back to you and find peace. Your love is the anchor that keeps me steady through every wave.\n\nThank you for being my calm, Arya."
  },
  {
    id: 26,
    title: "Dancing in the Rain",
    content: "Beautiful Arya,\n\nI want to dance with you in the rain, laugh through every storm, and hold you through every dark night. Life is not always sunshine — but with you beside me, even the rainy days feel worth celebrating.\n\nLet's dance through it all together."
  },
  {
    id: 27,
    title: "The Gift of You",
    content: "My dearest Arya,\n\nYou are the greatest gift life has ever given me. No birthday, no holiday, no achievement compares to the gift of having you in my life. You make ordinary days feel like celebrations.\n\nI am endlessly grateful for you."
  },
  {
    id: 28,
    title: "Midnight Thoughts",
    content: "My love,\n\nAt midnight when the world is quiet, my thoughts always drift to you. I think about your laugh, your warmth, the way your eyes crinkle when you are happy. Even in sleep, you are the last thing on my mind.\n\nYou are my sweetest dream, Arya."
  },
  {
    id: 29,
    title: "Your Intelligence",
    content: "Dearest Arya,\n\nThe way your mind works fascinates me endlessly. Your intelligence, your curiosity, your unique way of seeing the world — these things make me fall deeper in love with you every single day.\n\nTalking to you is my favorite thing in the world."
  },
  {
    id: 30,
    title: "Seasons of Love",
    content: "My darling,\n\nLike seasons, our love has depths I keep discovering. The warmth of spring in your touch, the brightness of summer in your smile, the coziness of autumn in your embrace, the quiet of winter in your gaze. I love every season of you.\n\nForever and always, Arya."
  },
  {
    id: 31,
    title: "You Are Enough",
    content: "Beloved Arya,\n\nYou are more than enough — you are everything. Never let anyone make you feel otherwise. In my eyes, you are perfect exactly as you are, in this moment, always.\n\nI see you, I love you, every part of you."
  },
  {
    id: 32,
    title: "Magic in Your Touch",
    content: "My love,\n\nThere is magic in your touch that no words can fully describe. When you hold my hand, every worry disappears. When you hug me, the whole world feels right again. You have a healing power you may not even know you possess.\n\nNever let go, Arya."
  },
  {
    id: 33,
    title: "My Favorite Chapter",
    content: "Dearest Arya,\n\nMy life is a book, and you are my favorite chapter. Every page with you is filled with color, laughter, love, and meaning. I never want this chapter to end.\n\nLet's keep writing this beautiful story together."
  },
  {
    id: 34,
    title: "Grateful Every Day",
    content: "My darling,\n\nI am grateful every single day that the universe conspired to bring us together. Out of all the timelines, all the possibilities — we found each other. That feels like a miracle to me.\n\nThank you for existing, Arya."
  },
  {
    id: 35,
    title: "The Sunlight You Bring",
    content: "Beautiful Arya,\n\nYou bring sunlight into every room you enter. Your energy, your warmth, your presence — they illuminate everything around you. I am forever drawn to your light like a planet orbiting its sun.\n\nYou are my light, always."
  },
  {
    id: 36,
    title: "What Love Feels Like",
    content: "My love,\n\nBefore you, I only thought I understood love. You taught me what love truly feels like — patient, gentle, fierce, and completely unwavering. Loving you has been my greatest education.\n\nThank you for teaching me what love is, Arya."
  },
  {
    id: 37,
    title: "Every Moment With You",
    content: "Dearest Arya,\n\nEvery moment with you is precious to me — not just the grand gestures, but the quiet ones. Cooking together, watching movies, long drives, late night conversations. Every single moment is a treasure.\n\nI want a million more of them with you."
  },
  {
    id: 38,
    title: "My North Star",
    content: "My darling,\n\nWhen I feel lost, I look to you and find my direction. You are my north star, always guiding me back to what matters most. With you, I always know where home is.\n\nYou are my constant, my compass, my Arya."
  },
  {
    id: 39,
    title: "Beauty in Your Soul",
    content: "Beloved Arya,\n\nYour beauty goes far deeper than what the eyes can see. Your soul is the most beautiful thing about you — its warmth, its depth, its compassion. I fell in love with that soul, and I fall deeper every day.\n\nYou are beautiful from the inside out."
  },
  {
    id: 40,
    title: "Infinite Love",
    content: "My love,\n\nMy love for you has no ceiling, no walls, no end. It stretches across every horizon, fills every sky, reaches into every corner of the universe. It is limitless, boundless, infinite.\n\nForever loving you, always — Arya."
  },
  {
    id: 41,
    title: "The Warmth of Your Presence",
    content: "Dearest Arya,\n\nJust having you near me makes everything better. Your presence alone is a comfort unlike anything else in the world. You radiate a warmth that makes me feel safe, loved, and completely at peace.\n\nI am home whenever I am with you."
  },
  {
    id: 42,
    title: "You Surprise Me Daily",
    content: "My darling,\n\nEvery day you surprise me with something new — a new thought, a new laugh, a new way of looking at the world. After all this time, you still manage to amaze me. That is one of the most beautiful things about loving you.\n\nNever stop surprising me, Arya."
  },
  {
    id: 43,
    title: "Our Story",
    content: "Beautiful Arya,\n\nOur love story is my favorite one ever told. It is not perfect — no great story is — but it is ours, and that makes it the most precious story in the world to me.\n\nI am so proud to be the one writing it alongside you."
  },
  {
    id: 44,
    title: "You Deserve the World",
    content: "My love,\n\nYou deserve flowers every day. You deserve to have someone look at you the way I look at you — with complete wonder and adoration. You deserve every good thing the universe has to offer, Arya.\n\nAnd I will spend my life making sure you feel that."
  },
  {
    id: 45,
    title: "Through Every Storm",
    content: "Dearest Arya,\n\nI will stand beside you through every storm life brings. I will not run, I will not flinch, I will not let go. Whatever comes our way, we will face it together.\n\nYour storm is my storm. Your peace is my peace."
  },
  {
    id: 46,
    title: "The Universe Chose You",
    content: "My darling,\n\nI believe the universe knew what it was doing when it brought you into my life. You were not an accident or a coincidence — you were destined for me, and I for you.\n\nThe stars aligned perfectly to give me you, Arya."
  },
  {
    id: 47,
    title: "Your Courage",
    content: "Beloved Arya,\n\nYou face every challenge with a courage that leaves me speechless. You are braver than you know, stronger than you give yourself credit for. I witness your strength every day and I am in awe.\n\nYou are the bravest person I know."
  },
  {
    id: 48,
    title: "Everyday Magic",
    content: "My love,\n\nWith you, every ordinary day feels magical. Grocery runs feel like adventures. Lazy Sundays feel like paradise. Even traffic feels bearable when you are beside me. You have the gift of making ordinary life extraordinary.\n\nThank you for the magic, Arya."
  },
  {
    id: 49,
    title: "You Are My Peace",
    content: "Dearest Arya,\n\nIn a world full of noise, you are my quiet. In a life full of chaos, you are my stillness. Just the thought of you brings me an instant peace that nothing else can.\n\nYou are my peace, my calm, my everything."
  },
  {
    id: 50,
    title: "Half a Century of Love Letters",
    content: "My darling Arya,\n\nThis is my 50th letter to you — and I could write a thousand more and still not find enough words to capture how deeply I love you. Love is not measured in words, but in moments, in choices, in showing up every single day.\n\nAnd every day, I choose you."
  },
  {
    id: 51,
    title: "Your Dreams",
    content: "Beautiful Arya,\n\nI want to be the person who holds your dreams carefully in their hands and cheers loudest when you reach them. Your dreams matter to me as much as they matter to you.\n\nChase every dream. I will always be right behind you."
  },
  {
    id: 52,
    title: "The Color You Add",
    content: "My love,\n\nBefore you, my life was a sketch in pencil — beautiful in its own way but missing something. You came and filled everything with color. Vibrant, bold, living color.\n\nYou are the color in my world, Arya."
  },
  {
    id: 53,
    title: "Love Grows",
    content: "Dearest Arya,\n\nI thought I loved you completely on the day we met. Then I loved you more the next day, and more the day after that. I have come to understand that love with you is not a destination but a journey — one that grows more beautiful with every passing moment.\n\nI love you more today than I ever have."
  },
  {
    id: 54,
    title: "Your Heart",
    content: "My darling,\n\nYour heart is the kindest, warmest, most generous heart I have ever known. The love you give freely, without conditions, without keeping score — it humbles me every single day.\n\nI am honored to be loved by your heart, Arya."
  },
  {
    id: 55,
    title: "Lucky in Love",
    content: "Beloved Arya,\n\nI am the luckiest person alive, and I know it. Not everyone gets to experience a love like ours — a love that is real, deep, and beautifully imperfect. I hold onto this love with both hands and never let go.\n\nThank you for loving me."
  },
  {
    id: 56,
    title: "You in the Morning",
    content: "My love,\n\nThere is nothing more beautiful to me than seeing you in the morning — messy hair, sleepy eyes, that soft smile. In those unguarded moments, you are the most beautiful person in the world to me.\n\nEvery morning with you is my favorite morning."
  },
  {
    id: 57,
    title: "Your Passion",
    content: "Dearest Arya,\n\nThe way you pursue the things you love with such passion and dedication — it is one of the most attractive things about you. When you care about something, you give it everything. I want to be forever loved by someone who loves like you do.\n\nYour passion sets my heart on fire."
  },
  {
    id: 58,
    title: "The World Through Your Eyes",
    content: "My darling,\n\nI want to see the world through your eyes. Everything you look at, you find something beautiful or interesting in it. Your perspective makes even the most ordinary things magical.\n\nPlease, keep showing me the world the way you see it."
  },
  {
    id: 59,
    title: "Your Tenderness",
    content: "Beautiful Arya,\n\nYour tenderness is one of the most beautiful things about you. The way you handle fragile hearts with such care, including mine — it makes me feel like the most cherished person in the world.\n\nThank you for being so gentle with me."
  },
  {
    id: 60,
    title: "Written in the Stars",
    content: "My love,\n\nI believe our names were written together in the stars long before we were born. We were always meant to find each other, to love each other, to build a life together.\n\nWe were written in the stars, you and I."
  },
  {
    id: 61,
    title: "The Space Between",
    content: "Dearest Arya,\n\nEven in the space between us, I feel your presence. Your love reaches across every distance, every silence, every night we are apart. You fill every empty space in my life.\n\nI feel you always, near or far."
  },
  {
    id: 62,
    title: "Your Laughter is My Medicine",
    content: "My darling,\n\nWhen I am down, one laugh from you heals everything. You have a healing power in your joy. I have never met anyone who can turn my sadness into laughter so effortlessly.\n\nYou are my favorite medicine, Arya — always."
  },
  {
    id: 63,
    title: "Standing Beside You",
    content: "Beloved Arya,\n\nI do not want to stand in front of you or behind you. I want to stand right beside you — as your equal, your partner, your best friend. Side by side, through everything life brings.\n\nAlways beside you, Arya."
  },
  {
    id: 64,
    title: "You Are Real",
    content: "My love,\n\nSometimes I look at you and cannot believe you are real. That someone this beautiful, this kind, this wonderful actually exists — and that you chose me.\n\nYou are the most wonderful dream that turned out to be real."
  },
  {
    id: 65,
    title: "Every Day a Love Letter",
    content: "Dearest Arya,\n\nI want every day I spend with you to feel like a love letter. Every morning cup of chai, every shared glance across the room, every goodnight kiss — all of it a love letter written just for you.\n\nAll my days belong to you."
  },
  {
    id: 66,
    title: "Unshakeable",
    content: "My darling,\n\nMy love for you is unshakeable. No fight, no distance, no hard season can shake what I feel for you. It is rooted deep, like an ancient tree that weathers every storm and only grows stronger.\n\nNothing could ever make me stop loving you."
  },
  {
    id: 67,
    title: "Your Curiosity",
    content: "Beautiful Arya,\n\nYour curiosity about life, about people, about the world — it makes you endlessly fascinating. You are always learning, always asking questions, always hungry to understand more. I love that about you so deeply.\n\nNever stop being curious, my love."
  },
  {
    id: 68,
    title: "The Weight of My Love",
    content: "My love,\n\nMy love for you is not light or fleeting. It has weight to it — a satisfying, grounding heaviness that tells me this is real, this is true, this is forever. I carry it proudly.\n\nThis love is my greatest treasure, Arya."
  },
  {
    id: 69,
    title: "You Are Worth It",
    content: "Dearest Arya,\n\nEvery sacrifice, every effort, every mile traveled, every hard conversation — all of it worth it for you. You are worth every good thing and every difficult thing.\n\nYou are worth everything. Always."
  },
  {
    id: 70,
    title: "Loving You Freely",
    content: "My darling,\n\nLoving you feels as natural as breathing. It requires no effort, no calculation — it just flows, freely and abundantly, every moment of every day. I love you without trying because loving you is just who I am.\n\nYou are part of me, Arya."
  },
  {
    id: 71,
    title: "Heartbeat",
    content: "Beloved Arya,\n\nYou are my heartbeat. Without you, I exist — but with you, I truly live. You give rhythm and meaning to every single day.\n\nMy heart beats for you, always and only."
  },
  {
    id: 72,
    title: "Your Loyalty",
    content: "My love,\n\nYour loyalty is one of the most beautiful things about you. When you love someone, you love them completely and fiercely, without reservation. Being on the receiving end of that love is the greatest honor of my life.\n\nI will always be loyal to you in return, Arya."
  },
  {
    id: 73,
    title: "Small Moments, Huge Love",
    content: "Dearest Arya,\n\nIt is the small moments that hold the biggest love. You holding my hand unexpectedly. You texting me just to say you were thinking of me. Those small gestures mean more than any grand declaration.\n\nThank you for all the small moments."
  },
  {
    id: 74,
    title: "Light After Darkness",
    content: "My darling,\n\nYou came into my life like light after a long darkness. You showed me that life could be joyful again, that love could be safe, that I deserved to be happy. You healed parts of me I had given up on.\n\nYou are my light, Arya. Always my light."
  },
  {
    id: 75,
    title: "Three-Quarter Century",
    content: "Beautiful Arya,\n\nThese 75 letters are still just the beginning. Loving you has given me more to say than a thousand letters could hold. Every day brings new reasons, new depths, new layers of this incredible love.\n\nI will keep writing for you, always."
  },
  {
    id: 76,
    title: "When the World Ends",
    content: "My love,\n\nIf the whole world ended tomorrow, I would spend my last moments grateful for the time I had loving you. You made my life complete in the deepest, most meaningful way.\n\nA lifetime of loving you was my greatest blessing."
  },
  {
    id: 77,
    title: "Your Eyes Speak",
    content: "Dearest Arya,\n\nYour eyes say things your words never could. I have learned to read them — the way they soften when you are happy, how they shine when you are excited, how they search for me in any crowd.\n\nYour eyes always find mine. And I am always there."
  },
  {
    id: 78,
    title: "Growing Together",
    content: "My darling,\n\nI love that we are growing together — not just as a couple, but as individuals. You push me to grow, to evolve, to become more. And I hope I do the same for you.\n\nLet's keep growing, always moving forward, always together."
  },
  {
    id: 79,
    title: "You Are My Why",
    content: "Beloved Arya,\n\nOn days when I question my purpose, you are my why. You remind me why I wake up each morning with energy and hope. You give meaning to everything I do.\n\nYou are the reason behind every reason."
  },
  {
    id: 80,
    title: "The Depth of You",
    content: "My love,\n\nEvery time I think I know you completely, I discover a new depth to you. A new thought, a new feeling, a new layer of who you are. You are the most fascinating person I have ever met.\n\nI could spend forever and still be discovering you."
  },
  {
    id: 81,
    title: "Your Patience",
    content: "Dearest Arya,\n\nYou have more patience than anyone I know. You extend grace when others would not. You wait. You listen. You understand. Your patience is a gift — to me, and to everyone around you.\n\nThank you for your endless patience with me."
  },
  {
    id: 82,
    title: "You Hold My Heart",
    content: "My darling,\n\nYou hold my heart — carefully, tenderly, like the precious thing you know it to be. And I trust you with it completely. No greater trust exists than the one I have placed in you.\n\nMy heart is yours, Arya. It always has been."
  },
  {
    id: 83,
    title: "Seasons Pass, Love Stays",
    content: "Beautiful Arya,\n\nSeasons have changed, years have passed, life has shifted in so many ways — and through all of it, my love for you has only grown. Time does not diminish what we have; it deepens it.\n\nWith every passing season, I love you more."
  },
  {
    id: 84,
    title: "Your Generosity",
    content: "My love,\n\nYou give so freely — your time, your energy, your warmth, your love. There is nothing selfish in you. You pour yourself into the people you love without counting the cost.\n\nI am so grateful to be one of those people."
  },
  {
    id: 85,
    title: "The Gravity of You",
    content: "Dearest Arya,\n\nYou have a gravity about you that pulls me in without any effort on your part. Like a planet has no choice but to orbit its sun, I have no choice but to be drawn to you, always.\n\nYou are my sun, and I will always orbit you."
  },
  {
    id: 86,
    title: "Extraordinary You",
    content: "My darling,\n\nIn a world full of ordinary, you are completely extraordinary. Your mind, your heart, your spirit — everything about you is remarkable. I never take for granted how rare and special you are.\n\nYou are one in a million, Arya. Truly."
  },
  {
    id: 87,
    title: "Love Letter in the Rain",
    content: "Beloved Arya,\n\nI want to write your name in the rain, shout it from rooftops, carve it into the oldest tree. I want the whole universe to know how deeply, completely, and joyfully I love you.\n\nArya — I love you. Now and forever."
  },
  {
    id: 88,
    title: "You Are My Calm",
    content: "My love,\n\nIn the busiest, most stressful moments, a single thought of you calms me instantly. You are my center. You are my ground. You are the stillness in my storm.\n\nThank you for being my calm in the chaos."
  },
  {
    id: 89,
    title: "Time Stops",
    content: "Dearest Arya,\n\nWhen I am with you, time behaves strangely. Hours feel like minutes. Moments stretch into infinity. It is as though the universe knows that time with you is precious and tries to slow it down.\n\nI wish every moment with you could last forever."
  },
  {
    id: 90,
    title: "My Best Friend",
    content: "My darling,\n\nBeyond lover and partner, you are my best friend. The one I want to call first with every news, good or bad. The one whose opinion I trust above all others. The one who makes me laugh like no one else can.\n\nYou are my best friend, Arya. My very best."
  },
  {
    id: 91,
    title: "Cherishing You",
    content: "Beautiful Arya,\n\nI want to cherish you — not just on special days, but every ordinary Tuesday, every quiet evening, every random moment in between. You deserve to be cherished always, not just occasionally.\n\nYou are cherished by me, every single day."
  },
  {
    id: 92,
    title: "You Fill Every Room",
    content: "My love,\n\nYou have a presence that fills every room you walk into. Not loudly, not forcefully — but with a warmth and energy that makes every space better. I notice it every time. So does everyone else.\n\nYou are a light that cannot be dimmed."
  },
  {
    id: 93,
    title: "Our Future",
    content: "Dearest Arya,\n\nI think about our future and I feel a joy so big it barely fits in my chest. I see us building something beautiful — a home, a life, a world that is entirely ours. I cannot wait for every bit of it.\n\nOur best days are still ahead of us."
  },
  {
    id: 94,
    title: "The Sound of Your Name",
    content: "My darling,\n\nJust saying your name makes me smile. Arya. It sounds like music to me. It sounds like home. It sounds like everything good in the world gathered into one beautiful word.\n\nArya. My Arya. Always."
  },
  {
    id: 95,
    title: "You Are a Masterpiece",
    content: "Beloved Arya,\n\nYou are a masterpiece — created with care, with intention, with beauty that goes beyond the physical. You are a work of art that the universe is proud of.\n\nAnd I am the luckiest one who gets to admire you up close, every day."
  },
  {
    id: 96,
    title: "No Words Enough",
    content: "My love,\n\nEvery time I try to tell you how much I love you, words fall short. Language was simply not built to contain this feeling. It is too big, too deep, too boundless.\n\nSo I will spend my life trying to show you instead."
  },
  {
    id: 97,
    title: "My Greatest Treasure",
    content: "Dearest Arya,\n\nIf I could keep only one thing in this world, it would be your love. No wealth, no achievement, no possession compares to having your heart.\n\nYou are my greatest treasure. My most prized blessing."
  },
  {
    id: 98,
    title: "Across Every Lifetime",
    content: "My darling,\n\nIf love continues across lifetimes, then I have loved you before and I will love you again. Across every version of existence, across every life I live — I would always find you, always choose you.\n\nWe are forever, Arya."
  },
  {
    id: 99,
    title: "What You Mean to Me",
    content: "Beloved Arya,\n\nYou are the first thought in my morning and the last prayer of my night. You are the reason behind my smile, the comfort in my sorrows, the spark in my joy. You are not just someone I love — you are someone I need.\n\nYou mean everything to me."
  },
  {
    id: 100,
    title: "Forever and Always — The Last Letter",
    content: "My dearest Arya,\n\nThis is my hundredth love letter to you, but really it is just the beginning. No number of letters will ever be enough to express the depth of what I feel for you.\n\nYou are my past, my present, and my forever future. You are my greatest love, my deepest joy, my truest home.\n\nHappy Birthday, my love. Today, tomorrow, and every day after — I choose you.\n\nForever and always yours,\nWith every beat of my heart. 💕"
  },
  {
    id: 101,
    title: "The Way You Listen",
    content: "My dearest Arya,\n\nYou have a way of listening that makes every feeling feel safe. Even when I cannot find the right words, your patience tells me I never have to hide my heart from you.\n\nThank you for hearing the things I say and the things I leave unsaid."
  },
  {
    id: 102,
    title: "Your Little Habits",
    content: "Beloved Arya,\n\nIt is the little things you do that make me fall for you again and again — the way you smile at unexpected moments, the way you care without announcing it, and the way you make ordinary days special.\n\nI notice them all, and I love every one."
  },
  {
    id: 103,
    title: "A Home in Your Arms",
    content: "My love,\n\nThere are places that are beautiful, but none of them feel like home until I am close to you. Your arms are my favourite shelter, and your heartbeat is the sound that settles every storm inside me.\n\nWherever you are, that is where I belong."
  },
  {
    id: 104,
    title: "The Luckiest Choice",
    content: "Dear Arya,\n\nLife has given me many choices, but loving you is the one decision I would make without hesitation in every lifetime. You are the luckiest turn my story ever took.\n\nI will keep choosing you, in every season and every chapter."
  },
  {
    id: 105,
    title: "Your Kind Heart",
    content: "My darling,\n\nYour beauty is easy to see, but your kind heart is what makes you unforgettable. You make room for people, forgive gently, and give more love than the world ever asks of you.\n\nI am endlessly proud to love someone like you."
  },
  {
    id: 106,
    title: "When the World Is Loud",
    content: "Dearest Arya,\n\nWhen the world becomes too loud, one thought of you brings everything back into focus. You are my quiet corner, my deep breath, and the soft light I look for at the end of a difficult day.\n\nThank you for being my peace."
  },
  {
    id: 107,
    title: "A Thousand Thank Yous",
    content: "My love,\n\nOne thank you could never hold everything you have given me. Thank you for your time, your trust, your laughter, your patience, and all the tiny ways you make my life warmer.\n\nIf I had a thousand hearts, every one would thank you too."
  },
  {
    id: 108,
    title: "Your Brave Smile",
    content: "Beloved Arya,\n\nI admire the courage behind your smile. You keep shining even on days that ask too much of you, and that strength makes me love you with an even deeper tenderness.\n\nYou never have to be strong alone. I am here."
  },
  {
    id: 109,
    title: "The Best Part of Tomorrow",
    content: "My dearest,\n\nTomorrow feels beautiful because it might contain another conversation with you, another laugh, another memory we have not made yet. You are the best part of every future I imagine.\n\nI cannot wait to keep growing beside you."
  },
  {
    id: 110,
    title: "Your Eyes Tell Stories",
    content: "Arya,\n\nYour eyes hold entire stories — dreams, mischief, kindness, and a little magic that I could spend forever discovering. Every time you look at me, the rest of the world becomes wonderfully unimportant.\n\nI could get lost there and never want to be found."
  },
  {
    id: 111,
    title: "A Promise in the Rain",
    content: "My love,\n\nIf rain ever finds us on a difficult day, I promise to stand beside you under the same sky. We will share the umbrella, laugh at the weather, and remember that no storm is bigger than what we have together.\n\nI will always stay."
  },
  {
    id: 112,
    title: "The Laugh I Wait For",
    content: "Dearest Arya,\n\nYour laugh is one of my favourite sounds in the world. It can brighten a room before anyone turns on a light, and I would happily do ridiculous things just to hear it one more time.\n\nYour happiness will always matter to me."
  },
  {
    id: 113,
    title: "My Favourite Conversation",
    content: "Beloved,\n\nMy favourite conversation is not one particular topic. It is every conversation with you — the serious ones, the silly ones, and the ones that wander nowhere but still feel like everything.\n\nTalking to you makes time feel generous."
  },
  {
    id: 114,
    title: "The Space You Fill",
    content: "My darling Arya,\n\nBefore you, there was a quiet space in my life I did not know how to name. Then you arrived and filled it with colour, purpose, laughter, and a love that feels bigger than anything I expected.\n\nYou make my world complete."
  },
  {
    id: 115,
    title: "Your Gentle Strength",
    content: "My love,\n\nYou prove that strength does not have to be loud. Sometimes it is a gentle voice, a patient heart, or the decision to keep loving after a hard day. Your quiet strength inspires me every day.\n\nI hope you always see what I see in you."
  },
  {
    id: 116,
    title: "A Wish for Your Dreams",
    content: "Arya,\n\nI hope every dream in your heart finds a path toward you. I hope you never shrink your hopes to fit the world, because you were made for beautiful, impossible things.\n\nI will be cheering the loudest when you reach them."
  },
  {
    id: 117,
    title: "The Warmth of Your Hand",
    content: "My dearest,\n\nHolding your hand makes even an unfamiliar road feel easy. Your fingers fit into mine like a promise, and a simple touch from you can say more than a thousand perfect sentences.\n\nNever let go for too long."
  },
  {
    id: 118,
    title: "You Make Me Better",
    content: "Beloved Arya,\n\nLoving you makes me want to become more thoughtful, more patient, and more honest. Not because you ask me to change, but because your love reminds me of the person I want to be.\n\nThank you for bringing out my best."
  },
  {
    id: 119,
    title: "Our Secret Language",
    content: "My love,\n\nWe have a language made of glances, half-smiles, shared jokes, and tiny gestures no one else understands. I love that a single look from you can turn an ordinary moment into our own private universe.\n\nI would learn it all over again."
  },
  {
    id: 120,
    title: "The Day Feels Lighter",
    content: "My darling,\n\nSome days arrive carrying more weight than I expected. Then I hear from you, and somehow the same day feels lighter. Your presence does not erase every problem, but it reminds me I never face them alone.\n\nThat is a priceless kind of love."
  },
  {
    id: 121,
    title: "Your Beautiful Mind",
    content: "Dearest Arya,\n\nI love the way your mind works — curious, thoughtful, imaginative, and completely your own. Your ideas make conversations brighter and your questions make me see familiar things in new ways.\n\nYour mind is one of the places I love visiting most."
  },
  {
    id: 122,
    title: "A Photograph in My Heart",
    content: "My love,\n\nI carry little photographs of you in my heart: your smile, your sleepy eyes, your excited voice, and the look you give when something makes you happy. I revisit them whenever I miss you.\n\nYou are always close to me."
  },
  {
    id: 123,
    title: "The Gift of Patience",
    content: "Beloved,\n\nYour patience has taught me that love is not only found in grand gestures. It lives in waiting, understanding, explaining gently, and giving someone room to become better.\n\nThank you for loving me with such grace."
  },
  {
    id: 124,
    title: "A Song Only We Know",
    content: "Arya,\n\nOur story feels like a song only we know how to sing. It has bright verses, soft pauses, unexpected turns, and a melody that keeps returning to the same beautiful truth: I love you more than yesterday.\n\nLet us keep writing it together."
  },
  {
    id: 125,
    title: "When You Need a Reminder",
    content: "My dearest,\n\nIf you ever forget how loved you are, come back to this letter. You are cherished in the obvious moments and in the quiet ones, when you are not trying to impress anyone at all.\n\nYou are enough exactly as you are."
  },
  {
    id: 126,
    title: "The Joy You Bring",
    content: "My love,\n\nYou bring joy into places I did not know were waiting for it. A message from you can change my whole mood, and a day with you becomes a memory I want to keep forever.\n\nYou are my favourite kind of happiness."
  },
  {
    id: 127,
    title: "A Promise to Notice",
    content: "Dear Arya,\n\nI promise to keep noticing the details — when your voice changes, what makes you nervous, which little things make you smile, and when you need someone beside you without having to ask.\n\nLoving you means paying attention."
  },
  {
    id: 128,
    title: "Your Name in My Prayers",
    content: "Beloved Arya,\n\nYour name finds its way into my prayers, my plans, and the quiet wishes I make when no one is listening. I ask life to be gentle with you and generous with your dreams.\n\nYou deserve every good thing."
  },
  {
    id: 129,
    title: "The Comfort of Us",
    content: "My darling,\n\nThere is comfort in knowing that whatever the day brings, there is an us waiting at the end of it. We can be imperfect, tired, and quiet, and still feel completely loved.\n\nThat comfort is one of my greatest blessings."
  },
  {
    id: 130,
    title: "A Walk Without a Destination",
    content: "My love,\n\nI would walk anywhere with you, even without knowing where the road ends. With your hand in mine, the destination matters less than the stories we will tell along the way.\n\nEvery road is better with you."
  },
  {
    id: 131,
    title: "Your Soft Hello",
    content: "Dearest Arya,\n\nThere is something special about the way you say hello. It can turn a normal morning into something worth remembering and make distance feel smaller in a single moment.\n\nI will never take your presence for granted."
  },
  {
    id: 132,
    title: "The Courage to Be Seen",
    content: "Beloved,\n\nThank you for letting me see the real you — your hopes, fears, dreams, doubts, and all the beautiful contradictions that make you human. I will treat every part of your trust like something sacred.\n\nYou are safe with me."
  },
  {
    id: 133,
    title: "Our Small Traditions",
    content: "My darling,\n\nI love the little traditions we create without planning them: familiar greetings, favourite jokes, and the tiny rituals that belong only to us. They make our love feel lived-in and wonderfully real.\n\nI want a lifetime of those small things."
  },
  {
    id: 134,
    title: "The Light You Carry",
    content: "Arya,\n\nYou carry a light that reaches people before they even understand why they feel better around you. I hope you know that your kindness leaves the world softer than you found it.\n\nYou make every place more beautiful."
  },
  {
    id: 135,
    title: "If I Could Pause Time",
    content: "My love,\n\nIf I could pause time, I would choose the moments when you are laughing freely, when your eyes shine, and when we forget to check the clock. Those moments feel like little pieces of forever.\n\nI would stay there with you."
  },
  {
    id: 136,
    title: "The Promise of Ordinary Days",
    content: "My dearest,\n\nI do not only dream of grand adventures with you. I dream of ordinary mornings, shared meals, sleepy conversations, and peaceful evenings where simply being together is enough.\n\nThat is the future I want most."
  },
  {
    id: 137,
    title: "You Are My Favourite Surprise",
    content: "Beloved Arya,\n\nYou are the most beautiful surprise life ever placed in my path. I did not know I was waiting for you, but now that I have found you, I cannot imagine my story without your chapter in it.\n\nYou changed everything for the better."
  },
  {
    id: 138,
    title: "The Tender Side of Me",
    content: "My darling,\n\nYou bring out a tender side of me that I did not know how to show. Around you, my heart feels brave enough to be soft, honest enough to speak, and happy enough to believe in forever.\n\nThank you for making softness feel safe."
  },
  {
    id: 139,
    title: "A Place at Every Table",
    content: "My love,\n\nIn every plan I make, there is a place for you. At every table, on every journey, in every dream of tomorrow, I find myself saving a seat beside me.\n\nYou are part of the life I am building."
  },
  {
    id: 140,
    title: "Your Birthday Wish",
    content: "Happy Birthday, Arya,\n\nMy wish for you is not only that today is beautiful. I wish the whole year meets you with kindness, gives you reasons to smile, and brings you closer to every dream you carry.\n\nAnd I wish I get to celebrate every one with you."
  },
  {
    id: 141,
    title: "The Way You Grow",
    content: "My dearest,\n\nI love watching you grow into every new version of yourself. You keep learning, healing, dreaming, and becoming more fully who you are.\n\nI will love you in every version, not just the finished one."
  },
  {
    id: 142,
    title: "My Favourite View",
    content: "Beloved Arya,\n\nBeautiful views are everywhere, but my favourite one is still your face when you are happy. No sunset, skyline, or ocean can compete with the peace I feel when I see you smile.\n\nYou are my favourite view in every room."
  },
  {
    id: 143,
    title: "A Heart Full of Home",
    content: "My love,\n\nYou have filled my heart with a home that no distance can take away. Even when we are apart, I carry the warmth of you with me through every hour.\n\nI am never truly alone when I have your love."
  },
  {
    id: 144,
    title: "The Magic of Your Voice",
    content: "Dear Arya,\n\nYour voice has a kind of magic. It can calm me, excite me, make me laugh, or make an ordinary story feel worth remembering.\n\nI could listen to you talk about anything and still feel lucky."
  },
  {
    id: 145,
    title: "When We Are Old",
    content: "My darling,\n\nWhen we are old, I hope we still make each other laugh at the same silly things. I hope we still reach for each other's hands and tell the same stories as if they are brand new.\n\nI want every age with you."
  },
  {
    id: 146,
    title: "The Beauty of Being Known",
    content: "Beloved,\n\nBeing loved is beautiful, but being truly known by you feels even more precious. You see my strengths and my flaws, and somehow your love makes me feel more myself instead of less.\n\nThank you for knowing my heart."
  },
  {
    id: 147,
    title: "A Thousand Mornings",
    content: "My love,\n\nI want a thousand mornings with you — some bright, some sleepy, some rushed, and some slow enough for long conversations. I want to wake up and discover that choosing you is still my favourite habit.\n\nEvery morning begins better with you."
  },
  {
    id: 148,
    title: "The Place I Return To",
    content: "My dearest Arya,\n\nNo matter how far life takes me, my heart always returns to you. You are the thought I come back to, the person I want to tell everything, and the love that keeps me grounded.\n\nYou are my truest return."
  },
  {
    id: 149,
    title: "Our Endless Beginning",
    content: "Beloved Arya,\n\nEvery day with you feels like an ending and a beginning at the same time — another beautiful moment completed, another chance to love you even better waiting ahead.\n\nOur story never runs out of first pages."
  },
  {
    id: 150,
    title: "One Hundred and Fifty Reasons",
    content: "My forever love,\n\nThis is another milestone, but my reasons for loving you still cannot be counted. I love your heart, your laughter, your courage, your softness, and the way you make life feel worth celebrating.\n\nThank you for being my favourite person in the world. I choose you again, with all my heart.\n\nForever yours, Anup. 💕"
  },
  {
    id: 151,
    title: "The Calm After Every Storm",
    content: "My dearest Arya,\n\nYou are the calm I look for after difficult days. Even when you do not have answers, your presence reminds me that I do not have to face everything alone.\n\nThank you for being my safest place."
  },
  {
    id: 152,
    title: "A Future Made of Little Things",
    content: "My love,\n\nWhen I imagine our future, I see little things more clearly than grand plans: your favourite cup, our shared jokes, warm meals, and your hand finding mine without thinking.\n\nThat ordinary future feels extraordinary because it has you in it."
  },
  {
    id: 153,
    title: "Your Brave Heart",
    content: "Beloved Arya,\n\nI admire the brave heart you carry through every uncertain moment. You keep moving with kindness even when life asks a lot of you.\n\nI hope my love always reminds you how strong and special you are."
  },
  {
    id: 154,
    title: "The Way You Make Space",
    content: "My darling,\n\nYou have a beautiful way of making people feel welcome. You listen with your whole heart and make room for feelings that others might overlook.\n\nBeing loved by someone so generous is one of my greatest gifts."
  },
  {
    id: 155,
    title: "A Secret Smile",
    content: "Dear Arya,\n\nSometimes I catch myself smiling for no reason, and then I realise I was thinking about you. You have become the sweetest secret behind so many of my happy moments.\n\nMy heart gives you away every time."
  },
  {
    id: 156,
    title: "The First Person I Tell",
    content: "My love,\n\nYou are the first person I want to tell when something wonderful happens, and the person I want beside me when something feels difficult.\n\nYou are not just part of my life. You are the person I share it with."
  },
  {
    id: 157,
    title: "Your Kind of Beautiful",
    content: "My dearest,\n\nYour beauty is not only in your smile or your eyes. It is in the way you remember details, forgive gently, and care even when nobody is watching.\n\nThat kind of beautiful grows more precious every day."
  },
  {
    id: 158,
    title: "A Promise for the Busy Days",
    content: "Beloved,\n\nEven on busy days when the hours move too quickly, I promise not to let the rush make me forget what matters. I will keep choosing time for you, words for you, and tenderness for us.\n\nYou deserve to feel loved in every season."
  },
  {
    id: 159,
    title: "The Warmth of Your Hands",
    content: "Arya,\n\nThere is a quiet comfort in holding your hand. It says more than a speech ever could: I am here, you are here, and for this moment the world is exactly where it should be.\n\nI could hold your hand through every chapter."
  },
  {
    id: 160,
    title: "The Laugh I Keep Replaying",
    content: "My love,\n\nYour laugh stays with me long after the moment ends. I replay it on ordinary days because it makes the whole world feel lighter.\n\nThank you for filling my memories with a sound I never want to lose."
  },
  {
    id: 161,
    title: "If Love Had a Colour",
    content: "My darling,\n\nIf love had a colour, mine would be every colour I see around you: the gold of your happiness, the pink of your kindness, and the deep warmth of the home you create.\n\nYou make my world brighter just by being in it."
  },
  {
    id: 162,
    title: "The Day Is Better With You",
    content: "Dear Arya,\n\nA day does not need to be perfect to become beautiful. Sometimes it only needs one message from you, one shared joke, or one moment of knowing we are thinking of each other.\n\nYou make simple days shine."
  },
  {
    id: 163,
    title: "My Favourite Kind of Silence",
    content: "My dearest,\n\nI love the silence we can share without needing to fill it. Sitting near you feels like a conversation my heart already understands.\n\nWith you, quiet never feels empty."
  },
  {
    id: 164,
    title: "The Home in Your Hug",
    content: "My love,\n\nYour hug feels like arriving somewhere safe. It gathers all the scattered pieces of a long day and gently puts them back where they belong.\n\nWhenever life feels loud, I will always look for home in you."
  },
  {
    id: 165,
    title: "Your Dreams Matter to Me",
    content: "Beloved Arya,\n\nYour dreams matter to me because they are pieces of the beautiful person you are becoming. I want to cheer for your brave beginnings, your quiet progress, and every victory in between.\n\nI will always be in your corner."
  },
  {
    id: 166,
    title: "A Thousand Gentle Thanks",
    content: "My darling,\n\nI could say thank you a thousand times and still not capture what you have brought into my life. Thank you for your patience, your laughter, your honesty, and the love you give so freely.\n\nYou have changed my world in the gentlest way."
  },
  {
    id: 167,
    title: "When You Look at Me",
    content: "My love,\n\nWhen you look at me with that familiar warmth, I feel seen beyond all the words I manage to say. Your eyes make room for every part of me.\n\nThank you for loving the person I am, not an imaginary perfect version."
  },
  {
    id: 168,
    title: "The Little Luck of Us",
    content: "Arya,\n\nSometimes I think about how lucky I am that our paths met. Out of all the places, days, and possibilities, life led me to you.\n\nI will never treat that luck like something ordinary."
  },
  {
    id: 169,
    title: "A Letter From Tomorrow",
    content: "My dearest,\n\nIf tomorrow could write to today, I think it would tell us not to worry so much. It would promise that there are still beautiful mornings, unexpected laughter, and countless reasons to choose each other ahead.\n\nI cannot wait to meet that future with you."
  },
  {
    id: 170,
    title: "The Softest Part of My Day",
    content: "My love,\n\nNo matter how full the day becomes, the thought of you is always its softest part. You turn the final minutes into something worth savouring.\n\nYou are the peace I carry home."
  },
  {
    id: 171,
    title: "Your Name Feels Like Music",
    content: "Beloved,\n\nYour name has its own music in my heart. I hear it in happy thoughts, in quiet prayers, and in every plan that makes me smile before it has even begun.\n\nArya, loving you is my favourite melody."
  },
  {
    id: 172,
    title: "The Courage to Keep Choosing",
    content: "My darling,\n\nReal love is not only a feeling that arrives; it is a choice we keep making with honesty and care. I choose to listen, to learn, to apologise, and to love you better.\n\nI choose us today and every day after."
  },
  {
    id: 173,
    title: "A Pocketful of Sunshine",
    content: "Dear Arya,\n\nIf I could, I would keep a pocketful of sunshine for the days you need a little extra warmth. Until then, I hope these words remind you that my heart is always sending light your way.\n\nYou deserve bright days."
  },
  {
    id: 174,
    title: "Your Most Honest Self",
    content: "My love,\n\nI love you most fiercely when you are completely yourself — unpolished, honest, tired, excited, thoughtful, and real. You never need to perform to earn my affection.\n\nYour truth is more beautiful than perfection."
  },
  {
    id: 175,
    title: "The World Before and After You",
    content: "My dearest,\n\nThere is a clear line in my life: the world before I knew you and the world after. Before you, happiness was something I visited. With you, it became a place I could live.\n\nThank you for changing my map."
  },
  {
    id: 176,
    title: "A Photograph of Tomorrow",
    content: "Beloved Arya,\n\nWhen I picture tomorrow, I see snapshots of us: walking side by side, laughing over something silly, and finding comfort in familiar routines.\n\nEvery future picture feels beautiful because you are in the frame."
  },
  {
    id: 177,
    title: "The Patience of Your Love",
    content: "My darling,\n\nYour love has taught me that patience can be tender. You give me time to understand, grow, and find the right words without making me feel alone while I do.\n\nI will treasure that kindness for the rest of my life."
  },
  {
    id: 178,
    title: "A Celebration of You",
    content: "My love,\n\nToday is a celebration of your birthday, but every day deserves to celebrate the person you are. Your kindness, imagination, strength, and warmth make the lives around you better.\n\nI am endlessly grateful that I get to love you."
  },
  {
    id: 179,
    title: "The Best Part of Coming Home",
    content: "Dear Arya,\n\nComing home is not about a place anymore. It is about finding you, hearing your voice, and feeling my shoulders relax because I am with the person who understands my heart.\n\nYou are the best part of every return."
  },
  {
    id: 180,
    title: "When the Stars Feel Close",
    content: "My dearest,\n\nSome nights the stars feel close enough to touch, and I think of how your presence brings that same sense of wonder into ordinary moments.\n\nYou make the universe feel kinder and closer."
  },
  {
    id: 181,
    title: "The Kindness You Never Notice",
    content: "My love,\n\nYou do so many kind things that you forget to count them. I notice them: the way you check in, remember, encourage, and make room for someone else’s happiness.\n\nYour heart is quietly extraordinary."
  },
  {
    id: 182,
    title: "A Map Made of Memories",
    content: "Beloved,\n\nOur memories have become a map I can follow whenever I miss you. Every laugh, conversation, and shared moment points me back to the same place: gratitude that our story is ours.\n\nI want to keep adding new places with you."
  },
  {
    id: 183,
    title: "The Smile After the Rain",
    content: "Arya,\n\nEven after difficult moments, you find a way to smile again. That courage inspires me more than you know.\n\nI will be beside you through every storm and every beautiful clearing that follows."
  },
  {
    id: 184,
    title: "Our Unwritten Adventures",
    content: "My darling,\n\nThere are still so many unwritten adventures waiting for us: unknown roads, new foods, unexpected plans, and stories we will tell years from now.\n\nI am excited for every page because I get to turn it with you."
  },
  {
    id: 185,
    title: "The Way You Say My Name",
    content: "My love,\n\nThe way you say my name makes it sound like something worth being. It carries affection, familiarity, and a little piece of home that belongs only to us.\n\nI could hear it forever and still feel lucky."
  },
  {
    id: 186,
    title: "A Love That Lets Us Breathe",
    content: "My dearest,\n\nI love that our love gives us room to be individuals and still brings us closer. We can grow in our own ways without losing the beautiful thread between us.\n\nYou make freedom and closeness feel like the same gift."
  },
  {
    id: 187,
    title: "The Glow of Your Happiness",
    content: "Beloved Arya,\n\nYour happiness has a glow that reaches everyone around you. Seeing you excited about something makes me feel proud, peaceful, and grateful all at once.\n\nI hope life gives you endless reasons to shine."
  },
  {
    id: 188,
    title: "The Place Beside You",
    content: "My love,\n\nThere is no place I would rather be than beside you — in a crowded room, on a quiet walk, during a difficult conversation, or in a moment when we say nothing at all.\n\nBeside you is where my heart settles."
  },
  {
    id: 189,
    title: "A Handful of Happy Moments",
    content: "My darling,\n\nI keep a handful of happy moments with me everywhere: your unexpected laugh, your sleepy voice, the way you look when you are proud, and the comfort of being understood.\n\nYou have given me more happiness than you realise."
  },
  {
    id: 190,
    title: "The Promise Behind This App",
    content: "My dearest Arya,\n\nBehind every letter in this little app is one promise: I will keep finding new ways to remind you that you are loved. Words may change, but that promise will not.\n\nYou are my favourite person to celebrate."
  },
  {
    id: 191,
    title: "Your Heart Makes Room",
    content: "My love,\n\nYour heart seems to make room for everything beautiful — new dreams, old memories, other people’s worries, and my endless affection.\n\nI hope you always know that my heart has a permanent place reserved for you."
  },
  {
    id: 192,
    title: "The Peace in Your Presence",
    content: "Beloved,\n\nYour presence does not need to be loud to change everything. Even a quiet moment near you can make my thoughts slow down and my heart breathe more easily.\n\nYou are my favourite kind of peace."
  },
  {
    id: 193,
    title: "A Birthday Wrapped in Love",
    content: "Happy Birthday, my Arya,\n\nIf I could wrap up all my love, I would fill every fold with your favourite memories, every ribbon with a promise, and every corner with a reason to smile.\n\nUntil then, let this little collection hold some of what my heart feels."
  },
  {
    id: 194,
    title: "The Future We Keep Building",
    content: "My darling,\n\nWe build our future in small ways every day: through trust, patience, plans, forgiveness, and the decision to show up for each other.\n\nI love the life we are creating one gentle choice at a time."
  },
  {
    id: 195,
    title: "When I Count My Blessings",
    content: "My love,\n\nWhen I count my blessings, your name is never just one item on the list. You are the warmth behind so many of them — the reason ordinary moments feel full and difficult moments feel possible.\n\nYou are my greatest blessing."
  },
  {
    id: 196,
    title: "The Light at the Window",
    content: "Dear Arya,\n\nYou are like a light at the window after a long journey. No matter how far the day has taken me, the thought of you points me toward warmth, rest, and the place where I belong.\n\nThank you for being my way home."
  },
  {
    id: 197,
    title: "A Lifetime of Firsts",
    content: "My dearest,\n\nI want a lifetime of firsts with you: first mornings in new places, first celebrations of new dreams, first stories about every chapter we have yet to live.\n\nThe best part is knowing every first will become an us-memory."
  },
  {
    id: 198,
    title: "Your Love Makes Me Better",
    content: "Beloved Arya,\n\nYour love does not ask me to become someone else. It makes me want to become a kinder, braver, more honest version of myself.\n\nThank you for inspiring my growth without ever making me feel unfinished."
  },
  {
    id: 199,
    title: "The Last Thought at Night",
    content: "My love,\n\nYou are often my last thought before sleep and my first happy thought when morning begins. Somewhere between dreams and daylight, my heart keeps returning to you.\n\nI hope you sleep knowing you are deeply loved."
  },
  {
    id: 200,
    title: "Two Hundred Little Love Notes",
    content: "My forever love,\n\nTwo hundred letters still cannot hold everything I feel for you. They can only point toward it — toward the gratitude, wonder, laughter, and tenderness you bring into my life.\n\nThank you for being my favourite story. I will keep writing us, one loving day at a time.\n\nForever yours, Anup. 💕"
  }
];

export const loveLetters: LoveLetter[] = [
  ...originalLoveLetters,
  ...createExtendedLetters(originalLoveLetters.map((letter) => letter.title)),
];
