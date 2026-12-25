import { DB_NAME, openDatabase } from "./database.js";

const status = document.querySelector("#status");

try {
  const db = await openDatabase();
  status.textContent = "قاعدة البيانات جاهزة.";
  console.info(`Daab database opened: ${DB_NAME}`);
  db.close();
} catch (error) {
  status.textContent = "تعذر فتح قاعدة البيانات المحلية.";
  console.error("Daab database error:", error);
}
