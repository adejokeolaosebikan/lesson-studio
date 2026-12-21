export const metadata = { title: "Privacy policy · Lesson Studio" };

// Who people write to about their data. Change it here if it moves to a shared mailbox.
const CONTACT_EMAIL = "aj@found42.com";

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="text-muted">Last updated: December 2026</p>
      <p>
        Lesson Studio turns Claude skills and plugins into how-to lesson videos and slides. It is run by Found42 for its team and invited testers.
        This page explains what we keep about you and why.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Your <strong>email address and name</strong>, from the sign-up form or from Google if you choose “Continue with Google”. From Google we ask only for your basic profile and email, nothing else.</li>
        <li>The <strong>lessons you create</strong>: your topics, outlines, scripts, slides, draft video edits, voice and webcam recordings, uploaded slide images and logos, and the videos made from them.</li>
        <li>Simple <strong>usage records</strong>, such as when a video was requested, so we can apply daily limits and fix problems.</li>
      </ul>

      <h2>What we do with it</h2>
      <ul>
        <li>Sign you in and show you your own lessons.</li>
        <li>Write and illustrate your lessons. The text of your lesson is sent to an AI provider (Anthropic, the maker of Claude) so it can draft the outline, script and slides.</li>
        <li>Turn the script into a spoken voice-over. The video worker can speak text itself or send the script to Google Cloud Text-to-Speech or a previously selected speech service. Where available, personal voice synthesis uses a recording you uploaded and agreed to use. People with access to a shared lesson can access its media and exported edits.</li>
        <li>Keep the service running and safe.</li>
      </ul>
      <p>We do not sell your data and we do not use it for advertising.</p>

      <h2>Where it is kept</h2>
      <p>
        Account details, lessons and files are stored with Supabase (database, sign-in and file storage). The website runs on Google Cloud
        (Firebase App Hosting). These providers process data on our behalf. Videos are made on a computer run by the Lesson Studio team and uploaded back to storage.
      </p>

      <h2>How long we keep it</h2>
      <p>We keep your account and lessons until you ask us to delete them, or until the service is retired.</p>

      <h2>Your choices</h2>
      <p>
        You can ask to see, correct or delete your account and everything in it by writing to{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Please do not put passwords, customer data or other confidential
        information into lessons, since the text is shared with the providers above.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes too.</p>
    </>
  );
}
