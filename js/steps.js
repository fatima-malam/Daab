import { openDatabase } from "./database.js";

function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `step-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeTitle(value) {
  const title = String(value ?? "").trim();
  if (!title) throw new Error("اكتبي نص الخطوة أولًا.");
  if (title.length > 200) throw new Error("يجب ألا يتجاوز نص الخطوة 200 حرف.");
  return title;
}

function completeTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("تعذر إكمال العملية."));
    transaction.onerror = () => reject(transaction.error || new Error("حدث خطأ في قاعدة البيانات."));
  });
}

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getStepsForHabit(habitId) {
  const db = await openDatabase();
  try {
    const transaction = db.transaction("steps", "readonly");
    const completed = completeTransaction(transaction);
    const stepsPromise = requestValue(
      transaction.objectStore("steps").index("by-habit").getAll(habitId),
    );
    const [steps] = await Promise.all([stepsPromise, completed]);
    return steps.sort((a, b) => a.order - b.order);
  } finally {
    db.close();
  }
}

export async function createInitialStep(habitId, value) {
  const title = normalizeTitle(value);
  const db = await openDatabase();
  try {
    const transaction = db.transaction("steps", "readwrite");
    const completed = completeTransaction(transaction);
    const store = transaction.objectStore("steps");
    const step = {
      id: makeId(),
      habitId,
      title,
      order: 1,
      isCurrent: true,
      cycleId: null,
      createdAt: new Date().toISOString(),
    };

    const existingRequest = store.index("by-habit").getAll(habitId);
    const stepPromise = new Promise((resolve, reject) => {
      existingRequest.onsuccess = () => {
        if (existingRequest.result.length) {
          reject(new Error("لهذه العادة خطوات بالفعل. يمكنك إضافة خطوة تالية بعد اجتياز تقييم شهري."));
          return;
        }
        const addRequest = store.add(step);
        addRequest.onsuccess = () => resolve(step);
        addRequest.onerror = () => reject(addRequest.error);
      };
      existingRequest.onerror = () => reject(existingRequest.error);
    });

    const [createdStep] = await Promise.all([stepPromise, completed]);
    return createdStep;
  } finally {
    db.close();
  }
}

export async function addNextStep(habitId, value) {
  const title = normalizeTitle(value);
  const db = await openDatabase();
  try {
    const transaction = db.transaction(["steps", "monthlyResults"], "readwrite");
    const completed = completeTransaction(transaction);
    const stepsStore = transaction.objectStore("steps");
    const resultsStore = transaction.objectStore("monthlyResults");

    const stepsRequest = stepsStore.index("by-habit").getAll(habitId);
    const resultsRequest = resultsStore.index("by-habit").getAll(habitId);

    let createdStep = null;
    let failure = null;
    let readyCount = 0;

    const tryCreate = () => {
      readyCount += 1;
      if (readyCount !== 2) return;

      const steps = stepsRequest.result;
      const results = resultsRequest.result;

      if (!steps.length) {
        failure = new Error("أضيفي الخطوة الأولى أولًا؛ وهي اختيارية ويمكن إضافتها في أي وقت.");
        return;
      }

      const usedCycleIds = new Set(steps.map((step) => step.cycleId).filter(Boolean));
      const availableResult = results
        .filter((result) => result.passed && !usedCycleIds.has(result.cycleId))
        .sort((a, b) => a.year - b.year || a.month - b.month)[0];

      if (!availableResult) {
        failure = new Error("تُتاح خطوة جديدة بعد اجتياز تقييم شهري لم تُستخدم مكافأته لإضافة خطوة.");
        return;
      }

      const nextOrder = Math.max(...steps.map((step) => Number(step.order) || 0)) + 1;
      for (const step of steps) {
        if (step.isCurrent) stepsStore.put({ ...step, isCurrent: false });
      }

      createdStep = {
        id: makeId(),
        habitId,
        title,
        order: nextOrder,
        isCurrent: true,
        cycleId: availableResult.cycleId,
        createdAt: new Date().toISOString(),
      };
      stepsStore.add(createdStep);
    };

    stepsRequest.onsuccess = tryCreate;
    resultsRequest.onsuccess = tryCreate;
    stepsRequest.onerror = () => { failure = stepsRequest.error; };
    resultsRequest.onerror = () => { failure = resultsRequest.error; };

    await completed;
    if (failure) throw failure;
    return createdStep;
  } finally {
    db.close();
  }
}

export async function updateStep(stepId, value) {
  const title = normalizeTitle(value);
  const db = await openDatabase();
  try {
    const transaction = db.transaction("steps", "readwrite");
    const completed = completeTransaction(transaction);
    const store = transaction.objectStore("steps");
    const request = store.get(stepId);
    let updatedStep = null;
    let failure = null;

    request.onsuccess = () => {
      if (!request.result) {
        failure = new Error("لم نعثر على هذه الخطوة.");
        return;
      }
      updatedStep = { ...request.result, title };
      store.put(updatedStep);
    };
    request.onerror = () => { failure = request.error; };

    await completed;
    if (failure) throw failure;
    return updatedStep;
  } finally {
    db.close();
  }
}
