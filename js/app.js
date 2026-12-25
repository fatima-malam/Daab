import { DB_NAME, initializeDatabase } from "./database.js";

const status = document.querySelector("#status");

try {
  const settings = await initializeDatabase();
  status.textContent = `قاعدة البيانات جاهزة. السعة الحالية: ${settings.capacity}.`;
  console.info(`Daab database initialized: ${DB_NAME}`, settings);
} catch (error) {
  status.textContent = "تعذر تهيئة قاعدة البيانات المحلية.";
  console.error("Daab database error:", error);
}
