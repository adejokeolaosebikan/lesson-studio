// Whose video credit a render uses, in plain words. The limit itself is enforced by the database function request_video.

/** Midnight UTC of the day `now` falls in: the daily video limit resets there. */
export function utcDayStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** "This uses your own daily video limit: 2 of 3 left today." The lesson's owner is not charged for an editor's video. */
export function creditNote(used: number, limit: number, isOwner: boolean): string {
  const left = Math.max(0, limit - used);
  const whose = isOwner ? "your daily video limit" : "your own daily video limit, not the owner's";
  return left === 0
    ? `You've used all ${limit} of ${whose} today. It resets at midnight UTC.`
    : `This uses ${whose}: ${left} of ${limit} left today.`;
}
