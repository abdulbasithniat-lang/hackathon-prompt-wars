import type {
  FoundItem,
  LostReport,
  PrivateDetail
} from "../types.js";
import { CAMPUS_LOCATIONS } from "../lib/campus.js";
import type { Store } from "./repository.js";

function minutesAgo(now: Date, minutes: number): string {
  return new Date(now.getTime() - minutes * 60_000).toISOString();
}

function detail(
  id: string,
  prompt: string,
  answer: string,
  aliases: string[] = []
): PrivateDetail {
  return { id, prompt, answer, aliases, source: "seed" };
}

/**
 * The two-black-wallets demo case plus supporting board data.
 *
 * Scores are computed by the real matching agent after seeding (see
 * Supervisor.reindexAllMatches), not hard-coded here.
 */
export async function seedDemo(
  store: Store,
  now = new Date()
): Promise<void> {
  const createdAt = now.toISOString();

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "Wallet",
    title: "Black leather bifold wallet",
    publicTraits: ["wallet", "black", "leather", "bifold"],
    privateDetails: [
      detail(
        "F1-pd-1",
        "What colour is the sticker inside the wallet?",
        "blue",
        ["navy", "dark blue"]
      ),
      detail(
        "F1-pd-2",
        "What is the first letter of the surname on the ID card?",
        "r",
        ["r."]
      ),
      detail(
        "F1-pd-3",
        "What damage is visible on the wallet?",
        "torn",
        ["tear", "ripped", "corner torn"]
      )
    ],
    location: CAMPUS_LOCATIONS.Library,
    foundAt: minutesAgo(now, 105),
    dropOffDesk: "Main Security Desk",
    notes:
      "Black leather bifold wallet found in the Library. Blue sticker inside, college ID card, initials R, right corner torn.",
    hasImage: false,
    visual: {
      colors: ["black"],
      materials: ["leather"],
      shape: "bifold",
      features: ["bifold", "card slot"]
    },
    status: "open",
    warnings: [],
    createdAt
  } satisfies FoundItem);

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "Wallet",
    title: "Black fabric wallet",
    publicTraits: ["wallet", "black", "fabric", "zip"],
    privateDetails: [
      detail(
        "F2-pd-1",
        "What colour is the sticker inside the wallet?",
        "blue",
        ["navy", "dark blue"]
      ),
      detail(
        "F2-pd-2",
        "Which card is inside the wallet?",
        "college ID",
        ["college id card", "student id"]
      ),
      detail("F2-pd-3", "Does the wallet have a zip pocket?", "yes", ["y"])
    ],
    location: CAMPUS_LOCATIONS.Canteen,
    foundAt: minutesAgo(now, 30),
    dropOffDesk: "Main Security Desk",
    notes:
      "Black fabric wallet found at the Canteen. Blue sticker inside, college ID card, zip pocket.",
    hasImage: false,
    visual: {
      colors: ["black"],
      materials: ["fabric"],
      features: ["zip", "pocket"]
    },
    status: "open",
    warnings: [],
    createdAt
  } satisfies FoundItem);

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "Earbuds",
    title: "White wireless earbuds case",
    publicTraits: ["earbuds", "white", "wireless", "case"],
    privateDetails: [
      detail(
        "F3-pd-1",
        "What colour is the mark on the left earbud?",
        "red",
        ["maroon"]
      ),
      detail(
        "F3-pd-2",
        "What is the first letter of the name on the case?",
        "s"
      ),
      detail(
        "F3-pd-3",
        "What damage is visible on the case?",
        "scratched",
        ["scratch"]
      )
    ],
    location: CAMPUS_LOCATIONS.Library,
    foundAt: minutesAgo(now, 60),
    dropOffDesk: "Library Help Desk",
    notes:
      "White wireless earbuds case found in the Library. The left bud has a red mark, initials S on the back, case scratched.",
    hasImage: false,
    visual: {
      colors: ["white"],
      materials: ["plastic"],
      features: ["wireless", "case"]
    },
    status: "open",
    warnings: [],
    createdAt
  } satisfies FoundItem);

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "Other",
    title: "Blue steel water bottle",
    publicTraits: ["blue", "steel", "bottle"],
    privateDetails: [
      detail(
        "F4-pd-1",
        "What animal is on the sticker on the bottle?",
        "cat"
      ),
      detail(
        "F4-pd-2",
        "What damage is visible on the bottle?",
        "dent",
        ["dented"]
      ),
      detail("F4-pd-3", "What is the initial engraved on the base?", "a")
    ],
    location: CAMPUS_LOCATIONS.Canteen,
    foundAt: minutesAgo(now, 300),
    dropOffDesk: "Main Security Desk",
    notes:
      "Blue steel water bottle found at the Canteen. Dent on the base, cat sticker, initial A engraved on the base.",
    hasImage: false,
    visual: {
      colors: ["blue"],
      materials: ["steel"],
      features: ["bottle"]
    },
    status: "open",
    warnings: [],
    createdAt
  } satisfies FoundItem);

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "Bag",
    title: "Grey canvas backpack",
    publicTraits: ["bag", "grey", "canvas", "zip", "strap"],
    privateDetails: [
      detail(
        "F5-pd-1",
        "What is written on the name tag inside the bag?",
        "meera"
      ),
      detail(
        "F5-pd-2",
        "What colour is the keychain on the strap?",
        "red",
        ["maroon"]
      ),
      detail(
        "F5-pd-3",
        "What damage is visible on the zip?",
        "broken",
        ["break"]
      )
    ],
    location: CAMPUS_LOCATIONS.Library,
    foundAt: minutesAgo(now, 2 * 24 * 60),
    dropOffDesk: "Library Help Desk",
    notes:
      "Grey canvas backpack found in the Library. Broken zip, name tag inside says Meera, red keychain on the strap.",
    hasImage: false,
    visual: {
      colors: ["grey"],
      materials: ["canvas"],
      features: ["zip", "strap"]
    },
    status: "open",
    warnings: [],
    createdAt
  } satisfies FoundItem);

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "ID card",
    title: "College ID card",
    publicTraits: ["ID card", "white", "plastic"],
    privateDetails: [
      detail(
        "F6-pd-1",
        "What is the first letter of the name on the ID card?",
        "a"
      )
    ],
    location: CAMPUS_LOCATIONS["Main Gate"],
    foundAt: minutesAgo(now, 90),
    dropOffDesk: "Main Security Desk",
    notes: "College ID card found at the Main Gate. Name begins with A.",
    hasImage: false,
    visual: {
      colors: ["white"],
      materials: ["plastic"],
      features: []
    },
    status: "review",
    warnings: [
      "Fewer than three private details; manual verification required."
    ],
    createdAt
  } satisfies FoundItem);

  await store.createFound({
    id: store.nextId("F"),
    caseId: store.nextId("LL-", 91, 4),
    category: "Other",
    title: "Navy steel bottle",
    publicTraits: ["navy", "steel", "bottle"],
    privateDetails: [
      detail("F7-pd-1", "What is written on the bottom?", "thanks"),
      detail("F7-pd-2", "What colour is the cap?", "black"),
      detail("F7-pd-3", "What is the dent shape on the side?", "round")
    ],
    location: CAMPUS_LOCATIONS["Sports Complex"],
    foundAt: minutesAgo(now, 24 * 60),
    dropOffDesk: "Main Security Desk",
    notes:
      "Navy steel bottle found at the Sports Complex. Bottom says thanks, black cap, round dent on the side.",
    hasImage: false,
    visual: {
      colors: ["navy"],
      materials: ["steel"],
      features: ["bottle"]
    },
    status: "recovered",
    warnings: [],
    recoveredAt: minutesAgo(now, 20 * 60),
    createdAt
  } satisfies FoundItem);

  await store.createLost({
    id: store.nextId("L"),
    category: "Wallet",
    description:
      "Lost my black leather wallet near the library around 2 PM. It has my college ID and a blue sticker inside.",
    location: CAMPUS_LOCATIONS.Library,
    lostAt: minutesAgo(now, 120),
    contact: "student@campus.edu",
    claimantId: "demo-claimant",
    hasImage: false,
    visual: {
      colors: ["black"],
      materials: ["leather"],
      features: []
    },
    status: "open",
    createdAt
  } satisfies LostReport);

  await store.createLost({
    id: store.nextId("L"),
    category: "Earbuds",
    description:
      "Lost my white wireless earbuds case in the library. The left earbud has a red mark and the case is scratched.",
    location: CAMPUS_LOCATIONS.Library,
    lostAt: minutesAgo(now, 180),
    contact: "owner2@campus.edu",
    claimantId: "demo-owner-2",
    hasImage: false,
    visual: {
      colors: ["white"],
      materials: ["plastic"],
      features: ["wireless", "case"]
    },
    status: "open",
    createdAt
  } satisfies LostReport);

  await store.createLost({
    id: store.nextId("L"),
    category: "ID card",
    description:
      "Lost my college ID card near the Main Gate. My name starts with A.",
    location: CAMPUS_LOCATIONS["Main Gate"],
    lostAt: minutesAgo(now, 100),
    contact: "owner3@campus.edu",
    claimantId: "demo-owner-3",
    hasImage: false,
    visual: {
      colors: ["white"],
      materials: ["plastic"],
      features: []
    },
    status: "open",
    createdAt
  } satisfies LostReport);
}
