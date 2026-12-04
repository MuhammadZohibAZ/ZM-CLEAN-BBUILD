// rep.html entry: load the signed-in rep from the backend first (lib/repLive.ts), then the P4 app,
// whose screens are built from that rep when they load. No backend: P4 opens on its last copy or sample rep.
import { token } from "./lib/backend";
import { loadLiveRep } from "./lib/repLive";

// never hold the app up long on a slow network; a first open that makes this phone's test rep gets a little longer
const wait = new Promise((r) => setTimeout(r, token() ? 2500 : 7000));
Promise.race([loadLiveRep(), wait]).finally(() => import("./_repPreview"));
