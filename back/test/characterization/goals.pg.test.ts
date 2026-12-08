import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createDisposableCommercialDb,
    resolveCharacterizationPgDsn,
    sqlJsonb,
    sqlNumber,
    sqlText,
    sqlUuid,
    type DisposableCommercialDb,
} from './pg-harness';

interface QuarterlyGoalsExpectation {
    q1: number;
    q2: number;
    q3: number;
    q4: number;
}

interface ProfileSeedFixture {
    key: string;
    role: 'admin' | 'manager' | 'vendedor';
}

interface WeightInputFixture {
    key: string;
    weight: number;
}

interface ProfileGoalExpectation {
    monthly_goal: number;
    yearly_goal: number;
    quarterly_goals: QuarterlyGoalsExpectation;
}

interface ValidGoalsAtomicCase {
    id: string;
    description: string;
    profiles: ProfileSeedFixture[];
    revenueGoal: number;
    quarterlyPercentages: QuarterlyGoalsExpectation | null;
    weights: WeightInputFixture[] | null;
    expectedUpdated: number;
    expectedProfiles: Record<string, ProfileGoalExpectation>;
}

interface RejectedGoalsAtomicCase {
    id: string;
    description: string;
    profiles: ProfileSeedFixture[];
    revenueGoal: number;
    quarterlyPercentages: QuarterlyGoalsExpectation | null;
    weights: WeightInputFixture[] | null;
    expectedError: string;
}

interface GoalsAtomicFixture {
    validCases: ValidGoalsAtomicCase[];
    rejectedCases: RejectedGoalsAtomicCase[];
}

interface ApplyGoalsRpcResponse {
    success: boolean;
    updated: number;
}

interface PersistedProfileGoalRow {
    id: string;
    monthly_goal: number;
    yearly_goal: number;
    quarterly_goals: QuarterlyGoalsExpectation;
}

const fixturePath = resolve(
    __dirname,
    '../../../test/fixtures/characterization/commission/goals-atomic-sql.cases.json',
);
const goalsAtomicFixture = JSON.parse(readFileSync(fixturePath, 'utf-8')) as GoalsAtomicFixture;

// Validate DSN eagerly: invalid or non-local DSN throws instead of silently skipping.
const pgDsn = resolveCharacterizationPgDsn();

describe.skipIf(!pgDsn)(
    'characterization (PostgreSQL): crm_apply_goals_atomic goal distribution (Story 1.3)',
    () => {
        let db: DisposableCommercialDb;

        beforeAll(() => {
            if (!pgDsn) {
                throw new Error('CRM_PG_REQUIRED: missing disposable PostgreSQL DSN');
            }
            db = createDisposableCommercialDb(pgDsn);
        }, 60_000);

        afterAll(() => {
            db?.cleanup();
        }, 30_000);

        function seedSyntheticOrgAndScenario(params: {
            caseId: string;
            profiles: ProfileSeedFixture[];
            revenueGoal: number;
            quarterlyPercentages: QuarterlyGoalsExpectation | null;
            initialMonthlyGoal?: number;
        }): {
            orgId: string;
            actorId: string;
            scenarioId: string;
            profileIdByKey: Map<string, string>;
        } {
            const orgId = randomUUID();
            const scenarioId = randomUUID();
            const profileIdByKey = new Map<string, string>();
            let actorId: string | null = null;
            const initialMonthly = params.initialMonthlyGoal ?? 0;

            const statements: string[] = [];
            for (const p of params.profiles) {
                const profileId = randomUUID();
                profileIdByKey.set(p.key, profileId);
                if (!actorId && (p.role === 'admin' || p.role === 'manager')) {
                    actorId = profileId;
                }
                statements.push(
                    `INSERT INTO auth.users(id) VALUES (${sqlUuid(profileId)});`,
                    `INSERT INTO public.profiles(id, organization_id, full_name, email, role, status, monthly_goal, yearly_goal, quarterly_goals)
                     VALUES (
                        ${sqlUuid(profileId)},
                        ${sqlUuid(orgId)},
                        ${sqlText(`Synthetic ${p.key}`)},
                        ${sqlText(`${p.key}.${profileId.slice(0, 8)}@example.invalid`)},
                        ${sqlText(p.role)},
                        'active',
                        ${sqlNumber(initialMonthly)},
                        ${sqlNumber(initialMonthly * 12)},
                        '{"q1":0,"q2":0,"q3":0,"q4":0}'::jsonb
                     );`,
                );
            }

            if (!actorId) {
                throw new Error(`Case ${params.caseId} must include at least one admin or manager actor`);
            }

            const quartersSql =
                params.quarterlyPercentages === null ? 'NULL' : sqlJsonb(params.quarterlyPercentages);

            statements.push(
                `INSERT INTO public.scenarios(id, organization_id, user_id, name, revenue_goal, quarterly_percentages)
                 VALUES (
                    ${sqlUuid(scenarioId)},
                    ${sqlUuid(orgId)},
                    ${sqlUuid(actorId)},
                    ${sqlText(`Scenario ${params.caseId}`)},
                    ${sqlNumber(params.revenueGoal)},
                    ${quartersSql}
                 );`,
            );

            db.execSql(statements.join('\n'));
            return { orgId, actorId, scenarioId, profileIdByKey };
        }

        function readOrgProfileGoals(orgId: string): PersistedProfileGoalRow[] {
            return db.queryJson<PersistedProfileGoalRow[]>(
                `SELECT coalesce(
                    jsonb_agg(
                        jsonb_build_object(
                            'id', p.id,
                            'monthly_goal', p.monthly_goal::double precision,
                            'yearly_goal', p.yearly_goal::double precision,
                            'quarterly_goals', p.quarterly_goals
                        ) ORDER BY p.id
                    ),
                    '[]'::jsonb
                )
                FROM public.profiles p
                WHERE p.organization_id = ${sqlUuid(orgId)}`,
            );
        }

        describe('crm_apply_goals_atomic valid distributions (frozen cases)', () => {
            it.each(goalsAtomicFixture.validCases)('$id: $description', (testCase) => {
                const { orgId, actorId, scenarioId, profileIdByKey } = seedSyntheticOrgAndScenario({
                    caseId: testCase.id,
                    profiles: testCase.profiles,
                    revenueGoal: testCase.revenueGoal,
                    quarterlyPercentages: testCase.quarterlyPercentages,
                });

                const weightsArg =
                    testCase.weights === null
                        ? 'NULL::jsonb'
                        : sqlJsonb(
                              testCase.weights.map((entry) => ({
                                  user_id: profileIdByKey.get(entry.key),
                                  weight: entry.weight,
                              })),
                          );

                const response = db.callRpcJson<ApplyGoalsRpcResponse>('crm_apply_goals_atomic', [
                    sqlUuid(orgId),
                    sqlUuid(actorId),
                    sqlUuid(scenarioId),
                    weightsArg,
                ]);

                expect(response).toEqual({
                    success: true,
                    updated: testCase.expectedUpdated,
                });

                const rows = readOrgProfileGoals(orgId);
                expect(rows).toHaveLength(testCase.profiles.length);

                const rowById = new Map(rows.map((row) => [row.id, row]));
                for (const [profileKey, expected] of Object.entries(testCase.expectedProfiles)) {
                    const profileId = profileIdByKey.get(profileKey);
                    expect(profileId).toBeDefined();
                    const actual = rowById.get(profileId!);
                    expect(actual).toBeDefined();

                    expect(actual!.monthly_goal).toBeCloseTo(expected.monthly_goal, 6);
                    expect(actual!.yearly_goal).toBeCloseTo(expected.yearly_goal, 6);
                    expect(Number(actual!.quarterly_goals.q1)).toBeCloseTo(
                        expected.quarterly_goals.q1,
                        6,
                    );
                    expect(Number(actual!.quarterly_goals.q2)).toBeCloseTo(
                        expected.quarterly_goals.q2,
                        6,
                    );
                    expect(Number(actual!.quarterly_goals.q3)).toBeCloseTo(
                        expected.quarterly_goals.q3,
                        6,
                    );
                    expect(Number(actual!.quarterly_goals.q4)).toBeCloseTo(
                        expected.quarterly_goals.q4,
                        6,
                    );
                }
            });
        });

        describe('crm_apply_goals_atomic rejected inputs (frozen errors and atomic rollback)', () => {
            it.each(goalsAtomicFixture.rejectedCases)('$id: $description', (testCase) => {
                const sentinelMonthly = 12345;
                const { orgId, actorId, scenarioId, profileIdByKey } = seedSyntheticOrgAndScenario({
                    caseId: testCase.id,
                    profiles: testCase.profiles,
                    revenueGoal: testCase.revenueGoal,
                    quarterlyPercentages: testCase.quarterlyPercentages,
                    initialMonthlyGoal: sentinelMonthly,
                });

                const weightsArg =
                    testCase.weights === null
                        ? 'NULL::jsonb'
                        : sqlJsonb(
                              testCase.weights.map((entry) => ({
                                  user_id: profileIdByKey.get(entry.key),
                                  weight: entry.weight,
                              })),
                          );

                const errorMessage = db.expectRpcError('crm_apply_goals_atomic', [
                    sqlUuid(orgId),
                    sqlUuid(actorId),
                    sqlUuid(scenarioId),
                    weightsArg,
                ]);

                expect(errorMessage).toContain(testCase.expectedError);

                // Verify transaction rolled back and no profile goals were modified.
                const rows = readOrgProfileGoals(orgId);
                for (const row of rows) {
                    expect(row.monthly_goal).toBe(sentinelMonthly);
                    expect(row.yearly_goal).toBe(sentinelMonthly * 12);
                }
            });
        });
    },
);
