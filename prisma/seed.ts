/* Seed: ~15 masters and 20 jobs in Armenian, with jobs in every state.
 * Every job is driven through the real services, so the seed itself proves the state machine
 * and the database triggers accept the normal flows.
 *
 * Run on an empty database:  npm run db:seed
 * Start over (drops everything): npm run db:reset
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AreaType, Category, Timing } from "@prisma/client";
import type { Caller, Viewer } from "../src/server/actors";
import { prisma } from "../src/server/db";
import { editAgreement, signAgreement } from "../src/server/services/agreement";
import { backOut, pickBid, placeBid } from "../src/server/services/bids";
import { cancelJob, postJob, setHidden } from "../src/server/services/jobs";
import { confirmCash, markCashPaid, payOnline } from "../src/server/services/payments";
import { leaveReview, sendMessage, upsertMasterProfile } from "../src/server/services/social";
import { addAddendum, confirmDone, decideExtra, markFinished, proposeExtra, raiseIssue } from "../src/server/services/work";

// ─── placeholder photos: a tile-grid SVG per category, in muted stone tones ──
const HUE: Record<Category, number> = {
  TILING: 205, PAINTING: 28, PLUMBING: 190, ELECTRICAL: 46, DRYWALL: 222,
  FLOORING: 30, WINDOWS_DOORS: 175, DEMOLITION: 8, FULL_RENOVATION: 262,
};
function writePlaceholders() {
  const dir = path.join(process.cwd(), "public", "seed");
  mkdirSync(dir, { recursive: true });
  for (const [cat, h] of Object.entries(HUE)) {
    for (const v of [0, 1, 2]) {
      const g = [28, 36, 22][v];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h} 18% ${78 - v * 4}%)"/><stop offset="1" stop-color="hsl(${h} 14% ${60 - v * 4}%)"/></linearGradient><pattern id="t" width="${g}" height="${g}" patternUnits="userSpaceOnUse"><path d="M${g} 0H0V${g}" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="2"/></pattern></defs><rect width="640" height="480" fill="url(#b)"/><rect width="640" height="480" fill="url(#t)"/></svg>`;
      writeFileSync(path.join(dir, `${cat.toLowerCase()}-${v}.svg`), svg);
    }
  }
}
const photo = (cat: Category, v = 0) => `/seed/${cat.toLowerCase()}-${v % 3}.svg`;

// ─── people ───────────────────────────────────────────────────────────────
const CLIENTS = [
  ["+37491100001", "Անի Սարգսյան", "hy"],
  ["+37493100002", "Լիլիթ Հովհաննիսյան", "hy"],
  ["+37477100003", "Նարեկ Վարդանյան", "ru"],
  ["+37498100004", "Մարիամ Ղազարյան", "hy"],
  ["+37494100005", "Արմեն Բաբայան", "ru"],
  ["+37455100006", "Sarah Mitchell", "en"],
] as const;

type M = [phone: string, name: string, cats: Category[], years: number, districts: string[], verified: boolean, bio: string];
const MASTERS: M[] = [
  ["+37499200001", "Արամ Պետրոսյան", ["TILING", "PLUMBING", "FULL_RENOVATION"], 12, ["kentron", "arabkir", "ajapnyak", "davtashen", "malatia_sebastia"], true, "Լոգարաններ և խոհանոցներ՝ բանալին ձեռքին։ Աշխատում եմ իմ թիմով, ժամկետները պահում եմ։"],
  ["+37491200002", "Գոռ Հակոբյան", ["ELECTRICAL"], 9, ["kentron", "nor_nork", "avan", "kanaker_zeytun", "davtashen"], true, "Էլեկտրական ցանցի ամբողջական փոխարինում, վահանակներ, լուսավորություն։"],
  ["+37493200003", "Սամվել Մարտիրոսյան", ["PLUMBING"], 15, ["davtashen", "arabkir", "ajapnyak"], true, "Սանտեխնիկա, ջեռուցում, կաթսաների տեղադրում։ Շտապ կանչեր նույն օրը։"],
  ["+37477200004", "Արթուր Գրիգորյան", ["PAINTING", "DRYWALL"], 7, ["kentron", "shengavit", "erebuni", "malatia_sebastia"], true, "Պատերի հարթեցում, ներկում, դեկորատիվ ծեփ։"],
  ["+37498200005", "Տիգրան Սարգսյան", ["FULL_RENOVATION", "DEMOLITION", "DRYWALL"], 20, ["kentron", "arabkir", "ajapnyak", "davtashen", "malatia_sebastia", "shengavit", "nor_nork", "erebuni", "avan"], true, "20 տարի վերանորոգման ոլորտում։ Նախագծից մինչև վերջնական մաքրում։"],
  ["+37494200006", "Կարեն Ավետիսյան", ["FLOORING", "TILING"], 11, ["nor_nork", "nork_marash", "avan", "kentron", "arabkir"], true, "Լամինատ, մանրահատակ, սալիկ։ Հատակի հարթեցում։"],
  ["+37495200007", "Վահե Մկրտչյան", ["WINDOWS_DOORS"], 8, ["arabkir", "kentron", "davtashen"], false, "Մետաղապլաստե պատուհաններ և դռներ, տեղադրում և կարգավորում։"],
  ["+37499200008", "Դավիթ Խաչատրյան", ["DEMOLITION"], 6, ["shengavit", "erebuni", "nubarashen"], true, "Քանդման աշխատանքներ և աղբի դուրսբերում։"],
  ["+37493200009", "Հայկ Առաքելյան", ["TILING", "FLOORING"], 5, ["gyumri"], true, "Սալիկապատում Գյումրիում և շրջակայքում։"],
  ["+37491200010", "Էդգար Մանուկյան", ["ELECTRICAL", "PLUMBING"], 10, ["vanadzor"], false, "Էլեկտրիկ և սանտեխնիկ Վանաձորում։"],
  ["+37477200011", "Լևոն Սահակյան", ["PAINTING"], 4, ["ajapnyak", "davtashen", "arabkir"], true, "Բնակարանների ներկում, արագ և մաքուր։"],
  ["+37498200012", "Վարդան Հարությունյան", ["DRYWALL", "FULL_RENOVATION"], 14, ["avan", "kanaker_zeytun", "nor_nork", "nork_marash", "kentron"], true, "Գիպսաստվարաթղթե կոնստրուկցիաներ, առաստաղներ, միջնապատեր։"],
  ["+37494200013", "Սերգեյ Գևորգյան", ["WINDOWS_DOORS", "DRYWALL"], 9, ["malatia_sebastia", "shengavit", "kentron"], true, "Դռներ, պատուհաններ, թեքություններ։"],
  ["+37495200014", "Ռուբեն Ալեքսանյան", ["FLOORING"], 13, ["kentron", "arabkir", "malatia_sebastia", "ajapnyak"], true, "Մանրահատակի տեղադրում և վերականգնում։"],
  ["+37499200015", "Հովհաննես Նազարյան", ["ELECTRICAL"], 3, ["abovyan", "avan", "nor_nork"], false, "Էլեկտրիկ Աբովյանում և Երևանի հյուսիսում։"],
];

async function main() {
  if ((await prisma.user.count()) > 0) {
    console.log("Database already has users; skipping seed. Use `npm run db:reset` to start over.");
    return;
  }
  writePlaceholders();

  const client: Viewer[] = [];
  for (const [phone, name, locale] of CLIENTS) {
    const u = await prisma.user.create({ data: { phone, name, locale } });
    client.push({ userId: u.id, masterId: null });
  }
  const master: Viewer[] = [];
  for (const [phone, name, cats, years, districts, verified, bio] of MASTERS) {
    const u = await prisma.user.create({ data: { phone, name, locale: "hy" } });
    const p = await upsertMasterProfile({ userId: u.id, masterId: null }, { displayName: name, bio, yearsExperience: years, categories: cats, districts });
    await prisma.masterProfile.update({
      where: { id: p.id },
      data: {
        verified,
        verifiedAt: verified ? new Date() : null,
        portfolio: { create: Array.from({ length: 3 + (years % 5) }, (_, i) => ({ url: photo(cats[i % cats.length], i), position: i })) },
      },
    });
    master.push({ userId: u.id, masterId: p.id });
  }
  const C = (i: number): Caller => ({ kind: "user", viewer: client[i] });
  const Mc = (i: number): Caller => ({ kind: "user", viewer: master[i] });

  // Seed ratings from earlier (pre-platform) work so profiles don't start empty.
  const BASE = [[110, 23], [146, 31], [196, 40], [83, 18], [255, 52], [127, 27], [40, 9], [53, 12], [67, 14], [0, 0], [27, 6], [168, 35], [69, 15], [216, 44], [17, 4]];
  for (let i = 0; i < master.length; i++) {
    await prisma.masterProfile.update({ where: { id: master[i].masterId! }, data: { ratingSum: BASE[i][0], ratingCount: BASE[i][1] } });
  }

  const job = async (ci: number, category: Category, areaType: AreaType, timing: Timing, location: string, description: string, sizeText = "", nPhotos = 2) =>
    (await postJob(client[ci], { category, areaType, timing, location, description, sizeText, photoUrls: Array.from({ length: nPhotos }, (_, i) => photo(category, i)) })).id;
  const bid = (mi: number, jobId: string, priceMin: number, priceMax: number, days: number, note = "") =>
    placeBid(master[mi], jobId, { priceMin, priceMax, days, note });
  const sign = async (jobId: string, ci: number, mi: number) => {
    const d = await prisma.agreementDraft.findUniqueOrThrow({ where: { jobId } });
    await signAgreement(Mc(mi), jobId, d.version);
    await signAgreement(C(ci), jobId, d.version);
  };
  const chat = (who: Caller, jobId: string, text: string) => sendMessage(who, jobId, { text });

  // ── OPEN ──────────────────────────────────────────────────────────────────
  const j1 = await job(0, "TILING", "BATHROOM", "ASAP", "arabkir", "Լոգարանի պատերի և հատակի սալիկների ամբողջական փոխարինում։ Հին սալիկը պետք է հանել, պատերը հարթեցնել։", "6 մ²", 3);
  await bid(4, j1, 220_000, 260_000, 7, "Կարող եմ սկսել հաջորդ շաբաթ։ Հին սալիկի հանումը ներառված է։");
  await bid(5, j1, 180_000, 180_000, 6, "Պրոֆիլում կան նմանատիպ աշխատանքների լուսանկարներ։");
  const j2 = await job(1, "PAINTING", "LIVING_ROOM", "WITHIN_MONTH", "kentron", "Հյուրասենյակի պատերի և առաստաղի ներկում։ Առաստաղին մի քանի ճաք կա։", "22 մ²");
  await bid(3, j2, 95_000, 110_000, 4, "Ճաքերը կփակեմ, կներկեմ երկու շերտով։");
  await bid(10, j2, 85_000, 85_000, 5, "");
  const j3 = await job(2, "PLUMBING", "KITCHEN", "ASAP", "davtashen", "Խոհանոցի լվացարանի տակից ջուր է կաթում։ Պետք է փոխել խողովակները և ծորակը։", "", 1);
  await bid(2, j3, 25_000, 25_000, 1, "Կգամ վաղը առավոտյան։");
  await job(3, "TILING", "HALL", "FLEXIBLE", "ajapnyak", "Միջանցքի հատակի սալիկապատում։ Հին լամինատը պետք է հանել։", "10 մ²");
  const j5 = await job(4, "ELECTRICAL", "WHOLE_APARTMENT", "WITHIN_MONTH", "arabkir", "Հին բնակարանում ամբողջ էլեկտրական լարերի փոխարինում, նոր վահանակ։", "75 մ²");
  await bid(1, j5, 380_000, 420_000, 8, "Կանեմ ամբողջական նախագիծ, նյութերը կարող եմ բերել։");
  const spam = await job(4, "DEMOLITION", "OTHER", "FLEXIBLE", "erebuni", "Վաճառում եմ օգտագործված սալիկ և ցեմենտ, էժան։ Զանգահարեք։", "", 0);
  await setHidden(spam, true);
  await job(5, "DRYWALL", "BEDROOM", "FLEXIBLE", "kentron", "Need a drywall partition to split a large bedroom into two rooms, with a door opening.", "18 m²");

  // ── PENDING_AGREEMENT ─────────────────────────────────────────────────────
  const j8 = await job(0, "TILING", "KITCHEN", "FLEXIBLE", "kentron", "Խոհանոցի աշխատանքային պատի (ֆարտուկի) սալիկապատում։", "4 մ²");
  await bid(0, j8, 70_000, 85_000, 3, "Կանեմ մաքուր ֆուգայով, սալիկի կտրվածքները՝ անկյուններով։");
  await bid(5, j8, 90_000, 90_000, 3);
  await pickBid(C(0), j8, master[0].masterId!);
  await chat(C(0), j8, "Բարև, սալիկը արդեն գնել եմ, 30×60։");
  await chat(Mc(0), j8, "Լավ է։ Գինը թողնում եմ 80 000, եթե ֆուգան ձեր կողմից է։");
  await chat(C(0), j8, "Համաձայն եմ, ֆուգան էլ կգնեմ։");
  await editAgreement(Mc(0), j8, { price: 80_000, scope: "Ֆարտուկի սալիկապատում 4 մ², հին ներկի մաքրում, ֆուգա և սիլիկոն։", materialsNote: "Սալիկը, սոսինձը և ֆուգան գնում է հաճախորդը։" });
  {
    const d = await prisma.agreementDraft.findUniqueOrThrow({ where: { jobId: j8 } });
    await signAgreement(Mc(0), j8, d.version); // master signed, client still to sign
  }
  await chat(Mc(0), j8, "Թարմացրի պայմանագիրը և ստորագրեցի։ Խնդրում եմ ստուգեք։");

  const j9 = await job(1, "WINDOWS_DOORS", "BALCONY", "WITHIN_MONTH", "arabkir", "Պատշգամբի երեք պատուհանների փոխարինում մետաղապլաստե պատուհաններով։");
  await bid(6, j9, 210_000, 240_000, 3, "Չափումը անվճար է։");
  await pickBid(C(1), j9, master[6].masterId!);

  // ── LOCKED (work in progress) ─────────────────────────────────────────────
  const j10 = await job(0, "FULL_RENOVATION", "BATHROOM", "ASAP", "kentron", "Լոգարանի ամբողջական վերանորոգում՝ սալիկ, սանտեխնիկա, լուսավորություն։", "5 մ²", 3);
  await bid(0, j10, 600_000, 700_000, 14);
  await bid(4, j10, 720_000, 720_000, 12);
  await pickBid(C(0), j10, master[0].masterId!);
  await editAgreement(Mc(0), j10, {
    price: 650_000,
    scope: "Լոգարանի ամբողջական վերանորոգում՝ հին ծածկույթի քանդում, հիդրոմեկուսացում, սալիկապատում, լոգախցիկի և զուգարանակոնքի տեղադրում, LED լուսավորություն։",
    materialsBy: "MASTER",
    materialsNote: "Սալիկն ընտրում է հաճախորդը, գինը ներառված է։",
  });
  await sign(j10, 0, 0);
  await chat(Mc(0), j10, "Վաղը կսկսենք քանդումը, առավոտյան 9-ին։");
  await addAddendum(Mc(0), j10, { text: "Հին սալիկը հանված է, խողովակները փոխված են։", photoUrl: photo("FULL_RENOVATION", 1) });
  await addAddendum(C(0), j10, { text: "Սալիկի գույնը՝ մոխրագույն մատ, ինչպես պայմանավորվել էինք չատում։" });
  const x1 = await proposeExtra(Mc(0), j10, "Ջրատաքացուցիչի տեղափոխում մյուս պատին", 25_000);
  await decideExtra(C(0), j10, x1.id, true);
  const x3 = await proposeExtra(C(0), j10, "Հայելու և դարակի տեղադրում", 8_000);
  await decideExtra(Mc(0), j10, x3.id, false);
  await proposeExtra(Mc(0), j10, "Լրացուցիչ հիդրոմեկուսացում հատակի անկյուններում", 18_000); // pending: client decides
  await chat(Mc(0), j10, "Անկյուններում խոնավություն կա, առաջարկել եմ լրացուցիչ հիդրոմեկուսացում։");

  const j11 = await job(4, "DEMOLITION", "WHOLE_APARTMENT", "ASAP", "shengavit", "Հին միջնապատերի և սալիկի քանդում, աղբի դուրսբերում։", "90 մ²");
  await bid(4, j11, 260_000, 260_000, 4);
  await bid(7, j11, 230_000, 250_000, 5);
  await pickBid(C(4), j11, master[4].masterId!);
  await editAgreement(Mc(4), j11, { materialsBy: "MASTER", scope: "Երկու միջնապատի քանդում, խոհանոցի և լոգարանի սալիկի հանում, աղբի դուրսբերում։" });
  await sign(j11, 4, 4);

  const j12 = await job(2, "FLOORING", "LIVING_ROOM", "WITHIN_MONTH", "avan", "Հյուրասենյակում հին մանրահատակի հանում և նոր լամինատի տեղադրում։", "24 մ²");
  await bid(5, j12, 140_000, 150_000, 3);
  await pickBid(C(2), j12, master[5].masterId!);
  await sign(j12, 2, 5);
  await addAddendum(Mc(5), j12, { text: "Հատակը հարթեցված է, վաղը կսկսենք լամինատը։", photoUrl: photo("FLOORING", 2) });

  // ── AWAITING_CONFIRMATION ─────────────────────────────────────────────────
  const j13 = await job(0, "PAINTING", "BEDROOM", "WITHIN_MONTH", "malatia_sebastia", "Ննջասենյակի պատերի ներկում, մեկ պատը՝ այլ գույնով։", "14 մ²");
  await bid(3, j13, 80_000, 90_000, 3);
  await pickBid(C(0), j13, master[3].masterId!);
  await editAgreement(C(0), j13, { scope: "Ննջասենյակի պատերի նախապատրաստում և ներկում երկու շերտով, մեկ պատը՝ մուգ կանաչ։", materialsNote: "Ներկը գնում է հաճախորդը։" });
  await sign(j13, 0, 3);
  await addAddendum(Mc(3), j13, { text: "Աշխատանքն ավարտված է, երկրորդ շերտը չորացել է։", photoUrl: photo("PAINTING", 1) });
  await markFinished(Mc(3), j13);
  await chat(Mc(3), j13, "Ավարտեցի։ Խնդրում եմ ստուգեք և հաստատեք։");

  const j14 = await job(3, "ELECTRICAL", "WHOLE_APARTMENT", "ASAP", "nor_nork", "Բնակարանի վարդակների և անջատիչների փոխարինում։", "60 մ²");
  await bid(1, j14, 95_000, 95_000, 3);
  await pickBid(C(3), j14, master[1].masterId!);
  await editAgreement(Mc(1), j14, { scope: "24 վարդակի և 11 անջատիչի փոխարինում, նոր ավտոմատներ վահանակում։", materialsBy: "MASTER" });
  await sign(j14, 3, 1);
  await markFinished(Mc(1), j14);
  await raiseIssue(C(3), j14, "Երկու վարդակ չեն աշխատում, վարպետը չի պատասխանում զանգերին։");

  // ── AWAITING_PAYMENT ──────────────────────────────────────────────────────
  const j15 = await job(0, "PLUMBING", "KITCHEN", "ASAP", "kentron", "Խոհանոցում սանտեխնիկայի փոխարինում՝ լվացարան, ծորակ, սիֆոն։");
  await bid(0, j15, 55_000, 65_000, 2);
  await bid(2, j15, 70_000, 70_000, 1);
  await pickBid(C(0), j15, master[0].masterId!);
  await editAgreement(C(0), j15, { materialsBy: "SHARED", materialsNote: "Լվացարանը՝ հաճախորդից, խողովակները՝ վարպետից։" });
  await sign(j15, 0, 0);
  const x4 = await proposeExtra(Mc(0), j15, "Լրացուցիչ փակիչ փական լվացամեքենայի համար", 12_000);
  await decideExtra(C(0), j15, x4.id, true);
  await markFinished(Mc(0), j15);
  await confirmDone(C(0), j15);
  await chat(C(0), j15, "Ստուգեցի, ամեն ինչ աշխատում է։ Շնորհակալություն։");

  const j16 = await job(5, "DRYWALL", "OFFICE", "FLEXIBLE", "kentron", "Drywall ceiling with recessed lights in a small office.", "30 m²");
  await bid(11, j16, 210_000, 210_000, 5, "Can start Monday.");
  await pickBid(C(5), j16, master[11].masterId!);
  await sign(j16, 5, 11);
  await markFinished(Mc(11), j16);
  await confirmDone(C(5), j16);
  await markCashPaid(C(5), j16); // master still has to confirm receiving the cash

  // ── COMPLETED ─────────────────────────────────────────────────────────────
  const j17 = await job(1, "TILING", "BALCONY", "FLEXIBLE", "arabkir", "Պատշգամբի հատակի սալիկապատում։", "3 մ²");
  await bid(0, j17, 40_000, 40_000, 1);
  await pickBid(C(1), j17, master[0].masterId!);
  await sign(j17, 1, 0);
  await markFinished(Mc(0), j17);
  await confirmDone(C(1), j17);
  await markCashPaid(C(1), j17);
  await confirmCash(Mc(0), j17);
  await leaveReview(C(1), j17, 5, "Արամը շատ կոկիկ աշխատեց և ավարտեց ժամանակին։");

  const j18 = await job(0, "FLOORING", "LIVING_ROOM", "WITHIN_MONTH", "kentron", "Հյուրասենյակում լամինատի տեղադրում։", "20 մ²");
  await bid(5, j18, 120_000, 120_000, 2);
  await pickBid(C(0), j18, master[5].masterId!);
  await sign(j18, 0, 5);
  await markFinished(Mc(5), j18);
  await confirmDone(C(0), j18);
  await payOnline(C(0), j18);
  await leaveReview(C(0), j18, 4, "Որակը լավն է, բայց մեկ օր ուշացավ։");

  const j19 = await job(2, "ELECTRICAL", "KITCHEN", "ASAP", "davtashen", "Խոհանոցում երեք նոր վարդակ և լուսավորություն աշխատասեղանի վերևում։");
  await bid(1, j19, 45_000, 50_000, 1);
  await pickBid(C(2), j19, master[1].masterId!);
  await sign(j19, 2, 1);
  await markFinished(Mc(1), j19);
  await confirmDone(C(2), j19);
  await payOnline(C(2), j19);

  // ── CANCELLED (after a master backed out) ─────────────────────────────────
  const j20 = await job(2, "WINDOWS_DOORS", "BALCONY", "FLEXIBLE", "davtashen", "Պատշգամբի պատուհանների փոխարինում։");
  await bid(6, j20, 210_000, 240_000, 3);
  await bid(12, j20, 230_000, 230_000, 2);
  await pickBid(C(2), j20, master[12].masterId!);
  await backOut(Mc(12), j20);
  await cancelJob(C(2), j20);

  const counts = await prisma.job.groupBy({ by: ["state"], _count: true });
  console.log("Seeded:", Object.fromEntries(counts.map((c) => [c.state, c._count])));
  console.log(`Clients: ${CLIENTS.length}, masters: ${MASTERS.length}. Log in with any seeded phone; codes print in the dev server log.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
