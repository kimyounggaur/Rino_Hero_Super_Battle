// =====================================================================
// 하모니 타워: 코드 히어로 배틀 — 디지털 게임 데이터
// production_package/03_excel_csv/game_data.json 내용을 그대로 내장한다.
// (file:// 더블클릭 실행을 지원하기 위해 fetch 대신 상수로 포함)
// =====================================================================

const GAME_DATA = {
  game: {
    title: "하모니 타워: 코드 히어로 배틀",
    subtitle:
      "음정 벽을 고르고 코드 층을 올리며 타워를 오르는 음악이론 배틀 보드게임",
    version: "v0.1",
    playerInfo: [
      ["인원", "2~4명"],
      ["연령", "초등 고학년 이상"],
      ["시간", "20~35분"],
      ["핵심 학습", "음정, 3화음, 7화음, 다이아토닉 코드"],
    ],
    modes: {
      intro: {
        name: "입문 모드",
        target: "초등 고학년, 이론 초급자",
        cards: "INT 전체, TRI-01~TRI-12",
        rules: [
          "참고 카드 사용 가능",
          "오답이어도 정답 확인 후 건설 가능",
          "-1 이동은 0 이동으로 처리",
          "흔들림 토큰 제외",
        ],
      },
      basic: {
        name: "기본 모드",
        target: "기초 화음 학습을 끝낸 학생",
        cards: "INT 전체, TRI 전체, DIA 전체, SEV-01~SEV-06",
        rules: [
          "참고 카드는 자신의 턴이 아닐 때만 사용",
          "오답이면 건설 가능하되 흔들림 토큰 1개",
          "배틀 카드 사용",
        ],
      },
      tournament: {
        name: "대회 모드",
        target: "중급 이상",
        cards: "전체 카드",
        rules: [
          "도전면 보드 사용",
          "한 손으로만 건설",
          "오답이면 건설하지 못하고 턴 종료",
          "7화음층은 흔들림 토큰 1개",
          "배틀 동점 시 서든데스",
        ],
      },
      teacher: {
        name: "선생님 모드",
        target: "수업 운영",
        cards: "수업 목표 카드로 덱 구성",
        rules: [
          "오답 시 바로 정답을 말하지 않고 힌트 제공",
          "스스로 정정하면 지식 토큰 획득 가능",
          "게임 종료 후 맞힌 카드 3장을 악보 또는 건반 위에 다시 표시",
        ],
      },
      all: {
        name: "전체 보기",
        target: "제작 검수",
        cards: "전체 카드",
        rules: ["카드 제작, 정답지, 양산 전 검수에 사용"],
      },
    },
    turnSteps: [
      "카드 선택",
      "답 말하기",
      "음정 벽 선택",
      "벽 세우기",
      "층 카드 올리기",
      "흔들림 토큰 확인",
      "멜로디 이동",
      "코드 배틀 확인",
      "하모니 배지 확인",
      "카드 보충",
    ],
    melodyDie: [
      { face: "-1", text: "1층 내려감", value: -1 },
      { face: "0", text: "이동 없음", value: 0 },
      { face: "+1", text: "1층 올라감", value: 1 },
      { face: "+1", text: "1층 올라감", value: 1 },
      { face: "+2", text: "2층 올라감", value: 2 },
      { face: "+3", text: "3층 올라감", value: 3 },
    ],
    components: [
      ["조성 보드판", "3장", "140mm x 140mm"],
      ["코드 층 카드", "48장", "120mm x 72mm"],
      ["배틀 카드", "36장", "63mm x 88mm"],
      ["짧은 음정 벽", "32장", "80mm x 62mm"],
      ["긴 음정 벽", "40장", "80mm x 92mm"],
      ["하모니 히어로 말", "4개", "20~25mm 밑면"],
      ["흔들림 토큰", "8개", "25mm"],
      ["하모니 배지", "1개", "35mm"],
      ["지식 토큰", "40개", "15mm"],
      ["멜로디 이동 주사위", "1개", "16mm"],
      ["배틀 주사위", "2개", "16mm"],
      ["플레이어 참고 카드", "4장", "90mm x 120mm"],
    ],
    intervalWalls: [
      { id: "M3", name: "장3도", semitones: 4, size: "short", count: 16 },
      { id: "m3", name: "단3도", semitones: 3, size: "short", count: 16 },
      { id: "P5", name: "완전5도", semitones: 7, size: "long", count: 22 },
      { id: "d5", name: "감5도", semitones: 6, size: "long", count: 6 },
      { id: "A5", name: "증5도", semitones: 8, size: "long", count: 4 },
      { id: "m7", name: "단7도", semitones: 10, size: "long", count: 5 },
      { id: "M7", name: "장7도", semitones: 11, size: "long", count: 3 },
    ],
    formulas: {
      triads: [
        ["장3화음", "근음 + 장3도 + 완전5도", "M3 + P5"],
        ["단3화음", "근음 + 단3도 + 완전5도", "m3 + P5"],
        ["감3화음", "근음 + 단3도 + 감5도", "m3 + d5"],
        ["증3화음", "근음 + 장3도 + 증5도", "M3 + A5"],
      ],
      sevenths: [
        ["Major 7th", "근음 + 장3도 + 완전5도 + 장7도", "M3 + P5 + M7"],
        ["Dominant 7th", "근음 + 장3도 + 완전5도 + 단7도", "M3 + P5 + m7"],
        ["Minor 7th", "근음 + 단3도 + 완전5도 + 단7도", "m3 + P5 + m7"],
        ["Half-diminished 7th", "근음 + 단3도 + 감5도 + 단7도", "m3 + d5 + m7"],
      ],
      diatonic: [
        ["I", "Major", "M3 + P5"],
        ["ii", "minor", "m3 + P5"],
        ["iii", "minor", "m3 + P5"],
        ["IV", "Major", "M3 + P5"],
        ["V", "Major", "M3 + P5"],
        ["vi", "minor", "m3 + P5"],
        ["vii°", "diminished", "m3 + d5"],
      ],
    },
    boards: [
      { id: "A", key: "C장조", front: "C장조 거리", back: "C장조 고층구역", accent: "#2f8f83" },
      { id: "B", key: "G장조", front: "G장조 다리", back: "G장조 고층구역", accent: "#2f65b0" },
      { id: "C", key: "F장조", front: "F장조 광장", back: "F장조 고층구역", accent: "#b95536" },
    ],
    practicePoints: [
      [20, 24], [50, 20], [82, 26], [116, 22], [30, 58],
      [70, 60], [110, 62], [24, 104], [66, 112], [108, 102],
    ],
    challengePoints: [
      [30, 30], [110, 30], [70, 70], [30, 110], [110, 110],
    ],
    scoring: [
      ["지식 토큰 1개", "1점"],
      ["하모니 배지 보유", "3점"],
      ["코드 배틀 승리", "1점"],
      ["7화음 완전 정답", "추가 1점"],
      ["다이아토닉 카드 완전 정답", "추가 1점"],
      ["타워 붕괴 유발", "-2점"],
      ["배지 보유자가 붕괴 유발", "-4점"],
    ],
    testTargets: [
      ["한 턴 평균 시간", "90초 이하"],
      ["1판 전체 시간", "35분 이하"],
      ["한 판에서 사용되는 문제 수", "18개 이상"],
      ["타워 붕괴 시점", "8~20층 사이"],
      ["학생의 정답 발화율", "90% 이상"],
      ["배틀 발생 횟수", "1판당 3회 이상"],
      ["규칙 질문 횟수", "10분 후 3회 이하"],
    ],
  },

  // ---------------------------------------------------------------
  // 층 카드 48장 (INT 12 / TRI 16 / DIA 12 / SEV 8)
  // ---------------------------------------------------------------
  layerCards: [
    { id: "INT-01", type: "INT", problem: "C에서 E까지의 음정은?", answer: "장3도", notes: "", walls: "M3", difficulty: 1 },
    { id: "INT-02", type: "INT", problem: "A에서 C까지의 음정은?", answer: "단3도", notes: "", walls: "m3", difficulty: 1 },
    { id: "INT-03", type: "INT", problem: "C에서 G까지의 음정은?", answer: "완전5도", notes: "", walls: "P5", difficulty: 1 },
    { id: "INT-04", type: "INT", problem: "B에서 F까지의 음정은?", answer: "감5도", notes: "", walls: "d5", difficulty: 2 },
    { id: "INT-05", type: "INT", problem: "C에서 G#까지의 음정은?", answer: "증5도", notes: "", walls: "A5", difficulty: 2 },
    { id: "INT-06", type: "INT", problem: "G에서 F까지의 음정은?", answer: "단7도", notes: "", walls: "m7", difficulty: 2 },
    { id: "INT-07", type: "INT", problem: "C에서 B까지의 음정은?", answer: "장7도", notes: "", walls: "M7", difficulty: 2 },
    { id: "INT-08", type: "INT", problem: "E에서 G까지의 음정은?", answer: "단3도", notes: "", walls: "m3", difficulty: 1 },
    { id: "INT-09", type: "INT", problem: "F에서 A까지의 음정은?", answer: "장3도", notes: "", walls: "M3", difficulty: 1 },
    { id: "INT-10", type: "INT", problem: "D에서 A까지의 음정은?", answer: "완전5도", notes: "", walls: "P5", difficulty: 1 },
    { id: "INT-11", type: "INT", problem: "F#에서 C까지의 음정은?", answer: "감5도", notes: "", walls: "d5", difficulty: 2 },
    { id: "INT-12", type: "INT", problem: "Bb에서 A까지의 음정은?", answer: "장7도", notes: "", walls: "M7", difficulty: 2 },

    { id: "TRI-01", type: "TRI", problem: "C Major의 구성음은?", answer: "C Major", notes: "C-E-G", walls: "M3 + P5", difficulty: 1 },
    { id: "TRI-02", type: "TRI", problem: "G Major의 구성음은?", answer: "G Major", notes: "G-B-D", walls: "M3 + P5", difficulty: 1 },
    { id: "TRI-03", type: "TRI", problem: "F Major의 구성음은?", answer: "F Major", notes: "F-A-C", walls: "M3 + P5", difficulty: 1 },
    { id: "TRI-04", type: "TRI", problem: "D Major의 구성음은?", answer: "D Major", notes: "D-F#-A", walls: "M3 + P5", difficulty: 2 },
    { id: "TRI-05", type: "TRI", problem: "Bb Major의 구성음은?", answer: "Bb Major", notes: "Bb-D-F", walls: "M3 + P5", difficulty: 2 },
    { id: "TRI-06", type: "TRI", problem: "A Major의 구성음은?", answer: "A Major", notes: "A-C#-E", walls: "M3 + P5", difficulty: 2 },
    { id: "TRI-07", type: "TRI", problem: "A minor의 구성음은?", answer: "A minor", notes: "A-C-E", walls: "m3 + P5", difficulty: 1 },
    { id: "TRI-08", type: "TRI", problem: "D minor의 구성음은?", answer: "D minor", notes: "D-F-A", walls: "m3 + P5", difficulty: 1 },
    { id: "TRI-09", type: "TRI", problem: "E minor의 구성음은?", answer: "E minor", notes: "E-G-B", walls: "m3 + P5", difficulty: 1 },
    { id: "TRI-10", type: "TRI", problem: "B minor의 구성음은?", answer: "B minor", notes: "B-D-F#", walls: "m3 + P5", difficulty: 2 },
    { id: "TRI-11", type: "TRI", problem: "G minor의 구성음은?", answer: "G minor", notes: "G-Bb-D", walls: "m3 + P5", difficulty: 2 },
    { id: "TRI-12", type: "TRI", problem: "C minor의 구성음은?", answer: "C minor", notes: "C-Eb-G", walls: "m3 + P5", difficulty: 2 },
    { id: "TRI-13", type: "TRI", problem: "B diminished의 구성음은?", answer: "B diminished", notes: "B-D-F", walls: "m3 + d5", difficulty: 2 },
    { id: "TRI-14", type: "TRI", problem: "F# diminished의 구성음은?", answer: "F# diminished", notes: "F#-A-C", walls: "m3 + d5", difficulty: 2 },
    { id: "TRI-15", type: "TRI", problem: "C augmented의 구성음은?", answer: "C augmented", notes: "C-E-G#", walls: "M3 + A5", difficulty: 3 },
    { id: "TRI-16", type: "TRI", problem: "G augmented의 구성음은?", answer: "G augmented", notes: "G-B-D#", walls: "M3 + A5", difficulty: 3 },

    { id: "DIA-01", type: "DIA", problem: "C장조의 I 코드는?", answer: "C Major", notes: "C-E-G", walls: "M3 + P5", difficulty: 1 },
    { id: "DIA-02", type: "DIA", problem: "C장조의 ii 코드는?", answer: "D minor", notes: "D-F-A", walls: "m3 + P5", difficulty: 2 },
    { id: "DIA-03", type: "DIA", problem: "C장조의 V 코드는?", answer: "G Major", notes: "G-B-D", walls: "M3 + P5", difficulty: 1 },
    { id: "DIA-04", type: "DIA", problem: "C장조의 vii° 코드는?", answer: "B diminished", notes: "B-D-F", walls: "m3 + d5", difficulty: 3 },
    { id: "DIA-05", type: "DIA", problem: "G장조의 I 코드는?", answer: "G Major", notes: "G-B-D", walls: "M3 + P5", difficulty: 1 },
    { id: "DIA-06", type: "DIA", problem: "G장조의 ii 코드는?", answer: "A minor", notes: "A-C-E", walls: "m3 + P5", difficulty: 2 },
    { id: "DIA-07", type: "DIA", problem: "G장조의 V 코드는?", answer: "D Major", notes: "D-F#-A", walls: "M3 + P5", difficulty: 2 },
    { id: "DIA-08", type: "DIA", problem: "G장조의 vii° 코드는?", answer: "F# diminished", notes: "F#-A-C", walls: "m3 + d5", difficulty: 3 },
    { id: "DIA-09", type: "DIA", problem: "F장조의 I 코드는?", answer: "F Major", notes: "F-A-C", walls: "M3 + P5", difficulty: 1 },
    { id: "DIA-10", type: "DIA", problem: "F장조의 IV 코드는?", answer: "Bb Major", notes: "Bb-D-F", walls: "M3 + P5", difficulty: 2 },
    { id: "DIA-11", type: "DIA", problem: "F장조의 V 코드는?", answer: "C Major", notes: "C-E-G", walls: "M3 + P5", difficulty: 1 },
    { id: "DIA-12", type: "DIA", problem: "F장조의 vi 코드는?", answer: "D minor", notes: "D-F-A", walls: "m3 + P5", difficulty: 2 },

    { id: "SEV-01", type: "SEV", problem: "Cmaj7의 구성음은?", answer: "Major 7th", notes: "C-E-G-B", walls: "M3 + P5 + M7", difficulty: 3 },
    { id: "SEV-02", type: "SEV", problem: "Fmaj7의 구성음은?", answer: "Major 7th", notes: "F-A-C-E", walls: "M3 + P5 + M7", difficulty: 3 },
    { id: "SEV-03", type: "SEV", problem: "G7의 구성음은?", answer: "Dominant 7th", notes: "G-B-D-F", walls: "M3 + P5 + m7", difficulty: 3 },
    { id: "SEV-04", type: "SEV", problem: "D7의 구성음은?", answer: "Dominant 7th", notes: "D-F#-A-C", walls: "M3 + P5 + m7", difficulty: 3 },
    { id: "SEV-05", type: "SEV", problem: "Am7의 구성음은?", answer: "Minor 7th", notes: "A-C-E-G", walls: "m3 + P5 + m7", difficulty: 3 },
    { id: "SEV-06", type: "SEV", problem: "Dm7의 구성음은?", answer: "Minor 7th", notes: "D-F-A-C", walls: "m3 + P5 + m7", difficulty: 3 },
    { id: "SEV-07", type: "SEV", problem: "Bm7b5의 구성음은?", answer: "Half-diminished 7th", notes: "B-D-F-A", walls: "m3 + d5 + m7", difficulty: 3 },
    { id: "SEV-08", type: "SEV", problem: "F#m7b5의 구성음은?", answer: "Half-diminished 7th", notes: "F#-A-C-E", walls: "m3 + d5 + m7", difficulty: 3 },
  ],

  // ---------------------------------------------------------------
  // 배틀 카드 36장
  // ---------------------------------------------------------------
  battleCards: [
    { id: "BAT-01", type: "INT", problem: "C-E는 몇 도?", answer: "장3도" },
    { id: "BAT-02", type: "INT", problem: "A-C는 몇 도?", answer: "단3도" },
    { id: "BAT-03", type: "INT", problem: "C-G는 몇 도?", answer: "완전5도" },
    { id: "BAT-04", type: "INT", problem: "B-F는 몇 도?", answer: "감5도" },
    { id: "BAT-05", type: "INT", problem: "C-G#은 몇 도?", answer: "증5도" },
    { id: "BAT-06", type: "INT", problem: "G-F는 몇 도?", answer: "단7도" },
    { id: "BAT-07", type: "INT", problem: "C-B는 몇 도?", answer: "장7도" },
    { id: "BAT-08", type: "INT", problem: "D-F는 몇 도?", answer: "단3도" },
    { id: "BAT-09", type: "INT", problem: "D-F#은 몇 도?", answer: "장3도" },
    { id: "BAT-10", type: "INT", problem: "F-C는 몇 도?", answer: "완전5도" },
    { id: "BAT-11", type: "INT", problem: "F#-C는 몇 도?", answer: "감5도" },
    { id: "BAT-12", type: "INT", problem: "F-E는 몇 도?", answer: "장7도" },
    { id: "BAT-13", type: "TRI", problem: "C Major의 구성음은?", answer: "C-E-G" },
    { id: "BAT-14", type: "TRI", problem: "A minor의 구성음은?", answer: "A-C-E" },
    { id: "BAT-15", type: "TRI", problem: "G Major의 구성음은?", answer: "G-B-D" },
    { id: "BAT-16", type: "TRI", problem: "D minor의 구성음은?", answer: "D-F-A" },
    { id: "BAT-17", type: "TRI", problem: "B diminished의 구성음은?", answer: "B-D-F" },
    { id: "BAT-18", type: "TRI", problem: "C augmented의 구성음은?", answer: "C-E-G#" },
    { id: "BAT-19", type: "TRI", problem: "D Major의 구성음은?", answer: "D-F#-A" },
    { id: "BAT-20", type: "TRI", problem: "G minor의 구성음은?", answer: "G-Bb-D" },
    { id: "BAT-21", type: "TRI", problem: "F Major의 구성음은?", answer: "F-A-C" },
    { id: "BAT-22", type: "TRI", problem: "E minor의 구성음은?", answer: "E-G-B" },
    { id: "BAT-23", type: "TRI", problem: "Bb Major의 구성음은?", answer: "Bb-D-F" },
    { id: "BAT-24", type: "TRI", problem: "F# diminished의 구성음은?", answer: "F#-A-C" },
    { id: "BAT-25", type: "DIA", problem: "C장조의 I 코드는?", answer: "C Major, C-E-G" },
    { id: "BAT-26", type: "DIA", problem: "C장조의 ii 코드는?", answer: "D minor, D-F-A" },
    { id: "BAT-27", type: "DIA", problem: "C장조의 V 코드는?", answer: "G Major, G-B-D" },
    { id: "BAT-28", type: "DIA", problem: "C장조의 vii° 코드는?", answer: "B diminished, B-D-F" },
    { id: "BAT-29", type: "DIA", problem: "G장조의 V 코드는?", answer: "D Major, D-F#-A" },
    { id: "BAT-30", type: "DIA", problem: "F장조의 IV 코드는?", answer: "Bb Major, Bb-D-F" },
    { id: "BAT-31", type: "SEV", problem: "Cmaj7의 구성음은?", answer: "C-E-G-B" },
    { id: "BAT-32", type: "SEV", problem: "G7의 구성음은?", answer: "G-B-D-F" },
    { id: "BAT-33", type: "SEV", problem: "Am7의 구성음은?", answer: "A-C-E-G" },
    { id: "BAT-34", type: "SEV", problem: "Bm7b5의 구성음은?", answer: "B-D-F-A" },
    { id: "BAT-35", type: "SEV", problem: "Major 7th 코드의 벽 공식은?", answer: "M3 + P5 + M7" },
    { id: "BAT-36", type: "SEV", problem: "Dominant 7th 코드의 벽 공식은?", answer: "M3 + P5 + m7" },
  ],

  // ---------------------------------------------------------------
  // 엣지 케이스 룰링 (production_package/03_excel_csv/edge_case_rulings.csv)
  // ---------------------------------------------------------------
  edgeCaseRulings: [
    { situation: "벽 부족", mode: "기본 모드", ruling: "같은 물리 크기의 빈 벽을 가져와 해당 음정으로 선언한다." },
    { situation: "벽 부족", mode: "대회 모드", ruling: "벽이 부족하면 그 카드는 사용할 수 없다." },
    { situation: "구성음은 맞고 벽은 틀림", mode: "기본 모드", ruling: "부분 정답으로 처리하고 지식 토큰은 주지 않는다." },
    { situation: "이명동음 표기", mode: "초급 수업", ruling: "선생님 판단으로 허용 가능하나 다이아토닉 학습에서는 조표 표기를 우선한다." },
    { situation: "7화음이 너무 어려움", mode: "입문/기본", ruling: "처음에는 제외하거나 Cmaj7, G7, Am7만 먼저 넣는다." },
    { situation: "타워 조기 붕괴", mode: "전체", ruling: "연습면 사용, 130mm x 80mm 층 카드, 흔들림 토큰 제거로 보정한다." },
  ],
};

// Node 환경(엔진 자동 테스트)에서도 불러올 수 있게 내보낸다. 브라우저에서는 무시된다.
if (typeof module !== "undefined" && module.exports) {
  module.exports = GAME_DATA;
}
