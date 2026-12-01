"use strict";

// Typesense is an optional search accelerator. Firestore remains the source of truth.
const Typesense = require("typesense");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { defineSecret, defineString } = require("firebase-functions/params");
const { getFirestore, FieldPath } = require("firebase-admin/firestore");

const db = getFirestore();
const typesenseApiKey = defineSecret("TYPESENSE_API_KEY");
const typesenseHost = defineString("TYPESENSE_HOST");
const typesensePort = defineString("TYPESENSE_PORT", { default: "443" });
const typesenseProtocol = defineString("TYPESENSE_PROTOCOL", { default: "https" });
const COLLECTION = "bilocost_marketplace_v1";
const MAX_QUERY_LENGTH = 120;
const MAX_RESULTS = 30;

let clientPromise;
function getClient() {
  if (!clientPromise) {
    clientPromise = Promise.resolve().then(() => new Typesense.Client({
      nodes: [{
        host: typesenseHost.value(),
        port: Number(typesensePort.value()),
        protocol: typesenseProtocol.value()
      }],
      apiKey: typesenseApiKey.value(),
      connectionTimeoutSeconds: 5,
      numRetries: 2,
      retryIntervalSeconds: 1
    }));
  }
  return clientPromise;
}

async function ensureCollection(client) {
  try {
    await client.collections(COLLECTION).retrieve();
  } catch (error) {
    if (Number(error.httpStatus) !== 404) throw error;
    try {
      await client.collections().create({
        name: COLLECTION,
        fields: [
          { name: "recordType", type: "string", facet: true },
          { name: "status", type: "string", facet: true },
          { name: "title", type: "string" },
          { name: "description", type: "string", optional: true },
          { name: "category", type: "string", facet: true, optional: true },
          { name: "commune", type: "string", facet: true, optional: true },
          { name: "province", type: "string", facet: true, optional: true },
          { name: "locality", type: "string", facet: true, optional: true },
          { name: "providerName", type: "string", optional: true },
          { name: "priceCDF", type: "int64", optional: true },
          { name: "priceLabel", type: "string", optional: true },
          { name: "currency", type: "string", optional: true },
          { name: "image", type: "string", optional: true },
          { name: "createdAt", type: "int64", sort: true }
        ],
        default_sorting_field: "createdAt"
      });
    } catch (createError) {
      // Another concurrent invocation may have created the collection.
      if (Number(createError.httpStatus) !== 409) throw createError;
    }
  }
}

function timestampSeconds(value) {
  if (value && typeof value.toMillis === "function") return Math.floor(value.toMillis() / 1000);
  if (value instanceof Date) return Math.floor(value.getTime() / 1000);
  if (typeof value === "number" && Number.isFinite(value)) return Math.floor(value / (value > 100000000000 ? 1000 : 1));
  return 0;
}

function cleanText(value, max = 1000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function toSearchDocument(id, type, data) {
  const isItem = type === "product";
  const image = isItem
    ? (Array.isArray(data.photos) ? data.photos[0] : "")
    : (data.photo || "");
  const doc = {
    id: (isItem ? "item_" : "service_") + id,
    recordType: type,
    status: isItem ? "active" : "ACTIVE",
    title: cleanText(data.title, 120) || (isItem ? "Article Bilocost" : "Service professionnel"),
    description: cleanText(data.description, 2000),
    category: cleanText(data.category, 100),
    commune: cleanText(data.commune, 100),
    province: cleanText(data.province, 80),
    locality: cleanText(data.locality, 100),
    createdAt: timestampSeconds(data.createdAt || data.publishedAt || data.updatedAt)
  };
  if (!isItem) {
    doc.providerName = cleanText(data.providerName, 120);
    doc.priceLabel = cleanText(data.price, 80);
    doc.currency = cleanText(data.currency, 12);
  } else {
    const price = Number(data.priceCDF);
    if (Number.isSafeInteger(price) && price >= 0) doc.priceCDF = price;
  }
  if (typeof image === "string" && /^https:\/\//i.test(image)) doc.image = image.slice(0, 2048);
  return doc;
}

async function syncRecord(client, type, id, data) {
  await ensureCollection(client);
  const collection = client.collections(COLLECTION);
  const active = type === "product" ? data && data.status === "active" : data && data.status === "ACTIVE";
  const documentId = (type === "product" ? "item_" : "service_") + id;
  if (!active) {
    try { await collection.documents(documentId).delete(); }
    catch (error) { if (Number(error.httpStatus) !== 404) throw error; }
    return;
  }
  const document = toSearchDocument(id, type, data);
  if (!document.title) return;
  await collection.documents().upsert(document);
}

exports.syncTypesenseItem = onDocumentWritten({
  document: "items/{itemId}",
  secrets: [typesenseApiKey]
}, async event => {
  const client = await getClient();
  const after = event.data && event.data.after;
  await syncRecord(client, "product", event.params.itemId, after && after.exists ? after.data() : null);
});

exports.syncTypesenseService = onDocumentWritten({
  document: "services/{serviceId}",
  secrets: [typesenseApiKey]
}, async event => {
  const client = await getClient();
  const after = event.data && event.data.after;
  await syncRecord(client, "service", event.params.serviceId, after && after.exists ? after.data() : null);
});

exports.searchBilocostMarketplace = onCall({
  secrets: [typesenseApiKey],
  cors: true,
  maxInstances: 10
}, async request => {
  const data = request.data || {};
  const query = cleanText(data.query, MAX_QUERY_LENGTH);
  if (query.length < 2) throw new HttpsError("invalid-argument", "Saisissez au moins 2 caractères.");
  const type = ["all", "products", "services"].includes(data.type) ? data.type : "all";
  const limit = Math.max(1, Math.min(MAX_RESULTS, Number.isInteger(data.limit) ? data.limit : 20));
  try {
    const client = await getClient();
    await ensureCollection(client);
    const filter = type === "products" ? "recordType:=product && status:=active"
      : type === "services" ? "recordType:=service && status:=ACTIVE"
      : "(recordType:=product && status:=active) || (recordType:=service && status:=ACTIVE)";
    const result = await client.collections(COLLECTION).documents().search({
      q: query,
      query_by: "title,description,category,commune,province,locality,providerName",
      query_by_weights: "8,3,4,3,2,2,2",
      filter_by: filter,
      sort_by: "_text_match:desc,createdAt:desc",
      per_page: limit,
      typo_tokens_threshold: 1
    });
    return {
      results: (result.hits || []).map(hit => {
        const doc = hit.document || {};
        return {
          id: doc.id,
          recordType: doc.recordType,
          title: doc.title,
          description: doc.description || "",
          category: doc.category || "",
          commune: doc.commune || "",
          province: doc.province || "",
          locality: doc.locality || "",
          providerName: doc.providerName || "",
          priceCDF: doc.priceCDF,
          priceLabel: doc.priceLabel || "",
          currency: doc.currency || "",
          image: doc.image || "",
          score: hit.text_match || 0
        };
      }),
      found: result.found || 0
    };
  } catch (error) {
    console.error("Bilocost Typesense search failed:", error.message);
    throw new HttpsError("unavailable", "La recherche avancée est temporairement indisponible.");
  }
});

// One-time/manual index rebuild. Only trusted Bilocost administrators may run it.
exports.rebuildTypesenseMarketplaceIndex = onCall({
  secrets: [typesenseApiKey],
  maxInstances: 1,
  timeoutSeconds: 540,
  memory: "1GiB"
}, async request => {
  if (!request.auth || request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", "Action réservée à l’administration Bilocost.");
  }
  const client = await getClient();
  await ensureCollection(client);
  const collection = client.collections(COLLECTION);
  let products = 0, services = 0;
  for (const [name, type, status] of [["items", "product", "active"], ["services", "service", "ACTIVE"]]) {
    let cursor = null;
    while (true) {
      let query = db.collection(name).where("status", "==", status)
        .orderBy(FieldPath.documentId()).limit(200);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      if (page.empty) break;
      const documents = page.docs.map(doc => toSearchDocument(doc.id, type, doc.data()));
      if (documents.length) {
        await collection.documents().import(documents, { action: "upsert" });
        if (type === "product") products += documents.length;
        else services += documents.length;
      }
      cursor = page.docs[page.docs.length - 1];
      if (page.size < 200) break;
    }
  }
  return { ok: true, products, services, collection: COLLECTION };
});
