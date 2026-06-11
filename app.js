const state = {
  mode: "basic",
  activeTab: "console",
  layerSide: "front",
  battleSide: "front",
  turnIndex: 0,
  currentBattle: BATTLE_CARDS[0],
};

const TYPE_META = {
  INT: { label: "음정층", short: "INT" },
  TRI: { label: "3화음층", short: "TRI" },
  DIA: { label: "다이아토닉층", short: "DIA" },
  SEV: { label: "7화음층", short: "SEV" },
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

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function stars(count) {
  return "★".repeat(count);
}

function cardNumber(id) {
  return Number(id.split("-")[1]);
}

function modeLayerCards() {
  if (state.mode === "intro") {
    return LAYER_CARDS.filter(
      (card) => card.type === "INT" || (card.type === "TRI" && cardNumber(card.id) <= 12),
    );
  }

  if (state.mode === "basic") {
    return LAYER_CARDS.filter(
      (card) =>
        card.type === "INT" ||
        card.type === "TRI" ||
        card.type === "DIA" ||
        (card.type === "SEV" && cardNumber(card.id) <= 6),
    );
  }

  return LAYER_CARDS;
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

function layerAnswerRows(card) {
  if (card.type === "INT") {
    return [
      ["음정명", card.answer],
      ["벽", card.walls],
      ["해설", wallExplanation(card.walls)],
    ];
  }

  if (card.type === "SEV") {
    return [
      ["코드 종류", card.answer],
      ["구성음", card.notes],
      ["벽", card.walls],
      ["해설", wallExplanation(card.walls)],
    ];
  }

  return [
    ["코드명", card.answer],
    ["구성음", card.notes],
    ["벽", card.walls],
    ["해설", wallExplanation(card.walls)],
  ];
}

function renderLayerCardFace(card, side) {
  const meta = TYPE_META[card.type];

  if (side === "front") {
    return `
      <article class="prototype-card layer-card type-${card.type.toLowerCase()} side-front">
        <header>
          <span class="type-mark">${meta.short}</span>
          <span>${escapeHtml(card.id)}</span>
          <span>${stars(card.difficulty)}</span>
        </header>
        <div class="card-problem">${escapeHtml(card.problem)}</div>
        <div class="card-info">필요 벽: ${escapeHtml(genericWallLabel(card.walls))}</div>
        <footer>정답 시 지식 토큰 +1</footer>
      </article>
    `;
  }

  const rows = layerAnswerRows(card)
    .map(
      ([label, value]) =>
        `<div class="answer-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`,
    )
    .join("");

  return `
    <article class="prototype-card layer-card side-back">
      <header>
        <span class="type-mark">정답</span>
        <span>${escapeHtml(card.id)}</span>
        <span>${meta.label}</span>
      </header>
      <div class="answer-stack">${rows}</div>
    </article>
  `;
}

function renderLayerCards() {
  const cards = modeLayerCards();
  $("#layerCardCount").textContent = `${GAME.modes[state.mode].name} 기준 ${cards.length}장 표시`;

  $("#layerCardGrid").innerHTML = cards
    .map((card) => {
      if (state.layerSide === "both") {
        return `
          <div class="duplex-pair">
            ${renderLayerCardFace(card, "front")}
            ${renderLayerCardFace(card, "back")}
          </div>
        `;
      }

      return renderLayerCardFace(card, state.layerSide);
    })
    .join("");
}

function renderBattleCardFace(card, side) {
  if (side === "front") {
    return `
      <article class="prototype-card battle-card type-${card.type.toLowerCase()}">
        <header>
          <span class="type-mark">BAT</span>
          <span>${escapeHtml(card.id)}</span>
        </header>
        <div class="battle-prompt">${escapeHtml(card.problem)}</div>
        <footer>10초 안에 답하기</footer>
      </article>
    `;
  }

  return `
    <article class="prototype-card battle-card side-back">
      <header>
        <span class="type-mark">정답</span>
        <span>${escapeHtml(card.id)}</span>
      </header>
      <div class="battle-answer">${escapeHtml(card.answer)}</div>
    </article>
  `;
}

function renderBattleCards() {
  $("#battleCardGrid").innerHTML = BATTLE_CARDS.map((card) => {
    if (state.battleSide === "both") {
      return `
        <div class="duplex-pair battle-pair">
          ${renderBattleCardFace(card, "front")}
          ${renderBattleCardFace(card, "back")}
        </div>
      `;
    }

    return renderBattleCardFace(card, state.battleSide);
  }).join("");
}

function createTable(headers, rows, className = "") {
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");

  return `
    <table class="${className}">
      <thead><tr>${head}</tr></thead>
      <tbody>${body}</tbody>
    </table>
  `;
}

function boardSvg(board, side) {
  const points = side === "front" ? GAME.practicePoints : GAME.challengePoints;
  const title = side === "front" ? board.front : board.back;
  const subtitle = side === "front" ? "연습면 10개 건설점" : "도전면 5개 건설점";
  const pointSvg = points
    .map(
      ([x, y], index) => `
        <g>
          <circle cx="${x}" cy="${140 - y}" r="6" class="build-point" />
          <text x="${x}" y="${144 - y}" text-anchor="middle">${index + 1}</text>
        </g>
      `,
    )
    .join("");

  return `
    <article class="board-face" style="--accent: ${board.accent}">
      <svg viewBox="0 0 140 140" role="img" aria-label="${escapeHtml(title)}">
        <rect x="1" y="1" width="138" height="138" rx="4" class="board-bg" />
        <path d="M10 40 H130 M10 54 H130 M10 68 H130 M10 82 H130 M10 96 H130" class="staff-lines" />
        <path d="M16 112 C42 80 52 128 78 92 S104 58 124 28" class="melody-line" />
        <g class="points">${pointSvg}</g>
        <text x="12" y="18" class="board-title">${escapeHtml(title)}</text>
        <text x="12" y="30" class="board-subtitle">${escapeHtml(subtitle)}</text>
      </svg>
    </article>
  `;
}

function renderBoards() {
  $("#boardGrid").innerHTML = GAME.boards
    .map(
      (board) => `
        <div class="board-set">
          ${boardSvg(board, "front")}
          ${boardSvg(board, "back")}
        </div>
      `,
    )
    .join("");
}

function renderWalls() {
  const walls = GAME.intervalWalls.flatMap((wall) =>
    Array.from({ length: wall.count }, (_, index) => ({ ...wall, copy: index + 1 })),
  );

  $("#wallGrid").innerHTML = walls
    .map(
      (wall) => `
        <article class="wall-card ${wall.size} wall-${wall.id.toLowerCase()}">
          <div class="fold-line"></div>
          <div class="wall-code">${escapeHtml(wall.id)}</div>
          <div class="wall-name">${escapeHtml(wall.name)}</div>
          <div class="wall-meta">${wall.semitones}반음 · ${wall.size === "short" ? "짧은 벽" : "긴 벽"}</div>
        </article>
      `,
    )
    .join("");
}

function tokenMarkup(label, count, className) {
  return Array.from({ length: count }, () => `<span class="token ${className}">${escapeHtml(label)}</span>`).join("");
}

function renderTokens() {
  const diceFaces = GAME.melodyDie
    .map((face) => `<span class="die-label">${escapeHtml(face.face)}</span>`)
    .join("");
  const battleDice = Array.from({ length: 6 }, (_, index) => `<span class="die-label">${index + 1}</span>`).join("");

  $("#tokenGrid").innerHTML = `
    <div class="token-set">
      <h4>지식 토큰 40개</h4>
      <div class="token-wrap">${tokenMarkup("지", 40, "knowledge")}</div>
    </div>
    <div class="token-set">
      <h4>흔들림 토큰 8개</h4>
      <div class="token-wrap">${tokenMarkup("흔", 8, "wobble")}</div>
    </div>
    <div class="token-set">
      <h4>하모니 배지 1개</h4>
      <div class="token-wrap">${tokenMarkup("하모니", 1, "badge-token")}</div>
    </div>
    <div class="token-set">
      <h4>하모니 히어로 말 4개</h4>
      <div class="token-wrap hero-wrap">
        ${["1P", "2P", "3P", "4P"].map((label) => `<span class="hero-token">${label}</span>`).join("")}
      </div>
    </div>
    <div class="token-set dice-set">
      <h4>멜로디 이동 주사위</h4>
      <div class="dice-labels">${diceFaces}</div>
    </div>
    <div class="token-set dice-set">
      <h4>배틀 주사위 2개</h4>
      <div class="dice-labels red">${battleDice}</div>
      <div class="dice-labels blue">${battleDice}</div>
    </div>
  `;
}

function referenceCard(index) {
  const triads = GAME.formulas.triads
    .map(([name, formula, walls]) => `<li><strong>${escapeHtml(name)}</strong> ${escapeHtml(walls)} · ${escapeHtml(formula)}</li>`)
    .join("");
  const sevenths = GAME.formulas.sevenths
    .map(([name, formula, walls]) => `<li><strong>${escapeHtml(name)}</strong> ${escapeHtml(walls)} · ${escapeHtml(formula)}</li>`)
    .join("");
  const diatonic = GAME.formulas.diatonic
    .map(([degree, quality, walls]) => `<span>${escapeHtml(degree)} ${escapeHtml(quality)} ${escapeHtml(walls)}</span>`)
    .join("");

  return `
    <article class="reference-card">
      <header>
        <span>참고 카드</span>
        <strong>${index} / 4</strong>
      </header>
      <h4>음정 벽</h4>
      <p>M3 장3도 · m3 단3도 · P5 완전5도 · d5 감5도 · A5 증5도 · m7 단7도 · M7 장7도</p>
      <h4>3화음</h4>
      <ul>${triads}</ul>
      <h4>7화음</h4>
      <ul>${sevenths}</ul>
      <h4>장조 다이아토닉</h4>
      <div class="diatonic-strip">${diatonic}</div>
    </article>
  `;
}

function renderReferenceCards() {
  $("#referenceCards").innerHTML = Array.from({ length: 4 }, (_, index) => referenceCard(index + 1)).join("");
}

function renderBuildKit() {
  renderBoards();
  renderWalls();
  renderTokens();
  renderReferenceCards();
}

function renderRulebook() {
  $("#rulebookContent").innerHTML = `
    <section>
      <h4>게임 소개</h4>
      <p>${escapeHtml(GAME.subtitle)}</p>
      ${createTable(["항목", "권장 사양"], GAME.playerInfo)}
    </section>
    <section>
      <h4>구성품</h4>
      ${createTable(["구성품", "수량", "크기"], GAME.components)}
    </section>
    <section>
      <h4>카드 읽는 법</h4>
      <p>앞면에는 정답을 노출하지 않고 필요한 벽의 큰 분류만 표시한다. 답을 말한 뒤 세부 음정 벽을 선택한다.</p>
      ${createTable(["판정", "조건", "효과"], [
        ["완전 정답", "이름, 구성음, 벽 선택이 모두 맞음", "건설 가능, 지식 토큰 1개"],
        ["부분 정답", "3개 중 2개가 맞음", "건설 가능, 지식 토큰 없음"],
        ["오답", "3개 중 0~1개만 맞음", "모드에 따라 건설 불가 또는 흔들림 토큰"],
      ])}
    </section>
    <section>
      <h4>게임 준비</h4>
      <ol>
        <li>조성 보드판 3장을 테이블 중앙에 놓는다.</li>
        <li>코드 층 카드 48장을 섞고 각 플레이어에게 3장씩 나누어 준다.</li>
        <li>코드 층 카드 3장을 공개 시장으로 펼친다.</li>
        <li>음정 벽, 토큰, 주사위를 모두가 닿는 곳에 둔다.</li>
        <li>각 플레이어는 하모니 히어로 말 1개를 고른다.</li>
      </ol>
    </section>
    <section>
      <h4>한 턴의 순서</h4>
      <ol>${GAME.turnSteps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    </section>
    <section>
      <h4>멜로디 이동</h4>
      ${createTable(["주사위 면", "이동"], GAME.melodyDie.map((face) => [face.face, face.text]))}
    </section>
    <section>
      <h4>코드 배틀</h4>
      <ol>
        <li>새로 도착한 플레이어가 공격자다.</li>
        <li>공격자는 빨간 주사위, 방어자는 파란 주사위를 굴린다.</li>
        <li>배틀 카드 1장을 공개하고 두 플레이어는 10초 안에 답한다.</li>
        <li>완전 정답 +2, 부분 정답 +1, 오답 +0을 더한다.</li>
        <li>동점이면 방어자가 이긴다. 대회 모드에서는 서든데스를 한다.</li>
      </ol>
    </section>
    <section>
      <h4>게임 종료와 승리</h4>
      <ul>
        <li>타워가 무너지거나 카드 더미가 소진되거나 지식 토큰 10개를 모으면 게임이 끝난다.</li>
        <li>타워가 무너졌을 때 하모니 배지를 가진 플레이어가 승리한다.</li>
        <li>배지 보유자가 직접 무너뜨렸다면 나머지 플레이어 전원이 공동 승리한다.</li>
      </ul>
      ${createTable(["항목", "점수"], GAME.scoring)}
    </section>
    <section>
      <h4>난이도별 모드</h4>
      ${Object.values(GAME.modes)
        .filter((mode) => mode.name !== "전체 보기")
        .map(
          (mode) => `
            <div class="mode-card">
              <strong>${escapeHtml(mode.name)}</strong>
              <p>${escapeHtml(mode.target)} · ${escapeHtml(mode.cards)}</p>
              <ul>${mode.rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join("")}</ul>
            </div>
          `,
        )
        .join("")}
    </section>
  `;
}

function answerTableForCards(cards) {
  return createTable(
    ["ID", "문제", "정답", "구성음", "벽"],
    cards.map((card) => [
      card.id,
      card.problem,
      card.answer,
      card.notes || "",
      card.walls,
    ]),
    "answer-table",
  );
}

function renderAnswerBook() {
  const groups = ["INT", "TRI", "DIA", "SEV"];
  const layerTables = groups
    .map((type) => {
      const cards = LAYER_CARDS.filter((card) => card.type === type);
      return `<h4>${TYPE_META[type].label}</h4>${answerTableForCards(cards)}`;
    })
    .join("");
  const battleRows = BATTLE_CARDS.map((card) => [card.id, card.problem, card.answer]);

  $("#answerBookContent").innerHTML = `
    ${layerTables}
    <h4>배틀 카드</h4>
    ${createTable(["ID", "문제", "정답"], battleRows, "answer-table")}
  `;
}

function renderTesting() {
  $("#testTargets").innerHTML = createTable(["확인 항목", "목표값"], GAME.testTargets);
  $("#playtestSheet").innerHTML = createTable(
    ["항목", "기록"],
    GAME.playtestRows.map((row) => [row, ""]),
    "record-table",
  );
  $("#blindQuestions").innerHTML = GAME.blindQuestions.map((question) => `<li>${escapeHtml(question)}</li>`).join("");
  $("#productionChecklist").innerHTML = GAME.productionChecklist
    .map((item) => `<li><span class="box"></span>${escapeHtml(item)}</li>`)
    .join("");
}

function renderTurnSteps() {
  $("#turnSteps").innerHTML = GAME.turnSteps
    .map(
      (step, index) => `
        <li class="${index < state.turnIndex ? "done" : ""} ${index === state.turnIndex ? "current" : ""}">
          <button type="button" data-step="${index}">
            <span>${index + 1}</span>
            ${escapeHtml(step)}
          </button>
        </li>
      `,
    )
    .join("");
}

function renderDiceFaces() {
  $("#melodyFaces").innerHTML = GAME.melodyDie
    .map((face) => `<span>${escapeHtml(face.face)}</span>`)
    .join("");
}

function rollMelody() {
  const result = GAME.melodyDie[Math.floor(Math.random() * GAME.melodyDie.length)];
  $("#melodyResult").textContent = result.face;
  $("#melodyText").textContent = state.mode === "intro" && result.value === -1 ? "입문 모드: 이동 없음" : result.text;
}

function renderBattleDraw() {
  const card = state.currentBattle;
  $("#battleDraw").innerHTML = `
    <div class="mini-card type-${card.type.toLowerCase()}">
      <div>
        <span class="type-mark">BAT</span>
        <strong>${escapeHtml(card.id)}</strong>
      </div>
      <p>${escapeHtml(card.problem)}</p>
      <details>
        <summary>정답</summary>
        <strong>${escapeHtml(card.answer)}</strong>
      </details>
    </div>
  `;
}

function drawBattleCard() {
  state.currentBattle = BATTLE_CARDS[Math.floor(Math.random() * BATTLE_CARDS.length)];
  renderBattleDraw();
}

function calculateBattle() {
  const attack = Number($("#attackDie").value) + Number($("#attackBonus").value);
  const defense = Number($("#defenseDie").value) + Number($("#defenseBonus").value);
  const winner = attack > defense ? "공격자 승리" : "방어자 승리";
  $("#battleWinner").textContent = `공격 ${attack}점 · 방어 ${defense}점 · ${winner}`;
}

function renderDeckStats() {
  const mode = GAME.modes[state.mode];
  const cards = modeLayerCards();
  const counts = cards.reduce((acc, card) => {
    acc[card.type] = (acc[card.type] || 0) + 1;
    return acc;
  }, {});

  $("#deckStats").innerHTML = ["INT", "TRI", "DIA", "SEV"]
    .map(
      (type) => `
        <div class="stat type-${type.toLowerCase()}">
          <span>${TYPE_META[type].short}</span>
          <strong>${counts[type] || 0}</strong>
        </div>
      `,
    )
    .join("");

  $("#modeRules").innerHTML = `
    <h3>${escapeHtml(mode.name)}</h3>
    <p>${escapeHtml(mode.target)}</p>
    <p><strong>사용 구성</strong> ${escapeHtml(mode.cards)}</p>
    <ul>${mode.rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join("")}</ul>
  `;
}

function renderConsole() {
  renderTurnSteps();
  renderDiceFaces();
  renderBattleDraw();
  renderDeckStats();
}

function setActiveTab(tabId) {
  state.activeTab = tabId;

  $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === tabId));
  $$(".panel").forEach((panel) => panel.classList.toggle("active", panel.id === tabId));
}

function handlePrint(mode) {
  const activePanel = $(`#${state.activeTab}`);

  $$(".panel").forEach((panel) => panel.classList.remove("print-target"));
  document.body.classList.remove("print-active", "print-all");

  if (mode === "active") {
    activePanel.classList.add("print-target");
    document.body.classList.add("print-active");
  } else {
    document.body.classList.add("print-all");
  }

  window.print();

  window.setTimeout(() => {
    activePanel.classList.remove("print-target");
    document.body.classList.remove("print-active", "print-all");
  }, 300);
}

function bindEvents() {
  $("#modeSelect").addEventListener("change", (event) => {
    state.mode = event.target.value;
    renderLayerCards();
    renderDeckStats();
    rollMelody();
  });

  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setActiveTab(tab.dataset.tab));
  });

  $$("[data-side]").forEach((button) => {
    button.addEventListener("click", () => {
      state.layerSide = button.dataset.side;
      $$("[data-side]").forEach((item) => item.classList.toggle("active", item === button));
      renderLayerCards();
    });
  });

  $$("[data-battle-side]").forEach((button) => {
    button.addEventListener("click", () => {
      state.battleSide = button.dataset.battleSide;
      $$("[data-battle-side]").forEach((item) => item.classList.toggle("active", item === button));
      renderBattleCards();
    });
  });

  $("#turnSteps").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-step]");
    if (!button) return;
    state.turnIndex = Number(button.dataset.step);
    renderTurnSteps();
  });

  $("#completeNext").addEventListener("click", () => {
    state.turnIndex = Math.min(GAME.turnSteps.length, state.turnIndex + 1);
    renderTurnSteps();
  });

  $("#resetSteps").addEventListener("click", () => {
    state.turnIndex = 0;
    renderTurnSteps();
  });

  $("#rollMelody").addEventListener("click", rollMelody);
  $("#drawBattle").addEventListener("click", drawBattleCard);
  $("#rollBattle").addEventListener("click", calculateBattle);

  $$("#attackDie, #attackBonus, #defenseDie, #defenseBonus").forEach((input) => {
    input.addEventListener("input", calculateBattle);
    input.addEventListener("change", calculateBattle);
  });

  $$("[data-print]").forEach((button) => {
    button.addEventListener("click", () => handlePrint(button.dataset.print));
  });
}

function renderAll() {
  renderConsole();
  renderLayerCards();
  renderBattleCards();
  renderBuildKit();
  renderRulebook();
  renderAnswerBook();
  renderTesting();
  rollMelody();
  calculateBattle();
}

renderAll();
bindEvents();
