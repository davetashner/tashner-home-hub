import { getDb } from '#lib/server/db/index.js';
import { completeChore } from '#lib/server/domain/ledger.js';
import { awardForCompletion } from '#lib/server/domain/streaks.js';
import { settleHabitStar } from '#lib/server/domain/habit-day.js';
import {
	notifyApprovalWaiting,
	notifyGoalsReached,
	notifyStreakMilestones
} from '#lib/server/notify.js';
import { dateStr, handle, localDate, readJson, str } from '#lib/server/api.js';
import { isAdult } from '#lib/server/auth.js';
import type { RequestHandler } from './$types';

/**
 * Body: { memberId, date? }. Idempotent per chore/member/day. Without an adult session the member
 * must be assigned and the date near today (see `checkCompletionLimits`); adults may backfill.
 */
export const POST: RequestHandler = async (event) => {
	const { params, request } = event;
	const body = await readJson(request);
	const now = Date.now();
	const memberId = str(body.memberId, 'memberId');
	const today = localDate(now);
	const date = body.date === undefined ? today : dateStr(body.date);
	const limits = isAdult(event) ? undefined : { today };
	return handle(() => {
		const db = getDb();
		const result = completeChore(db, { choreId: params.id, memberId, date, now, limits });
		notifyStreakMilestones(db, memberId, awardForCompletion(db, result.completion.id, { now }));
		settleHabitStar(db, memberId, date, now);
		if (result.created && result.completion.status === 'pending') notifyApprovalWaiting(db);
		notifyGoalsReached(db);
		return result;
	});
};
