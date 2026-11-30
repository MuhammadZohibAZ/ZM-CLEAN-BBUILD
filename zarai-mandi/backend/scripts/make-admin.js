// Adds an admin for the admin panel (app/admin.html), or sets a new password for one.
//   node scripts/make-admin.js you@example.com 'a long password' "Your Name"
import { init, pool } from "../src/db.js";
import { makeAdmin } from "../src/routes/admin.js";

const [email, password, name] = process.argv.slice(2);
if (!email || !password) {
  console.log("usage: node scripts/make-admin.js <email> <password> [name]");
  process.exit(1);
}
await init();
const u = await makeAdmin(email, password, name || "Admin");
console.log(`admin ready: ${u.email} (user ${u.id})`);
await pool.end();
