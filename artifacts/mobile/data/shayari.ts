import { createExtendedShayari } from './extendedRomance';

export interface Shayari {
  id: number;
  title: string;
  lines: string[];
  category: string;
}

const originalShayariList: Shayari[] = [
  {
    id: 1,
    title: "Aankhon Ki Baat",
    category: "Mohabbat",
    lines: [
      "Teri aankhon mein jo roshan hai, woh dunya meri hai,",
      "Teri muskaan mein chupi jo duniya, woh khushiyan meri hain,",
      "Bata de mujhe koi ek wajah, kyun nahi chhod sakta tujhe,",
      "Kyunki har saans mein teri, tu hi to zindagi meri hai."
    ]
  },
  {
    id: 2,
    title: "Dil Ka Safar",
    category: "Ishq",
    lines: [
      "Dil ne kab socha tha, itni door chal aayenge,",
      "Teri raahon mein gum hokar, hum apne ghar aayenge,",
      "Jo dil mein chupta tha woh raaz, aaj bayaan kar diya,",
      "Teri ek nazr mein hi, duniya qubool kar li apni."
    ]
  },
  {
    id: 3,
    title: "Arya Ka Noor",
    category: "Husn",
    lines: [
      "Arya tere chehere pe chaand ki roshni hai,",
      "Teri muskaan mein sitaaron ki khushi hai,",
      "Jab bhi dekha tujhe, khud ko bhul jaata hoon,",
      "Teri ek jhalak mein hi, poori zindagi mili hai."
    ]
  },
  {
    id: 4,
    title: "Mohabbat Ka Rang",
    category: "Pyaar",
    lines: [
      "Mohabbat ka rang alag hota hai,",
      "Teri aankhon ka sang alag hota hai,",
      "Har rang fizool lagta hai is duniya mein,",
      "Bus teri yaad ka rang pyaara aur alag hota hai."
    ]
  },
  {
    id: 5,
    title: "Tere Bina",
    category: "Intezaar",
    lines: [
      "Tere bina har pal soona lagta hai,",
      "Teri hasi ke bina dil rona chahta hai,",
      "Aa ja mere paas, teri zaroorat hai mujhe,",
      "Tere bina yeh jahan adhura lagta hai."
    ]
  },
  {
    id: 6,
    title: "Raat Ka Chaand",
    category: "Yaad",
    lines: [
      "Raat ko chaand teri yaad dilaata hai,",
      "Taaron ka jhurmutt tera chehra banata hai,",
      "Nind nahi aati, aankhein tujhe dhundti hain,",
      "Har sapne mein sirf tu hi nazar aata hai."
    ]
  },
  {
    id: 7,
    title: "Teri Khushboo",
    category: "Ehsaas",
    lines: [
      "Teri khushboo se mera ghar mahekta hai,",
      "Teri awaaz se mera dil chamakta hai,",
      "Kisi ne poochha kya hai teri zindagi mein khaas,",
      "Maine kaha ek naqsh hai jo dil mein chamakta hai."
    ]
  },
  {
    id: 8,
    title: "Pehli Mulaqat",
    category: "Mohabbat",
    lines: [
      "Jab pehli baar teri aankhon se aankhein mili,",
      "Lagaa jaise armaaon bhari duniya khil gayi,",
      "Woh lamha jo tha, woh aankhon mein reh gaya,",
      "Teri ek nazr mein hi, poori dunya badal gayi."
    ]
  },
  {
    id: 9,
    title: "Dil Ki Zubaan",
    category: "Pyaar",
    lines: [
      "Dil ki zubaan mein sirf tera hi naam hai,",
      "Saanson ki raahon mein teri hi subah-o-shaam hai,",
      "Kuch nahi chahiye mujhe is jahan se zyada,",
      "Bas teri mohabbat hi meri tamaam muqaam hai."
    ]
  },
  {
    id: 10,
    title: "Birthday Mubarak",
    category: "Jashn",
    lines: [
      "Aaj teri zindagi ka khaas din hai, Arya,",
      "Khushiyan barsein tujhpe hardam, yahi dua meri hai,",
      "Chaand bhi sharma jaaye teri roshni ke aage,",
      "Happy Birthday, meri jaan, teri khushiyan meri khushiyan hain."
    ]
  },
  {
    id: 11,
    title: "Tujhmein Khoya",
    category: "Ishq",
    lines: [
      "Tujhmein kho gaya hoon, raasta bhul gaya,",
      "Teri yaad mein gum, yeh dil pagal ho gaya,",
      "Kuch aur nahi chahiye mujhe ab is jahan mein,",
      "Teri ek muskaan ne, sab dard chura liya."
    ]
  },
  {
    id: 12,
    title: "Chandni Raat",
    category: "Yaad",
    lines: [
      "Chandni raat mein tera chehra yaad aata hai,",
      "Fizaon mein teri khushboo ka ehsaas aata hai,",
      "Dil bechain rehta hai teri baaton ke bina,",
      "Har pal dil mein tera hi khayal aata hai."
    ]
  },
  {
    id: 13,
    title: "Teri Muskaan",
    category: "Husn",
    lines: [
      "Teri muskaan mein bahar hai, Arya meri,",
      "Teri aankhon mein sitaaron ka noor hai,",
      "Jab hansti hai tu, phool khil jaate hain,",
      "Teri khushi mein meri tamam khushiyon ka toor hai."
    ]
  },
  {
    id: 14,
    title: "Ishq Hai Yeh",
    category: "Mohabbat",
    lines: [
      "Ishq hai yeh ya koi jadoo teri aankhon ka,",
      "Dil bechain rehta hai teri aahat ka intezaar karta,",
      "Jo tune kiya hai, woh asar hai tera,",
      "Dil ne kasam kha li hai, tera hi saath nibhata."
    ]
  },
  {
    id: 15,
    title: "Barishon Mein Tum",
    category: "Ehsaas",
    lines: [
      "Barishon mein teri yaad aati hai,",
      "Phoolon ki khushboo teri yaad dilaati hai,",
      "Har boond mein teri tasveer bani hai,",
      "Yeh barsaat teri mohabbat ki zubaan bani hai."
    ]
  },
  {
    id: 16,
    title: "Teri Aankhein",
    category: "Husn",
    lines: [
      "Teri aankhein do samandar hain,",
      "Jisme gum hokar, hum bahadar hain,",
      "Jhilmilate taare hain tere nayan mein,",
      "Teri ek nazar mein, hum bekarar hain."
    ]
  },
  {
    id: 17,
    title: "Dil Ka Mehman",
    category: "Pyaar",
    lines: [
      "Tu dil ka mehman nahi, tu dil ka maalik hai,",
      "Teri har baat mujhe, is duniya se qaalik hai,",
      "Tere bina yeh duniya sooni lagti hai mujhe,",
      "Teri ek awaaz mein, sab kuch maalik hai."
    ]
  },
  {
    id: 18,
    title: "Phoolon Ki Sej",
    category: "Mohabbat",
    lines: [
      "Phoolon ki sej pe teri tasveer rakhi hai,",
      "Dil ki kitaab pe teri yaadon ne dastakh ki hai,",
      "Kuch keh nahi sakta jo dil mein hai,",
      "Par aankhon ne jo baat ki, woh mohabbat sachchi hai."
    ]
  },
  {
    id: 19,
    title: "Zindagi Tu",
    category: "Ishq",
    lines: [
      "Zindagi kya thi pehle, ab samjha hoon,",
      "Teri aahat se hi zindagi ko samjha hoon,",
      "Tu na hoti toh khaali rehta yeh dil,",
      "Teri mohabbat mein hi, sachchi zindagi ko paya hoon."
    ]
  },
  {
    id: 20,
    title: "Sitaaron Ka Khel",
    category: "Yaad",
    lines: [
      "Sitaare bhi teri baat karte hain raat ko,",
      "Chaand bhi teri tasweer banata hai har raat ko,",
      "Aasman bhi tujhe dekh ke sharma jaata hai,",
      "Teri khubsoorti pe aafriin kehta hai har baat ko."
    ]
  },
  {
    id: 21,
    title: "Teri Hansi",
    category: "Ehsaas",
    lines: [
      "Teri hansi duniya ki sabse meethi awaaz hai,",
      "Teri khushi meri zindagi ka ehsaas hai,",
      "Jab tu hansti hai, bahar aa jaati hai,",
      "Teri muskaan hi meri zindagi ka khaas raaz hai."
    ]
  },
  {
    id: 22,
    title: "Woh Pal",
    category: "Yaad",
    lines: [
      "Woh pal jo tere saath guzra, bhulaya nahi jaata,",
      "Teri ek baat ka jaadu, mitaya nahi jaata,",
      "Dil mein basa liya hai tujhe, hamesha ke liye,",
      "Teri yaad ka yeh silsila, rokaya nahi jaata."
    ]
  },
  {
    id: 23,
    title: "Rooh Ki Pehchaan",
    category: "Mohabbat",
    lines: [
      "Tu meri rooh ki pehchaan hai, meri Arya,",
      "Teri mohabbat mera armaan hai, meri Arya,",
      "Is duniya mein tujhse hi mili hai sacchi khushi,",
      "Teri har baat mera dhyaan hai, meri Arya."
    ]
  },
  {
    id: 24,
    title: "Nadi Ka Paani",
    category: "Pyaar",
    lines: [
      "Mohabbat nadi ke paani jaisi behti hai,",
      "Rok nahi sakte, woh apni raah banati hai,",
      "Teri taraf hi bahti hai yeh dil ki nadi,",
      "Teri aaghosh mein hi, shant ho jaati hai."
    ]
  },
  {
    id: 25,
    title: "Subah Teri Yaad",
    category: "Ehsaas",
    lines: [
      "Subah teri yaad se aankhein kholti hain,",
      "Teri awaaz ke saath saansei chholti hain,",
      "Din bhar tujhe dhundti hain aankhein meri,",
      "Raat teri baahon mein aankhein band hoti hain."
    ]
  },
  {
    id: 26,
    title: "Khwaabon Mein Tu",
    category: "Ishq",
    lines: [
      "Khwaabon mein bhi teri tasveer aati hai,",
      "Neend mein bhi teri khushboo chhaa jaati hai,",
      "Jaagta hoon toh teri yaad hoti hai,",
      "Soya hoon toh teri yaad aa jaati hai."
    ]
  },
  {
    id: 27,
    title: "Ek Wajah",
    category: "Pyaar",
    lines: [
      "Ek wajah chahiye thi mujhe muskuraane ki,",
      "Teri aankhon ne di wajah, zindagi mein aane ki,",
      "Itni khushiyan nahi thi pehle is dil mein kabhi,",
      "Teri mohabbat ne di wajah, dil se dil milane ki."
    ]
  },
  {
    id: 28,
    title: "Gulshan Mein Tu",
    category: "Husn",
    lines: [
      "Tu gulshan ki sab se khoobsoorat kali hai,",
      "Teri mehak se har fizaa jo khushboo khili hai,",
      "Kaantion mein bhi khilti hai teri yeh hasti,",
      "Tu khud hi ek gulshan hai, tu hi gulaab ki nali hai."
    ]
  },
  {
    id: 29,
    title: "Dil Mein Ghar",
    category: "Mohabbat",
    lines: [
      "Dil mein ghar bana liya hai tune mere,",
      "Saanson mein shamil hai naam tera mere,",
      "Aane do jitne bhi toofan, hum sang rahenge,",
      "Teri mohabbat ka saaya hamesha hai mere saath mere."
    ]
  },
  {
    id: 30,
    title: "Roz Ka Pyaar",
    category: "Pyaar",
    lines: [
      "Roz teri mohabbat badhti jaati hai,",
      "Roz teri yaad dil mein samati jaati hai,",
      "Roz poochha karta hoon dil se,",
      "Roz teri mohabbat sachchi nazar aati hai."
    ]
  },
  {
    id: 31,
    title: "Aasmaan Se Maanga",
    category: "Dua",
    lines: [
      "Aasmaan se ek taaraa maanga tha,",
      "Kismat ne teri yaari maanga tha,",
      "Jo mila woh sitaaron se bhi khoobsoorat tha,",
      "Tune meri zindagi ko roshan kar diya tha."
    ]
  },
  {
    id: 32,
    title: "Ishq Mein Dooba",
    category: "Ishq",
    lines: [
      "Ishq mein dooba hoon teri aankhon ke samundar mein,",
      "Kho gaya hoon main teri yaadon ke mandhar mein,",
      "Teri ek muskaan meri duniya badal deti hai,",
      "Teri mohabbat mein hoon main teri baahon ke andar mein."
    ]
  },
  {
    id: 33,
    title: "Lamhon Ka Safar",
    category: "Yaad",
    lines: [
      "Lamhon ka safar kuch kuch keh jaata hai,",
      "Tere bina yeh safar aadha reh jaata hai,",
      "Jab bhi sochta hoon teri baaton ke baare mein,",
      "Ek meetha dard dil mein reh jaata hai."
    ]
  },
  {
    id: 34,
    title: "Teri Aahat Ka Ehsaas",
    category: "Ehsaas",
    lines: [
      "Teri aahat sunkar dil dhadkane lagta hai,",
      "Teri nazar pad jaaye toh sab kuch ruk jaata hai,",
      "Teri paas aane se hi duniya mehek jaati hai,",
      "Tera naam sunta hoon toh dil muskane lagta hai."
    ]
  },
  {
    id: 35,
    title: "Mohabbat Sachchi",
    category: "Mohabbat",
    lines: [
      "Sachchi mohabbat woh hoti hai jo badlti nahi,",
      "Jo mushkilon mein bhi dost ka saath chhod nahi,",
      "Teri mohabbat woh hai jo mere dil mein hai,",
      "Yeh mohabbat roz badhti hai, kabhi kam nahi."
    ]
  },
  {
    id: 36,
    title: "Do Dil",
    category: "Pyaar",
    lines: [
      "Do dil jab milay, mohabbat ka rishta bana,",
      "Teri ek muskaan ne, dil ka darr mitaa diya,",
      "Teri aankhon mein jo khwaab hain, woh mere khwaab hain,",
      "Do dil, do saansei, lekin ek hi raasta bana."
    ]
  },
  {
    id: 37,
    title: "Fitrat-e-Dil",
    category: "Ishq",
    lines: [
      "Dil ki fitrat hai ke teri yaad karta hai,",
      "Aankhon ki chahat hai ke tujhe dhundta hai,",
      "Teri mohabbat ne mujhe jee lena sikhaa diya,",
      "Teri khushi mein khush rehna mera qaaida hai."
    ]
  },
  {
    id: 38,
    title: "Tera Khayaal",
    category: "Yaad",
    lines: [
      "Tera khayaal roz mere paas aata hai,",
      "Teri yaad ka sailaab dil mein laata hai,",
      "Sochta hoon tujhe, khud mein gum ho jaata hoon,",
      "Teri baaton ka jo jadoo hai, woh laata hai."
    ]
  },
  {
    id: 39,
    title: "Ek Aas",
    category: "Intezaar",
    lines: [
      "Ek aas liye baitha hoon teri raah mein,",
      "Aankhein tujhe dhundti hain is teri chaah mein,",
      "Aa ja jaldi mere paas, teri zaroorat hai,",
      "Teri mohabbat mein ji raha hoon is raah mein."
    ]
  },
  {
    id: 40,
    title: "Noor-e-Arya",
    category: "Husn",
    lines: [
      "Arya, tera noor har taraf bikharta hai,",
      "Teri ek nazar se anjher bhi chamakta hai,",
      "Chaand ko bhi sharminda kar deti hai teri muskaan,",
      "Teri khubsoorti ka koi jawab nahi, yeh dil kehta hai."
    ]
  },
  {
    id: 41,
    title: "Roz Naya Ehsaas",
    category: "Ehsaas",
    lines: [
      "Roz naya ehsaas lata hai tera saath,",
      "Roz naya rangeen lagta hai tera hath,",
      "Roz teri mohabbat ka naya rang dikha,",
      "Roz teri aankhon ka naya jazbaat."
    ]
  },
  {
    id: 42,
    title: "Shaam Ki Baat",
    category: "Yaad",
    lines: [
      "Shaam hoti hai toh teri yaad kyun aati hai,",
      "Suraj dhalta hai toh teri muskaan nazar aati hai,",
      "Raat aati hai toh tere khwaab sajte hain,",
      "Teri mohabbat roz naya ek rang dikhaati hai."
    ]
  },
  {
    id: 43,
    title: "Teri Zulfein",
    category: "Husn",
    lines: [
      "Teri zulfein jo hawaon mein lehraati hain,",
      "Teri aankhein jo gehri baat sunaati hain,",
      "Teri muskaan jo phoolon ko sharma deti hai,",
      "Teri ada alag rang dikhaati hain."
    ]
  },
  {
    id: 44,
    title: "Ishq Ka Rog",
    category: "Ishq",
    lines: [
      "Ishq ka rog lag gaya hai mujhe tera,",
      "Dawa bhi teri hi hai, woh ehsaas tera,",
      "Na dawa chahiye, na koi ilaaj,",
      "Teri mohabbat mein ji raha hoon, yeh naseeb tera."
    ]
  },
  {
    id: 45,
    title: "Mann Ki Baat",
    category: "Pyaar",
    lines: [
      "Mann ki baat keh deta hoon aaj tere aage,",
      "Teri mohabbat ka diya jalta hai teri aage,",
      "Har khushi teri khushi hai, har gham tera gham,",
      "Teri zindagi mein rehna chahta hoon, teri raage."
    ]
  },
  {
    id: 46,
    title: "Apna Aasmaan",
    category: "Mohabbat",
    lines: [
      "Teri aankhon mein apna aasmaan dekha hai,",
      "Teri muskaan mein apna jahaan dekha hai,",
      "Jo khwaab the dil mein, woh sab poore ho gaye,",
      "Teri mohabbat mein apni pehchaan dekha hai."
    ]
  },
  {
    id: 47,
    title: "Teri Taraf",
    category: "Pyaar",
    lines: [
      "Sab raaste teri taraf hi jaate hain,",
      "Sab khwaabe teri khushiyan laate hain,",
      "Jihar bhi jaoon, laut aata hoon tere paas,",
      "Teri mohabbat ke silsile mujhe bulaate hain."
    ]
  },
  {
    id: 48,
    title: "Teri Baat",
    category: "Ehsaas",
    lines: [
      "Teri baat mein meethas hai jo shehad se zyada hai,",
      "Teri awaaz mein sangeet hai jo taaron se pyaara hai,",
      "Jo cheez bhi hai is duniya mein khoobsoorat,",
      "Woh sab teri mohabbat se bhi chhota hai."
    ]
  },
  {
    id: 49,
    title: "Saari Duaa",
    category: "Dua",
    lines: [
      "Saari duaaein teri khushi maangti hain,",
      "Saari raatein teri husn ko jaagti hain,",
      "Yeh dil chaahta hai bas ek hi cheez,",
      "Teri muskaan hamesha qayam rahe, yeh duaaein maangti hain."
    ]
  },
  {
    id: 50,
    title: "Aadha Safar",
    category: "Mohabbat",
    lines: [
      "Zindagi ka aadha safar tere bina soona tha,",
      "Har khushi ka maza tere bina adhoora tha,",
      "Phir teri mohabbat mili, zindagi badal gayi,",
      "Ab tera saath hi mera poora safar hona tha."
    ]
  },
  {
    id: 51,
    title: "Gulabi Khwaab",
    category: "Khwaab",
    lines: [
      "Gulabi khwaab aankhon mein jo teri ada hai,",
      "Yeh mohabbat teri meri saari sada hai,",
      "Tere bina yeh duniya adhoori lagti hai,",
      "Teri mohabbat meri tamam muradaa hai."
    ]
  },
  {
    id: 52,
    title: "Taara Toot Ke",
    category: "Dua",
    lines: [
      "Taara toot ke guzra, maanga khuda se,",
      "Teri khushi hamesha rahe, yeh dua ki khuda se,",
      "Jo khushiaan teri aankhon mein jhilmilati hain,",
      "Woh hamesha bani rahe, yeh maanga khuda se."
    ]
  },
  {
    id: 53,
    title: "Ek Chehra",
    category: "Yaad",
    lines: [
      "Ek chehra jo dil mein roz rehta hai,",
      "Ek naam jo zubaan pe saaj rehta hai,",
      "Ek yaar jo dil ki khushi ka saamaan hai,",
      "Ek mohabbat jo hamesha kaayam rehti hai."
    ]
  },
  {
    id: 54,
    title: "Dard-e-Ishq",
    category: "Ishq",
    lines: [
      "Dard-e-ishq ko maine apnaaya hai,",
      "Teri mohabbat ko dil mein basaaya hai,",
      "Yeh dard bhi pyaara lagta hai teri wajah se,",
      "Teri yaad ne mujhe zindagi sikhaaaya hai."
    ]
  },
  {
    id: 55,
    title: "Ek Lamha",
    category: "Ehsaas",
    lines: [
      "Ek lamha tera, ek lamha mera,",
      "Is lamhe mein basta hai safar tera mera,",
      "Na koi kami na koi shikayat,",
      "Bas teri mohabbat ka silsila tera mera."
    ]
  },
  {
    id: 56,
    title: "Aaj Ka Din",
    category: "Jashn",
    lines: [
      "Aaj ka din khaas hai, teri wajah se hai,",
      "Teri janam din ki khushi meri wajah se hai,",
      "Happy Birthday Arya, aaj tujhe yeh dil kehta hai,",
      "Teri muskaan hi meri duniya, teri wajah se hai."
    ]
  },
  {
    id: 57,
    title: "Pal Do Pal",
    category: "Pyaar",
    lines: [
      "Pal do pal ka nahi, yeh mohabbat hamesha ki hai,",
      "Teri yaad ka sailaab dil mein hamesha ka hai,",
      "Roz naya rang aata hai teri mohabbat mein,",
      "Teri har baat meri, hamesha ki hai."
    ]
  },
  {
    id: 58,
    title: "Khud Ko Bhool",
    category: "Ishq",
    lines: [
      "Teri aankhon mein khud ko bhool jaata hoon,",
      "Teri muskaan mein gum ho jaata hoon,",
      "Teri har baat dil mein basa leta hoon,",
      "Teri mohabbat mein waqt bhool jaata hoon."
    ]
  },
  {
    id: 59,
    title: "Sitaaron Ki Zubaan",
    category: "Yaad",
    lines: [
      "Sitaare bhi teri mohabbat ka geet gaate hain,",
      "Raat ki fizaaon mein tera naam likhte hain,",
      "Chaand bhi teri tasveer banaata hai har raat ko,",
      "Yeh aasmaan bhi teri khushi mein jhoomte hain."
    ]
  },
  {
    id: 60,
    title: "Khuda Ki Daat",
    category: "Husn",
    lines: [
      "Khuda ne jo banai, teri sundar hasti hai,",
      "Teri nazaakat mein bhi ek khaas baat hai,",
      "Is duniya mein tu hi sab se pyaari hai,",
      "Teri mohabbat meri zindagi ki baat hai."
    ]
  },
  {
    id: 61,
    title: "Teri Ulfat",
    category: "Mohabbat",
    lines: [
      "Teri ulfat ka koi mol nahi hota,",
      "Teri mohabbat ka koi bol nahi hota,",
      "Dil se dil ka rishta hai yeh alag hi hota,",
      "Teri chaahat mein dil kabhi khaali nahi hota."
    ]
  },
  {
    id: 62,
    title: "Rang Birangi Duniya",
    category: "Pyaar",
    lines: [
      "Teri mohabbat ne rang bhara is duniya mein,",
      "Teri muskaan ne noor dala is duniya mein,",
      "Pehle sab soona soona lagta tha,",
      "Teri aahat ne bahar la di is duniya mein."
    ]
  },
  {
    id: 63,
    title: "Raat Ki Neend",
    category: "Yaad",
    lines: [
      "Raat ki neend mein bhi tera chehra aata hai,",
      "Khwaabon ki duniya mein tu hi nazar aata hai,",
      "Jaagna bhi teri yaad mein hua rehta hai,",
      "Tera sirf ek khayal hi dil ko sukoon deta hai."
    ]
  },
  {
    id: 64,
    title: "Woh Baat Jo Kehni Thi",
    category: "Ishq",
    lines: [
      "Woh baat jo kehni thi, aaj keh di,",
      "Woh muskaan jo maangni thi, aaj mil gayi,",
      "Dil ki tamam khwahishein poori ho gayin,",
      "Teri mohabbat mein jo khushi thi, aaj mil gayi."
    ]
  },
  {
    id: 65,
    title: "Teri Zindagi",
    category: "Ehsaas",
    lines: [
      "Teri zindagi mein rang hoon main,",
      "Teri muskaan mein sang hoon main,",
      "Teri khushi mein shariq hoon,",
      "Teri har dua mein umang hoon main."
    ]
  },
  {
    id: 66,
    title: "Chand Taare",
    category: "Husn",
    lines: [
      "Chaand taare sab teri baat karte hain,",
      "Aasmaan ke sitaare teri sifat karte hain,",
      "Teri khubsoorti ka koi jawaab nahi,",
      "Yeh sab milke bhi teri barabari nahi karte hain."
    ]
  },
  {
    id: 67,
    title: "Mohabbat Ka Paigaam",
    category: "Mohabbat",
    lines: [
      "Mohabbat ka paigaam bheja hai dil ne,",
      "Teri chaahat ka salaam kiya hai dil ne,",
      "Jo baat keh nahi saka zubaan se aaj,",
      "Woh baat aankhon se bayaan ki hai dil ne."
    ]
  },
  {
    id: 68,
    title: "Dil Ka Aayna",
    category: "Pyaar",
    lines: [
      "Dil ke aayane mein teri tasveer hai,",
      "Teri muskaan meri sabse badi jageer hai,",
      "Jo khushiaan chhupa ke rakhi thi dil mein,",
      "Teri ek nazar ne nikaali woh tasveer hai."
    ]
  },
  {
    id: 69,
    title: "Teri Wafa",
    category: "Wafa",
    lines: [
      "Teri wafa pe naaz karta hoon main,",
      "Teri mohabbat pe yakin rakhta hoon main,",
      "Teri ek baat se dil ko sukoon milta hai,",
      "Teri mohabbat ko dil mein basata hoon main."
    ]
  },
  {
    id: 70,
    title: "Aashiqui Yeh",
    category: "Ishq",
    lines: [
      "Aashiqui yeh hai jo roz nayi lagti hai,",
      "Teri mohabbat roz nayi hoti rehti hai,",
      "Sochta hoon kitna pyaar hai teri aankhon mein,",
      "Yeh mohabbat roz nayi raah dikhati hai."
    ]
  },
  {
    id: 71,
    title: "Sheher Teri Yaad Ka",
    category: "Yaad",
    lines: [
      "Ek sheher hai teri yaad ka jo dil mein basa hai,",
      "Ek ghar hai teri mohabbat ka, jo hamesha khila hai,",
      "Wahan jaata hoon jab bhi udaas hota hoon,",
      "Teri yaad mein hi sukoon ka dera hamisha hai."
    ]
  },
  {
    id: 72,
    title: "Teri Khushnudi",
    category: "Dua",
    lines: [
      "Teri khushnudi meri tamam duaaon mein hai,",
      "Teri khushi meri har saans ki wajah mein hai,",
      "Rabb se maangta hoon hamesha yeh ek hi cheez,",
      "Teri muskaan kaayam rahe, teri wajah mein hai."
    ]
  },
  {
    id: 73,
    title: "Phool Khilte Hain",
    category: "Husn",
    lines: [
      "Jab tu aati hai toh phool khil jaate hain,",
      "Teri aankhon se roshni bhar jaate hain,",
      "Bahar aa jaati hai teri ek muskaan se,",
      "Yeh dil bhi teri raah mein uljhe jaate hain."
    ]
  },
  {
    id: 74,
    title: "Mohabbat Nahi Badlegi",
    category: "Mohabbat",
    lines: [
      "Yeh mohabbat nahi badlegi kabhi,",
      "Teri yaad nahi mitegi kabhi,",
      "Teri aankhon ka noor jo hai dil mein basa,",
      "Woh roshni nahi bujhegi kabhi."
    ]
  },
  {
    id: 75,
    title: "Saanson Mein Tu",
    category: "Ehsaas",
    lines: [
      "Saanson mein teri khushboo basi hai,",
      "Dil mein teri tasveer chhaayi hai,",
      "Soch bhi sakta nahi teri bina,",
      "Teri mohabbat hi meri zindagi saari hai."
    ]
  },
  {
    id: 76,
    title: "Baad-e-Saba",
    category: "Ehsaas",
    lines: [
      "Baad-e-saba teri khushboo le aati hai,",
      "Subah ki roshni tera chehra dikhati hai,",
      "Har taraf teri muskaan nazar aati hai,",
      "Teri mohabbat mera dil sukoon paati hai."
    ]
  },
  {
    id: 77,
    title: "Jazbaat",
    category: "Pyaar",
    lines: [
      "Jazbaat-e-dil kuch aisa hai tere liye,",
      "Mohabbat ka yeh ehsaas khaas hai tere liye,",
      "Keh nahi sakta jo lafzon mein,",
      "Woh aankhein kehti hain, yeh khaas hai tere liye."
    ]
  },
  {
    id: 78,
    title: "Jadoo Teri Nazar Ka",
    category: "Ishq",
    lines: [
      "Jadoo teri nazar ka kya keh doon,",
      "Teri muskaan ka kya bhed keh doon,",
      "Dil dhadkane lagta hai teri aahat mein,",
      "Teri mohabbat ka kya sar keh doon."
    ]
  },
  {
    id: 79,
    title: "Waqt Ki Dastaan",
    category: "Wafa",
    lines: [
      "Waqt ne bhi maana yeh mohabbat sachchi hai,",
      "Teri yaadon ki daastan jo dil mein likhi hai,",
      "Saal guzar jaayein, teri mohabbat nahi badlegi,",
      "Teri wafa ki yeh dastaan dil mein sachchi hai."
    ]
  },
  {
    id: 80,
    title: "Tere Naam Mein",
    category: "Mohabbat",
    lines: [
      "Tere naam mein ek jaan hai meri,",
      "Tere khayal mein ek pehchaan hai meri,",
      "Jo kuch bhi hoon, tere kaaran hoon,",
      "Teri mohabbat hi meri dastaan hai meri."
    ]
  },
  {
    id: 81,
    title: "Shaam Ki Khwahish",
    category: "Khwaab",
    lines: [
      "Shaam ko yeh khwahish rehti hai,",
      "Teri aahat ki khushi rehti hai,",
      "Raat ko teri yaad aati hai,",
      "Subah bhi teri muskaan kehti hai."
    ]
  },
  {
    id: 82,
    title: "Teri Raahon Mein",
    category: "Pyaar",
    lines: [
      "Teri raahon mein chalna chahta hoon,",
      "Teri baahon mein rehna chahta hoon,",
      "Jo sapne dekhe hain aankhon ne,",
      "Woh sab tere saath jeena chahta hoon."
    ]
  },
  {
    id: 83,
    title: "Rangeen Zindagi",
    category: "Ehsaas",
    lines: [
      "Teri mohabbat ne rang diye hain zindagi ko,",
      "Teri muskaan ne noor diya hai har pal ko,",
      "Pehle sab kuch soona soona tha,",
      "Teri aane se mehek gayi hai har gali ko."
    ]
  },
  {
    id: 84,
    title: "Teri Mohabbat Mein",
    category: "Ishq",
    lines: [
      "Teri mohabbat mein jeena seekha hai,",
      "Teri aankhon mein sapna dekha hai,",
      "Teri har baat mujhe pyaari lagti hai,",
      "Teri ek nazar ne dil ka dard mitaaya hai."
    ]
  },
  {
    id: 85,
    title: "Dilnasheen",
    category: "Husn",
    lines: [
      "Dilnasheen hai tu, yeh dil kehta hai,",
      "Teri khubsoorti pe fida hai yeh kehta hai,",
      "Teri ek ada se dil jeet liya tune,",
      "Teri mohabbat mein dooba hai, yeh dil kehta hai."
    ]
  },
  {
    id: 86,
    title: "Yaadon Ka Mausam",
    category: "Yaad",
    lines: [
      "Yaadon ka mausam aaya hai phir,",
      "Teri yaad ne dil mein aag bhari hai phir,",
      "Ek pal tere bina soona lagta hai,",
      "Teri mohabbat ne dil jhalaya hai phir."
    ]
  },
  {
    id: 87,
    title: "Teri Ummeed",
    category: "Intezaar",
    lines: [
      "Teri ummeed pe jeeta hoon main,",
      "Teri muskaan pe rehta hoon main,",
      "Har mushkil mein teri raah dekhta hoon,",
      "Teri mohabbat mein jeeta hoon main."
    ]
  },
  {
    id: 88,
    title: "Dil Ka Usool",
    category: "Wafa",
    lines: [
      "Dil ka ek hi usool hai, tujhe hi chahna,",
      "Zindagi ka ek hi maasol hai, tujhe hi apna,",
      "Na koi aur, na koi doosri raah,",
      "Sirf tera hi saath, yeh dil ka iqraar hai apna."
    ]
  },
  {
    id: 89,
    title: "Nayi Subah",
    category: "Ehsaas",
    lines: [
      "Nayi subah teri muskaan se shuru hoti hai,",
      "Teri khushi se meri duniya roshni hoti hai,",
      "Tere bina yeh subah bhi sooni lagti hai,",
      "Teri aahat se hi zindagi meri shuru hoti hai."
    ]
  },
  {
    id: 90,
    title: "Teri Aankhon Mein Khwaab",
    category: "Khwaab",
    lines: [
      "Teri aankhon mein hazaaron khwaab hain,",
      "Teri muskaan mein hazar raaz hain,",
      "Main dekhta hoon jo teri aankhon mein,",
      "Woh meri zindagi ke sab naaz hain."
    ]
  },
  {
    id: 91,
    title: "Mohabbat Ki Reet",
    category: "Mohabbat",
    lines: [
      "Mohabbat ki reet yeh hai ke kuch kaho,",
      "Dil ki baat zubaan se aao,",
      "Kyun chhupao jo dil mein hai,",
      "Teri aankhon se jo baat hai, woh kehdo."
    ]
  },
  {
    id: 92,
    title: "Teri Parwah",
    category: "Pyaar",
    lines: [
      "Teri parwah karta hoon main roz,",
      "Teri khushi meri khushi hoti hai roz,",
      "Tera gham mujhe bhi dard deta hai,",
      "Teri mohabbat ka ehsaas hai roz."
    ]
  },
  {
    id: 93,
    title: "Teri Zubaan",
    category: "Ehsaas",
    lines: [
      "Teri zubaan se jo baatein nikalti hain,",
      "Woh baatein dil mein utarti hain,",
      "Teri awaaz ki meethas kya bataoon,",
      "Woh baatein dil mein roz aati hain."
    ]
  },
  {
    id: 94,
    title: "Tera Intezaar",
    category: "Intezaar",
    lines: [
      "Tera intezaar karke khush hoon main,",
      "Teri aahat pe uski aas mein hoon,",
      "Teri raah dekhna bhi pyaara lagta hai,",
      "Kyunki woh pal tera hi khas hoon."
    ]
  },
  {
    id: 95,
    title: "Haseen Lamhe",
    category: "Yaad",
    lines: [
      "Haseen lamhe guzre hain tere saath mere,",
      "Yaadein bani hain jo rehti hain paas mere,",
      "Koi pal nahi bhula jo tere saath jeya,",
      "Woh lamhe hain zindagi ke khaas mere."
    ]
  },
  {
    id: 96,
    title: "Tere Bin",
    category: "Intezaar",
    lines: [
      "Tere bin yeh dil chain nahi paata,",
      "Teri yaad ke bina yeh mann nahi gaata,",
      "Teri muskaan bina raat sooni rehti hai,",
      "Teri mohabbat ke bina kuch dil nahi bhata."
    ]
  },
  {
    id: 97,
    title: "Phir Milenge",
    category: "Mohabbat",
    lines: [
      "Phir milenge jab bhi mauqa aayega,",
      "Teri muskaan phir khushiyan laayegi,",
      "Dil ye kehta hai band aankhon se,",
      "Teri mohabbat hamesha saath aayegi."
    ]
  },
  {
    id: 98,
    title: "Teri Dunia",
    category: "Pyaar",
    lines: [
      "Teri duniya mein rehna chahta hoon,",
      "Teri raahon mein chalna chahta hoon,",
      "Jo tera sapna hai woh mera sapna hai,",
      "Teri zindagi mein hissa chahta hoon."
    ]
  },
  {
    id: 99,
    title: "Hamesha Ke Liye",
    category: "Wafa",
    lines: [
      "Hamesha ke liye saath nibhane ka waada hai,",
      "Teri har muskaan mera iradaa hai,",
      "Chaahe kuch bhi ho, tera saath nahi chodna,",
      "Teri mohabbat mera hamesha ka iraada hai."
    ]
  },
  {
    id: 100,
    title: "Arya Ko Pyaar",
    category: "Jashn",
    lines: [
      "Arya, tera janam din mubarak ho,",
      "Khushiaan barsein tujhpe, sab mubarak ho,",
      "Teri har khwaish poori ho is duniya mein,",
      "Teri muskaan hamesha rahe, sab mubarak ho."
    ]
  },
  {
    id: 101,
    title: "Teri Aahat",
    category: "Mohabbat",
    lines: [
      "Teri aahat se dil ko sukoon milta hai,",
      "Tere aane se har mausam khilta hai,",
      "Tu paas rahe toh kya kami hai zindagi mein,",
      "Tere saath har pal khoobsurat lagta hai."
    ]
  },
  {
    id: 102,
    title: "Dil Ki Raahon Par",
    category: "Ishq",
    lines: [
      "Dil ka safar bas tere naam se hai,",
      "Har raasta tera paighaam se hai,",
      "Manzil mile ya na mile is duniya mein,",
      "Mujhe ishq sirf tere mukaam se hai."
    ]
  },
  {
    id: 103,
    title: "Muskaan Teri",
    category: "Pyaar",
    lines: [
      "Muskaan teri subah ki roshni hai,",
      "Teri baaton mein ek nayi khushi hai,",
      "Jo bhi dekhe tujhe, muskura de,",
      "Tu khud mohabbat ki zindagi hai."
    ]
  },
  {
    id: 104,
    title: "Khamosh Ishq",
    category: "Ehsaas",
    lines: [
      "Khamoshiyon mein tera zikr rehta hai,",
      "Mera har ehsaas tera fikr kehta hai,",
      "Lafzon ki zaroorat nahi hoti kabhi,",
      "Dil chup rehkar bhi tera naam leta hai."
    ]
  },
  {
    id: 105,
    title: "Tere Sang",
    category: "Wafa",
    lines: [
      "Tere sang chalna hi meri raah hai,",
      "Tera haath milna meri panaah hai,",
      "Duniya chahe jitne mod dikhaaye,",
      "Tera saath hi meri asli chaah hai."
    ]
  },
  {
    id: 106,
    title: "Aankhon Ka Noor",
    category: "Husn",
    lines: [
      "Aankhon ka noor tu, chehre ki roshni tu,",
      "Meri har dua ki pehli bandagi tu,",
      "Duniya mein khoobsurat chehre bahut hain,",
      "Par mere dil ki sabse haseen khushi tu."
    ]
  },
  {
    id: 107,
    title: "Teri Yaad Ka Mausam",
    category: "Yaad",
    lines: [
      "Teri yaad ka mausam jab aata hai,",
      "Dil chupke se tera geet gaata hai,",
      "Faasle chahe kitne bhi ho darmiyaan,",
      "Tera khayal mujhe paas le aata hai."
    ]
  },
  {
    id: 108,
    title: "Mera Sukoon",
    category: "Mohabbat",
    lines: [
      "Mera sukoon teri baaton mein basa hai,",
      "Meri khushi ka raaz tere paas raha hai,",
      "Jab bhi duniya se thak jaata hoon main,",
      "Tera naam hi dil ko sambhalta hai."
    ]
  },
  {
    id: 109,
    title: "Raat Ki Dua",
    category: "Dua",
    lines: [
      "Raat ki dua mein tera naam aata hai,",
      "Chaand bhi tera chehra yaad dilaata hai,",
      "Rab se bas itni si guzarish hai meri,",
      "Tera har kal aaj se zyada muskurata hai."
    ]
  },
  {
    id: 110,
    title: "Hansi Teri Bahaar",
    category: "Jashn",
    lines: [
      "Teri hansi se mehfil saj jaati hai,",
      "Suni raahon mein bahaar aa jaati hai,",
      "Tu hanse toh lagta hai jaise,",
      "Khushiyon ki baarish ho jaati hai."
    ]
  },
  {
    id: 111,
    title: "Dil Ki Kitaab",
    category: "Ishq",
    lines: [
      "Dil ki kitaab ka har safha tera hai,",
      "Meri kahaani ka har lafz tera hai,",
      "Jo kuch bhi likha hai naseeb ne mera,",
      "Usmein sabse haseen hissa tera hai."
    ]
  },
  {
    id: 112,
    title: "Tere Khwaab",
    category: "Khwaab",
    lines: [
      "Tere khwaab aankhon mein sajaaye hain,",
      "Tere rang dil mein basaaye hain,",
      "Neend aaye ya na aaye raaton ko,",
      "Humne toh tere sapne apnaaye hain."
    ]
  },
  {
    id: 113,
    title: "Pehli Baarish",
    category: "Pyaar",
    lines: [
      "Pehli baarish ki khushboo jaisi tu,",
      "Dil ko chhoo jaane wali dhun jaisi tu,",
      "Mausam toh har saal badalte hain,",
      "Mere liye hamesha nayi si tu."
    ]
  },
  {
    id: 114,
    title: "Intezaar Tera",
    category: "Intezaar",
    lines: [
      "Tera intezaar bhi ek ibaadat hai,",
      "Teri raah dekhna meri aadat hai,",
      "Tu aaye toh waqt tham sa jaata hai,",
      "Tere bina har ghadi ek shikaayat hai."
    ]
  },
  {
    id: 115,
    title: "Nazron Ka Vaada",
    category: "Wafa",
    lines: [
      "Nazron ne nazron se vaada kar liya,",
      "Dil ne tujhe apna aadha kar liya,",
      "Ab duniya se kya maangenge hum,",
      "Jab tujhko apni dua bana liya."
    ]
  },
  {
    id: 116,
    title: "Chaand Se Pyaari",
    category: "Husn",
    lines: [
      "Chaand se poocha teri misaal kahan hai,",
      "Bola tere jaisa noor kahan hai,",
      "Raat toh meri roshni se chamakti hai,",
      "Par Arya jaisi roshni kahan hai."
    ]
  },
  {
    id: 117,
    title: "Teri Baaton Ka Jaadu",
    category: "Ehsaas",
    lines: [
      "Teri baaton ka jaadu chalta rehta hai,",
      "Dil tera zikr karta rehta hai,",
      "Ek chhoti si muskaan teri,",
      "Mera poora din badalta rehta hai."
    ]
  },
  {
    id: 118,
    title: "Saath Tera",
    category: "Wafa",
    lines: [
      "Saath tera mile toh darr kaisa,",
      "Teri baahon mein safar kaisa,",
      "Jis raah pe tu mere sang chale,",
      "Us raah ka phir patthar kaisa."
    ]
  },
  {
    id: 119,
    title: "Ishq Ka Rang",
    category: "Mohabbat",
    lines: [
      "Mohabbat ka rang tujhse gehra hai,",
      "Tere bina har rang adhoora hai,",
      "Jitna tujhe dekhta hoon utna lagta hai,",
      "Dil ne tujhe pehle bhi zaroor chaha hai."
    ]
  },
  {
    id: 120,
    title: "Teri Ek Nazar",
    category: "Ishq",
    lines: [
      "Teri ek nazar ne kamaal kar diya,",
      "Mere bechain dil ko sambhaal diya,",
      "Jo baat koi lafz na keh saka,",
      "Teri aankhon ne woh sawaal kar diya."
    ]
  },
  {
    id: 121,
    title: "Khushiyon Ka Ghar",
    category: "Jashn",
    lines: [
      "Tere aane se khushiyon ka ghar hua,",
      "Mera har kal thoda behtar hua,",
      "Tujhe paakar samjha maine,",
      "Pyaar se badhkar koi tohfa nahi hua."
    ]
  },
  {
    id: 122,
    title: "Mann Ki Roshni",
    category: "Dua",
    lines: [
      "Mann ki roshni ban kar tu aayi,",
      "Sookhi aankhon mein baarish laayi,",
      "Rab se kya maangta phir main,",
      "Jab usne mujhe tujhse milwaayi."
    ]
  },
  {
    id: 123,
    title: "Do Dil Ek Dhadkan",
    category: "Pyaar",
    lines: [
      "Do dil hain par dhadkan ek si hai,",
      "Do rahein hain par manzil ek si hai,",
      "Duniya chahe alag samjhe humein,",
      "Hamari mohabbat ki dhun ek si hai."
    ]
  },
  {
    id: 124,
    title: "Yaadon Ka Sandook",
    category: "Yaad",
    lines: [
      "Yaadon ka sandook dil mein sambhala hai,",
      "Har pal tera pyaar ujala hai,",
      "Jab bhi tanha hota hai yeh dil,",
      "Teri yaadon ne mujhe phir sambhala hai."
    ]
  },
  {
    id: 125,
    title: "Tere Naam Ki Mehndi",
    category: "Wafa",
    lines: [
      "Tere naam ki mehndi dil pe rachi hai,",
      "Teri mohabbat saanson mein bachi hai,",
      "Mitaana chaahun bhi toh kaise mita doon,",
      "Tu meri rooh ke har rang mein basi hai."
    ]
  },
  {
    id: 126,
    title: "Aasmaan Se Aage",
    category: "Khwaab",
    lines: [
      "Aasmaan se aage tera sapna hai,",
      "Har sitara bhi tera apna hai,",
      "Tu bas hausla rakhkar chalti reh,",
      "Tere liye poora jahaan apna hai."
    ]
  },
  {
    id: 127,
    title: "Dil Ka Mehmaan",
    category: "Mohabbat",
    lines: [
      "Dil ka mehmaan nahi, tu ghar ban gayi,",
      "Meri har dhun ki tu sur ban gayi,",
      "Pehle zindagi bas guzarti thi,",
      "Tere baad zindagi safar ban gayi."
    ]
  },
  {
    id: 128,
    title: "Teri Saadgi",
    category: "Husn",
    lines: [
      "Teri saadgi hi tera gehna hai,",
      "Tera dil sabse haseen kehna hai,",
      "Chehre ki chamak toh dhal jaayegi,",
      "Tera achha dil hamesha rehna hai."
    ]
  },
  {
    id: 129,
    title: "Akelepan Ka Ilaaj",
    category: "Yaad",
    lines: [
      "Akelepan ka ilaaj teri baat hai,",
      "Meri tanha raaton ki tu saugaat hai,",
      "Door hokar bhi paas lagti hai tu,",
      "Teri yaad hi meri mulaqaat hai."
    ]
  },
  {
    id: 130,
    title: "Duaon Ka Asar",
    category: "Dua",
    lines: [
      "Duaon ka asar tujh tak pahunchta rahe,",
      "Tera chehra hamesha hansta rahe,",
      "Jitni khushiyan duniya mein hain saari,",
      "Tere kadmon mein aakar rukti rahe."
    ]
  },
  {
    id: 131,
    title: "Tere Qareeb",
    category: "Intezaar",
    lines: [
      "Tere qareeb aane ki chaahat hai,",
      "Dil mein bas teri hi aahat hai,",
      "Faasla chahe duniya jitna rakhe,",
      "Rooh ko teri rooh ki aadat hai."
    ]
  },
  {
    id: 132,
    title: "Pyaar Ki Zubaan",
    category: "Ehsaas",
    lines: [
      "Pyaar ki zubaan aankhon mein hoti hai,",
      "Sachchi baat har saanson mein hoti hai,",
      "Jise samajh le bina kahe koi,",
      "Wahi mohabbat dil ke paas hoti hai."
    ]
  },
  {
    id: 133,
    title: "Teri Khushi",
    category: "Wafa",
    lines: [
      "Teri khushi meri zimmedaari hai,",
      "Teri hansi meri sabse pyaari hai,",
      "Tu bas muskurati reh Arya,",
      "Meri duniya isi mein saari hai."
    ]
  },
  {
    id: 134,
    title: "Gulab Sa Dil",
    category: "Pyaar",
    lines: [
      "Gulab sa dil tera mehka rahe,",
      "Har khwaab tera sada chehka rahe,",
      "Kaanton se bachaye tujhe meri dua,",
      "Tera har din mohabbat se behka rahe."
    ]
  },
  {
    id: 135,
    title: "Teri Chup Mein",
    category: "Ehsaas",
    lines: [
      "Teri chup mein bhi paighaam milta hai,",
      "Tere dard ka mujhe naam milta hai,",
      "Tu kuch na kahe phir bhi jaan loon,",
      "Teri aankhon se salaam milta hai."
    ]
  },
  {
    id: 136,
    title: "Ek Tera Naam",
    category: "Ishq",
    lines: [
      "Ek tera naam labon pe saja hai,",
      "Jaise chaand raat mein chhupa hai,",
      "Duniya kehti hai ishq mushkil hai,",
      "Mera dil kehta hai tu mila hai."
    ]
  },
  {
    id: 137,
    title: "Saanson Ki Khushboo",
    category: "Mohabbat",
    lines: [
      "Saanson ki khushboo mein tu ghuli hai,",
      "Meri har dhadkan tujhse judi hai,",
      "Jab tak yeh dil dhadakta rahega,",
      "Tab tak mohabbat meri zinda rahegi."
    ]
  },
  {
    id: 138,
    title: "Aaj Bhi Wahi",
    category: "Yaad",
    lines: [
      "Aaj bhi wahi pehla ehsaas hai,",
      "Aaj bhi tera dil ke paas hai,",
      "Waqt guzra, mausam badle bahut,",
      "Par tu aaj bhi meri khaas hai."
    ]
  },
  {
    id: 139,
    title: "Tera Khayal",
    category: "Khwaab",
    lines: [
      "Tera khayal raaton ko jagata hai,",
      "Phir meethi neend bhi de jaata hai,",
      "Tu sapna hai ya sach hai mera,",
      "Dil har baar tujhe hi paata hai."
    ]
  },
  {
    id: 140,
    title: "Janamdin Ki Roshni",
    category: "Jashn",
    lines: [
      "Janamdin ki roshni tere sang rahe,",
      "Khushiyon ka rang tere ang-ang rahe,",
      "Arya, teri har subah phoolon si ho,",
      "Aur har raat duaon ke sang rahe."
    ]
  },
  {
    id: 141,
    title: "Tere Liye",
    category: "Wafa",
    lines: [
      "Tere liye har mushkil aasaan kar doon,",
      "Tere gham ko apni jaan kar loon,",
      "Tu bas ek baar muskura de,",
      "Main apni duniya tere naam kar doon."
    ]
  },
  {
    id: 142,
    title: "Sitaron Ki Mehfil",
    category: "Husn",
    lines: [
      "Sitaron ki mehfil mein tera zikr hua,",
      "Chaand bhi tere noor se fikr hua,",
      "Usne poocha kaun hai itni haseen,",
      "Maine kaha mera dil ka zikr hua."
    ]
  },
  {
    id: 143,
    title: "Dil Ki Baarish",
    category: "Pyaar",
    lines: [
      "Dil ki baarish mein bheegta raha,",
      "Tere khayalon ko seenta raha,",
      "Tu mili toh samjha maine,",
      "Ishq kyun har dard ko jeeta raha."
    ]
  },
  {
    id: 144,
    title: "Meri Aarzoo",
    category: "Intezaar",
    lines: [
      "Meri aarzoo ka naam tu hai,",
      "Meri har subah ki shaam tu hai,",
      "Jitni bhi duaen maangi maine,",
      "Un sab ka haseen anjaam tu hai."
    ]
  },
  {
    id: 145,
    title: "Tere Kadmon Mein",
    category: "Dua",
    lines: [
      "Tere kadmon mein khushiyan bichha doon,",
      "Tere dard ko dil se mita doon,",
      "Rab agar pooche meri khwaahish,",
      "Main bas tera naam bata doon."
    ]
  },
  {
    id: 146,
    title: "Rishton Ka Noor",
    category: "Wafa",
    lines: [
      "Rishton ka noor tere pyaar se hai,",
      "Meri duniya tere ikraar se hai,",
      "Log poochte hain jeene ki wajah,",
      "Mera jawab tere aitbaar se hai."
    ]
  },
  {
    id: 147,
    title: "Teri Fikr",
    category: "Ehsaas",
    lines: [
      "Teri fikr dil se jaati nahi,",
      "Teri tasveer aankhon se jaati nahi,",
      "Chahe kitna bhi busy rahe yeh dil,",
      "Teri yaad kabhi aati nahi, jaati nahi."
    ]
  },
  {
    id: 148,
    title: "Mohabbat Ka Safar",
    category: "Mohabbat",
    lines: [
      "Mohabbat ka safar suhana rahe,",
      "Tera mera saath puraana rahe,",
      "Har mod par haath thaame rakhna,",
      "Dil ko bas tera hi thikaana rahe."
    ]
  },
  {
    id: 149,
    title: "Aakhri Saans Tak",
    category: "Ishq",
    lines: [
      "Aakhri saans tak tera saath rahe,",
      "Tere naam ka dil mein jazbaat rahe,",
      "Zindagi khatam ho jaaye agar,",
      "Mohabbat phir bhi mere baad rahe."
    ]
  },
  {
    id: 150,
    title: "Arya Meri Dua",
    category: "Dua",
    lines: [
      "Arya, tu meri sabse pyaari dua hai,",
      "Tere bin har khushi adhoori si hua hai,",
      "Rab se bas itna maanga hai maine,",
      "Tera har janamdin khushiyon se bhara hua hai."
    ]
  },
  {
    id: 151,
    title: "Dil Ka Ujala",
    category: "Mohabbat",
    lines: [
      "Teri mohabbat se dil roshan rahe,",
      "Har pal tera hi madhur sparsh rahe,",
      "Duniya chahe badalti rahe,",
      "Mera dil bas tera ghar rahe."
    ]
  },
  {
    id: 152,
    title: "Ishq Ki Dhadkan",
    category: "Ishq",
    lines: [
      "Ishq ki dhadkan tu ban gayi,",
      "Meri khamoshi ki dhun ban gayi,",
      "Jis pal se dekha hai tujhko,",
      "Zindagi meri ghazal ban gayi."
    ]
  },
  {
    id: 153,
    title: "Tera Noor",
    category: "Husn",
    lines: [
      "Tera noor subah sa pyara lage,",
      "Tera chehra chaand se nyara lage,",
      "Jab tu saamne aa jaaye Arya,",
      "Har manzar adhura saara lage."
    ]
  },
  {
    id: 154,
    title: "Pyaar Ki Chitthi",
    category: "Pyaar",
    lines: [
      "Dil ne likhi hai pyaar ki chitthi,",
      "Har lafz mein hai teri hi mitti,",
      "Tu padh le toh baat ban jaaye,",
      "Meri duniya tujhse saj jaaye."
    ]
  },
  {
    id: 155,
    title: "Yaadon Ka Shehar",
    category: "Yaad",
    lines: [
      "Yaadon ka shehar basa rakha hai,",
      "Har gali mein tujhe saja rakha hai,",
      "Jab bhi tanha hota hai yeh dil,",
      "Tera naam hi pata rakha hai."
    ]
  },
  {
    id: 156,
    title: "Ehsaas Tera",
    category: "Ehsaas",
    lines: [
      "Tera ehsaas hawa sa chhoo jaata hai,",
      "Sookha dil bhi phool banaata hai,",
      "Tu paas na ho phir bhi Arya,",
      "Tera pyaar saath nibhaata hai."
    ]
  },
  {
    id: 157,
    title: "Intezaar Ka Mausam",
    category: "Intezaar",
    lines: [
      "Intezaar ka mausam dhalta nahi,",
      "Dil tera naam lena bhoolta nahi,",
      "Ek mulaqat ki aas mein,",
      "Yeh chaand bhi raat bhar sota nahi."
    ]
  },
  {
    id: 158,
    title: "Wafa Ka Vaada",
    category: "Wafa",
    lines: [
      "Wafa ka vaada nibhaate rahenge,",
      "Tere kadmon mein phool sajaate rahenge,",
      "Raaste chahe mushkil ho kitne,",
      "Hum tera haath thaame jaate rahenge."
    ]
  },
  {
    id: 159,
    title: "Jashn Tera",
    category: "Jashn",
    lines: [
      "Tera janamdin jashn bana rahe,",
      "Har khushi tere sang chala rahe,",
      "Arya, teri hansi ke aage,",
      "Har sitara halka sa lage."
    ]
  },
  {
    id: 160,
    title: "Duaon Mein Tu",
    category: "Dua",
    lines: [
      "Meri duaon mein tu rehti hai,",
      "Meri saanson mein tu behti hai,",
      "Rab se maangu kya aur main,",
      "Meri har khwahish tu kehti hai."
    ]
  },
  {
    id: 161,
    title: "Khwaab Saath Tere",
    category: "Khwaab",
    lines: [
      "Khwaab saath tere sajaana hai,",
      "Har sapna sach banaana hai,",
      "Teri aankhon ki roshni lekar,",
      "Apna kal bhi sajaana hai."
    ]
  },
  {
    id: 162,
    title: "Mohabbat Ki Mehek",
    category: "Mohabbat",
    lines: [
      "Mohabbat ka rang gehra hua,",
      "Tera naam dil par thehra hua,",
      "Jitna tujhe socha maine,",
      "Utna hi dil tera hua."
    ]
  },
  {
    id: 163,
    title: "Tere Ishq Mein",
    category: "Ishq",
    lines: [
      "Tere ishq mein khud ko paaya hai,",
      "Har gham ko hans kar bhulaya hai,",
      "Tu jo mili toh samjha dil ne,",
      "Pyaar ne jeena sikhaaya hai."
    ]
  },
  {
    id: 164,
    title: "Chaand Bhi Sharmaaye",
    category: "Husn",
    lines: [
      "Tujhe dekhe toh chaand sharmaaye,",
      "Teri zulfon mein raat samaaye,",
      "Arya, tera husn likhne ko,",
      "Har lafz khud ko kam paaye."
    ]
  },
  {
    id: 165,
    title: "Tera Saath Kaafi Hai",
    category: "Pyaar",
    lines: [
      "Duniya ki daulat kya chahiye,",
      "Tera saath hi kaafi hai,",
      "Har raah suhaani ho jaati,",
      "Jab tu mere saath chalti hai."
    ]
  },
  {
    id: 166,
    title: "Raaton Ki Yaad",
    category: "Yaad",
    lines: [
      "Raaton ki yaad jagati hai,",
      "Teri baat hansaati hai,",
      "Aankhon ko neend aaye na aaye,",
      "Teri tasveer sulati hai."
    ]
  },
  {
    id: 167,
    title: "Dil Ka Ehsaas",
    category: "Ehsaas",
    lines: [
      "Dil ka ehsaas keh nahi paata,",
      "Tujhse door reh nahi paata,",
      "Tu ek baar muskura de agar,",
      "Yeh dil phir kuch seh nahi paata."
    ]
  },
  {
    id: 168,
    title: "Mulaqat Ki Aas",
    category: "Intezaar",
    lines: [
      "Mulaqat ki aas lagaaye baithe hain,",
      "Teri tasveer sajaaye baithe hain,",
      "Tu aayegi ek din paas mere,",
      "Isi umeed mein muskuraaye baithe hain."
    ]
  },
  {
    id: 169,
    title: "Saath Nibhaana",
    category: "Wafa",
    lines: [
      "Saath nibhaana bas itna sa hai,",
      "Tu mera aur main tera sa hai,",
      "Duniya jo bhi kahe humse,",
      "Dil ko tera hi bharosa sa hai."
    ]
  },
  {
    id: 170,
    title: "Khushiyon Ka Din",
    category: "Jashn",
    lines: [
      "Aaj khushiyon ka din aaya hai,",
      "Tera janamdin rang laaya hai,",
      "Har dua tere naam likhi,",
      "Har pal ne tujhe sajaaya hai."
    ]
  },
  {
    id: 171,
    title: "Rab Se Bas Tu",
    category: "Dua",
    lines: [
      "Rab se bas tera naam maanga,",
      "Tere liye har aaraam maanga,",
      "Meri duniya tujhmein basi hai,",
      "Tujhko har subah-o-shaam maanga."
    ]
  },
  {
    id: 172,
    title: "Sapnon Ka Ghar",
    category: "Khwaab",
    lines: [
      "Sapnon ka ghar banaayenge,",
      "Usmein pyaar ke deep jalaayenge,",
      "Tu hogi meri har khushi mein,",
      "Hum milkar duniya sajaayenge."
    ]
  },
  {
    id: 173,
    title: "Teri Aadat",
    category: "Mohabbat",
    lines: [
      "Teri aadat si ho gayi hai,",
      "Har khushi tujhse judi hai,",
      "Din toh duniya ke saath guzarta,",
      "Raat teri baaton mein kati hai."
    ]
  },
  {
    id: 174,
    title: "Ishq Ka Safina",
    category: "Ishq",
    lines: [
      "Ishq ka safina le kar nikle,",
      "Tere kinaare aa kar thehre,",
      "Toofaan bhi ab darrte hain humse,",
      "Jab tu mere saath ho mere."
    ]
  },
  {
    id: 175,
    title: "Haseen Ada",
    category: "Husn",
    lines: [
      "Teri haseen ada kya kehna,",
      "Tere jaisa koi nahi rehna,",
      "Tu jo sajti hai saamne mere,",
      "Chaand ko bhi padta hai sehna."
    ]
  },
  {
    id: 176,
    title: "Pyaar Ka Ghar",
    category: "Pyaar",
    lines: [
      "Pyaar ka ghar banaaya dil mein,",
      "Tera naam sajaaya dil mein,",
      "Ab jo bhi aaye raahon mein,",
      "Tujhko hi paaya dil mein."
    ]
  },
  {
    id: 177,
    title: "Purani Si Yaad",
    category: "Yaad",
    lines: [
      "Purani si yaad nayi lagti hai,",
      "Teri har baat bhali lagti hai,",
      "Waqt badla, duniya badli,",
      "Teri mohabbat wahi lagti hai."
    ]
  },
  {
    id: 178,
    title: "Teri Khamoshi",
    category: "Ehsaas",
    lines: [
      "Teri khamoshi bhi baat karti hai,",
      "Dil se dil ki mulaqat karti hai,",
      "Tu kuch na kahe phir bhi Arya,",
      "Teri aankh har baat karti hai."
    ]
  },
  {
    id: 179,
    title: "Dooriyon Ka Pal",
    category: "Intezaar",
    lines: [
      "Dooriyon ka pal guzar jaayega,",
      "Tera chehra phir nazar aayega,",
      "Dil ko hai poora yakeen mera,",
      "Tu laut kar mere paas aayega."
    ]
  },
  {
    id: 180,
    title: "Dil Se Wafa",
    category: "Wafa",
    lines: [
      "Dil se wafa karte rahenge,",
      "Tera zikr sada karte rahenge,",
      "Chahe mile duniya ki khamoshi,",
      "Hum tujhse hi sada baat karenge."
    ]
  },
  {
    id: 181,
    title: "Rangon Ki Raat",
    category: "Jashn",
    lines: [
      "Rangon ki raat sajaayi hai,",
      "Tere liye mehfil lagaayi hai,",
      "Arya, teri ek muskaan ne,",
      "Har khushi mere ghar bulaayi hai."
    ]
  },
  {
    id: 182,
    title: "Duaon Ki Roshni",
    category: "Dua",
    lines: [
      "Duaon ka asar tu ban gayi,",
      "Meri rooh ka safar tu ban gayi,",
      "Jo maanga tha chupke Rab se,",
      "Woh meri haseen khabar tu ban gayi."
    ]
  },
  {
    id: 183,
    title: "Khwaab Mein Aana",
    category: "Khwaab",
    lines: [
      "Khwaab mein aana tera achha lagta hai,",
      "Dil ko samjhaana tera achha lagta hai,",
      "Neend khule toh afsos nahi hota,",
      "Tujhko phir paana achha lagta hai."
    ]
  },
  {
    id: 184,
    title: "Mohabbat Ka Gharana",
    category: "Mohabbat",
    lines: [
      "Mohabbat ka gharana tu hai,",
      "Meri har dua ka tara tu hai,",
      "Duniya mein sabse pyaara jo,",
      "Mera woh nazara tu hai."
    ]
  },
  {
    id: 185,
    title: "Tere Naam Ka Nasha",
    category: "Ishq",
    lines: [
      "Tere naam ka nasha chadha hai,",
      "Dil ne tujhko hi sada padha hai,",
      "Jo bhi poocha haal mera,",
      "Maine tera naam hi kaha hai."
    ]
  },
  {
    id: 186,
    title: "Noor Se Roshan",
    category: "Husn",
    lines: [
      "Noor se roshan tera chehra,",
      "Tujh bin adhura har ek savera,",
      "Teri nazar jo pad jaaye mujh par,",
      "Khud ko samjhun main sabse gehra."
    ]
  },
  {
    id: 187,
    title: "Pyaar Ka Mausam",
    category: "Pyaar",
    lines: [
      "Pyaar ka mausam chhaaya hai,",
      "Tera khayal saath laaya hai,",
      "Har patta, har phool keh raha,",
      "Dil ne tujhe apna banaaya hai."
    ]
  },
  {
    id: 188,
    title: "Yaad Teri Aati Hai",
    category: "Yaad",
    lines: [
      "Yaad teri aati hai toh muskuraata hoon,",
      "Tere khayalon mein kho jaata hoon,",
      "Log samajhte hain khush hoon yunhi,",
      "Main toh bas tujhe yaad karta hoon."
    ]
  },
  {
    id: 189,
    title: "Tere Paas",
    category: "Ehsaas",
    lines: [
      "Tere paas hone ka ehsaas rahe,",
      "Meri aankhon mein tera vishwas rahe,",
      "Faasle chahe jitne bhi ho,",
      "Dil mein tera hi nivaas rahe."
    ]
  },
  {
    id: 190,
    title: "Intezaar Ki Ghadi",
    category: "Intezaar",
    lines: [
      "Intezaar ki ghadi lambi sahi,",
      "Tere milne ki khushi kam nahi,",
      "Har tik-tik keh rahi mujhse,",
      "Tu door sahi, par juda nahi."
    ]
  },
  {
    id: 191,
    title: "Hamesha Tera",
    category: "Wafa",
    lines: [
      "Hamesha tera rehna hai,",
      "Tere sang hi toh kehna hai,",
      "Dil ke saare raaz Arya,",
      "Tere saamne hi kehna hai."
    ]
  },
  {
    id: 192,
    title: "Teri Muskaan Ka Jashn",
    category: "Jashn",
    lines: [
      "Teri muskaan ka jashn manaayen,",
      "Har pal tujhe phool sajaayen,",
      "Tera janamdin aaye jab bhi,",
      "Hum saari duniya roshan kar jaayen."
    ]
  },
  {
    id: 193,
    title: "Meri Har Dua",
    category: "Dua",
    lines: [
      "Meri har dua tera naam kahe,",
      "Teri khushi ko apna inaam kahe,",
      "Tu sada rahe khush Arya,",
      "Dil bas itna subah-o-shaam kahe."
    ]
  },
  {
    id: 194,
    title: "Sapno Ki Rani",
    category: "Khwaab",
    lines: [
      "Sapno ki rani tu hi toh hai,",
      "Meri kahaani tu hi toh hai,",
      "Jitne bhi khwaab aankhon mein,",
      "Unki nishaani tu hi toh hai."
    ]
  },
  {
    id: 195,
    title: "Tera Naam Kaafi Hai",
    category: "Mohabbat",
    lines: [
      "Tera naam kaafi hai jeene ko,",
      "Tera pyaar kaafi hai peene ko,",
      "Duniya chahe kuch bhi de de,",
      "Tu kaafi hai dil ke seene ko."
    ]
  },
  {
    id: 196,
    title: "Ishq Ka Rang Laal",
    category: "Ishq",
    lines: [
      "Ishq ka rang laal hua hai,",
      "Tere naam se kamaal hua hai,",
      "Dil jo pehle tanha tha mera,",
      "Ab woh tera sawaal hua hai."
    ]
  },
  {
    id: 197,
    title: "Nazar Ka Sitara",
    category: "Husn",
    lines: [
      "Aankhon ka noor tujhse hai,",
      "Dil ka suroor tujhse hai,",
      "Tujhko dekhe bina Arya,",
      "Har pal majboor tujhse hai."
    ]
  },
  {
    id: 198,
    title: "Dil Tujhse Juda Nahi",
    category: "Pyaar",
    lines: [
      "Dil tujhse juda nahi hota,",
      "Pyaar kabhi khafa nahi hota,",
      "Tu jo mile toh har dard,",
      "Dard nahi, dua hi hota."
    ]
  },
  {
    id: 199,
    title: "Yaadon Ki Khushboo",
    category: "Yaad",
    lines: [
      "Yaadon ki khushboo reh jaati hai,",
      "Teri baat dil ko keh jaati hai,",
      "Waqt bhale sab le jaaye,",
      "Mohabbat phir bhi reh jaati hai."
    ]
  },
  {
    id: 200,
    title: "Do Sau Alfaaz",
    category: "Dua",
    lines: [
      "Do sau alfaaz bhi kam pad jaate,",
      "Jab tere husn ke geet sunaate,",
      "Arya, meri har dua yahi hai,",
      "Tere janamdin har saal muskaate."
    ]
  }
];

export const shayariList: Shayari[] = [
  ...originalShayariList,
  ...createExtendedShayari(originalShayariList.map((shayari) => shayari.title)),
];
