/* Tarayıcıda CSV indirme. Hücreler tablo programlarında formül olarak çalışmasın diye kaçırılır (=, +, -, @). */

export type CsvRow = Record<string, string | number | boolean | null | undefined>;

/** Formül gibi başlayan metni kaçırır; sayılar (negatif tutar dahil) olduğu gibi kalır, aksi halde tablo programında metne döner. */
const neutralize = (value: CsvRow[string]) => {
  const text = value === null || value === undefined ? "" : String(value);
  const numeric = typeof value === "number" || /^-?\d+(\.\d+)?$/.test(text);
  return !numeric && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
};

const cell = (value: CsvRow[string]) => {
  const safe = neutralize(value);
  return /[";\r\n,]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: readonly CsvRow[]) {
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return [headers.map(cell).join(","), ...rows.map((row) => headers.map((key) => cell(row[key])).join(","))].join("\n");
}

export function downloadCsv(name: string, rows: readonly CsvRow[]) {
  const blob = new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `qualytiq-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Excel'in doğrudan açtığı .xls (HTML tablo) dosyası; hücreler CSV ile aynı biçimde kaçırılır. */
export function downloadExcel(name: string, rows: readonly CsvRow[]) {
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const escape = (value: CsvRow[string]) => {
    return neutralize(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[char] ?? char);
  };
  const html = `<html><head><meta charset="utf-8"></head><body><table><thead><tr>${headers.map((key) => `<th>${escape(key)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((key) => `<td>${escape(row[key])}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
  const url = URL.createObjectURL(new Blob(["﻿" + html], { type: "application/vnd.ms-excel;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `qualytiq-${name}-${new Date().toISOString().slice(0, 10)}.xls`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
