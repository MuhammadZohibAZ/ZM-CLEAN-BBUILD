// A local MongoDB for development, without installing MongoDB: a one-member replica set (so
// transactions work as on Atlas), kept in backend/.mongo-data between runs. Downloads mongod once.
//
//   npm run db          # prints the MONGODB_URI to put in backend/.env and api/.env; Ctrl+C stops it
import { MongoMemoryReplSet } from "mongodb-memory-server";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dbPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.mongo-data");
fs.mkdirSync(dbPath, { recursive: true });
const port = Number(process.env.MONGO_PORT || 27027);
const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" }, instanceOpts: [{ dbPath, port }] });
const uri = rs.getUri("zarai_mandi");
console.log(`MongoDB running: MONGODB_URI=${uri}`);
const stop = async () => { await rs.stop({ doCleanup: false }); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
