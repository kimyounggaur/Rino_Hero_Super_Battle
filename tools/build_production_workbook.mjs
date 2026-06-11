import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const OUT = "production_package";
const DATA_DIR = path.join(OUT, "03_excel_csv");
const QA_DIR = path.join(OUT, "_qa", "workbook_previews");
const data = JSON.parse(await fs.readFile(path.join(DATA_DIR, "game_data.json"), "utf8"));

const TYPE_LABELS = {
  INT: "음정층",
  TRI: "3화음층",
  DIA: "다이아토닉층",
  SEV: "7화음층",
};

const WALL_NAMES = {
  M3: "장3도",
  m3: "단3도",
  P5: "완전5도",
  d5: "감5도",
  A5: "증5도",
  m7: "단7도",
  M7: "장7도",
};

function colName(n) {
  let result = "";
  while (n > 0) {
    const mod = (n - 1) % 26;
    result = String.fromCharCode(65 + mod) + result;
    n = Math.floor((n - mod) / 26);
  }
  return result;
}

function difficulty(card) {
  return "★".repeat(Number(card.difficulty || 1));
}

function genericWallLabel(walls) {
  const tokens = walls.split("+").map((token) => token.trim());
  const groups = [];
  if (tokens.some((token) => token === "M3" || token === "m3")) groups.push("3도벽");
  if (tokens.some((token) => ["P5", "d5", "A5"].includes(token))) groups.push("5도벽");
  if (tokens.some((token) => token === "m7" || token === "M7")) groups.push("7도벽");
  return groups.length ? groups.join(" + ") : "음정벽 1개";
}

function wallExplanation(walls) {
  return walls
    .split("+")
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => `${token} ${WALL_NAMES[token] ?? ""}`.trim())
    .join(", ");
}

function sheetWrite(sheet, headers, rows, options = {}) {
  const matrix = [headers, ...rows];
  const end = `${colName(headers.length)}${matrix.length}`;
  const range = sheet.getRange(`A1:${end}`);
  range.values = matrix;
  sheet.getRange(`A1:${colName(headers.length)}1`).format = {
    fill: options.headerFill || "#2F8F83",
    font: { bold: true, color: "#FFFFFF" },
    wrapText: true,
  };
  sheet.getRange(`A1:${colName(headers.length)}1`).format.rowHeightPx = 28;
  range.format = {
    borders: { preset: "all", style: "thin", color: "#D7DED8" },
    wrapText: true,
  };
  sheet.freezePanes.freezeRows(1);
  range.format.autofitColumns();
  return range;
}

function addSummary(workbook) {
  const sheet = workbook.worksheets.add("Summary");
  sheet.showGridLines = false;
  sheet.getRange("A1:D1").merge();
  sheet.getRange("A1").values = [["하모니 타워: 코드 히어로 배틀 제작 마스터"]];
  sheet.getRange("A1:D1").format = {
    fill: "#1D211F",
    font: { bold: true, color: "#FFFFFF", size: 16 },
  };
  sheet.getRange("A1:D1").format.rowHeightPx = 34;
  const rows = [
    ["문서 버전", data.game.version, "기본판 범위", "음정, 3화음, 7화음, 다이아토닉 코드"],
    ["코드 층 카드", data.layerCards.length, "배틀 카드", data.battleCards.length],
    ["음정 벽", data.game.intervalWalls.reduce((sum, wall) => sum + Number(wall.count), 0), "보드판", data.game.boards.length],
    ["권장 인원", "2~4명", "플레이 시간", "20~35분"],
    ["출시 게이트", "카드 오류 0개", "수업 적합성", "40분 수업 가능"],
  ];
  sheet.getRange("A3:D7").values = rows;
  sheet.getRange("A3:D7").format = {
    borders: { preset: "all", style: "thin", color: "#D7DED8" },
    wrapText: true,
  };
  sheet.getRange("A3:D7").format.rowHeightPx = 26;
  sheet.getRange("A3:A7").format = { fill: "#EFF8F6", font: { bold: true } };
  sheet.getRange("C3:C7").format = { fill: "#EFF8F6", font: { bold: true } };
  sheet.getRange("A1:D7").format.autofitColumns();
}

const workbook = Workbook.create();
addSummary(workbook);

sheetWrite(
  workbook.worksheets.add("BOM"),
  ["구성품", "수량", "권장 크기", "권장 재질", "역할"],
  data.game.components.map(([name, count, size]) => {
    const material = name.includes("카드") || name.includes("벽") ? "300g~350g 무광 카드지" : "보드지/목재/아크릴";
    const role = name.includes("카드") ? "문제/정답/타워 구성" : name.includes("보드") ? "건설 시작 지점" : "게임 운영";
    return [name, count, size, material, role];
  }),
);

sheetWrite(
  workbook.worksheets.add("Layer Cards"),
  ["ID", "카드 종류", "유형", "앞면 문제", "정답/코드명", "구성음", "필요 벽", "앞면 벽 표시", "난이도", "해설"],
  data.layerCards.map((card) => [
    card.id,
    TYPE_LABELS[card.type],
    card.type,
    card.problem,
    card.answer,
    card.notes || "",
    card.walls,
    genericWallLabel(card.walls),
    difficulty(card),
    wallExplanation(card.walls),
  ]),
  { headerFill: "#2F65B0" },
);

sheetWrite(
  workbook.worksheets.add("Battle Cards"),
  ["ID", "유형", "문제", "정답"],
  data.battleCards.map((card) => [card.id, card.type, card.problem, card.answer]),
  { headerFill: "#1D211F" },
);

sheetWrite(
  workbook.worksheets.add("Walls"),
  ["벽 기호", "이름", "반음 수", "물리 분류", "수량"],
  data.game.intervalWalls.map((wall) => [wall.id, wall.name, wall.semitones, wall.size === "short" ? "짧은 벽" : "긴 벽", wall.count]),
  { headerFill: "#B98519" },
);

sheetWrite(
  workbook.worksheets.add("QA Checklist"),
  ["검수 항목", "상태", "메모"],
  data.game.productionChecklist.map((item) => [item, "미검수", ""]),
  { headerFill: "#B95536" },
);

sheetWrite(
  workbook.worksheets.add("Playtest"),
  ["항목", "기록"],
  data.game.playtestRows.map((row) => [row, ""]),
  { headerFill: "#2F8F83" },
);

sheetWrite(
  workbook.worksheets.add("Test Targets"),
  ["확인 항목", "목표값"],
  data.game.testTargets,
  { headerFill: "#2F8F83" },
);

await fs.mkdir(DATA_DIR, { recursive: true });
await fs.mkdir(QA_DIR, { recursive: true });

for (const sheetName of [
  "Summary",
  "BOM",
  "Layer Cards",
  "Battle Cards",
  "Walls",
  "QA Checklist",
  "Playtest",
  "Test Targets",
]) {
  const preview = await workbook.render({ sheetName, autoCrop: "all", scale: 1, format: "png" });
  await fs.writeFile(path.join(QA_DIR, `${sheetName.replaceAll(" ", "_").toLowerCase()}.png`), new Uint8Array(await preview.arrayBuffer()));
}

const xlsx = await SpreadsheetFile.exportXlsx(workbook);
const outputPath = path.join(DATA_DIR, "harmony_tower_production_master.xlsx");
await xlsx.save(outputPath);

const manifestPath = path.join(OUT, "manifest.json");
const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
const rel = "03_excel_csv/harmony_tower_production_master.xlsx";
if (!manifest.files.includes(rel)) {
  manifest.files.push(rel);
}
manifest.counts.xlsx_files = 1;
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");

console.log(JSON.stringify({ outputPath, previewCount: 8 }, null, 2));
