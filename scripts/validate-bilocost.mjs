import { readFileSync } from "node:fs";
import vm from "node:vm";

const file = "index.html";
const html = readFileSync(file, "utf8");
const responsiveCss = readFileSync("responsive-layout.css", "utf8");
const firestoreRules = readFileSync("firestore.rules", "utf8");
const storageRules = readFileSync("storage.rules", "utf8");
const firebaseConfig = JSON.parse(readFileSync("firebase.json", "utf8"));
const firestoreIndexes = JSON.parse(readFileSync("firestore.indexes.json", "utf8"));
const deliveryPatch = readFileSync("delivery-otp.js", "utf8");
const messagingPatch = readFileSync("messaging-fix.js", "utf8");
const serviceDesign = readFileSync("service-design.js", "utf8");
const uiRefinement = readFileSync("ui-refinement.js", "utf8");
const geographyPatch = readFileSync("geography-selector.js", "utf8");
const listingLocationPatch = readFileSync("listing-location.js", "utf8");
const exchangeRatesPatch = readFileSync("exchange-rates.js", "utf8");
const functionsSource = readFileSync("functions/index.js", "utf8");
const telegramSource = readFileSync("functions/telegram-security.js", "utf8");
const androidWorkflow = readFileSync(".github/workflows/android.yml", "utf8");
const iosWorkflow = readFileSync(".github/workflows/ios.yml", "utf8");
const hostingWorkflow = readFileSync(".github/workflows/firebase-hosting.yml", "utf8");
const functionsWorkflow = readFileSync(".github/workflows/firebase-functions.yml", "utf8");

function fail(message) {
  console.error("Bilocost validation failed: " + message);
  process.exit(1);
}

if (!responsiveCss.includes("@media (min-width: 700px)")) fail("Responsive stylesheet is missing");
if (!html.includes('<div id="homeModeBar" aria-label="Mode du marché" hidden></div>')) fail("Home mode selector must live outside the scrolling catalogue");
if (!html.includes('modeBar.innerHTML=modeMatch[1]') || !html.includes('html=html.slice(modeMatch[0].length)')) fail("Home render must extract Acheter/Louer controls into the fixed mode bar");
if (!responsiveCss.includes("#homeModeBar") || !responsiveCss.includes("#homeModeBar[hidden]")) fail("Fixed home mode bar CSS is incomplete");
if (responsiveCss.includes("Settings and account screens: keep the document scrollable on phones")) fail("Conflicting legacy document-scroll override must stay removed");
if (!readFileSync("scripts/inject-responsive-layout.py", "utf8").includes('version = "20261204-product-images-only-03"')) fail("Home mode bar stylesheet cache key was not refreshed");
if (!responsiveCss.includes("@media (min-width: 700px)") || !responsiveCss.includes("@media (min-width: 1100px)") || !responsiveCss.includes("grid-template-columns: repeat(5")) fail("Tablet and desktop responsive breakpoints are incomplete");

const mobileScrollFixStart = responsiveCss.indexOf("BILOCOST MOBILE NAVIGATION — SINGLE SCROLL OWNER");
if (mobileScrollFixStart < 0) fail("Single-owner mobile scroll fix is missing");
const mobileScrollFix = responsiveCss.slice(mobileScrollFixStart);
for (const [label, pattern] of [
  ["Mobile viewport lock", /html, body\s*\{[^}]*overflow:\s*hidden\s*!important/s],
  ["Fixed app shell", /\.app\s*\{[^}]*position:\s*fixed\s*!important/s],
  ["Scrollable home screen", /#view\.wrap\s*\{[^}]*overflow-y:\s*auto\s*!important/s],
  ["Scrollable secondary screens", /#page\s*\{[^}]*overflow-y:\s*auto\s*!important/s],
  ["Fixed bottom navigation", /nav\s*\{[^}]*position:\s*fixed\s*!important[^}]*z-index:\s*220\s*!important/s],
  ["Secondary page reserves the fixed navigation band", /body\s*>\s*#page\s*\{[^}]*bottom:\s*calc\(76px[^}]*height:\s*calc\(100dvh/s],
]) {
  if (!pattern.test(mobileScrollFix)) fail(label + " rule is missing from the mobile scroll fix");
}

const appMarker = html.indexOf("const CLOUD=");
if (appMarker < 0) fail("main application script marker not found");

const scriptStart = html.lastIndexOf("<script", appMarker);
const tagEnd = html.indexOf(">", scriptStart);
const scriptEnd = html.indexOf("</script>", appMarker);
if (scriptStart < 0 || tagEnd < 0 || scriptEnd < 0) {
  fail("main application script boundaries are incomplete");
}

const source = html.slice(tagEnd + 1, scriptEnd);
try {
  new vm.Script(source, { filename: file });
} catch (error) {
  fail("JavaScript syntax error: " + error.message);
}

const checks = [
  ["Firebase configuration", /window\.BILO_FIREBASE\s*=\s*\{/],
  ["Firebase initialization", /async function initFirebase\s*\(/],
  ["Firebase Authentication", /createUserWithEmailAndPassword|signInWithEmailAndPassword/],
  ["Firestore listing storage", /collection\(FB\.db,\s*["']items["']/],
  ["Bilocost messaging", /async function postMsg\s*\(/],
  ["Phone-number moderation", /function containsPhoneNumber\s*\(/],
  ["Rental module", /function rentHome\s*\(/],
];

if (!html.includes('loading="lazy" decoding="async" fetchpriority="low"')) fail("Listing and category images must lazy-load asynchronously");
if (!html.includes("1600/Math.max(im.width,im.height)") || !html.includes("toDataURL(\"image/jpeg\",.88)")) fail("Listing photo processing must preserve high resolution and JPEG quality");
if (!html.includes("object-fit:contain;background:var(--panel)") && !responsiveCss.includes("object-fit: contain !important; background: var(--panel)")) fail("Product photos must display without cropping");
if (!html.includes('class="ph photo-frame"') || !uiRefinement.includes('#view .card > .photo-frame > img') || !uiRefinement.includes('aspect-ratio:1/1!important')) fail("Product card photo frame must use the portrait 4:5 viewport and contain fit");
if (!responsiveCss.includes("#view .grid > .card > .ph > img") || !responsiveCss.includes("object-fit:contain") && !responsiveCss.includes("object-fit: contain !important") || !responsiveCss.includes("aspect-ratio: 1 / 1") && !responsiveCss.includes("aspect-ratio:1 / 1")) fail("Shared product catalogue photo fitting must be enforced for web and native builds");

for (const [label, pattern] of checks) {
  if (!pattern.test(html)) fail(label + " is missing");
}

if (firebaseConfig.firestore?.rules !== "firestore.rules") fail("Firestore rules are not configured in firebase.json");
if (firebaseConfig.storage?.rules !== "storage.rules") fail("Storage rules are not configured in firebase.json");
if (firebaseConfig.firestore?.indexes !== "firestore.indexes.json") fail("Firestore indexes are not configured in firebase.json");
if (!firestoreIndexes.indexes.some(index => index.collectionGroup === "walletTransactions" && index.fields.some(field => field.fieldPath === "ownerId") && index.fields.some(field => field.fieldPath === "createdAt"))) fail("Wallet transaction composite index is missing");
if (!firestoreRules.includes("match /{document=**}") || !firestoreRules.includes("allow read, write: if false")) fail("Firestore default-deny rule is missing");
if (!firestoreRules.includes("match /chats/{chatId}") || !firestoreRules.includes("match /identity_verifications/{uid}")) fail("Critical Firestore access rules are missing");
if (html.includes("Débloquer la publication des Réels") || html.includes('S.user.verificationStatus!=="verified")return toast("Votre identité doit être approuvée avant publication.")')) fail("Reels publication must not require identity verification.");
if (!firestoreRules.includes('resource.data.status == "pending" && request.resource.data.status == "active"')) fail("Seller moderation bypass protection is missing");
if (!firestoreRules.includes("request.resource.data.province is string") || !firestoreRules.includes("request.resource.data.locality is string")) fail("Listing province and locality requirements are missing from Firestore rules");
if (!storageRules.includes("match /private_identity/{uid}/{fileName}") || !storageRules.includes("allow read: if isOwner(uid) || isAdmin()")) fail("Private identity Storage rules are missing");

try { new vm.Script(deliveryPatch, { filename: "delivery-otp.js" }); } catch (error) { fail("Delivery OTP patch syntax error: " + error.message); }
try { new vm.Script(messagingPatch, { filename: "messaging-fix.js" }); } catch (error) { fail("Messaging patch syntax error: " + error.message); }
try { new vm.Script(serviceDesign, { filename: "service-design.js" }); } catch (error) { fail("Service design syntax error: " + error.message); }
try { new vm.Script(uiRefinement, { filename: "ui-refinement.js" }); } catch (error) { fail("UI refinement syntax error: " + error.message); }
try { new vm.Script(listingLocationPatch, { filename: "listing-location.js" }); } catch (error) { fail("Listing location patch syntax error: " + error.message); }
if (!listingLocationPatch.includes("form.province=loc.province") || !listingLocationPatch.includes("form.locality=loc.commune") || !listingLocationPatch.includes("Choisissez votre province et votre localité avant de publier")) fail("Listing publication no longer enforces province and locality");
for (const [platform, workflow] of [["Android", androidWorkflow], ["iOS", iosWorkflow], ["Firebase Hosting", hostingWorkflow]]) {
  if (!workflow.includes("listing-location.js")) fail(platform + " build does not inject the mandatory listing location module");
}
if (!listingLocationPatch.includes("form.locality=loc.commune||loc.territory||loc.neighborhood||")) fail("Listing publication must preserve a valid fallback locality");
if (!listingLocationPatch.includes("(item.locality||item.commune||item.c)!==loc.commune")) fail("Listing filters must remain compatible with older locality fields");
if (!hostingWorkflow.includes("firebase deploy --only hosting --project bilocost-a8136")) fail("Firebase Hosting must deploy independently of Storage and Firestore IAM");
if (!functionsWorkflow.includes("node-version: 22") || (!functionsWorkflow.includes("firebase deploy --only firestore:rules --project bilocost-a8136") || !functionsWorkflow.includes("firebase deploy --only storage --project bilocost-a8136") || !functionsWorkflow.includes("firebase deploy --only functions --project bilocost-a8136"))) fail("Cloud Functions and exchange-rate rules deployment workflow is incomplete");
if (!functionsSource.includes("exports.syncBccExchangeRate = onSchedule") || !functionsSource.includes("exports.refreshBccExchangeRate = onCall")) fail("Automatic BCC exchange-rate synchronization is missing");
if (!functionsWorkflow.includes("FIREBASE_SERVICE_ACCOUNT_BILOCOST_A8136")) fail("Cloud Functions deployment credentials are not configured");
try { new vm.Script(exchangeRatesPatch, { filename: "exchange-rates.js" }); } catch (error) { fail("Exchange-rate widget syntax error: " + error.message); }
if (!exchangeRatesPatch.includes("exchange_rates/current") || !exchangeRatesPatch.includes("onSnapshot")) fail("Exchange-rate widget must listen to the live Firestore rate document");
if (!geographyPatch.includes('state.province=provinces.find(x=>getId(x)===id)||null;state.territory=null;state.local=null;state.manual=""')) fail("Changing province must clear the previous locality");

try { new vm.Script(geographyPatch, { filename: "geography-selector.js" }); } catch (error) { fail("Geography selector syntax error: " + error.message); }
try { new vm.Script(functionsSource, { filename: "functions/index.js" }); } catch (error) { fail("Cloud Functions syntax error: " + error.message); }
try { new vm.Script(telegramSource, { filename: "functions/telegram-security.js" }); } catch (error) { fail("Telegram Functions syntax error: " + error.message); }
if (!functionsSource.includes('require("./telegram-security")')) fail("Telegram Functions are not exported from the Firebase entry point");
for (const name of ["discoverBilocostTelegramChats", "configureBilocostTelegramChat", "testBilocostTelegram", "notifyTelegramNewOrder", "notifyTelegramNewReport"]) {
  if (!telegramSource.includes("exports." + name)) fail("Telegram integration is missing " + name);
}
if (!telegramSource.includes('defineSecret("BILOCOST_TELEGRAM_BOT_TOKEN")')) fail("Telegram bot token must be loaded from Firebase Secret Manager");
if (!telegramSource.includes('document: "orders/{orderId}"') || !telegramSource.includes('document: "reports/{reportId}"')) fail("Telegram order/report triggers are incomplete");
if (firebaseConfig.functions?.source !== "functions") fail("Cloud Functions source is not configured in firebase.json");
if (firebaseConfig.functions?.runtime !== "nodejs22") fail("Cloud Functions must use the supported Node.js 22 runtime");
if (!firestoreRules.includes("match /orders/{orderId}") || !firestoreRules.includes("match /deliveryCodes/{orderId}")) fail("Secure order and delivery-code rules are missing");
if (!functionsSource.includes("exports.createDeliveryOrder") || !functionsSource.includes("exports.confirmDelivery") || !functionsSource.includes("exports.confirmOrderPayment")) fail("Delivery OTP backend functions are incomplete");
if (!firestoreIndexes.indexes.some(index => index.collectionGroup === "orders" && index.fields.some(field => field.fieldPath === "buyerId") && index.fields.some(field => field.fieldPath === "createdAt"))) fail("Buyer order-history index is missing");
if (!firestoreIndexes.indexes.some(index => index.collectionGroup === "orders" && index.fields.some(field => field.fieldPath === "sellerId") && index.fields.some(field => field.fieldPath === "createdAt"))) fail("Seller order-history index is missing");
console.log("Delivery OTP module and backend syntax: valid.");
if (!/match \/reels\/\{reelId\}[\s\S]*?allow create: if signedIn\(\)/.test(firestoreRules)) fail("Reel publication must allow any authenticated account without KYC.");
if (!html.includes("durée : 5 à 30 secondes") || !html.includes("duration<5||duration>30")) fail("Reels client duration must be 5-30 seconds.");
if (!/request\.resource\.data\.durationSeconds >= 5[\s\S]*?request\.resource\.data\.durationSeconds <= 30/.test(firestoreRules)) fail("Firestore Reels duration must be 5-30 seconds.");
if (/match \/reels\/\{uid\}\/\{fileName\}[\s\S]*?identity_verifications/.test(storageRules)) fail("Reel Storage upload must not require identity verification.");
console.log("Bilocost source validation passed.");
console.log("JavaScript syntax: valid");
console.log("Core integrations detected: " + checks.length);
if (/gemini|aiModel|improveListingWithAI/i.test(html)) fail("Optional AI integration is still present");
console.log("Optional AI integration: removed.");
console.log("Note: this validates source structure only; it does not prove live Firebase, payment, escrow, or device behavior.");

if (androidWorkflow.includes("theme-rewards.js") || androidWorkflow.includes("theme-settings-entry.js")) fail("Removed 100-colour palette is still injected");
for (const [platform, workflow] of [["iOS", iosWorkflow], ["Firebase Hosting", hostingWorkflow]]) {
  if (workflow.includes("theme-rewards.js") || workflow.includes("theme-settings-entry.js")) fail("Removed 100-colour palette is still injected in " + platform);
}
