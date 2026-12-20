import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

describe('firestoreRules.test.ts — Phase 5 Firestore Security Blueprint Alignment', () => {
  const rulesText = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8')
  ) as {
    collections: Record<
      string,
      {
        allowedFields: string[];
        forbiddenFields?: string[];
        maxListLimit: number;
        storesRawImages: boolean;
      }
    >;
  };

  it('enforces owner-only authentication (request.auth.uid == userId) and default deny', () => {
    expect(rulesText).toContain("rules_version = '2';");
    expect(rulesText).toContain('request.auth != null && request.auth.uid == userId');
    expect(rulesText).toContain('allow read, write: if false;');
  });

  it('enforces bounded list queries (request.query.limit <= 25)', () => {
    expect(rulesText).toContain('request.query.limit <= 25');
    expect(blueprint.collections['users/{userId}/scans/{scanId}'].maxListLimit).toBe(25);
  });

  it('synchronizes hasOnly field whitelists with firebase-blueprint.json and forbids raw image fields', () => {
    const scanSpec = blueprint.collections['users/{userId}/scans/{scanId}'];
    expect(scanSpec.storesRawImages).toBe(false);

    for (const allowedKey of scanSpec.allowedFields) {
      expect(rulesText).toContain(`'${allowedKey}'`);
    }

    for (const forbiddenKey of scanSpec.forbiddenFields ?? []) {
      expect(rulesText).not.toContain(`'${forbiddenKey}'`);
    }

    // Ensures verdict string cap prevents smuggling base64 images inside text fields
    expect(rulesText).toContain('request.resource.data.verdictText.size() <= 2000');
  });
});
