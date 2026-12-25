import {
  getRecord,
  getRecordsByIndex,
  saveRecord,
  deleteRecord,
  getSettings,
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

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function logicalDateKey(date, dayEndTime) {
  const [endHour, endMinute] = String(dayEndTime || "00:00").split(":").map(Number);
  const boundaryMinutes = (endHour || 0) * 60 + (endMinute || 0);
  const currentMinutes = date.getHours() * 60 + date.getMinutes();
  const logicalDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (currentMinutes < boundaryMinutes) logicalDate.setDate(logicalDate.getDate() - 1);
  return localDateKey(logicalDate);
}

export async function setDailyLog(habitId, date, completed) {
  if (typeof date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) {
    throw new Error("تاريخ تسجيل الإنجاز غير صالح.");
  }

  if (completed) {
    const settings = await getSettings();
    const latestAllowedDate = logicalDateKey(new Date(), settings?.dayEndTime || "00:00");
    if (date > latestAllowedDate) {
      throw new Error("لا يمكن تسجيل إنجاز ليوم في المستقبل. التسجيل متاح لليوم الحالي والأيام السابقة فقط.");
    }
  }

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
