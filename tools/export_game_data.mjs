import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync("data.js", "utf8");
const context = {};
vm.createContext(context);
vm.runInContext(
  `${source}
this.GAME = GAME;
this.LAYER_CARDS = LAYER_CARDS;
this.BATTLE_CARDS = BATTLE_CARDS;`,
  context,
);

process.stdout.write(
  JSON.stringify(
    {
      game: context.GAME,
      layerCards: context.LAYER_CARDS,
      battleCards: context.BATTLE_CARDS,
    },
    null,
    2,
  ),
);
