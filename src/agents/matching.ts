import type {
  FoundItem,
  LostReport
} from "../types.js";
import type { MatchScoreResult } from "../lib/scoring.js";
import { scoreMatch } from "../lib/scoring.js";
import { isVerificationReady } from "./verification.js";

export interface RankedMatch {
  found: FoundItem;
  lost: LostReport;
  result: MatchScoreResult;
}

/**
 * Pure scoring orchestration. No I/O: the Supervisor persists the results.
 */
export class MatchingAgent {
  score(found: FoundItem, lost: LostReport): MatchScoreResult {
    return scoreMatch({
      found: {
        category: found.category,
        visual: found.visual,
        location: found.location,
        foundAt: found.foundAt,
        notes: found.notes,
        hasImage: found.hasImage
      },
      lost: {
        category: lost.category,
        visual: lost.visual,
        location: lost.location,
        lostAt: lost.lostAt,
        description: lost.description,
        hasImage: lost.hasImage
      },
      verificationReady: isVerificationReady(found)
    });
  }

  rank(foundItems: FoundItem[], lost: LostReport): RankedMatch[] {
    return foundItems
      .map((found) => ({
        found,
        lost,
        result: this.score(found, lost)
      }))
      .sort((a, b) => {
        if (b.result.score !== a.result.score) {
          return b.result.score - a.result.score;
        }
        if (b.result.signals.location !== a.result.signals.location) {
          return b.result.signals.location - a.result.signals.location;
        }
        return Date.parse(b.found.foundAt) - Date.parse(a.found.foundAt);
      });
  }
}
