import { openDatabase, getAllRecords } from "./database.js";

const STORE_NAMES = [
  "settings",
  "habits",
  "steps",
  "dailyLogs",
  "monthlyCycles",
  "monthlyResults",
];

const BACKUP_FORMAT = "daab-backup";
const BACKUP_VERSION = 1;

export async function createBackup() {
  const data = {};

  for (const storeName of STORE_NAMES) {
    data[storeName] = await getAllRecords(storeName);
  }

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

function validateBackup(backup) {
  if (!backup || typeof backup !== "object" || Array.isArray(backup)) {
    throw new Error("ملف النسخة الاحتياطية غير صالح.");
  }

  if (backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION) {
    throw new Error("صيغة النسخة الاحتياطية أو إصدارها غير مدعوم.");
  }

  if (!backup.data || typeof backup.data !== "object" || Array.isArray(backup.data)) {
    throw new Error("بيانات النسخة الاحتياطية غير مكتملة.");
  }

  for (const storeName of STORE_NAMES) {
    const records = backup.data[storeName];

    if (!Array.isArray(records)) {
      throw new Error(`بيانات مخزن "${storeName}" غير صالحة.`);
    }

    for (const record of records) {
      if (
        !record ||
        typeof record !== "object" ||
        Array.isArray(record) ||
        typeof record.id !== "string" ||
        !record.id.trim()
      ) {
        throw new Error(`يوجد سجل غير صالح في مخزن "${storeName}".`);
      }
    }
  }

  const settingsRecords = backup.data.settings;
  if (
    settingsRecords.length !== 1 ||
    settingsRecords[0].id !== "app" ||
    !Number.isFinite(Number(settingsRecords[0].capacity)) ||
    Number(settingsRecords[0].capacity) < 1 ||
    typeof settingsRecords[0].dayEndTime !== "string" ||
    !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(settingsRecords[0].dayEndTime)
  ) {
    throw new Error("إعدادات النسخة الاحتياطية غير صالحة أو غير مكتملة.");
  }

  return backup.data;
}

export async function restoreBackup(backup) {
  const data = validateBackup(backup);
  const db = await openDatabase();

  try {
    const transaction = db.transaction(STORE_NAMES, "readwrite");
    const completed = new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () =>
        reject(transaction.error || new Error("تعذر استعادة النسخة الاحتياطية."));
      transaction.onerror = () =>
        reject(transaction.error || new Error("حدث خطأ أثناء استعادة النسخة الاحتياطية."));
    });

    for (const storeName of STORE_NAMES) {
      const store = transaction.objectStore(storeName);
      store.clear();

      for (const record of data[storeName]) {
        store.put(record);
      }
    }

    await completed;
  } finally {
    db.close();
  }
}
