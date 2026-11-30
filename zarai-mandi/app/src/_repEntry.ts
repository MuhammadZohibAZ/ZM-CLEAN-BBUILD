// rep.html entry: load the signed-in rep from the backend first (lib/repLive.ts), then the P4 app,
// whose screens are built from that rep when they load. No backend: P4 opens on its last copy or sample rep.
import { loadLiveRep } from "./lib/repLive";

const wait = new Promise((r) => setTimeout(r, 2500)); // never hold the app up long on a slow network
Promise.race([loadLiveRep(), wait]).finally(() => import("./_repPreview"));
