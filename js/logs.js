import {
  getRecord,
  getRecordsByIndex,
  saveRecord,
  deleteRecord,
} from "./database.js";

export function getDailyLogId(habitId, date) {
  return `${habitId}::${date}`;
}

export function getDailyLogsForDate(date) {
  return getRecordsByIndex("dailyLogs", "by-date", date);
}

export function getDailyLog(habitId, date) {
  return getRecord("dailyLogs", getDailyLogId(habitId, date));
}

export async function setDailyLog(habitId, date, completed) {
  const id = getDailyLogId(habitId, date);

  if (!completed) {
    await deleteRecord("dailyLogs", id);
    return null;
  }

  const existing = await getRecord("dailyLogs", id);
  const record = {
    id,
    habitId,
    date,
    completedAt: existing?.completedAt ?? new Date().toISOString(),
  };

  await saveRecord("dailyLogs", record);
  return record;
}
