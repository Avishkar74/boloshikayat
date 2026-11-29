// Prints a JWT with role=filing_worker, signed with the project's JWT secret (HS256). The role can only
// call the worker RPCs and upload dry-run screenshots. Usage:
//   SUPABASE_JWT_SECRET=... node scripts/mint-worker-token.ts [days=30]
import { createHmac } from "node:crypto";

const secret = process.env.SUPABASE_JWT_SECRET;
if (!secret) throw new Error("SUPABASE_JWT_SECRET is not set");
const days = Number(process.argv[2] ?? 30);
const now = Math.floor(Date.now() / 1000);
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const unsigned = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role: "filing_worker", iss: "supabase", iat: now, exp: now + days * 86400 })}`;
console.log(`${unsigned}.${createHmac("sha256", secret).update(unsigned).digest("base64url")}`);
