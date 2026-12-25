export const DB_NAME = "daab";
export const DB_VERSION = 2;

const STORE_NAMES = [
  "settings",
  "habits",
  "steps",
  "dailyLogs",
  "monthlyCycles",
  "monthlyResults",
];

function ensureIndex(store, name, keyPath, options = {}) {
  if (!store.indexNames.contains(name)) {
    store.createIndex(name, keyPath, options);
  }
}

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      const transaction = request.transaction;

      for (const storeName of STORE_NAMES) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: "id" });
        }
      }

      // Version 2 adds indexes without deleting existing records.
      const habits = transaction.objectStore("habits");
      ensureIndex(habits, "by-status", "status");
      ensureIndex(habits, "by-created-at", "createdAt");

      const steps = transaction.objectStore("steps");
      ensureIndex(steps, "by-habit", "habitId");
      ensureIndex(steps, "by-habit-order", ["habitId", "order"]);

      const dailyLogs = transaction.objectStore("dailyLogs");
      ensureIndex(dailyLogs, "by-habit", "habitId");
      ensureIndex(dailyLogs, "by-date", "date");
      ensureIndex(dailyLogs, "by-habit-date", ["habitId", "date"], {
        unique: true,
      });

      const monthlyCycles = transaction.objectStore("monthlyCycles");
      ensureIndex(monthlyCycles, "by-year", "year");
      ensureIndex(monthlyCycles, "by-year-month", ["year", "month"], {
        unique: true,
      });

      const monthlyResults = transaction.objectStore("monthlyResults");
      ensureIndex(monthlyResults, "by-habit", "habitId");
      ensureIndex(monthlyResults, "by-cycle", "cycleId");
      ensureIndex(
        monthlyResults,
        "by-habit-cycle",
        ["habitId", "cycleId"],
        { unique: true },
      );
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      reject(
        new Error(
          "تحديث قاعدة البيانات متوقف. أغلق التبويبات الأخرى المفتوحة للتطبيق ثم أعد المحاولة.",
        ),
      );
    };
  });
}

function transactionComplete(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error || new Error("تم إلغاء معاملة قاعدة البيانات."));
    transaction.onerror = () =>
      reject(transaction.error || new Error("حدث خطأ في قاعدة البيانات."));
  });
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runRequest(storeName, mode, createRequest) {
  if (!STORE_NAMES.includes(storeName)) {
    throw new Error(`مخزن بيانات غير معروف: ${storeName}`);
  }

  const db = await openDatabase();

  try {
    const transaction = db.transaction(storeName, mode);
    const completed = transactionComplete(transaction);
    const request = createRequest(transaction.objectStore(storeName));
    const resultPromise = requestResult(request);
    const [result] = await Promise.all([resultPromise, completed]);
    return result;
  } finally {
    db.close();
  }
}

export function getRecord(storeName, id) {
  return runRequest(storeName, "readonly", (store) => store.get(id));
}

export function getAllRecords(storeName) {
  return runRequest(storeName, "readonly", (store) => store.getAll());
}

export function getRecordsByIndex(storeName, indexName, query) {
  return runRequest(storeName, "readonly", (store) =>
    store.index(indexName).getAll(query),
  );
}

export function saveRecord(storeName, record) {
  if (!record || record.id === undefined || record.id === null) {
    return Promise.reject(new Error("كل سجل يحتاج إلى معرّف id."));
  }

  return runRequest(storeName, "readwrite", (store) => store.put(record));
}

export function deleteRecord(storeName, id) {
  return runRequest(storeName, "readwrite", (store) => store.delete(id));
}

export async function initializeDatabase() {
  const db = await openDatabase();

  try {
    const transaction = db.transaction("settings", "readwrite");
    const completed = transactionComplete(transaction);
    const store = transaction.objectStore("settings");
    const existingPromise = requestResult(store.get("app"));
    const [existing] = await Promise.all([existingPromise, completed]);

    if (existing) {
      return existing;
    }

    const defaults = {
      id: "app",
      capacity: 1,
      requiredDays: 28,
      dayEndTime: "00:00",
      createdAt: new Date().toISOString(),
    };

    const addTransaction = db.transaction("settings", "readwrite");
    const addCompleted = transactionComplete(addTransaction);
    const addPromise = requestResult(
      addTransaction.objectStore("settings").add(defaults),
    );
    await Promise.all([addPromise, addCompleted]);
    return defaults;
  } finally {
    db.close();
  }
}

export async function getSettings() {
  return getRecord("settings", "app");
}

export function saveSettings(settings) {
  return saveRecord("settings", { ...settings, id: "app" });
}
