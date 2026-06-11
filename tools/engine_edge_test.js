// 개발 검증용: 엔진 엣지 케이스 테스트 (게임 실행과 무관, node tools/engine_edge_test.js)
const fs = require("fs");
const path = require("path");
globalThis.GAME_DATA = require(path.join(__dirname, "..", "game-data.js"));
const src = fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8");

const tests = `
const E = GameEngine;
let pass = 0, fail = 0;
const check = (name, cond) => { console.log((cond ? "✔" : "✘") + " " + name); cond ? pass++ : fail++; };

// 1) 대회 모드 동점 → 서든데스
E.newGame("tournament", ["A", "B"], "A");
E.state.players[0].floor = 2; E.state.players[1].floor = 2;
E.state.tower = [
  { floor: 1, card: GAME_DATA.layerCards[0], walls: ["M3"], builtBy: 0, wobble: false },
  { floor: 2, card: GAME_DATA.layerCards[1], walls: ["m3"], builtBy: 1, wobble: false },
];
E.checkBattle();
E.rng = () => 0.5;
const r1 = E.resolveBattle("perfect", "perfect");
check("대회 모드 동점 → 서든데스 플래그", r1.suddenDeath === true);
E.rng = Math.random;
const r2 = E.resolveBattle("perfect", "wrong");
check("서든데스 재대결 정상 해결", r2 && r2.suddenDeath === false);

// 2) 기본 모드 동점 → 방어자 승
E.newGame("basic", ["A", "B"], "A");
E.state.players[0].floor = 1; E.state.players[1].floor = 1;
E.state.tower = [{ floor: 1, card: GAME_DATA.layerCards[0], walls: ["M3"], builtBy: 0, wobble: false }];
E.checkBattle();
E.rng = () => 0.5;
const r3 = E.resolveBattle("wrong", "wrong");
check("동점 → 방어자 승", r3.tie === true && r3.winner === 1);
E.rng = Math.random;

// 3) 3명 같은 층 → 배지 보유자 우선 방어자
E.newGame("basic", ["A", "B", "C"], "A");
E.state.tower = [{ floor: 1, card: GAME_DATA.layerCards[0], walls: ["M3"], builtBy: 0, wobble: false }];
E.state.players.forEach((p) => (p.floor = 1));
E.state.players[2].badge = true;
const pb = E.checkBattle();
check("3명 같은 층 → 배지 보유자 우선", pb.defender === 2);

// 4) 배틀 덱 소진 → 재셔플
E.state.battleDeck = [];
E.state.battleDiscard = GAME_DATA.battleCards.slice(0, 5);
const c = E.drawBattleCard();
check("배틀 덱 재셔플 후 추첨", !!c && E.state.battleDiscard.length === 1);

// 5) 1층에서 -1 → 0 이동 처리
E.newGame("basic", ["A", "B"], "A");
E.state.tower = [{ floor: 1, card: GAME_DATA.layerCards[0], walls: ["M3"], builtBy: 0, wobble: false }];
E.state.players[0].floor = 1;
E.rng = () => 0.0; // faceIndex 0 = -1
const m = E.rollMelody();
check("1층에서 -1 → 1층 유지(0 이동)", m.to === 1);
E.rng = Math.random;

// 6) 최고층 동률 → 기존 배지 유지
E.newGame("basic", ["A", "B"], "A");
E.state.tower = [
  { floor: 1, card: GAME_DATA.layerCards[0], walls: ["M3"], builtBy: 0, wobble: false },
  { floor: 2, card: GAME_DATA.layerCards[1], walls: ["m3"], builtBy: 1, wobble: false },
];
E.state.players[0].badge = true;
E.state.players[0].floor = 2;
E.state.players[1].floor = 2;
E.updateBadge();
check("동률 시 기존 배지 유지", E.state.players[0].badge === true && E.state.players[1].badge === false);

// 7) 구성음 맞고 벽 틀림 → partial (지식 토큰 없음)
E.newGame("basic", ["A", "B"], "A");
const tri = GAME_DATA.layerCards.find((x) => x.id === "TRI-01");
const j = E.judge(tri, { name: "C Major", notes: "C-E-G", walls: ["m3", "P5"] });
const before = E.state.players[0].tokens;
E.build(tri, j);
check("구성음 정답+벽 오답 = partial, 토큰 없음", j.grade === "partial" && E.state.players[0].tokens === before);

// 8) 이명동음 (F# = Gb) 인정
const j2 = E.judge(GAME_DATA.layerCards.find((x) => x.id === "TRI-04"), { name: "D Major", notes: "D-Gb-A", walls: ["M3", "P5"] });
check("이명동음 F#=Gb 정답 인정", j2.grade === "perfect");

console.log(\`\\n결과: \${pass}개 통과 / \${fail}개 실패\`);
if (fail) process.exitCode = 1;
`;

new Function(src + "\n" + tests)();
