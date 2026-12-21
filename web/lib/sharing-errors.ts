/**
 * Turns the short codes the sharing and approval functions raise (migration 0013) into a sentence the person can act on.
 * Never shows raw database text.
 */
export function sharingMessage(error: { code?: string; message?: string }): string {
  const text = error.message ?? "";
  if (error.code === "PGRST202" || /could not find the function/i.test(text)) {
    return "Sharing isn't set up yet. Run supabase/migrations/0013_lesson_members.sql in the Supabase SQL Editor, then try again.";
  }
  const rules: [string, string][] = [
    ["cannot_invite_self", "That's your own address. You already own this lesson."],
    ["bad_email", "That doesn't look like an email address."],
    ["bad_role", "Choose Editor or Can view."],
    ["too_many_people", "A lesson can have up to 25 people. Remove someone first."],
    ["owner_approves_directly", "You own this lesson, so you can approve a video yourself."],
    ["already_pending", "There is already a request waiting for the owner. Withdraw it first, or wait for the answer."],
    ["already_approved", "That video is already the approved one."],
    ["not_pending", "That request was already answered. Refresh the page."],
    ["approval_changed", "The approved video changed. Refresh and try again."],
    ["reason_required", "Write a short reason, so the editor knows what to fix."],
    ["message_too_long", "That note is too long (up to 1000 characters)."],
    ["close_review_first", "End the draft review of that video first, then approve it."],
    ["owner_only", "Only the lesson's owner can do that."],
    ["not_allowed", "You don't have permission to do that on this lesson."],
    ["not_found", "That lesson or video wasn't found."],
    ["not_signed_in", "Your session has ended. Sign in again."],
  ];
  for (const [code, message] of rules) if (text.includes(code)) return message;
  return "Something went wrong. Try again in a moment.";
}
