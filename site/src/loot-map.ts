import "./app/styles";
import { startLootPage } from "./app/loot-page";
import { repaint, start } from "./features/loot-map/main";

startLootPage(repaint);
start();
