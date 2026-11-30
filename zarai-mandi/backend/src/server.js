// Local server: `npm run dev` / `npm start`. On Vercel, api/index.js serves the same app.
import app from "./app.js";
import { init } from "./db.js";
import { startJobs } from "./jobs.js";

await init();
const port = Number(process.env.PORT || 8091);
app.listen(port, () => {
  console.log(`Zarai Mandi backend on http://localhost:${port}`);
  startJobs();
});
