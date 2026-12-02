"use strict";

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const logger = require("firebase-functions/logger");

if (!getApps().length) initializeApp();
const db = getFirestore();
const telegramBotToken = defineSecret("BILOCOST_TELEGRAM_BOT_TOKEN");
const SETTINGS_PATH = "systemSettings/telegramSecurity";

function requireAdmin(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connectez-vous à Bilocost.");
  if (request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", "Action réservée à l’administration Bilocost.");
  }
  return request.auth.uid;
}

async function telegramRequest(method, body) {
  const token = telegramBotToken.value();
  if (!token) throw new Error("Secret Telegram non configuré.");
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok !== true) {
    throw new Error(`Telegram API ${method} failed: ${String(payload.description || response.status).slice(0, 160)}`);
  }
  return payload.result;
}

async function sendAdminMessage(text) {
  const snap = await db.doc(SETTINGS_PATH).get();
  const chatId = snap.exists ? snap.data().chatId : null;
  if (!chatId) {
    logger.warn("telegram.notification_skipped", { reason: "chat_not_configured" });
    return false;
  }
  await telegramRequest("sendMessage", {
    chat_id: chatId,
    text: String(text).slice(0, 3900),
    disable_web_page_preview: true
  });
  return true;
}

/** Admin-only: discover chats that have sent /start to this bot. */
exports.discoverBilocostTelegramChats = onCall({ secrets: [telegramBotToken] }, async request => {
  requireAdmin(request);
  const updates = await telegramRequest("getUpdates", { limit: 50, allowed_updates: ["message"] });
  const unique = new Map();
  for (const update of updates || []) {
    const message = update.message;
    if (!message || !message.chat || !message.chat.id) continue;
    const chat = message.chat;
    unique.set(String(chat.id), {
      chatId: String(chat.id),
      type: String(chat.type || "private"),
      username: chat.username || null,
      firstName: chat.first_name || null,
      lastName: chat.last_name || null,
      lastMessageAt: message.date || null
    });
  }
  return { chats: [...unique.values()] };
});

/** Admin-only: save the verified private chat ID for all Bilocost admin alerts. */
exports.configureBilocostTelegramChat = onCall(async request => {
  const uid = requireAdmin(request);
  const chatId = String((request.data || {}).chatId || "").trim();
  if (!/^-?\d{5,20}$/.test(chatId)) {
    throw new HttpsError("invalid-argument", "Identifiant de conversation Telegram invalide.");
  }
  await db.doc(SETTINGS_PATH).set({
    chatId,
    configured: true,
    configuredBy: uid,
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { ok: true };
});

/** Admin-only: verify the configured destination and bot token. */
exports.testBilocostTelegram = onCall({ secrets: [telegramBotToken] }, async request => {
  requireAdmin(request);
  const sent = await sendAdminMessage(
    "✅ Bilocost Security\nConnexion Telegram vérifiée. Les alertes administratives peuvent maintenant être transmises."
  );
  if (!sent) throw new HttpsError("failed-precondition", "Aucun chat Telegram n’est configuré.");
  return { ok: true };
});

/** Notify the administrator when an order is created; never include buyer/seller phone or payment credentials. */
exports.notifyTelegramNewOrder = onDocumentCreated({
  document: "orders/{orderId}",
  secrets: [telegramBotToken],
  retry: false
}, async event => {
  const order = event.data && event.data.data();
  if (!order) return;
  const amount = Number(order.totalCDF || order.priceCDF || 0);
  const title = String(order.itemTitle || "Article").replace(/[<>]/g, "").slice(0, 100);
  try {
    await sendAdminMessage(
      "🛒 Nouvelle commande Bilocost\n" +
      `Référence : ${event.params.orderId}\n` +
      `Article : ${title}\n` +
      `Montant : ${Number.isFinite(amount) ? amount.toLocaleString("fr-FR") : "Non renseigné"} CDF\n` +
      `Statut : ${String(order.status || "inconnu").slice(0, 40)}`
    );
  } catch (error) {
    logger.error("telegram.order_notification_failed", { orderId: event.params.orderId, error: String(error.message || error).slice(0, 180) });
  }
});

/** Security/operations alert when a report is submitted; report content remains inside Bilocost. */
exports.notifyTelegramNewReport = onDocumentCreated({
  document: "reports/{reportId}",
  secrets: [telegramBotToken],
  retry: false
}, async event => {
  try {
    await sendAdminMessage(
      "⚠️ Nouveau signalement Bilocost\n" +
      `Référence : ${event.params.reportId}\n` +
      "Consultez le panneau d’administration pour examiner le dossier."
    );
  } catch (error) {
    logger.error("telegram.report_notification_failed", { reportId: event.params.reportId, error: String(error.message || error).slice(0, 180) });
  }
});
