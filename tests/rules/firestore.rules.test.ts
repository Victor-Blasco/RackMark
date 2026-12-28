import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-rackmark';
const RULES_PATH = resolve(process.cwd(), 'firestore.rules');

function parseEmulatorHost(): { host: string; port: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
  const [host, portStr] = raw.split(':');
  return { host: host || '127.0.0.1', port: Number(portStr) || 8080 };
}

function validSettingsDoc(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      routines: { Push: [{ name: 'Press de banca', sets: 3, reps: 8 }] },
      profile: { sex: 'Hombre', age: 28, height: 178, goal: 'recomp', experience: 'intermediate', daysPerWeek: 4 },
      aiTone: 'technical',
      theme: 'dark',
    },
    updatedAt: Date.now(),
    ...overrides,
  };
}

function validBucketDoc(kind: 'strength' | 'cardio' | 'measures' | 'wellbeing' = 'strength', overrides: Record<string, unknown> = {}) {
  return {
    kind,
    items: { 'row-1': { date: '2026-11-20' } },
    deleted: {},
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('firestore.rules (emulator)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    setLogLevel('error');
    const { host, port } = parseEmulatorHost();
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port,
        rules: readFileSync(RULES_PATH, 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  const verifiedDb = (uid: string) =>
    testEnv.authenticatedContext(uid, { email_verified: true }).firestore();

  describe('autenticación, email_verified y aislamiento por uid', () => {
    it('bloquea acceso anónimo en sync, buckets y usage', async () => {
      const anonDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(anonDb, 'users/alice/sync/settings')));
      await assertFails(setDoc(doc(anonDb, 'users/alice/sync/settings'), validSettingsDoc()));
      await assertFails(getDoc(doc(anonDb, 'users/alice/buckets/strength_2026')));
      await assertFails(setDoc(doc(anonDb, 'users/alice/buckets/strength_2026'), validBucketDoc()));
      await assertFails(getDoc(doc(anonDb, 'users/alice/usage/ai')));
      await assertFails(setDoc(doc(anonDb, 'users/alice/usage/ai'), { count: 1, updatedAt: serverTimestamp() }));
    });

    it('bloquea usuarios autenticados sin email_verified === true', async () => {
      const unverifiedFalse = testEnv.authenticatedContext('alice', { email_verified: false }).firestore();
      const unverifiedMissing = testEnv.authenticatedContext('alice').firestore();

      await assertFails(getDoc(doc(unverifiedFalse, 'users/alice/sync/settings')));
      await assertFails(setDoc(doc(unverifiedFalse, 'users/alice/sync/settings'), validSettingsDoc()));
      await assertFails(setDoc(doc(unverifiedMissing, 'users/alice/buckets/strength_2026'), validBucketDoc()));
      await assertFails(setDoc(doc(unverifiedMissing, 'users/alice/usage/ai'), { count: 1, updatedAt: serverTimestamp() }));
    });

    it('impide acceso cross-user incluso con correo verificado', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'users/bob/sync/settings'), validSettingsDoc());
        await setDoc(doc(db, 'users/bob/buckets/strength_2026'), validBucketDoc());
        await setDoc(doc(db, 'users/bob/usage/ai'), { count: 1, updatedAt: Timestamp.now() });
      });

      const aliceDb = verifiedDb('alice');
      await assertFails(getDoc(doc(aliceDb, 'users/bob/sync/settings')));
      await assertFails(setDoc(doc(aliceDb, 'users/bob/sync/settings'), validSettingsDoc()));
      await assertFails(deleteDoc(doc(aliceDb, 'users/bob/sync/settings')));
      await assertFails(getDoc(doc(aliceDb, 'users/bob/buckets/strength_2026')));
      await assertFails(getDocs(collection(aliceDb, 'users/bob/buckets')));
      await assertFails(setDoc(doc(aliceDb, 'users/bob/buckets/strength_2026'), validBucketDoc()));
      await assertFails(deleteDoc(doc(aliceDb, 'users/bob/buckets/strength_2026')));
      await assertFails(getDoc(doc(aliceDb, 'users/bob/usage/ai')));
    });

    it('deniega rutas fuera del esquema por catch-all', async () => {
      const aliceDb = verifiedDb('alice');
      await assertFails(getDoc(doc(aliceDb, 'users/alice/other/x')));
      await assertFails(setDoc(doc(aliceDb, 'users/alice/other/x'), { a: 1 }));
      await assertFails(getDoc(doc(aliceDb, 'public/x')));
      await assertFails(setDoc(doc(aliceDb, 'public/x'), { a: 1 }));
    });
  });

  describe('/users/{uid}/sync/{docId}', () => {
    it('permite leer, crear, actualizar y borrar sync/settings válido del propietario', async () => {
      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/sync/settings');

      await assertSucceeds(setDoc(ref, validSettingsDoc({ wipedAt: Date.now() })));
      await assertSucceeds(getDoc(ref));
      await assertSucceeds(updateDoc(ref, { updatedAt: Date.now() }));
      await assertSucceeds(deleteDoc(ref));
    });

    it('rechaza docId distinto, campos extra, valores inválidos y updatedAt fuera de rango', async () => {
      const db = verifiedDb('alice');
      await assertFails(setDoc(doc(db, 'users/alice/sync/other'), validSettingsDoc()));
      await assertFails(setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({ extra: true })));

      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { unknownKey: 123 },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { age: 151 } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { daysPerWeek: 3.5 } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { daysPerWeek: 0 } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { daysPerWeek: 8 } },
        })),
      );
      await assertSucceeds(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { daysPerWeek: 1 } },
        })),
      );
      await assertSucceeds(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { daysPerWeek: 7 } },
        })),
      );
      await assertSucceeds(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { ai: { date: '2026-12-25', byExercise: {} } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { ai: { date: '2026-12-25' } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { ai: { byExercise: {} } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { ai: { date: '25/12/2026', byExercise: {} } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { ai: { date: '2026-12-25', byExercise: [] } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: {
            routines: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`R${i}`, []])),
          },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: {
            phases: Array.from({ length: 101 }, (_, i) => ({ name: `F${i}`, start: '2026-01-01' })),
          },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: {
            customNames: Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`k${i}`, 'v'])),
          },
        })),
      );
      await assertSucceeds(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { weightSteps: { 'curl martillo': 2, 'jalon al pecho': 5 } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { weightSteps: [2, 5] },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { weightSteps: 'invalid' },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { profile: { goal: 'invalid-goal' } },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { aiTone: 'casual' },
        })),
      );
      await assertFails(
        setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({
          data: { theme: 'sepia' },
        })),
      );
      await assertFails(setDoc(doc(db, 'users/alice/sync/settings'), validSettingsDoc({ updatedAt: -1 })));
      await assertFails(
        setDoc(
          doc(db, 'users/alice/sync/settings'),
          validSettingsDoc({ updatedAt: Date.now() + 2 * 86_400_000 }),
        ),
      );
    });

    it('admite language opcional válido (es, en, system) y rechaza valores inválidos', async () => {
      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/sync/settings');

      for (const language of ['es', 'en', 'system']) {
        await assertSucceeds(setDoc(ref, validSettingsDoc({ data: { language } })));
      }

      await assertFails(setDoc(ref, validSettingsDoc({ data: { language: 'fr' } })));
      await assertFails(setDoc(ref, validSettingsDoc({ data: { language: 123 } })));
    });

    it('admite exerciseTraits mapa <= 500 y routineMeta con weekdays, y rechaza tipos/tamaños inválidos y claves desconocidas', async () => {
      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/sync/settings');

      await assertSucceeds(
        setDoc(ref, validSettingsDoc({
          data: {
            exerciseTraits: {
              plancha: { tracking: 'time' },
              zancadas: { unilateral: true },
            },
            routineMeta: {
              Push: { weekdays: [0, 3] },
            },
          },
        })),
      );

      await assertFails(
        setDoc(ref, validSettingsDoc({
          data: { exerciseTraits: ['plancha'] },
        })),
      );
      await assertFails(
        setDoc(ref, validSettingsDoc({
          data: { exerciseTraits: 'plancha' },
        })),
      );
      await assertFails(
        setDoc(ref, validSettingsDoc({
          data: {
            exerciseTraits: Object.fromEntries(
              Array.from({ length: 501 }, (_, i) => [`ex${i}`, { unilateral: true }]),
            ),
          },
        })),
      );
      await assertFails(
        setDoc(ref, validSettingsDoc({
          data: {
            exerciseTraits: { plancha: { tracking: 'time' } },
            unexpectedTopKey: true,
          },
        })),
      );
    });
  });

  describe('/users/{uid}/buckets/{bucketId}', () => {
    it('permite get, list, create, update y delete de buckets válidos del propietario', async () => {
      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/buckets/strength_2026');

      await assertSucceeds(setDoc(ref, validBucketDoc('strength')));
      await assertSucceeds(getDoc(ref));
      await assertSucceeds(getDocs(collection(db, 'users/alice/buckets')));
      await assertSucceeds(updateDoc(ref, { items: { 'row-2': { date: '2026-11-21' } }, updatedAt: Date.now() }));
      await assertSucceeds(deleteDoc(ref));
    });

    it('rechaza bucketId inválido, prefijo desalineado, campos extra y cambio de kind', async () => {
      const db = verifiedDb('alice');
      await assertFails(setDoc(doc(db, 'users/alice/buckets/bad_id'), validBucketDoc('strength')));
      await assertFails(setDoc(doc(db, 'users/alice/buckets/strength_A'), validBucketDoc('strength')));
      await assertFails(setDoc(doc(db, 'users/alice/buckets/strength_2026'), validBucketDoc('cardio')));
      await assertFails(
        setDoc(doc(db, 'users/alice/buckets/strength_2026'), validBucketDoc('strength', { extra: 1 })),
      );
      await assertFails(
        setDoc(
          doc(db, 'users/alice/buckets/strength_2026'),
          validBucketDoc('strength', { updatedAt: Date.now() + 2 * 86_400_000 }),
        ),
      );

      const ref = doc(db, 'users/alice/buckets/strength_2026');
      await assertSucceeds(setDoc(ref, validBucketDoc('strength')));
      await assertFails(updateDoc(ref, { kind: 'cardio', updatedAt: Date.now() }));
      await assertFails(updateDoc(ref, { deleted: [], updatedAt: Date.now() }));

      await assertSucceeds(setDoc(doc(db, 'users/alice/buckets/cardio_all'), validBucketDoc('cardio')));
      await assertSucceeds(setDoc(doc(db, 'users/alice/buckets/cardio_2026'), validBucketDoc('cardio')));
      await assertSucceeds(setDoc(doc(db, 'users/alice/buckets/measures_all'), validBucketDoc('measures')));
      await assertSucceeds(setDoc(doc(db, 'users/alice/buckets/measures_2026'), validBucketDoc('measures')));
    });
  });

  describe('/users/{uid}/usage/{docId}', () => {
    it('prohíbe docId distinto, list y delete incluso para el propietario', async () => {
      const db = verifiedDb('alice');
      await assertFails(getDoc(doc(db, 'users/alice/usage/other')));
      await assertFails(setDoc(doc(db, 'users/alice/usage/other'), { count: 1, updatedAt: serverTimestamp() }));
      await assertFails(getDocs(collection(db, 'users/alice/usage')));

      await assertSucceeds(setDoc(doc(db, 'users/alice/usage/ai'), { count: 1, updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(db, 'users/alice/usage/ai')));
    });

    it('en create exige count === 1 y updatedAt === serverTimestamp()', async () => {
      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/usage/ai');

      await assertFails(setDoc(ref, { count: 0, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 2, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 1, updatedAt: Timestamp.fromMillis(Date.now() - 60_000) }));
      await assertSucceeds(setDoc(ref, { count: 1, updatedAt: serverTimestamp() }));
    });

    it('en el mismo día UTC solo permite 1 -> 2 -> 3 y bloquea saltos, empates, decrementos y >3', async () => {
      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/usage/ai');

      await assertSucceeds(setDoc(ref, { count: 1, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 3, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 1, updatedAt: serverTimestamp() }));

      await assertSucceeds(setDoc(ref, { count: 2, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 2, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 1, updatedAt: serverTimestamp() }));

      await assertSucceeds(setDoc(ref, { count: 3, updatedAt: serverTimestamp() }));
      await assertFails(setDoc(ref, { count: 4, updatedAt: serverTimestamp() }));
    });

    it('permite reiniciar a count === 1 al cambiar de día UTC y rechaza count === 2', async () => {
      const yesterday = new Date(Date.now() - 86_400_000);
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice/usage/ai'), {
          count: 3,
          updatedAt: Timestamp.fromDate(yesterday),
        });
      });

      const db = verifiedDb('alice');
      const ref = doc(db, 'users/alice/usage/ai');
      await assertFails(setDoc(ref, { count: 2, updatedAt: serverTimestamp() }));
      await assertSucceeds(setDoc(ref, { count: 1, updatedAt: serverTimestamp() }));
    });
  });
});
