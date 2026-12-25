import { openDatabase } from "./database.js";

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function monthStartKey(year, month) {
  return `${monthKey(year, month)}-01`;
}

function monthEndKey(year, month) {
  return new Date(year, month, 0).toISOString().slice(0, 10);
}

function previousMonth(date = new Date()) {
  const firstOfCurrentMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  firstOfCurrentMonth.setDate(0);
  return { year: firstOfCurrentMonth.getFullYear(), month: firstOfCurrentMonth.getMonth() + 1 };
}

function monthAfter(year, month) {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

function monthBeforeOrEqual(a, b) {
  return a.year < b.year || (a.year === b.year && a.month <= b.month);
}

function evaluateOneMonth(year, month) {
  return new Promise(async (resolve, reject) => {
    let db;

    try {
      db = await openDatabase();
      const transaction = db.transaction(
        ["settings", "habits", "dailyLogs", "monthlyCycles", "monthlyResults"],
        "readwrite",
      );

      transaction.oncomplete = () => {
        db.close();
        resolve({ evaluated: true });
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error || new Error("تعذر إكمال التقييم الشهري."));
      };
      transaction.onerror = () => {
        // onabort handles the final failure.
      };

      const settingsRequest = transaction.objectStore("settings").get("app");
      const habitsRequest = transaction.objectStore("habits").index("by-status").getAll("active");
      const logsRequest = transaction.objectStore("dailyLogs").getAll();
      const cycleRequest = transaction.objectStore("monthlyCycles").get(monthKey(year, month));

      const results = {};
      let completedRequests = 0;
      const collect = (name, request) => {
        request.onsuccess = () => {
          results[name] = request.result;
          completedRequests += 1;
          if (completedRequests === 4) {
            try {
              const existingCycle = results.cycle;
              if (existingCycle) return;

              const start = monthStartKey(year, month);
              const end = monthEndKey(year, month);
              const eligibleHabits = results.habits.filter(
                (habit) => habit.evaluationStartsOn && habit.evaluationStartsOn <= start,
              );
              const requiredDays = Number(results.settings?.requiredDays ?? 28);
              const monthlyResults = eligibleHabits.map((habit) => {
                const completedDays = results.logs.filter(
                  (log) =>
                    log.habitId === habit.id &&
                    log.date >= start &&
                    log.date <= end,
                ).length;

                return {
                  id: `${habit.id}::${monthKey(year, month)}`,
                  habitId: habit.id,
                  cycleId: monthKey(year, month),
                  year,
                  month,
                  completedDays,
                  requiredDays,
                  passed: completedDays >= requiredDays,
                  evaluatedAt: new Date().toISOString(),
                };
              });

              const allPassed =
                eligibleHabits.length > 0 &&
                monthlyResults.every((result) => result.passed);
              const settings = results.settings ?? {
                id: "app",
                capacity: 1,
                requiredDays: 28,
                dayEndTime: "00:00",
              };
              const capacityBefore = Number(settings.capacity ?? 1);
              const capacityAfter = capacityBefore + (allPassed ? 1 : 0);

              for (const result of monthlyResults) {
                transaction.objectStore("monthlyResults").put(result);
              }

              transaction.objectStore("monthlyCycles").put({
                id: monthKey(year, month),
                year,
                month,
                startDate: start,
                endDate: end,
                eligibleHabitIds: eligibleHabits.map((habit) => habit.id),
                allPassed,
                capacityBefore,
                capacityAfter,
                evaluatedAt: new Date().toISOString(),
              });

              if (allPassed) {
                transaction.objectStore("settings").put({
                  ...settings,
                  capacity: capacityAfter,
                  updatedAt: new Date().toISOString(),
                });
              }
            } catch (error) {
              try { transaction.abort(); } catch {}
              reject(error);
            }
          }
        };
      };

      collect("settings", settingsRequest);
      collect("habits", habitsRequest);
      collect("logs", logsRequest);
      collect("cycle", cycleRequest);
    } catch (error) {
      db?.close();
      reject(error);
    }
  });
}

export async function evaluateClosedMonths(now = new Date()) {
  const db = await openDatabase();
  let activeHabits;

  try {
    const transaction = db.transaction("habits", "readonly");
    activeHabits = await new Promise((resolve, reject) => {
      const request = transaction.objectStore("habits").index("by-status").getAll("active");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }

  const eligibleStartDates = activeHabits
    .map((habit) => habit.evaluationStartsOn)
    .filter(Boolean)
    .sort();

  if (!eligibleStartDates.length) {
    return { evaluatedCount: 0, capacityIncreases: 0 };
  }

  const earliest = eligibleStartDates[0].slice(0, 7).split("-").map(Number);
  let cursor = { year: earliest[0], month: earliest[1] };
  const lastClosed = previousMonth(now);
  let evaluatedCount = 0;
  let capacityIncreases = 0;

  while (monthBeforeOrEqual(cursor, lastClosed)) {
    const result = await evaluateOneMonth(cursor.year, cursor.month);
    if (result.evaluated) {
      evaluatedCount += 1;
    }
    cursor = monthAfter(cursor.year, cursor.month);
  }

  return { evaluatedCount, capacityIncreases };
}
