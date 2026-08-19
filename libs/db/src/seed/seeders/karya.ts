import { inArray } from "drizzle-orm";
import { dedupeBySlug, slugifyInterest } from "../../interests";
import { normalizeStages } from "../../karya";
import {
  interests,
  karya,
  karyaInterests,
  karyaMembers,
  karyaScreenshots,
} from "../../schema";
import { insertInChunks, selectInChunks } from "../chunk";
import type { Seeder } from "../types";

// Example karya owned by existing seed members. Each carries a couple stages,
// a few interest tags (find-or-create into the SAME catalog as profiles —
// DECISION-C), an owner row, ≥1 approved contributor (so the roster renders
// faces), and ≥1 pending request (so the approve/decline UI has something to
// act on). Stable IDs keep the seeder idempotent. Some interest names overlap
// the curated list (reused by slug); the rest land as free-text rows.
const SEED_KARYA = [
  {
    id: "seed_k1",
    title: "KampusKerja",
    description:
      "Platform lowongan magang khusus mahasiswa yang terhubung langsung dengan alumni.",
    stages: ["building"],
    interests: ["Karir", "Networking", "Web"],
  },
  {
    id: "seed_k2",
    title: "Warung Digital",
    description:
      "Membantu UMKM sekitar kampus memiliki toko online sederhana melalui WhatsApp.",
    stages: ["idea", "building"],
    interests: ["UMKM", "Mobile", "Sosial"],
  },
  {
    id: "seed_k3",
    title: "Aksara AI",
    description: "Eksperimen model bahasa kecil untuk teks Nusantara.",
    stages: ["validating"],
    interests: ["AI/ML", "Bahasa", "Open Source"],
  },
].map((item, index) => ({
  ...item,
  createdBy: `seed_m${(index % 5) + 1}`,
  members: [`seed_m${((index + 2) % 5) + 1}`],
  pending: [`seed_m${((index + 3) % 5) + 1}`],
  stages: normalizeStages(item.stages),
}));

export const karyaSeeder: Seeder = {
  name: "karya",
  description: "Seed example karya with rosters and pending requests",
  // Owns karya + the roster/interest joins. NOT `interests` — that catalog is
  // owned by the interests seeder; here we find-or-create into it by slug.
  tables: [karya, karyaMembers, karyaInterests, karyaScreenshots],
  async run({ db, log }) {
    log("inserting seed karya…");
    const karyaRows = SEED_KARYA.map((k) => ({
      id: k.id,
      title: k.title,
      description: k.description,
      stages: k.stages,
      createdBy: k.createdBy,
      coverKey: null,
    }));
    await insertInChunks(karya, karyaRows, (chunk) =>
      db.insert(karya).values(chunk).onConflictDoNothing(),
    );

    log("inserting karya rosters…");
    const memberRows = SEED_KARYA.flatMap((k) => [
      // Creator: owner + member in one row (DECISION-G).
      { karyaId: k.id, userId: k.createdBy, role: "owner", status: "member" },
      ...k.members.map((u) => ({
        karyaId: k.id,
        userId: u,
        role: "member",
        status: "member",
      })),
      ...k.pending.map((u) => ({
        karyaId: k.id,
        userId: u,
        role: "member",
        status: "pending",
      })),
    ]);
    await insertInChunks(karyaMembers, memberRows, (chunk) =>
      db.insert(karyaMembers).values(chunk).onConflictDoNothing(),
    );

    log("linking karya interests…");
    // Find-or-create every referenced interest by slug. Curated rows already
    // exist (slug conflict → skipped); the rest become free-text rows.
    const deduped = dedupeBySlug(SEED_KARYA.flatMap((k) => k.interests));
    if (deduped.length > 0) {
      const interestRows = deduped.map((d) => ({
        id: crypto.randomUUID(),
        name: d.name,
        slug: d.slug,
        curated: false,
      }));
      await insertInChunks(interests, interestRows, (chunk) =>
        db.insert(interests).values(chunk).onConflictDoNothing({
          target: interests.slug,
        }),
      );

      const rows = await selectInChunks(
        deduped.map((d) => d.slug),
        (chunk) =>
          db
            .select({ id: interests.id, slug: interests.slug })
            .from(interests)
            .where(inArray(interests.slug, chunk)),
      );
      const idBySlug = new Map(rows.map((r) => [r.slug, r.id]));

      const links = SEED_KARYA.flatMap((k) => {
        const seen = new Set<string>();
        return k.interests.flatMap((name) => {
          const id = idBySlug.get(slugifyInterest(name));
          if (!id || seen.has(id)) return [];
          seen.add(id);
          return [{ karyaId: k.id, interestId: id }];
        });
      });
      await insertInChunks(karyaInterests, links, (chunk) =>
        db.insert(karyaInterests).values(chunk).onConflictDoNothing(),
      );
      log(`linked ${links.length} karya-interest rows`);
    }

    log(`seeded ${SEED_KARYA.length} karya`);
  },
};
