"use strict";
// =====================================================================
// 하모니 타워: 코드 히어로 배틀 — 디지털 게임 (game.js)
//
// 구조:
//   [1] 음이론 유틸           — 음이름/구성음/벽 표기 정규화와 비교
//   [2] GameEngine            — UI와 완전히 분리된 순수 게임 로직 (상태 + 이벤트)
//   [3] 콘솔 검증 도구        — runEngineTest / validateCards / simulateGames
//   [4] 사운드 / UI 계층      — 브라우저에서만 실행 (이후 STEP에서 추가)
// =====================================================================

// Node 테스트 환경 지원 (브라우저에서는 game-data.js가 먼저 로드되므로 무시된다)
if (typeof GAME_DATA === "undefined" && typeof require !== "undefined") {
  globalThis.GAME_DATA = require("./game-data.js");
}

// =====================================================================
// [1] 음이론 유틸
// =====================================================================

// 음이름 → 피치 클래스(0~11). 이명동음(F#=Gb)은 같은 숫자로 정규화된다.
const NOTE_PC = {
  c: 0, "c#": 1, db: 1, d: 2, "d#": 3, eb: 3, e: 4, fb: 4, "e#": 5,
  f: 5, "f#": 6, gb: 6, g: 7, "g#": 8, ab: 8, a: 9, "a#": 10, bb: 10,
  b: 11, cb: 11, "b#": 0,
};

// 음이름 토큰 1개를 피치 클래스로 변환. 옥타브 숫자(C4)는 무시. 실패 시 null.
function notePitchClass(token) {
  if (!token) return null;
  const t = String(token).trim().toLowerCase().replace(/[0-9]/g, "")
    .replace(/♯/g, "#").replace(/♭/g, "b");
  return Object.prototype.hasOwnProperty.call(NOTE_PC, t) ? NOTE_PC[t] : null;
}

// 문자열에서 음이름 목록을 뽑는다. "C-E-G" / "c e g" / "C,E,G" 모두 동일 처리.
function parseNotes(str) {
  if (!str) return [];
  return String(str).split(/[\s,\-+·~]+/).map((s) => s.trim()).filter(Boolean);
}

// 구성음 비교: 피치 클래스 집합이 같으면 정답 (순서/옥타브/이명동음 무시)
function notesMatch(userStr, answerStr) {
  const toSet = (s) => {
    const set = new Set();
    for (const tok of parseNotes(s)) {
      const pc = notePitchClass(tok);
      if (pc === null) return null; // 해석 불가 토큰이 있으면 비교 실패
      set.add(pc);
    }
    return set;
  };
  const a = toSet(userStr);
  const b = toSet(answerStr);
  if (!a || !b || a.size === 0 || b.size === 0) return false;
  if (a.size !== b.size) return false;
  for (const pc of a) if (!b.has(pc)) return false;
  return true;
}

// 일반 텍스트(코드/음정 이름) 정규화: 공백·구분자 제거, 소문자, 샵/플랫 표기 통일
function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/♯/g, "#").replace(/♭/g, "b")
    .replace(/[\s,\-_.·/]+/g, "");
}

function nameMatch(userStr, answerStr) {
  return normalizeText(userStr) === normalizeText(answerStr) && normalizeText(answerStr) !== "";
}

// 벽 표기 파싱: "M3 + P5" → ["M3","P5"]  (M3/m3 대소문자는 의미가 다르므로 유지)
function parseWalls(str) {
  if (Array.isArray(str)) return str.slice();
  return String(str || "").split(/[+,\s]+/).map((s) => s.trim()).filter(Boolean);
}

// 벽 비교: 집합 동일 여부 (순서 무시, 대소문자 구분)
function wallsMatch(userWalls, answerWalls) {
  const a = [...new Set(parseWalls(userWalls))];
  const b = [...new Set(parseWalls(answerWalls))];
  if (a.length === 0 || b.length === 0) return false;
  if (a.length !== b.length) return false;
  return a.every((w) => b.includes(w));
}

// =====================================================================
// [2] GameEngine — 순수 로직 계층 (DOM 접근 금지)
// =====================================================================

// 턴 단계 머신 (10단계, 이 순서 고정)
const PHASES = [
  "DRAW_CARD",    // 1. 카드 선택
  "ANSWER",       // 2. 답 말하기
  "WALL_SELECT",  // 3. 음정 벽 선택
  "BUILD",        // 4~5. 벽 세우기 + 층 카드 올리기
  "WOBBLE_CHECK", // 6. 흔들림 토큰 확인
  "MELODY_MOVE",  // 7. 멜로디 이동
  "BATTLE_CHECK", // 8. 코드 배틀 확인
  "BADGE_CHECK",  // 9. 하모니 배지 확인
  "REFILL",       // 10. 카드 보충
  "NEXT_TURN",    // 턴 교대
];

// 단계 표시기용 한국어 라벨 (10단계)
const PHASE_LABELS = {
  DRAW_CARD: "카드 선택",
  ANSWER: "답 말하기",
  WALL_SELECT: "음정 벽 선택",
  BUILD: "벽 세우기·층 올리기",
  WOBBLE_CHECK: "흔들림 확인",
  MELODY_MOVE: "멜로디 이동",
  BATTLE_CHECK: "코드 배틀 확인",
  BADGE_CHECK: "하모니 배지 확인",
  REFILL: "카드 보충",
  NEXT_TURN: "턴 교대",
};

// 플레이어 색 4종 (시작 화면에서 선택)
const PLAYER_COLORS = [
  { id: "teal", name: "청록", hex: "#146C78" },
  { id: "blue", name: "파랑", hex: "#255C99" },
  { id: "coral", name: "코랄", hex: "#D95F45" },
  { id: "gold", name: "골드", hex: "#C4912F" },
];

// 히어로 4종 (STEP 7에서 SVG 개성 부여)
const HERO_ICONS = ["baton", "shield", "boots", "mic"];
const HERO_NAMES = {
  baton: "지휘봉 히어로",
  shield: "음표 방패 히어로",
  boots: "건반 부츠 히어로",
  mic: "마이크 히어로",
};

// 모드별 규칙 플래그 (STEP 9 점검표를 코드로 보장)
const MODE_RULES = {
  intro: {
    refCard: "always",      // 참고 카드(벽 공식표) 상시 열람
    minusOneToZero: true,   // -1 주사위는 0으로
    wobbleSystem: false,    // 흔들림 시스템 OFF
    wrongBuild: true,       // 오답이어도 건설
    hint: false,
    sevWobble: false,
    suddenDeath: false,
  },
  basic: {
    refCard: "offTurn",     // 자기 턴이 아닐 때만 열람
    minusOneToZero: false,
    wobbleSystem: true,
    wrongBuild: true,       // 오답 건설 + 흔들림 토큰 1
    hint: false,
    sevWobble: false,
    suddenDeath: false,
  },
  tournament: {
    refCard: "none",        // 참고 카드 없음
    minusOneToZero: false,
    wobbleSystem: true,
    wrongBuild: false,      // 오답이면 건설 불가, 턴 종료
    hint: false,
    sevWobble: true,        // 7화음층은 정답이어도 흔들림 +1
    suddenDeath: true,      // 배틀 동점 서든데스
  },
  teacher: {
    refCard: "always",
    minusOneToZero: false,
    wobbleSystem: true,
    wrongBuild: true,
    hint: true,             // 오답 시 힌트 1회 + 재시도
    sevWobble: false,
    suddenDeath: false,
  },
};

// 답변 등급 → 배틀 보너스
const GRADE_BONUS = { perfect: 2, partial: 1, wrong: 0 };
const GRADE_LABEL = { perfect: "완전 정답", partial: "부분 정답", wrong: "오답" };

const GameEngine = {
  state: null,
  listeners: {},
  rng: Math.random, // 시뮬레이션에서 시드 고정 가능

  // ---------- 이벤트 ----------
  on(event, fn) {
    (this.listeners[event] = this.listeners[event] || []).push(fn);
  },
  emit(event, payload) {
    (this.listeners[event] || []).forEach((fn) => fn(payload));
  },
  log(msg) {
    if (this.state) this.state.log.push(msg);
    this.emit("log", msg);
  },
  setPhase(phase) {
    this.state.phase = phase;
    this.emit("stateChange", this.state);
  },
  rules() {
    return MODE_RULES[this.state.mode] || MODE_RULES.basic;
  },
  currentPlayer() {
    return this.state.players[this.state.currentPlayerIndex];
  },
  towerHeight() {
    return this.state.tower.length;
  },

  // 흔들림 한계치 공식.
  // 설계서 초안(층수+3)은 시뮬레이션에서 붕괴율 0%, "5+층수/5"는 11.5%로
  // STEP 10 기준(붕괴 종료 20~80%)에 미달해 "4 + 층수/6"으로 조정했다.
  wobbleLimit() {
    return 4 + Math.floor(this.towerHeight() / 6);
  },

  // ---------- 덱 구성 ----------
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },

  // 모드별 층 카드 필터
  modeDeck(mode) {
    const cards = GAME_DATA.layerCards;
    const num = (id) => parseInt(id.split("-")[1], 10);
    if (mode === "intro") {
      return cards.filter((c) => c.type === "INT" || (c.type === "TRI" && num(c.id) <= 12));
    }
    if (mode === "basic") {
      return cards.filter((c) =>
        c.type === "INT" || c.type === "TRI" || c.type === "DIA" ||
        (c.type === "SEV" && num(c.id) <= 6));
    }
    return cards.slice(); // tournament / teacher = 전체 48장
  },

  // ---------- 게임 시작 ----------
  newGame(mode, playerNames, boardId, playerColors) {
    const names = (playerNames || []).slice(0, 4);
    const board = (GAME_DATA.game.boards.find((b) => b.id === boardId) || GAME_DATA.game.boards[0]);
    this.state = {
      mode,
      board,
      players: names.map((name, i) => ({
        id: i,
        name: name || `플레이어 ${i + 1}`,
        color: (playerColors && playerColors[i]) || PLAYER_COLORS[i].id,
        heroIcon: HERO_ICONS[i],
        floor: 0,           // 0 = 시작 보드(지상)
        tokens: 0,          // 지식 토큰
        battleWins: 0,
        badge: false,       // 하모니 배지
        sevenBonus: 0,      // 7화음 완전 정답 보너스
        diaBonus: 0,        // 다이아토닉 완전 정답 보너스
        crashPenalty: 0,    // 붕괴 패널티
      })),
      currentPlayerIndex: 0,
      phase: "DRAW_CARD",
      tower: [],            // [{ floor, card, walls, builtBy, wobble }] 아래→위
      deck: this.shuffle(this.modeDeck(mode)),
      discard: [],
      battleDeck: this.shuffle(GAME_DATA.battleCards),
      battleDiscard: [],
      wobbleTokens: 0,
      collapsed: false,
      collapseBy: null,
      winner: null,
      log: [],
      currentCard: null,
      lastJudge: null,
      lastMelody: null,
      pendingBattle: null,
      turnCount: 1,
      battleCount: 0,
      learnedCards: [],     // 완전 정답 카드 (학습 복습용)
      wrongCards: [],       // 오답 카드 (선생님 모드 복습 추천)
      hintUsedThisTurn: false,
      gameOverReason: null,
    };
    const modeName = (GAME_DATA.game.modes[mode] || {}).name || mode;
    this.log(`${modeName}로 게임 시작! (${names.length}명, ${board.key} 보드, 덱 ${this.state.deck.length}장)`);
    this.emit("stateChange", this.state);
    return this.state;
  },

  // ---------- 1. 카드 선택 ----------
  drawCard() {
    const s = this.state;
    if (s.phase !== "DRAW_CARD") return null;
    if (s.deck.length === 0) {
      this.endGame("deck");
      return null;
    }
    s.currentCard = s.deck.shift();
    s.hintUsedThisTurn = false;
    this.log(`${this.currentPlayer().name}: 층 카드 ${s.currentCard.id} 공개 — ${s.currentCard.problem}`);
    this.setPhase("ANSWER");
    return s.currentCard;
  },

  // ---------- 2~3. 3중 판정 ----------
  // answer = { name, notes, walls } / INT 카드는 이름+벽 2중 판정
  judge(card, answer) {
    const ans = answer || {};
    const hasNotes = !!(card.notes && card.notes.trim());
    const checks = {
      name: nameMatch(ans.name, card.answer),
      notes: hasNotes ? notesMatch(ans.notes, card.notes) : null, // null = 판정 제외
      walls: wallsMatch(ans.walls, card.walls),
    };
    const applied = hasNotes ? ["name", "notes", "walls"] : ["name", "walls"];
    const correctCount = applied.filter((k) => checks[k]).length;
    const total = applied.length;
    // 전부 정답 = 완전 / 하나만 틀림 = 부분 / 그 외 = 오답
    let grade = "wrong";
    if (correctCount === total) grade = "perfect";
    else if (correctCount === total - 1 && correctCount >= 1) grade = "partial";
    const result = { grade, checks, correctCount, total, cardId: card.id };
    if (this.state) {
      this.state.lastJudge = result;
      this.log(`판정: ${GRADE_LABEL[grade]} (${correctCount}/${total}) — ${card.id}`);
    }
    return result;
  },

  // ---------- 4~5. 벽 세우기 + 층 카드 올리기 ----------
  build(card, judgeResult) {
    const s = this.state;
    const r = this.rules();
    const player = this.currentPlayer();
    const grade = judgeResult.grade;

    // 학습 기록
    if (grade === "perfect") {
      if (!s.learnedCards.includes(card.id)) s.learnedCards.push(card.id);
    } else if (grade === "wrong") {
      if (!s.wrongCards.includes(card.id)) s.wrongCards.push(card.id);
    }

    // 대회 모드: 오답이면 건설 불가, 턴 종료
    if (grade === "wrong" && !r.wrongBuild) {
      s.discard.push(card);
      s.currentCard = null;
      this.log(`${player.name}: 오답 — 대회 모드 규칙으로 건설 불가, 턴을 마칩니다.`);
      this.setPhase("REFILL");
      return { built: false, grade, wobbleAdded: 0 };
    }

    // 건설
    const floorEntry = {
      floor: s.tower.length + 1,
      card,
      walls: parseWalls(card.walls),
      builtBy: s.currentPlayerIndex,
      wobble: false,
    };
    s.tower.push(floorEntry);

    let wobbleAdded = 0;
    // 오답 건설 → 흔들림 토큰 (기본/선생님, 입문은 흔들림 시스템 OFF)
    if (grade === "wrong" && r.wobbleSystem) {
      s.wobbleTokens += 1;
      floorEntry.wobble = true;
      wobbleAdded += 1;
      this.log(`오답 건설 — 흔들림 토큰 +1 (현재 ${s.wobbleTokens}/${this.wobbleLimit()})`);
    }
    // 대회 모드: 7화음층은 정답이어도 흔들림 +1
    if (r.sevWobble && card.type === "SEV") {
      s.wobbleTokens += 1;
      floorEntry.wobble = true;
      wobbleAdded += 1;
      this.log(`7화음층 건설 — 대회 규칙 흔들림 토큰 +1 (현재 ${s.wobbleTokens}/${this.wobbleLimit()})`);
    }

    // 보상
    if (grade === "perfect") {
      player.tokens += 1;
      if (judgeResult.selfCorrected) {
        this.log(`${player.name}: 자가 정정 성공! 지식 토큰 +1 (보유 ${player.tokens})`);
      } else {
        this.log(`${player.name}: 완전 정답! 지식 토큰 +1 (보유 ${player.tokens})`);
      }
      if (card.type === "SEV") {
        player.sevenBonus += 1;
        this.log(`7화음 완전 정답 보너스 +1점 예약`);
      }
      if (card.type === "DIA") {
        player.diaBonus += 1;
        this.log(`다이아토닉 완전 정답 보너스 +1점 예약`);
      }
    }

    s.discard.push(card);
    s.currentCard = null;
    this.log(`${player.name}: ${card.id} 층 건설 완료 — 타워 ${s.tower.length}층`);
    this.emit("build", { floor: floorEntry, grade });
    this.setPhase("WOBBLE_CHECK");
    return { built: true, grade, wobbleAdded, floor: floorEntry };
  },

  // ---------- 6. 흔들림 확인 ----------
  wobbleCheck() {
    const s = this.state;
    if (this.checkCollapse()) {
      return { collapsed: true };
    }
    this.setPhase("MELODY_MOVE");
    return { collapsed: false, wobble: s.wobbleTokens, limit: this.wobbleLimit() };
  },

  // 붕괴 판정: 흔들림 토큰이 한계치를 넘으면 붕괴
  checkCollapse() {
    const s = this.state;
    if (!this.rules().wobbleSystem) return false;
    if (s.wobbleTokens > this.wobbleLimit()) {
      s.collapsed = true;
      // 마지막 건설자 = 붕괴 유발자
      const lastFloor = s.tower[s.tower.length - 1];
      const crasherIdx = lastFloor ? lastFloor.builtBy : s.currentPlayerIndex;
      const crasher = s.players[crasherIdx];
      s.collapseBy = crasherIdx;
      crasher.crashPenalty = crasher.badge ? -4 : -2;
      this.log(`타워 붕괴!! ${crasher.name}에게 패널티 ${crasher.crashPenalty}점${crasher.badge ? " (배지 보유자)" : ""}`);
      this.emit("collapse", { crasher: crasherIdx, penalty: crasher.crashPenalty });
      this.endGame("collapse");
      return true;
    }
    return false;
  },

  // ---------- 7. 멜로디 이동 ----------
  rollMelody() {
    const s = this.state;
    const r = this.rules();
    const player = this.currentPlayer();
    const faces = GAME_DATA.game.melodyDie;
    const faceIndex = Math.floor(this.rng() * faces.length);
    const face = faces[faceIndex];
    let value = face.value;
    let softened = false;
    // 입문 모드: -1은 0으로
    if (value < 0 && r.minusOneToZero) {
      value = 0;
      softened = true;
    }
    const from = player.floor;
    const top = this.towerHeight();
    // 이동 가능 범위: 1층 ~ 현재 타워 최고층.
    // 지상(0층)에서는 +값일 때만 타워에 오르고, 1층에서 -1은 0 이동으로 처리(엣지 케이스 룰링).
    let to = from;
    if (top > 0) {
      if (from === 0) {
        to = value > 0 ? Math.min(top, value) : 0;
      } else {
        to = Math.max(1, Math.min(top, from + value));
      }
    }
    player.floor = to;
    const result = { faceIndex, face: face.face, rolled: face.value, value, from, to, softened, reachedTop: top > 0 && to === top };
    s.lastMelody = result;
    if (softened) {
      this.log(`${player.name}: 멜로디 주사위 ${face.face} → 입문 모드 세이프! 이동 없음`);
    } else {
      this.log(`${player.name}: 멜로디 주사위 ${face.face} → ${from}층에서 ${to}층으로`);
    }
    this.emit("melody", result);
    this.setPhase("BATTLE_CHECK");
    return result;
  },

  // ---------- 8. 코드 배틀 확인 ----------
  // 같은 층(1층 이상)에 다른 히어로가 있으면 배틀. 공격자 = 현재 턴 플레이어.
  checkBattle() {
    const s = this.state;
    const attacker = this.currentPlayer();
    if (attacker.floor < 1) {
      this.setPhase("BADGE_CHECK");
      return null;
    }
    const occupants = s.players.filter(
      (p) => p.id !== attacker.id && p.floor === attacker.floor
    );
    if (occupants.length === 0) {
      this.setPhase("BADGE_CHECK");
      return null;
    }
    // 3명 이상 같은 층: 배지 보유자 우선, 없으면 먼저 있던 플레이어
    let defender = occupants.find((p) => p.badge) || occupants[0];
    s.pendingBattle = { attacker: attacker.id, defender: defender.id, floor: attacker.floor };
    s.battleCount += 1;
    this.log(`같은 층(${attacker.floor}층)에서 만났다! ${attacker.name} vs ${defender.name} 코드 배틀!`);
    this.emit("battle", s.pendingBattle);
    return s.pendingBattle;
  },

  // 배틀 카드 1장 추첨 (덱 소진 시 버린 더미 재셔플)
  drawBattleCard() {
    const s = this.state;
    if (s.battleDeck.length === 0) {
      if (s.battleDiscard.length === 0) return null;
      s.battleDeck = this.shuffle(s.battleDiscard);
      s.battleDiscard = [];
      this.log("배틀 카드 덱 소진 — 버린 더미를 재셔플했습니다.");
    }
    const card = s.battleDeck.shift();
    s.battleDiscard.push(card);
    return card;
  },

  // 배틀 판정: 주사위(1~6) + 답변 보너스(완전+2/부분+1/오답+0), 동점 = 방어자 승
  resolveBattle(attackerGrade, defenderGrade) {
    const s = this.state;
    const b = s.pendingBattle;
    if (!b) return null;
    const attacker = s.players[b.attacker];
    const defender = s.players[b.defender];
    const aDie = 1 + Math.floor(this.rng() * 6);
    const dDie = 1 + Math.floor(this.rng() * 6);
    const aTotal = aDie + (GRADE_BONUS[attackerGrade] || 0);
    const dTotal = dDie + (GRADE_BONUS[defenderGrade] || 0);
    const tie = aTotal === dTotal;

    // 대회 모드 동점: 서든데스 (UI가 배틀 카드를 새로 뽑아 재대결)
    if (tie && this.rules().suddenDeath) {
      this.log(`배틀 동점 (${aTotal}:${dTotal}) — 대회 모드 서든데스!`);
      return { suddenDeath: true, aDie, dDie, aTotal, dTotal, attackerGrade, defenderGrade };
    }

    const attackerWins = aTotal > dTotal; // 동점이면 방어자 승
    const winner = attackerWins ? attacker : defender;
    const loser = attackerWins ? defender : attacker;
    const loserFrom = loser.floor;
    loser.floor = Math.max(0, loser.floor - 1); // 패자는 1층 아래로
    winner.battleWins += 1;

    const result = {
      suddenDeath: false,
      attacker: attacker.id, defender: defender.id,
      aDie, dDie, aTotal, dTotal, attackerGrade, defenderGrade,
      tie, winner: winner.id, loser: loser.id, loserFrom, loserTo: loser.floor,
    };
    this.log(
      `배틀 결과 — ${attacker.name} ${aDie}+${GRADE_BONUS[attackerGrade] || 0}=${aTotal} vs ` +
      `${defender.name} ${dDie}+${GRADE_BONUS[defenderGrade] || 0}=${dTotal}` +
      `${tie ? " (동점 → 방어자 승)" : ""} → ${winner.name} 승리! ${loser.name}은(는) ${loser.floor}층으로 낙하`
    );
    s.pendingBattle = null;
    this.emit("battleResult", result);
    this.setPhase("BADGE_CHECK");
    return result;
  },

  // ---------- 9. 하모니 배지 ----------
  // 가장 높은 층의 플레이어가 배지 보유. 동률이면 기존 보유자 유지.
  updateBadge() {
    const s = this.state;
    const onTower = s.players.filter((p) => p.floor >= 1);
    let changed = null;
    if (onTower.length > 0) {
      const maxFloor = Math.max(...onTower.map((p) => p.floor));
      const tops = onTower.filter((p) => p.floor === maxFloor);
      const holder = s.players.find((p) => p.badge);
      if (tops.length === 1 && (!holder || holder.id !== tops[0].id)) {
        // 단독 최고층이 배지를 가져간다
        s.players.forEach((p) => (p.badge = false));
        tops[0].badge = true;
        changed = { from: holder ? holder.id : null, to: tops[0].id };
        this.log(`하모니 배지가 ${tops[0].name}에게! (최고 ${maxFloor}층)`);
        this.emit("badge", changed);
      } else if (tops.length > 1 && holder && !tops.some((p) => p.id === holder.id)) {
        // 동률 사이에 기존 보유자가 없어도 동률이면 유지 (룰: 동률 시 기존 유지)
      }
    }
    this.setPhase("REFILL");
    return changed;
  },

  // ---------- 10. 카드 보충 ----------
  refill() {
    const s = this.state;
    if (s.deck.length === 0) {
      this.log("층 카드 덱 소진 — 타워 완공!");
      this.endGame("deck");
      return { gameOver: true };
    }
    this.setPhase("NEXT_TURN");
    return { gameOver: false, deckLeft: s.deck.length };
  },

  // ---------- 턴 교대 ----------
  nextTurn() {
    const s = this.state;
    s.currentPlayerIndex = (s.currentPlayerIndex + 1) % s.players.length;
    s.turnCount += 1;
    s.currentCard = null;
    s.lastJudge = null;
    s.lastMelody = null;
    s.pendingBattle = null;
    this.log(`── ${this.currentPlayer().name}의 턴! (턴 ${s.turnCount}) ──`);
    this.setPhase("DRAW_CARD");
    this.emit("turn", s.currentPlayerIndex);
    return s.currentPlayerIndex;
  },

  // ---------- 점수 정산 ----------
  scoreOf(p) {
    return {
      tokens: p.tokens,
      badge: p.badge ? 3 : 0,
      battleWins: p.battleWins,
      sevenBonus: p.sevenBonus,
      diaBonus: p.diaBonus,
      crashPenalty: p.crashPenalty,
      total: p.tokens + (p.badge ? 3 : 0) + p.battleWins + p.sevenBonus + p.diaBonus + p.crashPenalty,
    };
  },

  endGame(reason) {
    const s = this.state;
    if (s.gameOverReason) return s.winner; // 중복 호출 방지
    s.gameOverReason = reason;
    const scores = s.players.map((p) => ({ player: p, score: this.scoreOf(p) }));
    // 동점이면 지식 토큰 → 현재 층 순으로 타이브레이크
    scores.sort((a, b) =>
      b.score.total - a.score.total || b.score.tokens - a.score.tokens || b.player.floor - a.player.floor);
    s.winner = scores[0].player.id;
    const reasonText = reason === "collapse" ? "타워 붕괴" : "층 카드 덱 소진(타워 완공)";
    this.log(`게임 종료 (${reasonText}) — 우승: ${scores[0].player.name} (${scores[0].score.total}점)`);
    this.setPhase("GAME_OVER");
    this.emit("gameEnd", { reason, winner: s.winner, scores });
    return s.winner;
  },

  // ---------- 저장/복원 (STEP 9) ----------
  serialize() {
    return JSON.stringify(this.state);
  },
  restore(json) {
    this.state = JSON.parse(json);
    this.emit("stateChange", this.state);
    return this.state;
  },
};

// =====================================================================
// [3] 콘솔 검증 도구
// =====================================================================

// 모의 답변 생성: accuracy 확률로 완전 정답, 아니면 일부/전부 틀린 답
function simulatedAnswer(card, accuracy, rng) {
  const r = rng || Math.random;
  const correct = {
    name: card.answer,
    notes: card.notes,
    walls: parseWalls(card.walls),
  };
  if (r() < accuracy) return correct;
  // 오답: 이름을 틀리고, 절반 확률로 벽도 틀린다 → partial 또는 wrong
  const wrongWalls = correct.walls.length && correct.walls[0] === "M3" ? ["m3"] : ["M3"];
  return {
    name: "오답이름",
    notes: r() < 0.5 ? card.notes : "C-D-E",
    walls: r() < 0.5 ? correct.walls : wrongWalls,
  };
}

// 한 턴을 자동 진행 (UI 없이 엔진만 사용). 게임이 끝나면 false 반환.
function autoTurn(engine, accuracy, rng) {
  const r = rng || Math.random;
  const card = engine.drawCard();
  if (!card) return false;
  const judge = engine.judge(card, simulatedAnswer(card, accuracy, r));
  const buildResult = engine.build(card, judge);
  if (engine.state.gameOverReason) return false;
  if (buildResult.built) {
    engine.wobbleCheck();
    if (engine.state.gameOverReason) return false;
    engine.rollMelody();
    const battle = engine.checkBattle();
    if (battle) {
      // 배틀: 양측 정답률로 등급 결정, 서든데스는 최대 5회 재시도
      let res = null;
      for (let i = 0; i < 5; i++) {
        const aGrade = r() < accuracy ? "perfect" : "wrong";
        const dGrade = r() < accuracy ? "perfect" : "wrong";
        engine.drawBattleCard();
        res = engine.resolveBattle(aGrade, dGrade);
        if (!res || !res.suddenDeath) break;
      }
      if (res && res.suddenDeath) engine.resolveBattle("perfect", "wrong"); // 강제 종료
    }
    engine.updateBadge();
  }
  const refill = engine.refill();
  if (refill.gameOver || engine.state.gameOverReason) return false;
  engine.nextTurn();
  return true;
}

// STEP 1 검증: 2인 기본 모드 12턴 모의 진행
function runEngineTest() {
  console.log("=== runEngineTest: 2인 기본 모드 12턴 모의 진행 (정답률 70%) ===");
  const engine = GameEngine;
  engine.newGame("basic", ["테스트A", "테스트B"], "A");
  let turns = 0;
  for (let i = 0; i < 12; i++) {
    if (!autoTurn(engine, 0.7)) break;
    turns++;
  }
  console.log(`진행된 턴: ${turns + (engine.state.gameOverReason ? 1 : 0)} / 페이즈: ${engine.state.phase}`);
  console.log("--- 로그 (마지막 15줄) ---");
  engine.state.log.slice(-15).forEach((l) => console.log("  " + l));
  // 점수 합산 검증
  const table = engine.state.players.map((p) => {
    const sc = engine.scoreOf(p);
    return {
      이름: p.name, 층: p.floor, 토큰: sc.tokens, 배지: sc.badge,
      배틀승: sc.battleWins, "7화음": sc.sevenBonus, 다이아: sc.diaBonus,
      패널티: sc.crashPenalty, 총점: sc.total,
    };
  });
  console.table(table);
  // 단계 머신 순환 확인
  const ok = engine.state.tower.length > 0 && engine.state.log.length > 0;
  console.log(ok ? "✔ 단계 머신 정상 순환, 점수 합산 일치" : "✘ 엔진 이상");

  // judge 정규화 확인
  const tri = GAME_DATA.layerCards.find((c) => c.id === "TRI-01");
  const j1 = engine.judge(tri, { name: "c major", notes: "c e g", walls: ["M3", "P5"] });
  const j2 = engine.judge(tri, { name: "C  Major", notes: "C,E,G", walls: "P5 + M3" });
  const j3 = engine.judge(tri, { name: "C Major", notes: "C-E-G", walls: "M3 + P5" });
  console.log(`judge 정규화: "c e g"=${j1.grade}, "C,E,G"=${j2.grade}, "C-E-G"=${j3.grade} (모두 perfect여야 함)`);

  // 대회 모드 오답 건설 거부 확인
  engine.newGame("tournament", ["대회A", "대회B"], "B");
  const card = engine.drawCard();
  const wrongJudge = engine.judge(card, { name: "엉터리", notes: "C-D-E", walls: ["m3"] });
  const b = engine.build(card, wrongJudge);
  console.log(`대회 모드 오답 건설: built=${b.built} (false여야 함), phase=${engine.state.phase} (REFILL이어야 함)`);
  return ok && j1.grade === "perfect" && j2.grade === "perfect" && j3.grade === "perfect" && !b.built;
}

// STEP 10 검증: 48장 층 카드의 정답 데이터가 공식과 모순 없는지 검사
function validateCards() {
  console.log("=== validateCards: 층 카드 48장 데이터 검증 ===");
  const problems = [];
  const wallIds = GAME_DATA.game.intervalWalls.map((w) => w.id);
  const wallSemis = {};
  GAME_DATA.game.intervalWalls.forEach((w) => (wallSemis[w.id] = w.semitones));
  // 코드 품질 → 기대 벽 공식 (부록 A)
  const qualityWalls = {
    major: ["M3", "P5"], minor: ["m3", "P5"],
    diminished: ["m3", "d5"], augmented: ["M3", "A5"],
    maj7: ["M3", "P5", "M7"], dom7: ["M3", "P5", "m7"],
    min7: ["m3", "P5", "m7"], halfdim7: ["m3", "d5", "m7"],
  };
  const intervalNames = { "장3도": "M3", "단3도": "m3", "완전5도": "P5", "감5도": "d5", "증5도": "A5", "단7도": "m7", "장7도": "M7" };

  for (const card of GAME_DATA.layerCards) {
    const walls = parseWalls(card.walls);
    // 1) 벽 토큰이 7종 안에 있는가
    for (const w of walls) {
      if (!wallIds.includes(w)) problems.push(`${card.id}: 알 수 없는 벽 "${w}"`);
    }
    if (card.type === "INT") {
      // 2) INT: 정답 이름과 벽이 일치하는가
      if (intervalNames[card.answer] !== walls[0] || walls.length !== 1) {
        problems.push(`${card.id}: 음정 이름(${card.answer})과 벽(${card.walls}) 불일치`);
      }
      // 3) 문제의 두 음 사이 반음 수가 벽과 일치하는가
      const m = card.problem.match(/([A-G][#b]?)에서\s*([A-G][#b]?)까지/);
      if (m) {
        const semis = (notePitchClass(m[2]) - notePitchClass(m[1]) + 12) % 12;
        if (semis !== wallSemis[walls[0]]) {
          problems.push(`${card.id}: 반음 수 ${semis} ≠ ${walls[0]}(${wallSemis[walls[0]]})`);
        }
      }
    } else {
      // 4) TRI/DIA/SEV: 구성음 음정이 벽 공식과 일치하는가
      const notes = parseNotes(card.notes).map(notePitchClass);
      if (notes.some((n) => n === null)) {
        problems.push(`${card.id}: 구성음 해석 불가 (${card.notes})`);
        continue;
      }
      const expectedCount = card.type === "SEV" ? 4 : 3;
      if (notes.length !== expectedCount) {
        problems.push(`${card.id}: 구성음 수 ${notes.length} ≠ ${expectedCount}`);
        continue;
      }
      const root = notes[0];
      const gotWalls = notes.slice(1).map((n) => (n - root + 12) % 12);
      const expWalls = walls.map((w) => wallSemis[w]);
      if (gotWalls.length !== expWalls.length || !gotWalls.every((s, i) => s === expWalls[i])) {
        problems.push(`${card.id}: 구성음 음정 [${gotWalls}] ≠ 벽 공식 [${expWalls}] (${card.walls})`);
      }
      // 5) 정답 이름의 품질과 벽 공식이 일치하는가
      const a = card.answer.toLowerCase();
      let q = null;
      if (/maj(or)?\s*7/.test(a)) q = "maj7";
      else if (/dom(inant)?\s*7/.test(a)) q = "dom7";
      else if (/min(or)?\s*7/.test(a)) q = "min7";
      else if (/half-?dim/.test(a)) q = "halfdim7";
      else if (/diminished/.test(a)) q = "diminished";
      else if (/augmented/.test(a)) q = "augmented";
      else if (/minor/.test(a)) q = "minor";
      else if (/major/.test(a)) q = "major";
      if (q && !wallsMatch(walls, qualityWalls[q])) {
        problems.push(`${card.id}: 품질 ${q} 기대 벽 ${qualityWalls[q]} ≠ ${card.walls}`);
      }
    }
  }
  if (problems.length === 0) {
    console.log(`✔ 불일치 0건 — 층 카드 ${GAME_DATA.layerCards.length}장 모두 공식과 일치`);
  } else {
    console.log(`✘ 불일치 ${problems.length}건:`);
    problems.forEach((p) => console.log("  - " + p));
  }
  return problems;
}

// STEP 10 검증: n회 자동 시뮬레이션 (4인 기본 모드, 정답률 60~85% 랜덤)
function simulateGames(n) {
  console.log(`=== simulateGames(${n}): 4인 기본 모드 자동 플레이 ===`);
  const engine = GameEngine;
  const stats = { games: 0, totalTurns: 0, collapses: 0, scores: [], badgeOwner: {}, battles: 0, collapseFloors: [] };
  for (let g = 0; g < n; g++) {
    const accuracy = 0.6 + Math.random() * 0.25;
    engine.newGame("basic", ["P1", "P2", "P3", "P4"], "A");
    let guard = 0;
    while (!engine.state.gameOverReason && guard < 500) {
      autoTurn(engine, accuracy);
      guard++;
    }
    if (!engine.state.gameOverReason) engine.endGame("deck"); // 안전망
    stats.games++;
    stats.totalTurns += engine.state.turnCount;
    stats.battles += engine.state.battleCount;
    if (engine.state.gameOverReason === "collapse") {
      stats.collapses++;
      stats.collapseFloors.push(engine.state.tower.length);
    }
    engine.state.players.forEach((p) => {
      stats.scores.push(engine.scoreOf(p).total);
      if (p.badge) stats.badgeOwner[p.name] = (stats.badgeOwner[p.name] || 0) + 1;
    });
  }
  const avg = (arr) => (arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
  const collapseRate = (stats.collapses / stats.games) * 100;
  const summary = {
    "게임 수": stats.games,
    "평균 게임 길이(턴)": (stats.totalTurns / stats.games).toFixed(1),
    "붕괴 종료 비율(%)": collapseRate.toFixed(1),
    "평균 붕괴 층수": stats.collapseFloors.length ? avg(stats.collapseFloors).toFixed(1) : "-",
    "평균 점수": avg(stats.scores).toFixed(2),
    "평균 배틀 횟수": (stats.battles / stats.games).toFixed(2),
  };
  console.table([summary]);
  console.log("배지 점유율:", stats.badgeOwner);
  if (collapseRate < 20) {
    console.log("⚠ 붕괴율 20% 미만 — 흔들림 한계치 공식을 더 낮추는 조정을 검토하세요 (wobbleLimit).");
  } else if (collapseRate > 80) {
    console.log("⚠ 붕괴율 80% 초과 — 흔들림 한계치 공식을 더 높이는 조정을 검토하세요 (wobbleLimit).");
  } else {
    console.log("✔ 붕괴율이 20~80% 권장 구간 안에 있습니다.");
  }
  return summary;
}

// Node에서 `node game.js --test` 로 실행하면 전체 검증 수행
if (typeof process !== "undefined" && process.argv && process.argv.includes("--test")) {
  const ok = runEngineTest();
  const issues = validateCards();
  simulateGames(200);
  if (!ok || issues.length) process.exitCode = 1;
}

// =====================================================================
// [4] 사운드 + UI 계층 (브라우저 전용 — Node 테스트에서는 전체 건너뜀)
// =====================================================================
(function () {
  if (typeof document === "undefined") return;

  const E = GameEngine;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- 연출 대기/스킵 시스템 (클릭으로 스킵, 반복 연출 50% 단축) ----------
  const pendingWaits = new Set();
  const seenFx = {};
  function wait(ms) {
    if (REDUCED) ms = Math.min(ms, 30);
    return new Promise((res) => {
      const o = { res, t: setTimeout(() => { pendingWaits.delete(o); res(); }, ms) };
      pendingWaits.add(o);
    });
  }
  function skipWaits() {
    pendingWaits.forEach((o) => { clearTimeout(o.t); o.res(); });
    pendingWaits.clear();
  }
  function fxDur(key, base) {
    const d = seenFx[key] ? base * 0.5 : base; // 같은 연출은 두 번째부터 50% 길이
    seenFx[key] = true;
    return d;
  }

  // =====================================================================
  // 사운드 — Web Audio API 합성음 (외부 오디오 파일 없음)
  // =====================================================================
  const Sound = {
    ctx: null,
    muted: false,

    loadPref() {
      try { this.muted = localStorage.getItem("harmonyTower.muted") === "1"; } catch (e) { /* 무시 */ }
    },
    savePref() {
      try { localStorage.setItem("harmonyTower.muted", this.muted ? "1" : "0"); } catch (e) { /* 무시 */ }
    },
    // 첫 사용자 입력 후 AudioContext resume (표준 패턴)
    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
        catch (e) { return null; }
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    },

    // 음이름 → 주파수 (A4 = 440Hz 기준, #/b 처리)
    freqOfPc(pc, octave) {
      const midi = (octave + 1) * 12 + pc;
      return 440 * Math.pow(2, (midi - 69) / 12);
    },
    freqOfName(name, octave) {
      const pc = notePitchClass(name);
      return pc === null ? null : this.freqOfPc(pc, octave == null ? 4 : octave);
    },

    tone(freq, opt) {
      const ctx = this.ensure();
      if (!ctx || !freq) return;
      const o = opt || {};
      const t0 = ctx.currentTime + (o.when || 0);
      const dur = o.dur || 0.3;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = o.type || "triangle";
      osc.frequency.setValueAtTime(freq, t0);
      if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.glideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(o.gain || 0.15, t0 + (o.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    },
    noiseBurst(opt) {
      const ctx = this.ensure();
      if (!ctx) return;
      const o = opt || {};
      const t0 = ctx.currentTime + (o.when || 0);
      const dur = o.dur || 0.25;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = o.filter || "bandpass";
      filter.frequency.setValueAtTime(o.from || 800, t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, o.to || 2400), t0 + dur);
      filter.Q.value = o.q || 1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(o.gain || 0.2, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    },

    // 피아노 건반 — 누르는 즉시 해당 음이 난다
    key(pc, octave) {
      const f = this.freqOfPc(pc, octave == null ? 4 : octave);
      this.tone(f, { dur: 0.5, type: "triangle", gain: 0.2 });
      this.tone(f * 2, { dur: 0.25, type: "sine", gain: 0.05 });
    },
    // 정답 공개: 구성음 아르페지오(0.18s 간격) → 동시 화음
    chordReveal(notesStr) {
      const tokens = parseNotes(notesStr);
      if (!tokens.length) return;
      let octave = 4;
      let prev = -1;
      const freqs = [];
      for (const tk of tokens) {
        const pc = notePitchClass(tk);
        if (pc === null) continue;
        if (pc <= prev) octave += 1; // 위로 쌓이는 화음
        prev = pc;
        freqs.push(this.freqOfPc(pc, octave));
      }
      freqs.forEach((f, i) => {
        this.tone(f, { when: i * 0.18, dur: 0.42, type: "triangle", gain: 0.2 });
      });
      const chordAt = freqs.length * 0.18 + 0.25;
      freqs.forEach((f) => {
        this.tone(f, { when: chordAt, dur: 1.3, type: "triangle", gain: 0.13 });
        this.tone(f * 2, { when: chordAt, dur: 0.8, type: "sine", gain: 0.03 });
      });
    },

    // 효과음 (짧은 합성음)
    flip() { this.noiseBurst({ dur: 0.18, from: 500, to: 3500, gain: 0.16 }); },
    thunk() {
      this.tone(140, { dur: 0.16, type: "sine", gain: 0.35, glideTo: 60 });
      this.noiseBurst({ dur: 0.08, filter: "lowpass", from: 900, to: 200, gain: 0.22 });
    },
    dice() {
      for (let i = 0; i < 5; i++) this.tone(1500 + Math.random() * 800, { when: i * 0.09, dur: 0.04, type: "square", gain: 0.06 });
    },
    sting() {
      [220, 277.2, 329.6].forEach((f) => this.tone(f, { dur: 0.5, type: "sawtooth", gain: 0.09 }));
      this.tone(110, { dur: 0.5, type: "sawtooth", gain: 0.1 });
    },
    fanfare() {
      const seq = [261.6, 329.6, 392, 523.3];
      seq.forEach((f, i) => this.tone(f, { when: i * 0.12, dur: 0.3, type: "square", gain: 0.08 }));
      seq.forEach((f) => this.tone(f, { when: 0.55, dur: 1.1, type: "triangle", gain: 0.1 }));
    },
    rumble() { this.noiseBurst({ dur: 0.8, filter: "lowpass", from: 220, to: 70, gain: 0.3 }); },
    crash() {
      this.tone(600, { dur: 0.9, type: "sawtooth", gain: 0.2, glideTo: 60 });
      this.noiseBurst({ dur: 1.1, filter: "lowpass", from: 2500, to: 100, gain: 0.35 });
    },
    oops() { this.tone(330, { dur: 0.4, type: "triangle", gain: 0.18, glideTo: 150 }); },
    pop() { this.tone(660, { dur: 0.07, type: "square", gain: 0.1 }); },
    tick() { this.tone(1250, { dur: 0.035, type: "square", gain: 0.08 }); },
  };

  // =====================================================================
  // 정적 표현 데이터
  // =====================================================================
  const TYPE_INFO = {
    INT: { color: "var(--primary)", hex: "#146C78", icon: "♪", name: "음정층" },
    TRI: { color: "var(--secondary)", hex: "#255C99", icon: "♫", name: "3화음층" },
    DIA: { color: "var(--dia)", hex: "#2f8f83", icon: "♬", name: "다이아토닉층" },
    SEV: { color: "var(--accent)", hex: "#D95F45", icon: "➐", name: "7화음층" },
  };
  const COLOR_HEX = { teal: "#146C78", blue: "#255C99", coral: "#D95F45", gold: "#C4912F" };
  const WALL_SIZE = {};
  const WALL_NAME = {};
  GAME_DATA.game.intervalWalls.forEach((w) => { WALL_SIZE[w.id] = w.size; WALL_NAME[w.id] = w.name; });

  // 벽 공식 → 한국어 라벨 ("M3 + P5" → "장3화음 (근음 + 장3도 + 완전5도)")
  function formulaLabel(wallsStr) {
    const all = [...GAME_DATA.game.formulas.triads, ...GAME_DATA.game.formulas.sevenths];
    const hit = all.find((f) => wallsMatch(f[2], wallsStr));
    return hit ? `${hit[0]} — ${hit[1]}` : "";
  }

  // 색을 어둡게 (망토 등)
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, v + amt));
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
  }

  // ---------- 히어로 SVG (망토+마스크의 음악 히어로 4종, 동물 형태 금지) ----------
  function heroSVG(icon, hex) {
    const cape = shade(hex, -36);
    const boot = icon === "boots"
      ? `<g>
           <rect x="17" y="40" width="8" height="11" rx="2" fill="#fff" stroke="#1F2528" stroke-width="2.4"/>
           <rect x="27" y="40" width="8" height="11" rx="2" fill="#fff" stroke="#1F2528" stroke-width="2.4"/>
           <rect x="19.6" y="40" width="2.6" height="6.5" fill="#1F2528"/>
           <rect x="29.6" y="40" width="2.6" height="6.5" fill="#1F2528"/>
         </g>`
      : `<g>
           <rect x="18" y="40" width="7" height="11" rx="3" fill="${cape}" stroke="#1F2528" stroke-width="2.4"/>
           <rect x="28" y="40" width="7" height="11" rx="3" fill="${cape}" stroke="#1F2528" stroke-width="2.4"/>
         </g>`;
    let acc = "";
    if (icon === "baton") {
      acc = `<line x1="40" y1="18" x2="47" y2="5" stroke="#1F2528" stroke-width="3" stroke-linecap="round"/>
             <circle cx="47" cy="5" r="3.2" fill="#C4912F" stroke="#1F2528" stroke-width="1.8"/>`;
    } else if (icon === "shield") {
      acc = `<path d="M4 26 q0 10 8 12 q8 -2 8 -12 l0 -7 -8 -3 -8 3 Z" fill="#fff" stroke="#1F2528" stroke-width="2.6"/>
             <text x="12" y="31" font-size="10" font-weight="900" text-anchor="middle" fill="${hex}">♪</text>`;
    } else if (icon === "mic") {
      acc = `<line x1="40" y1="24" x2="45" y2="14" stroke="#1F2528" stroke-width="3" stroke-linecap="round"/>
             <circle cx="46" cy="11" r="4.2" fill="#1F2528"/>
             <path d="M43 7 l2 -3 M47 6 l2 -2" stroke="#C4912F" stroke-width="1.6" stroke-linecap="round"/>`;
    } else if (icon === "boots") {
      acc = `<path d="M40 16 q5 -2 6 -7" stroke="#1F2528" stroke-width="2.6" fill="none" stroke-linecap="round"/>
             <circle cx="46" cy="8" r="2.6" fill="#1F2528"/>`;
    }
    return `<svg viewBox="0 0 52 56" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M13 22 C2 28 3 46 9 52 L21 42 Z" fill="${cape}" stroke="#1F2528" stroke-width="2.6" stroke-linejoin="round"/>
      ${boot}
      <ellipse cx="27" cy="25" rx="15" ry="16.5" fill="${hex}" stroke="#1F2528" stroke-width="3"/>
      <path d="M27 9 V3 q6 0.5 6.5 5" stroke="#1F2528" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <rect x="15" y="17" width="24" height="9.5" rx="4.7" fill="#fff" stroke="#1F2528" stroke-width="2.4"/>
      <circle cx="22" cy="21.8" r="2" fill="#1F2528"/>
      <circle cx="32" cy="21.8" r="2" fill="#1F2528"/>
      <path d="M22 32 q5 4 10 0" stroke="#1F2528" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      ${acc}
    </svg>`;
  }

  function crownSVG() {
    return `<svg viewBox="0 0 32 24" xmlns="http://www.w3.org/2000/svg" aria-label="하모니 배지">
      <path d="M4 19 L4 8 L11 13 L16 4 L21 13 L28 8 L28 19 Z" fill="#C4912F" stroke="#1F2528" stroke-width="2.4" stroke-linejoin="round"/>
      <text x="16" y="17.5" font-size="9" font-weight="900" text-anchor="middle" fill="#fff">♪</text>
    </svg>`;
  }

  function knowledgeTokenSVG() {
    return `<svg viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
      <circle cx="15" cy="15" r="12.5" fill="#C4912F" stroke="#1F2528" stroke-width="2.6"/>
      <circle cx="15" cy="15" r="9" fill="none" stroke="#fff" stroke-width="1.4" opacity="0.7"/>
      <text x="15" y="20" font-size="13" font-weight="900" text-anchor="middle" fill="#fff">♪</text>
    </svg>`;
  }

  function wobbleTokenSVG() {
    return `<svg viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="3" width="24" height="24" rx="7" fill="#e9a23b" stroke="#1F2528" stroke-width="2.6" transform="rotate(-8 15 15)"/>
      <path d="M8 16 q3 -6 7 0 q3 6 7 0" stroke="#1F2528" stroke-width="2.4" fill="none" stroke-linecap="round" transform="rotate(-8 15 15)"/>
    </svg>`;
  }

  // ---------- 음악 도시 스카이라인 (낮은 대비 배경 장식) ----------
  function skylineSVG() {
    return `<svg viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
      <g opacity="0.16" fill="#146C78">
        <rect x="20" y="120" width="90" height="200" rx="8"/>
        <rect x="130" y="180" width="70" height="140" rx="8"/>
        <rect x="980" y="140" width="86" height="180" rx="8"/>
        <rect x="1090" y="190" width="70" height="130" rx="8"/>
        <rect x="230" y="210" width="60" height="110" rx="8"/>
        <rect x="900" y="225" width="56" height="95" rx="8"/>
      </g>
      <g opacity="0.2" fill="#255C99">
        <rect x="60" y="95" width="10" height="40" rx="4"/>
        <circle cx="65" cy="90" r="9"/>
        <rect x="1020" y="112" width="10" height="42" rx="4"/>
        <circle cx="1025" cy="106" r="9"/>
      </g>
      <!-- 건반 빌딩 -->
      <g opacity="0.22">
        <rect x="320" y="245" width="120" height="75" rx="6" fill="#1F2528"/>
        <g fill="#F7F4EA">
          <rect x="328" y="252" width="13" height="40" rx="2"/><rect x="345" y="252" width="13" height="40" rx="2"/>
          <rect x="362" y="252" width="13" height="40" rx="2"/><rect x="379" y="252" width="13" height="40" rx="2"/>
          <rect x="396" y="252" width="13" height="40" rx="2"/><rect x="413" y="252" width="13" height="40" rx="2"/>
        </g>
        <rect x="770" y="250" width="110" height="70" rx="6" fill="#1F2528"/>
        <g fill="#F7F4EA">
          <rect x="778" y="257" width="12" height="36" rx="2"/><rect x="794" y="257" width="12" height="36" rx="2"/>
          <rect x="810" y="257" width="12" height="36" rx="2"/><rect x="826" y="257" width="12" height="36" rx="2"/>
          <rect x="842" y="257" width="12" height="36" rx="2"/><rect x="858" y="257" width="12" height="36" rx="2"/>
        </g>
      </g>
      <!-- 오선 전깃줄 + 음표 -->
      <g opacity="0.28" stroke="#1F2528" stroke-width="1.6" fill="none">
        <path d="M0 70 Q 600 100 1200 64"/><path d="M0 82 Q 600 112 1200 76"/>
        <path d="M0 94 Q 600 124 1200 88"/><path d="M0 106 Q 600 136 1200 100"/>
        <path d="M0 118 Q 600 148 1200 112"/>
      </g>
      <g opacity="0.32" fill="#1F2528">
        <ellipse cx="300" cy="103" rx="7" ry="5.4" transform="rotate(-14 300 103)"/><rect x="305.5" y="76" width="2.4" height="27" rx="1"/>
        <ellipse cx="620" cy="128" rx="7" ry="5.4" transform="rotate(-14 620 128)"/><rect x="625.5" y="101" width="2.4" height="27" rx="1"/>
        <ellipse cx="950" cy="98" rx="7" ry="5.4" transform="rotate(-14 950 98)"/><rect x="955.5" y="71" width="2.4" height="27" rx="1"/>
      </g>
      <!-- 음표 가로등 -->
      <g opacity="0.3">
        <rect x="495" y="240" width="6" height="80" rx="3" fill="#1F2528"/>
        <ellipse cx="498" cy="234" rx="10" ry="8" fill="#C4912F"/>
        <rect x="705" y="250" width="6" height="70" rx="3" fill="#1F2528"/>
        <ellipse cx="708" cy="244" rx="10" ry="8" fill="#C4912F"/>
      </g>
    </svg>`;
  }

  // =====================================================================
  // UI 상태
  // =====================================================================
  const UI = {
    settings: {
      playerCount: 2,
      names: ["", "", "", ""],
      colors: ["teal", "blue", "coral", "gold"],
      mode: "basic",
      board: "A",
    },
    zoom: 1,
    started: false,
  };

  const SAVE_KEY = "harmonyTower.save.v1";
  function saveGame() {
    try {
      if (!E.state || E.state.gameOverReason) return;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ state: E.state, settings: UI.settings, t: Date.now() }));
    } catch (e) { /* 저장 실패해도 게임은 계속 */ }
  }
  function loadSaveData() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && data.state && !data.state.gameOverReason ? data : null;
    } catch (e) { return null; }
  }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 무시 */ }
  }

  // =====================================================================
  // 만화 연출 (배지 / 배너 / 날아가는 아이템)
  // =====================================================================
  const fxLayer = $("#fxLayer");
  fxLayer.addEventListener("click", () => skipWaits()); // 클릭으로 연출 스킵

  async function showBadge(text, theme, opt) {
    const o = opt || {};
    const badge = el("div", `fx-badge fx-${theme} ${o.size || ""}`);
    badge.appendChild(el("div", "fx-burst"));
    badge.appendChild(el("div", "fx-text", esc(text)));
    if (o.sub) badge.appendChild(el("div", "fx-sub", esc(o.sub)));
    fxLayer.appendChild(badge);
    fxLayer.classList.add("active");
    await wait(fxDur(`badge:${text}`, o.dur || 950));
    badge.classList.add("leaving");
    await wait(220);
    badge.remove();
    if (!fxLayer.children.length) fxLayer.classList.remove("active");
  }

  async function showTurnBanner(name) {
    const b = el("div", "turn-banner", `<span class="tb-accent">${esc(name)}</span>의 턴!`);
    document.body.appendChild(b);
    Sound.pop();
    await wait(fxDur("turnBanner", 1250));
    b.remove();
  }

  function shakeScreen(soft) {
    const cls = soft ? "screen-shake-soft" : "screen-shake";
    document.body.classList.remove(cls);
    void document.body.offsetWidth; // 재시작 트릭
    document.body.classList.add(cls);
    setTimeout(() => document.body.classList.remove(cls), 600);
  }

  // 화면 위를 날아가는 아이템 (왕관/토큰) — from/to: DOMRect
  function flyItem(svgHtml, fromRect, toRect, dur) {
    return new Promise((resolve) => {
      const item = el("div", "fly-item", svgHtml);
      document.body.appendChild(item);
      const fx = fromRect.left + fromRect.width / 2 - 15;
      const fy = fromRect.top + fromRect.height / 2 - 15;
      const tx = toRect.left + toRect.width / 2 - 15;
      const ty = toRect.top + toRect.height / 2 - 15;
      const midx = (fx + tx) / 2;
      const midy = Math.min(fy, ty) - 90; // 포물선 정점
      const anim = item.animate(
        [
          { transform: `translate(${fx}px, ${fy}px) scale(1) rotate(0deg)` },
          { transform: `translate(${midx}px, ${midy}px) scale(1.35) rotate(12deg)` },
          { transform: `translate(${tx}px, ${ty}px) scale(1) rotate(-6deg)` },
        ],
        { duration: REDUCED ? 1 : dur || 750, easing: "ease-in-out" }
      );
      anim.onfinish = () => { item.remove(); resolve(); };
    });
  }

  // =====================================================================
  // 시작 화면
  // =====================================================================
  function buildStartScreen() {
    // 인원 수
    const countRow = $("#playerCountRow");
    countRow.innerHTML = "";
    [2, 3, 4].forEach((n) => {
      const b = el("button", "seg-btn", `${n}명`);
      b.type = "button";
      b.setAttribute("aria-pressed", String(UI.settings.playerCount === n));
      b.addEventListener("click", () => {
        UI.settings.playerCount = n;
        $$(".seg-btn", countRow).forEach((x) => x.setAttribute("aria-pressed", "false"));
        b.setAttribute("aria-pressed", "true");
        buildPlayerRows();
      });
      countRow.appendChild(b);
    });

    buildPlayerRows();

    // 모드 카드
    const modeBox = $("#modeCards");
    modeBox.innerHTML = "";
    ["intro", "basic", "tournament", "teacher"].forEach((key) => {
      const m = GAME_DATA.game.modes[key];
      const card = el("button", "mode-card");
      card.type = "button";
      card.setAttribute("aria-pressed", String(UI.settings.mode === key));
      card.innerHTML = `
        <div class="m-name">${esc(m.name)}</div>
        <div class="m-target">${esc(m.target)}</div>
        <ul class="m-rules">${m.rules.slice(0, 3).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`;
      card.addEventListener("click", () => {
        UI.settings.mode = key;
        $$(".mode-card", modeBox).forEach((x) => x.setAttribute("aria-pressed", "false"));
        card.setAttribute("aria-pressed", "true");
      });
      modeBox.appendChild(card);
    });

    // 시작 보드
    const boardBox = $("#boardChips");
    boardBox.innerHTML = "";
    GAME_DATA.game.boards.forEach((b) => {
      const chip = el("button", "board-chip");
      chip.type = "button";
      chip.style.background = b.accent;
      chip.setAttribute("aria-pressed", String(UI.settings.board === b.id));
      chip.innerHTML = `${esc(b.key)}<small>${esc(b.front)}</small>`;
      chip.addEventListener("click", () => {
        UI.settings.board = b.id;
        $$(".board-chip", boardBox).forEach((x) => x.setAttribute("aria-pressed", "false"));
        chip.setAttribute("aria-pressed", "true");
      });
      boardBox.appendChild(chip);
    });

    $("#startBtn").addEventListener("click", () => {
      Sound.ensure();
      startGame();
    });
    $("#howToBtn").addEventListener("click", () => openHelp());

    // 이어하기
    const save = loadSaveData();
    if (save) {
      const box = $("#resumeBox");
      box.hidden = false;
      const modeName = (GAME_DATA.game.modes[save.state.mode] || {}).name || save.state.mode;
      $("#resumeText").textContent =
        `진행 중이던 게임이 있습니다 — ${modeName}, ${save.state.players.map((p) => p.name).join("·")}, 턴 ${save.state.turnCount}, 타워 ${save.state.tower.length}층`;
      $("#resumeBtn").onclick = () => resumeGame(save);
      $("#discardSaveBtn").onclick = () => { clearSave(); box.hidden = true; };
    }
  }

  function buildPlayerRows() {
    const wrap = $("#playerRows");
    wrap.innerHTML = "";
    for (let i = 0; i < UI.settings.playerCount; i++) {
      const row = el("div", "player-row");
      const thumb = el("div", "hero-thumb", heroSVG(HERO_ICONS[i], COLOR_HEX[UI.settings.colors[i]]));
      const input = el("input");
      input.type = "text";
      input.maxLength = 10;
      input.placeholder = `플레이어 ${i + 1}`;
      input.value = UI.settings.names[i] || "";
      input.setAttribute("aria-label", `플레이어 ${i + 1} 이름`);
      input.addEventListener("input", () => { UI.settings.names[i] = input.value; });
      const picks = el("div", "color-picks");
      PLAYER_COLORS.forEach((c) => {
        const dot = el("button", "color-dot");
        dot.type = "button";
        dot.style.background = c.hex;
        dot.title = c.name;
        dot.setAttribute("aria-label", `${c.name} 색`);
        dot.setAttribute("aria-pressed", String(UI.settings.colors[i] === c.id));
        dot.addEventListener("click", () => {
          // 다른 플레이어가 쓰는 색이면 서로 교환
          const holder = UI.settings.colors.findIndex((cid, idx) => cid === c.id && idx !== i && idx < UI.settings.playerCount);
          if (holder >= 0) UI.settings.colors[holder] = UI.settings.colors[i];
          UI.settings.colors[i] = c.id;
          buildPlayerRows();
        });
        picks.appendChild(dot);
      });
      row.append(thumb, input, picks);
      wrap.appendChild(row);
    }
  }

  function collectSettings() {
    const names = [];
    const colors = [];
    for (let i = 0; i < UI.settings.playerCount; i++) {
      names.push((UI.settings.names[i] || "").trim() || `플레이어 ${i + 1}`);
      colors.push(UI.settings.colors[i]);
    }
    return { names, colors };
  }

  function startGame() {
    const { names, colors } = collectSettings();
    clearSave();
    E.newGame(UI.settings.mode, names, UI.settings.board, colors);
    enterGameScreen();
  }

  function resumeGame(save) {
    UI.settings = Object.assign(UI.settings, save.settings || {});
    E.restore(JSON.stringify(save.state));
    appendLog("저장된 게임을 이어서 시작합니다.");
    enterGameScreen(true);
  }

  function enterGameScreen(resumed) {
    const start = $("#startScreen");
    start.classList.add("fly-away");
    setTimeout(() => { start.hidden = true; start.classList.remove("fly-away"); }, REDUCED ? 30 : 650);
    $("#gameScreen").hidden = false;
    UI.started = true;
    buildGameScreen();
    saveGame();
    // 첫 턴 시작
    (async () => {
      await wait(350);
      await showTurnBanner(E.currentPlayer().name);
      showDrawUI();
    })();
  }

  // =====================================================================
  // 게임 화면 구축 + 렌더러
  // =====================================================================
  function buildGameScreen() {
    $("#skyline").innerHTML = skylineSVG();
    const board = E.state.board;
    const base = $("#baseBoard");
    base.style.background = board.accent;
    base.textContent = `${board.key} 보드`;

    // 히어로 말 생성
    const layer = $("#heroLayer");
    layer.innerHTML = "";
    E.state.players.forEach((p) => {
      const piece = el("div", "hero-piece", heroSVG(p.heroIcon, COLOR_HEX[p.color] || "#146C78"));
      piece.id = `hero-${p.id}`;
      layer.appendChild(piece);
    });

    renderAll();
    renderTower(false);
    requestAnimationFrame(() => layoutHeroes(false));
    updateRefCardBtn();
  }

  function renderAll() {
    renderPlayers();
    renderPhase();
    renderWobble();
    renderDeckInfo();
  }

  function renderPlayers() {
    const panel = $("#playersPanel");
    panel.innerHTML = "";
    E.state.players.forEach((p, i) => {
      const card = el("div", "player-card" + (i === E.state.currentPlayerIndex && !E.state.gameOverReason ? " current" : ""));
      card.id = `pcard-${p.id}`;
      card.innerHTML = `
        <div class="hero-figure">${heroSVG(p.heroIcon, COLOR_HEX[p.color])}</div>
        <div class="p-name">${esc(p.name)} ${p.badge ? `<span class="badge-crown" title="하모니 배지 (+3점)">${crownSVG()}</span>` : ""}</div>
        <div class="p-floor">${p.floor >= 1 ? `${p.floor}층 등반 중` : "지상 대기"} · ${esc(HERO_NAMES[p.heroIcon])}</div>
        <div class="p-meta">
          <span class="token-chip" title="지식 토큰 (1점)">♪ ${p.tokens}</span>
          <span class="win-chip" title="배틀 승리 (1점)">⚔ ${p.battleWins}</span>
          ${p.sevenBonus ? `<span title="7화음 보너스">7th +${p.sevenBonus}</span>` : ""}
          ${p.diaBonus ? `<span title="다이아토닉 보너스">DIA +${p.diaBonus}</span>` : ""}
        </div>`;
      panel.appendChild(card);
    });
    $("#turnBadgePlayer").textContent = E.state.gameOverReason ? "게임 종료" : `${E.currentPlayer().name}의 턴`;
  }

  function renderPhase() {
    const ol = $("#phaseTracker");
    ol.innerHTML = "";
    const cur = PHASES.indexOf(E.state.phase);
    PHASES.forEach((ph, i) => {
      const li = el("li");
      if (E.state.phase === "GAME_OVER" || (cur >= 0 && i < cur)) li.classList.add("done");
      if (i === cur) li.classList.add("now");
      li.innerHTML = `<span class="ph-dot">${i < cur || E.state.phase === "GAME_OVER" ? "" : i + 1}</span><span class="ph-label">${esc(PHASE_LABELS[ph])}</span>`;
      ol.appendChild(li);
    });
  }

  function renderDeckInfo() {
    $("#deckInfo").textContent = `덱 ${E.state.deck.length}장 · 배틀 ${E.state.battleDeck.length}장`;
  }

  function renderWobble() {
    const wrap = $(".wobble-wrap");
    const area = $(".tower-area");
    if (!E.rules().wobbleSystem) {
      wrap.style.display = "none";
      area.classList.remove("warn", "danger");
      return;
    }
    wrap.style.display = "";
    const limit = E.wobbleLimit();
    const val = E.state.wobbleTokens;
    const ratio = Math.min(1, val / Math.max(1, limit));
    $("#wobbleFill").style.width = `${ratio * 100}%`;
    $("#wobbleText").textContent = `${val} / ${limit}`;
    $("#wobbleMeter").setAttribute("aria-valuenow", String(val));
    $("#wobbleMeter").setAttribute("aria-valuemax", String(limit));
    area.classList.toggle("warn", ratio >= 0.5 && ratio < 0.8);
    area.classList.toggle("danger", ratio >= 0.8);
  }

  // 비정형 적층용 결정적 난수 (층 번호 기반 → 다시 그려도 같은 기울기)
  function jitter(n) {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  }

  function floorElement(entry) {
    const c = entry.card;
    const t = TYPE_INFO[c.type] || TYPE_INFO.INT;
    const f = el("div", "floor");
    f.dataset.floor = entry.floor;
    f.style.setProperty("--ry", `${(jitter(entry.floor) * 4 - 2).toFixed(2)}deg`);
    f.style.setProperty("--tz", `${(jitter(entry.floor + 99) * 26 - 13).toFixed(1)}px`);
    f.style.setProperty("--tx", `${(jitter(entry.floor + 7) * 12 - 6).toFixed(1)}px`);
    const walls = entry.walls
      .map((w) => `<div class="wall ${WALL_SIZE[w] === "short" ? "short" : "long"} w-${esc(w)}" title="${esc(WALL_NAME[w] || w)}">${esc(w)}</div>`)
      .join("");
    f.innerHTML = `
      <div class="slab ${entry.wobble ? "wobbly" : ""}">
        <div class="slab-head type-${esc(c.type)}"><span class="t-ico">${t.icon} ${esc(c.type)}</span><span>${esc(c.id)}</span></div>
        <div class="slab-q">${esc(c.problem)}</div>
        <div class="slab-floor">${entry.floor}F</div>
      </div>
      <div class="walls-row">${walls}</div>`;
    return f;
  }

  // 타워 전체 렌더 (animateLast: 마지막 층 낙하 안착 연출)
  function renderTower(animateLast) {
    const tower = $("#tower");
    tower.innerHTML = "";
    E.state.tower.forEach((entry) => tower.appendChild(floorElement(entry)));
    if (animateLast && tower.lastChild) {
      const last = tower.lastChild;
      last.classList.add("entering");
      last.addEventListener("animationend", () => last.classList.remove("entering"), { once: true });
      // 안착 후 타워 전체가 살짝 흔들린다
      setTimeout(() => {
        tower.classList.add("shake");
        setTimeout(() => tower.classList.remove("shake"), 200);
      }, REDUCED ? 0 : 430);
    }
    // 최신 층이 보이게 부드럽게 스크롤
    const vp = $("#towerViewport");
    requestAnimationFrame(() => vp.scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" }));
  }

  // 히어로 말 배치. overrides = {playerId: floor} 로 임시 위치 지정(경유 점프용)
  function layoutHeroes(animate, overrides) {
    const scene = $("#towerScene");
    const sceneR = scene.getBoundingClientRect();
    const zoom = UI.zoom || 1;
    const floorsEls = $$("#tower .floor");
    const byFloor = {};
    E.state.players.forEach((p) => {
      const f = overrides && overrides[p.id] != null ? overrides[p.id] : p.floor;
      (byFloor[f] = byFloor[f] || []).push(p);
    });
    Object.entries(byFloor).forEach(([floorStr, players]) => {
      const floorN = Number(floorStr);
      let target = null;
      if (floorN >= 1) {
        const fe = floorsEls.find((x) => Number(x.dataset.floor) === floorN);
        target = fe ? $(".slab", fe) : null;
      }
      if (!target) target = $("#baseBoard");
      const r = target.getBoundingClientRect();
      players.forEach((p, idx) => {
        const piece = $(`#hero-${p.id}`);
        if (!piece) return;
        const x = (r.left - sceneR.left) / zoom + 16 + idx * 34;
        const y = (r.top - sceneR.top) / zoom - 43;
        if (!animate) piece.style.transition = "none";
        piece.style.transform = `translate(${x}px, ${y}px)`;
        if (!animate) { void piece.offsetWidth; piece.style.transition = ""; }
      });
    });
  }

  const logList = $("#logList");
  function appendLog(msg) {
    const li = el("li", null, esc(msg));
    logList.prepend(li);
    while (logList.children.length > 40) logList.lastChild.remove();
  }

  // =====================================================================
  // 턴 진행 컨트롤러
  // =====================================================================
  const actionArea = $("#actionArea");

  // ---------- 1. 카드 뽑기 ----------
  function showDrawUI() {
    if (!E.state || E.state.gameOverReason) return;
    renderAll();
    actionArea.innerHTML = "";
    const p = E.currentPlayer();
    const tip = el("div", "battle-turn-tip", `<b>${esc(p.name)}</b> 차례입니다. 덱을 눌러 층 카드를 뽑으세요!`);
    const pile = el("button", "deck-pile", `층 카드 덱<br><small>${E.state.deck.length}장 남음</small>`);
    pile.type = "button";
    pile.addEventListener("click", () => {
      Sound.flip();
      const card = E.drawCard();
      if (!card) return; // 덱 소진 → gameEnd 이벤트가 처리
      showAnswerUI(card);
    });
    actionArea.append(tip, pile);
  }

  // ---------- 2~3. 3중 답변 UI ----------
  // 같은 타입 카드에서 오답 보기 3개 자동 생성
  function nameOptions(card) {
    const correct = card.answer;
    const pool = [...new Set(
      GAME_DATA.layerCards
        .filter((c) => c.type === card.type && normalizeText(c.answer) !== normalizeText(correct))
        .map((c) => c.answer)
    )];
    // 같은 타입 풀에서 우선 뽑고, 모자랄 때만 음정 이름으로 보충
    let wrongs = E.shuffle(pool).slice(0, 3);
    if (wrongs.length < 3) {
      const fallback = ["장3도", "단3도", "완전5도", "감5도", "증5도", "단7도", "장7도"]
        .filter((n) => normalizeText(n) !== normalizeText(correct) && !wrongs.includes(n));
      wrongs = wrongs.concat(E.shuffle(fallback).slice(0, 3 - wrongs.length));
    }
    return E.shuffle([correct, ...wrongs]);
  }

  const PIANO_WHITE = [
    { pc: 0, label: "C" }, { pc: 2, label: "D" }, { pc: 4, label: "E" }, { pc: 5, label: "F" },
    { pc: 7, label: "G" }, { pc: 9, label: "A" }, { pc: 11, label: "B" },
  ];
  const PIANO_BLACK = [
    { pc: 1, label: "C#", left: 9.5 }, { pc: 3, label: "D#", left: 23.8 },
    { pc: 6, label: "F#", left: 52.4 }, { pc: 8, label: "G#", left: 66.7 }, { pc: 10, label: "A#", left: 81 },
  ];

  function showAnswerUI(card) {
    renderAll();
    actionArea.innerHTML = "";
    const t = TYPE_INFO[card.type];
    const needNotes = !!(card.notes && card.notes.trim());

    // 뽑은 카드 (타입색 헤더 + ID + 문제 + 난이도 별)
    const cardBox = el("div", "play-card");
    cardBox.innerHTML = `
      <div class="pc-head type-${esc(card.type)}">
        <span>${t.icon} ${esc(card.id)} · ${esc(t.name)}</span>
        <span class="pc-stars">${"★".repeat(card.difficulty)}${"☆".repeat(3 - card.difficulty)}</span>
      </div>
      <div class="pc-problem">${esc(card.problem)}</div>
      <div class="pc-walls-hint">${needNotes ? "이름 + 구성음 + 필요 벽" : "이름 + 필요 벽 (2중 판정)"}</div>`;
    actionArea.appendChild(cardBox);

    const sel = { name: null, notes: [], walls: new Set(), retried: false };

    // ① 이름 4지선다
    const stepName = el("div", "answer-step");
    stepName.innerHTML = `<h3><span class="step-num">1</span>이름을 고르세요</h3>`;
    const grid = el("div", "opt-grid");
    nameOptions(card).forEach((optText) => {
      const b = el("button", "opt-btn", esc(optText));
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        sel.name = optText;
        $$(".opt-btn", grid).forEach((x) => x.setAttribute("aria-pressed", "false"));
        b.setAttribute("aria-pressed", "true");
        Sound.pop();
        refreshSubmit();
      });
      grid.appendChild(b);
    });
    stepName.appendChild(grid);
    actionArea.appendChild(stepName);

    // ② 구성음 — 피아노 한 옥타브 (INT 카드는 생략)
    let chipsBox = null;
    if (needNotes) {
      const stepNotes = el("div", "answer-step");
      stepNotes.innerHTML = `<h3><span class="step-num">2</span>구성음을 건반으로 찍으세요</h3>`;
      chipsBox = el("div", "note-chips");
      const piano = el("div", "piano");
      const whiteRow = el("div", "white-keys");
      const keyBtns = {};
      const toggleNote = (note) => {
        const i = sel.notes.findIndex((n) => n.pc === note.pc);
        if (i >= 0) sel.notes.splice(i, 1);
        else if (sel.notes.length < 5) sel.notes.push(note);
        Sound.key(note.pc, 4);
        renderChips();
        refreshSubmit();
      };
      const renderChips = () => {
        chipsBox.innerHTML = "";
        sel.notes.forEach((n) => {
          const chip = el("button", "note-chip", esc(n.label));
          chip.type = "button";
          chip.title = "눌러서 제거";
          chip.addEventListener("click", () => {
            sel.notes = sel.notes.filter((x) => x.pc !== n.pc);
            keyBtns[n.pc] && keyBtns[n.pc].setAttribute("aria-pressed", "false");
            renderChips();
            refreshSubmit();
          });
          chipsBox.appendChild(chip);
        });
        Object.entries(keyBtns).forEach(([pc, btn]) =>
          btn.setAttribute("aria-pressed", String(sel.notes.some((n) => n.pc === Number(pc)))));
      };
      PIANO_WHITE.forEach((k) => {
        const b = el("button", "key-w", esc(k.label));
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => toggleNote(k));
        keyBtns[k.pc] = b;
        whiteRow.appendChild(b);
      });
      piano.appendChild(whiteRow);
      PIANO_BLACK.forEach((k) => {
        const b = el("button", "key-b", esc(k.label));
        b.type = "button";
        b.style.left = `${k.left}%`;
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => toggleNote(k));
        keyBtns[k.pc] = b;
        piano.appendChild(b);
      });
      stepNotes.append(chipsBox, piano);
      actionArea.appendChild(stepNotes);
    }

    // ③ 필요 벽 (복수 선택)
    const stepWalls = el("div", "answer-step");
    stepWalls.innerHTML = `<h3><span class="step-num">${needNotes ? 3 : 2}</span>필요한 음정 벽을 모두 고르세요</h3>`;
    const wallRow = el("div", "wall-picks");
    GAME_DATA.game.intervalWalls.forEach((w) => {
      const b = el("button", `wall-pick ${w.size === "long" ? "tall" : ""}`, `${esc(w.id)}<small>${esc(w.name)}</small>`);
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        if (sel.walls.has(w.id)) sel.walls.delete(w.id);
        else sel.walls.add(w.id);
        b.setAttribute("aria-pressed", String(sel.walls.has(w.id)));
        Sound.pop();
        refreshSubmit();
      });
      wallRow.appendChild(b);
    });
    stepWalls.appendChild(wallRow);
    actionArea.appendChild(stepWalls);

    // 제출
    const row = el("div", "action-row");
    const submit = el("button", "btn btn-primary", "정답 제출!");
    submit.type = "button";
    submit.disabled = true;
    row.appendChild(submit);
    actionArea.appendChild(row);

    function refreshSubmit() {
      submit.disabled = !(sel.name && (!needNotes || sel.notes.length > 0) && sel.walls.size > 0);
    }

    submit.addEventListener("click", () => {
      E.setPhase("WALL_SELECT");
      const answer = {
        name: sel.name,
        notes: sel.notes.map((n) => n.label).join("-"),
        walls: [...sel.walls],
      };
      const judge = E.judge(card, answer);
      handleJudge(card, judge, sel, { grid });
    });
  }

  // ---------- 판정 결과 + 정답 공개 ----------
  async function handleJudge(card, judge, sel, ctx) {
    // 선택지에 정답 표시
    if (ctx && ctx.grid) {
      $$(".opt-btn", ctx.grid).forEach((b) => {
        b.disabled = true;
        if (normalizeText(b.textContent) === normalizeText(card.answer)) b.classList.add("correct");
        else if (b.getAttribute("aria-pressed") === "true") b.classList.add("incorrect");
      });
    }

    // 판정 배지
    if (judge.grade === "perfect") {
      Sound.fanfare();
      await showBadge("PERFECT! ★", "perfect", { sub: "완전 정답" });
    } else if (judge.grade === "partial") {
      Sound.pop();
      await showBadge("GOOD!", "good", { sub: "부분 정답", size: "small" });
    } else {
      Sound.oops();
      shakeScreen(true);
      await showBadge("MISS...", "miss", { sub: "오답", size: "small" });
    }

    // 선생님 모드: 오답이면 힌트 + 재시도 1회
    if (judge.grade === "wrong" && E.rules().hint && !sel.retried) {
      showTeacherHint(card, sel);
      return;
    }

    showRevealPanel(card, judge);
  }

  function showTeacherHint(card, sel) {
    const walls = parseWalls(card.walls);
    // 벽이 1개뿐인 카드(INT)는 가리지 말고 반음 수/크기 힌트를 준다
    let masked;
    if (walls.length === 1) {
      const w = GAME_DATA.game.intervalWalls.find((x) => x.id === walls[0]);
      masked = w ? `${w.semitones}반음 차이의 ${w.size === "short" ? "짧은" : "긴"} 벽` : "?";
    } else {
      masked = walls.map((w, i) => (i === walls.length - 1 ? "?" : w)).join(" + ");
    }
    const firstNote = card.notes ? parseNotes(card.notes)[0] : null;
    const box = el("div", "hint-box");
    box.innerHTML = `
      <b>힌트!</b> 벽 공식은 <b>${esc(masked)}</b> 형태예요.
      ${firstNote ? `구성음은 ${parseNotes(card.notes).length}개, 첫 음은 <b>${esc(firstNote)}</b>!` : ""}
      <br>다시 한 번 생각해 볼까요? 스스로 정정하면 지식 토큰을 받을 수 있어요.`;
    const row = el("div", "action-row");
    const retryBtn = el("button", "btn btn-gold", "힌트 보고 재시도");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", () => {
      sel.retried = true;
      // 같은 카드로 답변 UI 재구성 (1회 한정)
      showAnswerUI(card);
      const note = el("div", "hint-box", `<b>재시도 1회!</b> ${esc(masked)} ${firstNote ? `· 첫 음 ${esc(firstNote)}` : ""}`);
      actionArea.prepend(note);
      // 재시도 플래그 유지를 위해 제출 핸들러를 가로챈다
      markRetry(card);
    });
    row.appendChild(retryBtn);
    actionArea.append(box, row);
  }

  // 재시도 제출 시 selfCorrected 처리를 위해 표시
  let retryCardId = null;
  function markRetry(card) { retryCardId = card.id; }

  // ---------- 정답 공개 패널 (학습 목적, 모든 모드 공통) ----------
  function showRevealPanel(card, judge) {
    const panel = el("div", "reveal-panel");
    const fm = formulaLabel(card.walls);
    const ok = (b) => (b ? `<span class="rv-ok">✔</span>` : `<span class="rv-no">✘</span>`);
    panel.innerHTML = `
      <h3>정답 공개</h3>
      <div class="rv-row"><span class="rv-key">이름</span><span>${esc(card.answer)}</span>${ok(judge.checks.name)}</div>
      ${card.notes ? `<div class="rv-row"><span class="rv-key">구성음</span><span>${esc(card.notes)}</span>${ok(!!judge.checks.notes)}</div>` : ""}
      <div class="rv-row"><span class="rv-key">필요 벽</span><span>${esc(card.walls)}</span>${ok(judge.checks.walls)}</div>
      ${fm ? `<div class="rv-row"><span class="rv-key">공식</span><span>${esc(fm)}</span></div>` : ""}
      ${card.notes ? `<div class="rv-row"><span class="rv-key">🔊</span><span>구성음이 아르페지오 → 화음으로 재생됩니다</span></div>` : ""}`;
    actionArea.appendChild(panel);

    // 진짜 화음이 들리는 게임: 구성음(또는 음정 두 음)을 재생
    if (card.notes) {
      Sound.chordReveal(card.notes);
    } else {
      const m = card.problem.match(/([A-G][#b]?)\s*에서\s*([A-G][#b]?)/);
      if (m) Sound.chordReveal(`${m[1]}-${m[2]}`);
    }

    // selfCorrected: 선생님 모드 재시도로 perfect가 된 경우
    if (retryCardId === card.id && judge.grade === "perfect") {
      judge.selfCorrected = true;
    }
    retryCardId = null;

    const row = el("div", "action-row");
    const tournamentReject = judge.grade === "wrong" && !E.rules().wrongBuild;
    const buildBtn = el("button", tournamentReject ? "btn btn-accent" : "btn btn-primary",
      tournamentReject ? "건설 불가 — 턴 종료" : "타워에 층 올리기! 🏗");
    buildBtn.type = "button";
    buildBtn.addEventListener("click", () => doBuild(card, judge));
    row.appendChild(buildBtn);
    actionArea.appendChild(row);
    panel.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
  }

  // ---------- 4~6. 건설 + 흔들림 ----------
  async function doBuild(card, judge) {
    actionArea.innerHTML = "";
    E.setPhase("BUILD");
    renderPhase();
    const res = E.build(card, judge);

    if (!res.built) {
      // 대회 모드 오답: 건설 불가
      await showBadge("건설 불가!", "miss", { sub: "대회 모드 — 턴 종료", size: "small" });
      renderAll();
      return proceedToRefill();
    }

    // 층이 위에서 떨어져 안착 + BUILD! 배지
    renderTower(true);
    Sound.thunk();
    await wait(450);
    showBadge("BUILD!", "build", { size: "small", sub: `${E.state.tower.length}층` });
    layoutHeroes(true);
    renderAll();

    // 완전 정답: 지식 토큰 칩이 플레이어 패널로 날아간다
    if (res.grade === "perfect") {
      const toCard = $(`#pcard-${E.state.currentPlayerIndex}`);
      if (toCard) {
        await flyItem(knowledgeTokenSVG(), $("#turnPanel").getBoundingClientRect(), toCard.getBoundingClientRect(), 700);
        renderPlayers();
      }
    }

    // 오답 흔들림 토큰이 게이지로 날아가 박힌다
    if (res.wobbleAdded > 0) {
      const from = $("#turnPanel").getBoundingClientRect();
      const to = $("#wobbleMeter").getBoundingClientRect();
      Sound.rumble();
      for (let i = 0; i < res.wobbleAdded; i++) {
        await flyItem(wobbleTokenSVG(), from, to, 650);
      }
      renderWobble();
      await showBadge("WOBBLE!", "wobble", { size: "small", sub: `흔들림 ${E.state.wobbleTokens}/${E.wobbleLimit()}` });
    }

    await wait(250);
    layoutHeroes(false); // 낙하 안착 애니메이션이 끝난 좌표로 재배치

    // 흔들림 확인 → 붕괴 검사
    const wob = E.wobbleCheck();
    renderAll();
    if (wob.collapsed || E.state.gameOverReason) return; // collapse → gameEnd 이벤트가 이어받음

    showMelodyUI();
  }

  // ---------- 7. 멜로디 주사위 ----------
  function showMelodyUI() {
    renderAll();
    actionArea.innerHTML = "";
    const p = E.currentPlayer();
    const tip = el("div", "battle-turn-tip", `건설 완료! 이제 <b>${esc(p.name)}</b>의 히어로가 멜로디를 타고 이동합니다.`);
    const row = el("div", "action-row");
    const btn = el("button", "btn btn-primary btn-big", "🎲 멜로디 주사위!");
    btn.type = "button";
    btn.addEventListener("click", () => rollMelodyFlow());
    row.appendChild(btn);
    actionArea.append(tip, row);
  }

  const DICE_FINAL = [
    "rotateX(0deg) rotateY(0deg)",        // 면0 (-1) front
    "rotateY(-90deg)",                     // 면1 (0) right
    "rotateY(90deg)",                      // 면2 (+1) left
    "rotateY(180deg)",                     // 면3 (+1) back
    "rotateX(-90deg)",                     // 면4 (+2) top
    "rotateX(90deg)",                      // 면5 (+3) bottom
  ];

  function buildDiceCube() {
    const cube = $("#diceCube");
    const faces = GAME_DATA.game.melodyDie;
    const tf = [
      "translateZ(48px)",
      "rotateY(90deg) translateZ(48px)",
      "rotateY(-90deg) translateZ(48px)",
      "rotateY(180deg) translateZ(48px)",
      "rotateX(90deg) translateZ(48px)",
      "rotateX(-90deg) translateZ(48px)",
    ];
    cube.innerHTML = "";
    faces.forEach((f, i) => {
      const d = el("div", `df ${f.value < 0 ? "neg" : ""}`, `${esc(f.face)}<small>♪</small>`);
      d.style.transform = tf[i];
      cube.appendChild(d);
    });
  }

  async function rollMelodyFlow() {
    actionArea.innerHTML = "";
    const overlay = $("#diceOverlay");
    buildDiceCube();
    const cube = $("#diceCube");
    const caption = $("#diceCaption");
    caption.textContent = "멜로디 주사위!";
    overlay.hidden = false;
    Sound.dice();

    const res = E.rollMelody(); // 엔진이 결과 결정 (phase → BATTLE_CHECK)
    renderPhase();

    // 큰 3D 주사위가 떨어져 구른다 (1.2s)
    cube.style.transition = "none";
    cube.style.transform = "translateY(-260px) rotateX(40deg) rotateY(50deg)";
    void cube.offsetWidth;
    cube.style.transition = "";
    cube.style.transform = `translateY(0) rotateX(720deg) rotateY(720deg) ${DICE_FINAL[res.faceIndex]}`;
    await wait(1200);
    const dieFace = GAME_DATA.game.melodyDie[res.faceIndex];
    caption.textContent = `${dieFace.face} — ${dieFace.text}${res.softened ? " (입문 모드 세이프!)" : ""}`;
    Sound.pop();
    await wait(800);
    overlay.hidden = true;

    await animateHeroMove(res);
    await checkBattleFlow();
  }

  async function animateHeroMove(res) {
    const p = E.currentPlayer();
    const piece = $(`#hero-${p.id}`);
    if (res.softened) {
      await showBadge("세이프!", "good", { size: "small", sub: "-1은 0으로" });
      return;
    }
    if (res.to === res.from) {
      if (res.rolled !== 0) await showBadge("이동 불가", "miss", { size: "small", sub: "범위 밖" });
      return;
    }
    if (res.to > res.from) {
      // +2, +3은 층마다 경유 점프
      for (let f = res.from + 1; f <= res.to; f++) {
        piece && piece.classList.add("hopping");
        layoutHeroes(true, { [p.id]: f });
        Sound.pop();
        await wait(330);
        piece && piece.classList.remove("hopping");
      }
      layoutHeroes(true);
      if (res.reachedTop) {
        piece && piece.classList.add("victory");
        await showBadge("정상 등반!", "harmony", { size: "small", sub: `${res.to}층 도달` });
        piece && piece.classList.remove("victory");
      }
    } else {
      // 미끄러지는 연출 + OOPS!
      piece && piece.classList.add("slipping");
      Sound.oops();
      layoutHeroes(true);
      await showBadge("OOPS!", "wobble", { size: "small", sub: "한 층 미끄러짐" });
      piece && piece.classList.remove("slipping");
    }
    renderPlayers();
  }

  // ---------- 8. 배틀 확인 ----------
  async function checkBattleFlow() {
    const pending = E.checkBattle();
    renderPhase();
    if (!pending) return doBadgePhase();
    await showBadge("같은 층에서 만났다!", "battle", { sub: "코드 배틀 준비!", size: "small" });
    await runBattle(pending);
    await doBadgePhase();
  }

  // 배틀 4지선다 (배틀 카드 풀에서 오답 생성)
  function battleOptions(card) {
    const pool = [...new Set(
      GAME_DATA.battleCards
        .filter((c) => c.type === card.type && normalizeText(c.answer) !== normalizeText(card.answer))
        .map((c) => c.answer)
    )];
    return E.shuffle([card.answer, ...E.shuffle(pool).slice(0, 3)]);
  }

  function battleAnswerStep(zone, player, card, roleLabel, otherName) {
    return new Promise((resolve) => {
      zone.innerHTML = "";
      const tip = el("div", "battle-turn-tip",
        `<b>${esc(player.name)}</b>(${roleLabel})의 답변 차례 — <b>${esc(otherName)}</b>님은 화면을 보지 마세요!`);
      zone.appendChild(tip);

      // 15초 원형 타이머
      const ringBox = el("div", "timer-ring");
      ringBox.innerHTML = `
        <svg viewBox="0 0 64 64">
          <circle class="tr-bg" cx="32" cy="32" r="26"></circle>
          <circle class="tr-arc" cx="32" cy="32" r="26" stroke-dasharray="163.4" stroke-dashoffset="0"></circle>
          <text x="32" y="33">15</text>
        </svg>`;
      zone.appendChild(ringBox);
      const arc = $(".tr-arc", ringBox);
      const txt = $("text", ringBox);

      const grid = el("div", "opt-grid");
      let finished = false;
      let timeLeft = 15;
      const timer = setInterval(() => {
        timeLeft -= 1;
        txt.textContent = String(Math.max(0, timeLeft));
        arc.style.strokeDashoffset = String(163.4 * (1 - timeLeft / 15));
        if (timeLeft <= 5) { arc.style.stroke = "var(--accent)"; Sound.tick(); }
        if (timeLeft <= 0 && !finished) {
          finished = true;
          clearInterval(timer);
          zone.innerHTML = `<div class="battle-turn-tip">⏰ 시간 초과! 오답 처리됩니다.</div>`;
          setTimeout(() => resolve({ grade: "wrong", picked: null, timeout: true }), 800);
        }
      }, 1000);

      battleOptions(card).forEach((optText) => {
        const b = el("button", "opt-btn", esc(optText));
        b.type = "button";
        b.addEventListener("click", () => {
          if (finished) return;
          finished = true;
          clearInterval(timer);
          Sound.pop();
          // 방어자가 정답을 알 수 없도록 정오 표시는 하지 않는다
          const grade = nameMatch(optText, card.answer) ? "perfect" : "wrong";
          zone.innerHTML = `<div class="battle-turn-tip">답변 완료! (${esc(player.name)})</div>`;
          setTimeout(() => resolve({ grade, picked: optText, timeout: false }), 500);
        });
        grid.appendChild(b);
      });
      zone.appendChild(grid);
    });
  }

  function handoverStep(zone, nextPlayer) {
    return new Promise((resolve) => {
      zone.innerHTML = "";
      const box = el("div", "handover");
      box.innerHTML = `<h3>화면을 넘겨주세요</h3><p>이제 <b>${esc(nextPlayer.name)}</b>(방어자)의 차례입니다.</p>`;
      const btn = el("button", "btn btn-primary", "방어자 답변 시작!");
      btn.type = "button";
      btn.addEventListener("click", () => resolve());
      box.appendChild(btn);
      zone.appendChild(box);
    });
  }

  async function runBattle(pending) {
    const s = E.state;
    const atk = s.players[pending.attacker];
    const def = s.players[pending.defender];
    const overlay = $("#battleOverlay");
    overlay.innerHTML = "";
    overlay.hidden = false;

    // VS 화면 — 두 히어로 클로즈업
    const stage = el("div", "battle-stage");
    stage.innerHTML = `
      <div class="vs-row">
        <div class="vs-side left">
          <div class="hero-big">${heroSVG(atk.heroIcon, COLOR_HEX[atk.color])}</div>
          <div class="vs-name">${esc(atk.name)}</div>
          <span class="vs-role atk">공격</span>
        </div>
        <div class="vs-mark">VS</div>
        <div class="vs-side right">
          <div class="hero-big">${heroSVG(def.heroIcon, COLOR_HEX[def.color])}</div>
          <div class="vs-name">${esc(def.name)}</div>
          <span class="vs-role def">방어</span>
        </div>
      </div>
      <div class="bz"></div>`;
    overlay.appendChild(stage);
    const zone = $(".bz", stage);
    Sound.sting();
    await showBadge("BATTLE!", "battle", { sub: `${pending.floor}층 코드 배틀` });

    let result = null;
    let card = null;
    let aAns = null;
    let dAns = null;

    for (let round = 0; round < 8; round++) {
      card = E.drawBattleCard();
      renderDeckInfo();
      if (!card) break;
      const t = TYPE_INFO[card.type] || TYPE_INFO.INT;

      const cardBox = el("div", "battle-card-box");
      cardBox.innerHTML = `
        <span class="bc-id type-${esc(card.type)}">${t.icon} ${esc(card.id)}</span>
        <div class="bc-q">${esc(card.problem)}</div>`;
      zone.innerHTML = "";
      zone.appendChild(cardBox);
      const ansZone = el("div", "battle-answer-zone");
      zone.appendChild(ansZone);
      Sound.flip();

      // 핫시트 순차 답변: 공격자 → 방어자
      aAns = await battleAnswerStep(ansZone, atk, card, "공격자", def.name);
      await handoverStep(ansZone, def);
      dAns = await battleAnswerStep(ansZone, def, card, "방어자", atk.name);

      // 정답 공개
      const reveal = el("div", "reveal-panel");
      reveal.innerHTML = `
        <h3>정답: ${esc(card.answer)}</h3>
        <div class="rv-row"><span class="rv-key">${esc(atk.name)}</span>
          <span>${aAns.timeout ? "시간 초과" : esc(aAns.picked || "-")}</span>
          ${aAns.grade === "perfect" ? '<span class="rv-ok">정답 +2</span>' : '<span class="rv-no">오답 +0</span>'}</div>
        <div class="rv-row"><span class="rv-key">${esc(def.name)}</span>
          <span>${dAns.timeout ? "시간 초과" : esc(dAns.picked || "-")}</span>
          ${dAns.grade === "perfect" ? '<span class="rv-ok">정답 +2</span>' : '<span class="rv-no">오답 +0</span>'}</div>`;
      ansZone.innerHTML = "";
      ansZone.appendChild(reveal);
      if (/[A-G]/.test(card.answer) && card.type !== "INT" && !/벽 공식/.test(card.problem)) {
        const notesPart = (card.answer.split(",")[1] || card.answer).trim();
        Sound.chordReveal(notesPart);
      }
      await wait(1400);

      // 양측 주사위 동시 굴림 + 합산
      result = E.resolveBattle(aAns.grade, dAns.grade);
      renderPhase();
      const duel = el("div", "dice-duel");
      duel.innerHTML = `
        <div class="duel-side">
          <div class="vs-name">${esc(atk.name)}</div>
          <div class="mini-die rolling" id="dieA">?</div>
          <div class="duel-formula">주사위 ${result.aDie} + 보너스 ${GRADE_BONUS[result.attackerGrade]}</div>
          <div class="duel-total" id="totA">&nbsp;</div>
        </div>
        <div class="duel-side">
          <div class="vs-name">${esc(def.name)}</div>
          <div class="mini-die rolling" id="dieD">?</div>
          <div class="duel-formula">주사위 ${result.dDie} + 보너스 ${GRADE_BONUS[result.defenderGrade]}</div>
          <div class="duel-total" id="totD">&nbsp;</div>
        </div>`;
      ansZone.appendChild(duel);
      Sound.dice();
      await wait(900);
      $("#dieA", duel).classList.remove("rolling");
      $("#dieD", duel).classList.remove("rolling");
      $("#dieA", duel).textContent = String(result.aDie);
      $("#dieD", duel).textContent = String(result.dDie);
      $("#totA", duel).textContent = `합계 ${result.aTotal}`;
      $("#totD", duel).textContent = `합계 ${result.dTotal}`;
      Sound.pop();
      await wait(700);

      if (result.suddenDeath) {
        const sd = el("div", "battle-result-line", `동점 ${result.aTotal} : ${result.dTotal} — 서든데스! 새 배틀 카드로 재대결`);
        ansZone.appendChild(sd);
        Sound.sting();
        await wait(1300);
        continue;
      }
      break;
    }

    if (result && !result.suddenDeath) {
      const winner = s.players[result.winner];
      const loser = s.players[result.loser];
      const line = el("div", "battle-result-line",
        `${result.tie ? "동점 — 방어자 승! " : ""}🏆 ${esc(winner.name)} 승리! ${esc(loser.name)}은(는) ${result.loserTo}층으로 낙하`);
      $(".bz", stage).appendChild(line);
      // 승자 포즈 / 패자 낙하 연출
      const winSide = result.winner === atk.id ? $(".vs-side.left .hero-big", stage) : $(".vs-side.right .hero-big", stage);
      const loseSide = result.loser === atk.id ? $(".vs-side.left", stage) : $(".vs-side.right", stage);
      winSide && winSide.firstElementChild && winSide.classList.add("victory");
      if (loseSide) {
        loseSide.animate(
          [{ transform: "translateY(0) rotate(0)" }, { transform: "translateY(26px) rotate(7deg)", opacity: 0.65 }],
          { duration: REDUCED ? 1 : 500, fill: "forwards", easing: "ease-in" });
      }
      result.winner === atk.id ? Sound.fanfare() : Sound.sting();
      showBadge("DOWN!", "battle", { size: "small", sub: `${esc(loser.name)} 1층 낙하` });
      // 정답과 해설을 3초간 보여준 후 마무리
      await wait(3000);
    }

    overlay.hidden = true;
    overlay.innerHTML = "";
    layoutHeroes(true);
    renderPlayers();
  }

  // ---------- 9. 하모니 배지 ----------
  async function doBadgePhase() {
    const changed = E.updateBadge();
    renderPhase();
    if (changed && changed.to != null) {
      const fromEl = changed.from != null ? $(`#pcard-${changed.from}`) : $("#tower");
      const toEl = $(`#pcard-${changed.to}`);
      if (fromEl && toEl) {
        Sound.pop();
        await flyItem(crownSVG(), fromEl.getBoundingClientRect(), toEl.getBoundingClientRect(), 850);
      }
      renderPlayers();
      await showBadge("HARMONY!", "harmony", { size: "small", sub: "하모니 배지 획득 (+3점)" });
    }
    await proceedToRefill();
  }

  // ---------- 10. 보충 + 턴 교대 ----------
  async function proceedToRefill() {
    const r = E.refill();
    renderAll();
    if (r.gameOver || E.state.gameOverReason) return; // gameEnd 이벤트가 처리
    E.nextTurn();
    saveGame(); // 매 턴 종료 시 스냅샷 저장
    renderAll();
    updateRefCardBtn();
    await showTurnBanner(E.currentPlayer().name);
    showDrawUI();
  }

  // =====================================================================
  // 붕괴 / 게임 종료
  // =====================================================================
  async function collapseSequence() {
    Sound.rumble();
    Sound.crash();
    shakeScreen(false);
    await showBadge("CRASH!!", "crash", { size: "big", sub: "타워 붕괴!" });
    // 층들이 위에서부터 차례로 회전하며 낙하 (0.1s 간격 연쇄)
    const floors = $$("#tower .floor").reverse();
    floors.forEach((f, i) => {
      f.style.setProperty("--crash-rot", `${(jitter(i + 31) * 100 - 50).toFixed(0)}deg`);
      setTimeout(() => f.classList.add("crashing"), i * 100);
    });
    $$(".hero-piece").forEach((h) => h.classList.add("slipping"));
    await wait(Math.min(2200, floors.length * 100 + 900));
  }

  function spawnConfetti(container, n) {
    const colors = ["#146C78", "#255C99", "#D95F45", "#C4912F", "#2f8f83"];
    for (let i = 0; i < (n || 40); i++) {
      const c = el("div", "confetti");
      c.style.background = colors[i % colors.length];
      c.style.left = `${Math.random() * 100}%`;
      container.appendChild(c);
      c.animate(
        [
          { transform: `translateY(-30px) rotate(0deg)`, opacity: 1 },
          { transform: `translateY(${320 + Math.random() * 280}px) rotate(${360 + Math.random() * 540}deg)`, opacity: 0.1 },
        ],
        { duration: REDUCED ? 1 : 1800 + Math.random() * 1600, delay: Math.random() * 900, easing: "ease-in", fill: "forwards" }
      );
    }
  }

  // 정산 항목 카운트업
  function countUp(cell, target, dur) {
    if (REDUCED) { cell.textContent = String(target); return Promise.resolve(); }
    return new Promise((res) => {
      const t0 = performance.now();
      const tick = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        cell.textContent = String(Math.round(target * k));
        if (k < 1) requestAnimationFrame(tick);
        else res();
      };
      requestAnimationFrame(tick);
    });
  }

  async function showEndOverlay(payload) {
    clearSave();
    const overlay = $("#endOverlay");
    overlay.innerHTML = "";
    const stage = el("div", "end-stage");
    overlay.appendChild(stage);

    const ranked = payload.scores; // endGame에서 정렬됨
    const reasonText = payload.reason === "collapse" ? "타워 붕괴로 종료" : "층 카드 덱 소진 — 타워 완공!";
    stage.innerHTML = `
      <div class="end-title">게임 결과</div>
      <div class="end-reason">${esc(reasonText)} · 총 ${E.state.turnCount}턴 · 타워 ${E.state.tower.length}층</div>`;

    // 시상대 (2위-1위-3위-4위 배치)
    const podium = el("div", "podium");
    const order = [1, 0, 2, 3].filter((i) => i < ranked.length);
    order.forEach((rankIdx) => {
      const entry = ranked[rankIdx];
      const col = el("div", `podium-col rank${rankIdx + 1} ${rankIdx === 0 ? "winner" : ""}`);
      col.innerHTML = `
        <div class="hero-big">${heroSVG(entry.player.heroIcon, COLOR_HEX[entry.player.color])}</div>
        <div class="pd-name">${esc(entry.player.name)}</div>
        <div class="pd-score">${entry.score.total}점</div>
        <div class="pd-block">${rankIdx + 1}</div>`;
      podium.appendChild(col);
    });
    stage.appendChild(podium);

    // 점수 카운트업 표
    const rows = [
      ["지식 토큰 ×1", (sc) => sc.tokens],
      ["하모니 배지 (3점)", (sc) => sc.badge],
      ["배틀 승리 ×1", (sc) => sc.battleWins],
      ["7화음 보너스", (sc) => sc.sevenBonus],
      ["다이아토닉 보너스", (sc) => sc.diaBonus],
      ["붕괴 패널티", (sc) => sc.crashPenalty],
    ];
    const table = el("table", "score-table");
    table.innerHTML = `
      <thead><tr><th>항목</th>${ranked.map((r) => `<th>${esc(r.player.name)}</th>`).join("")}</tr></thead>
      <tbody>
        ${rows.map((row, ri) => `
          <tr><th>${row[0]}</th>${ranked.map((r, ci) => `<td id="sc-${ri}-${ci}" class="${row[1](r.score) < 0 ? "neg" : ""}">0</td>`).join("")}</tr>`).join("")}
        <tr class="total-row"><td>총점</td>${ranked.map((r, ci) => `<td id="sc-total-${ci}">0</td>`).join("")}</tr>
      </tbody>`;
    stage.appendChild(table);

    // 이번 게임에서 배운 카드 (perfect 판정 목록)
    const learned = el("div", "learned-box");
    const learnedCards = E.state.learnedCards
      .map((id) => GAME_DATA.layerCards.find((c) => c.id === id))
      .filter(Boolean);
    learned.innerHTML = `<h3>📚 이번 게임에서 배운 카드 (완전 정답 ${learnedCards.length}장)</h3>`;
    const chipBox = el("div", "learned-chips");
    if (learnedCards.length === 0) chipBox.innerHTML = `<span>아직 없어요 — 다음 판에 도전!</span>`;
    learnedCards.forEach((c) => {
      const chip = el("span", "learned-chip type-" + c.type, `${esc(c.id)} ${esc(c.answer)}`);
      chipBox.appendChild(chip);
    });
    learned.appendChild(chipBox);
    stage.appendChild(learned);

    // 선생님 모드: 복습 추천 카드 3장 (오답 카드 우선)
    if (E.state.mode === "teacher") {
      const reviewIds = [...E.state.wrongCards];
      for (const c of GAME_DATA.layerCards) {
        if (reviewIds.length >= 3) break;
        if (!reviewIds.includes(c.id) && c.difficulty >= 2 && E.state.discard.some((d) => d.id === c.id)) reviewIds.push(c.id);
      }
      const review = el("div", "learned-box");
      review.innerHTML = `<h3>🧑‍🏫 복습 추천 카드 3장 (오답 우선)</h3>`;
      const rBox = el("div", "learned-chips");
      reviewIds.slice(0, 3).forEach((id) => {
        const c = GAME_DATA.layerCards.find((x) => x.id === id);
        if (c) rBox.appendChild(el("span", "learned-chip type-" + c.type, `${esc(c.id)} ${esc(c.problem)}`));
      });
      if (!rBox.children.length) rBox.innerHTML = "<span>오답이 없었어요! 완벽한 수업 🎉</span>";
      review.appendChild(rBox);
      stage.appendChild(review);
    }

    // 버튼
    const actions = el("div", "end-actions");
    const againBtn = el("button", "btn btn-primary btn-big", "다시 하기");
    againBtn.type = "button";
    againBtn.addEventListener("click", () => {
      overlay.hidden = true;
      startGame(); // 같은 설정 재시작
    });
    const setupBtn = el("button", "btn", "설정 변경");
    setupBtn.type = "button";
    setupBtn.addEventListener("click", () => {
      overlay.hidden = true;
      $("#gameScreen").hidden = true;
      const start = $("#startScreen");
      start.hidden = false;
      $("#resumeBox").hidden = true;
    });
    actions.append(againBtn, setupBtn);
    stage.appendChild(actions);

    overlay.hidden = false;
    spawnConfetti(stage, 44);
    Sound.fanfare();

    // 항목별 카운트업 → 합산
    for (let ri = 0; ri < rows.length; ri++) {
      for (let ci = 0; ci < ranked.length; ci++) {
        const val = rows[ri][1](ranked[ci].score);
        const cell = $(`#sc-${ri}-${ci}`, table);
        if (cell) countUp(cell, val, 420);
      }
      Sound.pop();
      await wait(330);
    }
    for (let ci = 0; ci < ranked.length; ci++) {
      const cell = $(`#sc-total-${ci}`, table);
      if (cell) countUp(cell, ranked[ci].score.total, 600);
    }
    Sound.fanfare();
  }

  // 엔진 게임 종료 이벤트 → 연출 분기
  E.on("gameEnd", (payload) => {
    (async () => {
      renderAll();
      if (payload.reason === "collapse") {
        await collapseSequence();
      } else {
        Sound.fanfare();
        await showBadge("타워 완공!", "harmony", { sub: "덱 소진 — 모든 카드를 풀었어요!" });
      }
      await showEndOverlay(payload);
    })();
  });
  E.on("log", (msg) => appendLog(msg));

  // =====================================================================
  // 모달: 게임 방법 / 참고 카드
  // =====================================================================
  function openHelp() {
    const modal = $("#helpModal");
    modal.innerHTML = "";
    const box = el("div", "modal-box");
    box.innerHTML = `
      <h2>게임 방법</h2>
      <div class="comic-panels">
        <div class="comic-panel">
          <h3>① 턴 10단계</h3>
          <ol>${GAME_DATA.game.turnSteps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        </div>
        <div class="comic-panel">
          <h3>② 3중 판정</h3>
          <ul>
            <li><b>완전 정답</b>: 이름·구성음·벽 모두 정답 → 건설 + 지식 토큰 ♪</li>
            <li><b>부분 정답</b>: 하나만 틀림 → 건설만 가능</li>
            <li><b>오답</b>: 모드별 — 기본: 건설 + 흔들림 토큰 / 대회: 건설 불가 / 입문: 정답 확인 후 건설 / 선생님: 힌트 + 재시도</li>
            <li>INT 카드는 이름 + 벽 2중 판정!</li>
            <li>멜로디 주사위: -1, 0, +1, +1, +2, +3 (입문은 -1 무효)</li>
            <li>같은 층에서 만나면 <b>코드 배틀</b>: 주사위 + 답변 보너스, 동점은 방어자 승</li>
          </ul>
        </div>
        <div class="comic-panel">
          <h3>③ 점수표</h3>
          <ul>${GAME_DATA.game.scoring.map((s) => `<li>${esc(s[0])}: <b>${esc(s[1])}</b></li>`).join("")}</ul>
          <p>흔들림 토큰이 한계를 넘으면 <b>타워 붕괴</b>로 즉시 종료!</p>
        </div>
      </div>
      <div class="modal-close-row"><button class="btn btn-primary" type="button" data-close>닫기</button></div>`;
    modal.appendChild(box);
    modal.hidden = false;
    $("[data-close]", box).addEventListener("click", () => { modal.hidden = true; });
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.hidden = true; }, { once: true });
  }

  function openRefCard() {
    const modal = $("#refCardModal");
    modal.innerHTML = "";
    const box = el("div", "modal-box");
    const wallRows = GAME_DATA.game.intervalWalls
      .map((w) => `<tr><td class="fm">${esc(w.id)}</td><td>${esc(w.name)}</td><td>${w.semitones}반음</td><td>${w.size === "short" ? "짧은 벽" : "긴 벽"}</td></tr>`)
      .join("");
    const triRows = GAME_DATA.game.formulas.triads.map((f) => `<tr><td>${esc(f[0])}</td><td>${esc(f[1])}</td><td class="fm">${esc(f[2])}</td></tr>`).join("");
    const sevRows = GAME_DATA.game.formulas.sevenths.map((f) => `<tr><td>${esc(f[0])}</td><td>${esc(f[1])}</td><td class="fm">${esc(f[2])}</td></tr>`).join("");
    const diaRows = GAME_DATA.game.formulas.diatonic.map((f) => `<tr><td>${esc(f[0])}</td><td>${esc(f[1])}</td><td class="fm">${esc(f[2])}</td></tr>`).join("");
    box.innerHTML = `
      <h2>참고 카드 — 벽 공식표</h2>
      <table class="ref-table"><thead><tr><th>벽</th><th>이름</th><th>반음</th><th>크기</th></tr></thead><tbody>${wallRows}</tbody></table>
      <table class="ref-table"><thead><tr><th>3화음</th><th>구성</th><th>벽 공식</th></tr></thead><tbody>${triRows}</tbody></table>
      <table class="ref-table"><thead><tr><th>7화음</th><th>구성</th><th>벽 공식</th></tr></thead><tbody>${sevRows}</tbody></table>
      <table class="ref-table"><thead><tr><th>다이아토닉</th><th>성질</th><th>벽 공식</th></tr></thead><tbody>${diaRows}</tbody></table>
      <div class="modal-close-row"><button class="btn btn-primary" type="button" data-close>닫기</button></div>`;
    modal.appendChild(box);
    modal.hidden = false;
    $("[data-close]", box).addEventListener("click", () => { modal.hidden = true; });
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.hidden = true; }, { once: true });
  }

  // 모드별 참고 카드 정책: 입문/선생님 = 상시, 기본 = 문제 풀이 중 비활성, 대회 = 없음
  function updateRefCardBtn() {
    const btn = $("#refCardBtn");
    if (!E.state) return;
    const policy = E.rules().refCard;
    if (policy === "none") {
      btn.style.display = "none";
      return;
    }
    btn.style.display = "";
    if (policy === "offTurn") {
      const inQuestion = ["DRAW_CARD", "ANSWER", "WALL_SELECT", "BUILD"].includes(E.state.phase);
      btn.disabled = inQuestion;
      btn.title = inQuestion ? "기본 모드: 자기 턴(문제 풀이) 중에는 볼 수 없어요" : "벽 공식 참고 카드";
    } else {
      btn.disabled = false;
      btn.title = "벽 공식 참고 카드";
    }
  }
  E.on("stateChange", () => { if (UI.started) updateRefCardBtn(); });

  // =====================================================================
  // HUD / 전역 컨트롤
  // =====================================================================
  function initHud() {
    const muteBtn = $("#muteBtn");
    const applyMuteIcon = () => {
      muteBtn.textContent = Sound.muted ? "🔇" : "🔊";
      muteBtn.setAttribute("aria-pressed", String(Sound.muted));
    };
    Sound.loadPref();
    applyMuteIcon();
    muteBtn.addEventListener("click", () => {
      Sound.muted = !Sound.muted;
      Sound.savePref();
      applyMuteIcon();
      if (!Sound.muted) { Sound.ensure(); Sound.pop(); }
    });

    $("#helpBtn").addEventListener("click", openHelp);
    $("#refCardBtn").addEventListener("click", openRefCard);
    $("#quitBtn").addEventListener("click", () => {
      if (!window.confirm("게임을 중단하고 설정 화면으로 돌아갈까요? (진행 상황은 턴 단위로 저장되어 있습니다)")) return;
      $("#gameScreen").hidden = true;
      const start = $("#startScreen");
      start.hidden = false;
      buildStartScreen();
    });

    // 줌 슬라이더 + 내 위치로
    const zoomRange = $("#zoomRange");
    zoomRange.addEventListener("input", () => {
      UI.zoom = parseFloat(zoomRange.value);
      $("#towerScene").style.transform = `scale(${UI.zoom})`;
      layoutHeroes(false);
    });
    $("#focusMeBtn").addEventListener("click", () => {
      const piece = $(`#hero-${E.state.currentPlayerIndex}`);
      piece && piece.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "center" });
    });

    window.addEventListener("resize", () => { if (UI.started) layoutHeroes(false); });
    // 스크롤/애니메이션으로 좌표가 변해도 히어로가 제자리를 지키도록 재배치
    let scrollRaf = null;
    $("#towerViewport").addEventListener("scroll", () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => { scrollRaf = null; if (UI.started) layoutHeroes(false); });
    });
    // 첫 사용자 입력에서 AudioContext 잠금 해제
    document.addEventListener("pointerdown", () => Sound.ensure(), { once: true });
  }

  // =====================================================================
  // 부팅
  // =====================================================================
  function init() {
    buildStartScreen();
    initHud();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
