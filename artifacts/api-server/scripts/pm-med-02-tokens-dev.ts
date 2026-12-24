// DEV apenas: gera tokens de sessão de colaborador (titular e comum) para teste visual local. Recusa produção.
if (process.env.NODE_ENV === "production") { console.error("recusado em produção"); process.exit(1); }
import { db, professionalsTable } from "@workspace/db";
import { createCollaboratorToken } from "../src/lib/collaborator-auth";
const rows = await db.select({ id: professionalsTable.id, role: professionalsTable.role, o: professionalsTable.isPlatformOwner, a: professionalsTable.active, v: professionalsTable.credentialVersion }).from(professionalsTable);
const dono = rows.find((r) => r.o && r.a); const comum = rows.find((r) => !r.o && r.a);
const out: Record<string,string> = {};
if (dono) out.titular = createCollaboratorToken({ professionalId: dono.id, role: dono.role ?? "medico", credentialVersion: dono.v ?? 0 });
if (comum) out.comum = createCollaboratorToken({ professionalId: comum.id, role: comum.role ?? "medico", credentialVersion: comum.v ?? 0 });
console.log(JSON.stringify(out)); process.exit(0);
