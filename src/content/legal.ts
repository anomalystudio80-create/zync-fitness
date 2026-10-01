export const LEGAL_UPDATED = "September 30, 2026";

export const TRAINING_DISCLAIMER =
  "Zync is a training log, not medical advice. Readiness tracks soreness from recent sessions, not fitness or health.";

export type LegalSection = {
  heading: string;
  paragraphs: string[];
};

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "What this covers",
    paragraphs: [
      "This notice describes the data the Zync app stores so it can sign you in, plan training, log food, and run Coach.",
      "Zync does not sell personal data. It does not include a payment flow, an analytics tracker, or advertising cookies.",
    ],
  },
  {
    heading: "Account",
    paragraphs: [
      "Email and password are used to create and open the account. Supabase Auth stores them. The app does not keep a copy of the password.",
    ],
  },
  {
    heading: "Profile",
    paragraphs: [
      "Display name, biological sex, age, weight, height, goal, experience, equipment, and session length are used to build the protocol and the calorie estimate.",
      "Biological sex is chosen when the account is created. Later profile edits do not change it.",
    ],
  },
  {
    heading: "Training",
    paragraphs: [
      "Workouts, exercises, sets, reps, load, session feel, muscle fatigue, streak, and the generated 3-day protocol are stored for your account.",
    ],
  },
  {
    heading: "Food and sleep",
    paragraphs: [
      "Food you type in is stored with its calories and macros. A custom calorie target is stored only after you save one. Otherwise the app calculates an estimate from your profile.",
      "The sleep check (Well, Okay, or Rough) is stored for that calendar day on your account.",
    ],
  },
  {
    heading: "Coach",
    paragraphs: [
      "Messages you send and replies you receive are stored so the thread is still there after you reopen the app.",
      "A coach request can include your goal, body metrics, fatigue, recent sessions, the session on Today, that day’s sleep, and food totals after you have logged food. OpenAI generates the reply from that request.",
    ],
  },
  {
    heading: "What stays off the server",
    paragraphs: [
      "The app does not collect photos, voice, barcode scans, contacts, location, payment cards, or usage analytics.",
      "A copy of the protocol and a few preferences can remain in storage on the phone. Signing out ends the session on that device.",
    ],
  },
  {
    heading: "Who processes it",
    paragraphs: [
      "Supabase hosts authentication, the database, and the edge functions. Database rows are limited to your user id.",
      "OpenAI receives the coach request described above and returns the text. Zync does not operate a separate advertising or analytics vendor.",
    ],
  },
  {
    heading: "How long it stays",
    paragraphs: [
      "Account data stays until the account is removed. This version of the app has no delete-account button and no published support address, so the server copy cannot be removed from inside the app yet.",
      "Signing out only clears the session on the device you are using.",
    ],
  },
  {
    heading: "Children",
    paragraphs: [
      "Zync is not made for children. Do not create an account for a child.",
    ],
  },
];

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "The agreement",
    paragraphs: [
      "Creating an account means you agree to these terms and the privacy policy. If you do not agree, do not create an account.",
      "The offline demo stays on this device and is not a paid service.",
    ],
  },
  {
    heading: "Not medical advice",
    paragraphs: [
      TRAINING_DISCLAIMER,
      "Food targets are estimates from your profile, not a diet prescription. Coach can be wrong. You decide what to lift and what to eat.",
      "Training can cause injury. Stop if you are hurt, and talk to a qualified clinician about injuries and medical conditions.",
    ],
  },
  {
    heading: "Your account",
    paragraphs: [
      "You need to be old enough to agree to a contract where you live. You are responsible for the activity on your account.",
      "Do not misuse the service, attempt to break into another account, or send content you do not have the right to send.",
    ],
  },
  {
    heading: "No payments yet",
    paragraphs: [
      "Zync does not sell subscriptions or one-time purchases in this version, so there is no refund policy. If a paid plan is added later, the store’s payment rules and an updated notice will cover refunds.",
    ],
  },
  {
    heading: "The service",
    paragraphs: [
      "The app can change, pause, or stop. Training plans and coach replies are provided as a tool, without a promise of a particular body, strength, or health outcome.",
    ],
  },
];
