import { openDatabase } from "./database.js";

function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `habit-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function firstDayOfNextMonth(date = new Date()) {
  return localDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 1));
}

function completeTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error || new Error("تم إلغاء العملية."));
    transaction.onerror = () =>
      reject(transaction.error || new Error("تعذر إكمال العملية."));
  });
}

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function normalizeHabitInput(input) {
  const title = String(input?.title ?? "").trim();
  const description = String(input?.description ?? "").trim();
  const color = /^#[0-9a-fA-F]{6}$/.test(String(input?.color ?? "")) ? String(input.color) : "#78936f";
  const icon = String(input?.icon ?? "").trim().slice(0, 8);

  if (!title) {
    throw new Error("اكتبي اسم العادة أولًا.");
  }

  if (title.length > 100) {
    throw new Error("اسم العادة يجب ألا يتجاوز 100 حرف.");
  }

  if (description.length > 500) {
    throw new Error("وصف العادة يجب ألا يتجاوز 500 حرف.");
  }

  return { title, description, color, icon };
}

export async function createHabit(input) {
  const { title, description, color, icon } = normalizeHabitInput(input);
  const db = await openDatabase();

  try {
    const transaction = db.transaction(["settings", "habits"], "readwrite");
    const completed = completeTransaction(transaction);
    const settingsStore = transaction.objectStore("settings");
    const habitsStore = transaction.objectStore("habits");

    const [settings, habits] = await Promise.all([
      requestValue(settingsStore.get("app")),
      requestValue(habitsStore.index("by-status").getAll("active")),
    ]);

    const capacity = Number(settings?.capacity ?? 1);

    if (habits.length >= capacity) {
      await completed;
      throw new Error("وصلتِ إلى الحد الحالي للعادات النشطة. أكملي شهرًا ناجحًا لزيادة السعة.");
    }

    const now = new Date();
    const habit = {
      id: makeId(),
      title,
      description,
      color,
      icon,
      status: "active",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      startedOn: localDateKey(now),
      evaluationStartsOn: firstDayOfNextMonth(now),
      archivedAt: null,
    };

    habitsStore.add(habit);
    await completed;
    return habit;
  } finally {
    db.close();
  }
}

export async function getHabit(habitId) {
  const db = await openDatabase();

  try {
    const transaction = db.transaction("habits", "readonly");
    const completed = completeTransaction(transaction);
    const result = await requestValue(
      transaction.objectStore("habits").get(habitId),
    );
    await completed;
    return result ?? null;
  } finally {
    db.close();
  }
}

export async function getHabits({ status = "active" } = {}) {
  if (!["active", "archived", "all"].includes(status)) {
    throw new Error("حالة العادات المطلوبة غير صحيحة.");
  }

  const db = await openDatabase();

  try {
    const transaction = db.transaction("habits", "readonly");
    const completed = completeTransaction(transaction);
    const store = transaction.objectStore("habits");

    const habits =
      status === "all"
        ? await requestValue(store.getAll())
        : await requestValue(store.index("by-status").getAll(status));

    await completed;

    return habits.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } finally {
    db.close();
  }
}

export async function updateHabit(habitId, changes) {
  const { title, description, color, icon } = normalizeHabitInput(changes);
  const db = await openDatabase();

  try {
    const transaction = db.transaction("habits", "readwrite");
    const completed = completeTransaction(transaction);
    const store = transaction.objectStore("habits");
    const habit = await requestValue(store.get(habitId));

    if (!habit) {
      await completed;
      throw new Error("لم نعثر على هذه العادة.");
    }

    if (habit.status !== "active") {
      await completed;
      throw new Error("لا يمكن تعديل عادة مؤرشفة.");
    }

    const updatedHabit = {
      ...habit,
      title,
      description: Object.hasOwn(changes, "description") ? description : (habit.description ?? ""),
      color,
      icon,
      updatedAt: new Date().toISOString(),
    };

    store.put(updatedHabit);
    await completed;
    return updatedHabit;
  } finally {
    db.close();
  }
}

export async function archiveHabit(habitId) {
  const db = await openDatabase();

  try {
    const transaction = db.transaction("habits", "readwrite");
    const completed = completeTransaction(transaction);
    const store = transaction.objectStore("habits");
    const habit = await requestValue(store.get(habitId));

    if (!habit) {
      await completed;
      throw new Error("لم نعثر على هذه العادة.");
    }

    if (habit.status === "archived") {
      await completed;
      return habit;
    }

    const now = new Date().toISOString();
    const archivedHabit = {
      ...habit,
      status: "archived",
      archivedAt: now,
      updatedAt: now,
    };

    store.put(archivedHabit);
    await completed;
    return archivedHabit;
  } finally {
    db.close();
  }
}

export async function restoreHabit(habitId) {
  const db = await openDatabase();

  try {
    const transaction = db.transaction(["settings", "habits"], "readwrite");
    const completed = completeTransaction(transaction);
    const settingsStore = transaction.objectStore("settings");
    const habitsStore = transaction.objectStore("habits");

    const [settings, habit, activeHabits] = await Promise.all([
      requestValue(settingsStore.get("app")),
      requestValue(habitsStore.get(habitId)),
      requestValue(habitsStore.index("by-status").getAll("active")),
    ]);

    if (!habit) {
      await completed;
      throw new Error("لم نعثر على هذه العادة.");
    }

    if (habit.status === "active") {
      await completed;
      return habit;
    }

    if (activeHabits.length >= Number(settings?.capacity ?? 1)) {
      await completed;
      throw new Error("لا توجد سعة متاحة لاستعادة هذه العادة حاليًا.");
    }

    const now = new Date().toISOString();
    const restoredHabit = {
      ...habit,
      status: "active",
      archivedAt: null,
      updatedAt: now,
    };

    habitsStore.put(restoredHabit);
    await completed;
    return restoredHabit;
  } finally {
    db.close();
  }
}

export async function deleteHabitPermanently(habitId) {
  const db = await openDatabase();

  try {
    const storeNames = [
      "habits",
      "steps",
      "dailyLogs",
      "monthlyResults",
    ];
    const transaction = db.transaction(storeNames, "readwrite");
    const completed = completeTransaction(transaction);
    const habitsStore = transaction.objectStore("habits");
    const habit = await requestValue(habitsStore.get(habitId));

    if (!habit) {
      await completed;
      throw new Error("لم نعثر على هذه العادة.");
    }

    function deleteMatchingRecords(storeName, indexName) {
      return new Promise((resolve, reject) => {
        const request = transaction
          .objectStore(storeName)
          .index(indexName)
          .openCursor(IDBKeyRange.only(habitId));

        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            resolve();
            return;
          }

          cursor.delete();
          cursor.continue();
        };

        request.onerror = () => reject(request.error);
      });
    }

    const cleanupTasks = [
      deleteMatchingRecords("steps", "by-habit"),
      deleteMatchingRecords("dailyLogs", "by-habit"),
      deleteMatchingRecords("monthlyResults", "by-habit"),
    ];

    habitsStore.delete(habitId);
    await Promise.all(cleanupTasks);
    await completed;
    return true;
  } finally {
    db.close();
  }
}
