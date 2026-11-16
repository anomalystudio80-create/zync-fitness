import { getLanguage } from "@/i18n";

export const LEGAL_UPDATED = "September 30, 2026";
const LEGAL_UPDATED_ES = "30 de septiembre de 2026";

export function legalUpdated(): string {
  return getLanguage() === "es" ? LEGAL_UPDATED_ES : LEGAL_UPDATED;
}

const TRAINING_DISCLAIMER_ES =
  "Zync es un registro de entrenamiento, no un consejo médico. La preparación mide el dolor muscular de tus sesiones recientes, no tu condición física ni tu salud.";

export function trainingDisclaimer(): string {
  return getLanguage() === "es" ? TRAINING_DISCLAIMER_ES : TRAINING_DISCLAIMER;
}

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
      "Zync does not sell personal data. It does not include an analytics tracker or advertising cookies. Zync Premium subscriptions are paid through Apple; Zync never sees your card details.",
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
      "RevenueCat processes Zync Premium subscription status. It receives an anonymous app user id and your App Store purchase records, not your name or card.",
      "OpenAI receives the coach request described above and returns the text. Zync does not operate a separate advertising or analytics vendor.",
    ],
  },
  {
    heading: "How long it stays",
    paragraphs: [
      "Account data stays until you delete the account. Profile > Delete account permanently removes your account and everything tied to it from our servers. You can also email hello@zyncprotocol.com to ask for deletion.",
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
    heading: "Subscriptions and refunds",
    paragraphs: [
      "Zync Premium is an auto-renewing subscription sold through the App Store, billed monthly or yearly. It renews automatically unless you cancel at least 24 hours before the end of the current period. You can manage or cancel it anytime in your Apple ID settings. Refunds are handled by Apple under its own rules at reportaproblem.apple.com.",
    ],
  },
  {
    heading: "The service",
    paragraphs: [
      "The app can change, pause, or stop. Training plans and coach replies are provided as a tool, without a promise of a particular body, strength, or health outcome.",
    ],
  },
];

const PRIVACY_SECTIONS_ES: LegalSection[] = [
  {
    heading: "Qué cubre este aviso",
    paragraphs: [
      "Este aviso describe los datos que guarda la app Zync para iniciar tu sesión, planear tus entrenamientos, registrar tu comida y hacer funcionar el Coach.",
      "Zync no vende datos personales. No incluye rastreadores de analítica ni cookies de publicidad. Las suscripciones a Zync Premium se pagan a través de Apple; Zync nunca ve los datos de tu tarjeta.",
    ],
  },
  {
    heading: "Cuenta",
    paragraphs: [
      "El correo y la contraseña se usan para crear y abrir la cuenta. Supabase Auth los guarda. La app no guarda una copia de la contraseña.",
    ],
  },
  {
    heading: "Perfil",
    paragraphs: [
      "Tu nombre visible, sexo biológico, edad, peso, estatura, objetivo, experiencia, equipo y duración de la sesión se usan para crear el protocolo y estimar tus calorías.",
      "El sexo biológico se elige al crear la cuenta. Editar el perfil después no lo cambia.",
    ],
  },
  {
    heading: "Entrenamiento",
    paragraphs: [
      "Se guardan en tu cuenta los entrenos, ejercicios, series, repeticiones, peso, sensación de la sesión, fatiga muscular, racha y el protocolo de 3 días generado.",
    ],
  },
  {
    heading: "Comida y sueño",
    paragraphs: [
      "La comida que escribes se guarda con sus calorías y macros. Una meta de calorías personalizada solo se guarda si la defines. Si no, la app calcula una estimación a partir de tu perfil.",
      "El registro de sueño (Bien, Normal o Mal) se guarda para ese día en tu cuenta.",
    ],
  },
  {
    heading: "Coach",
    paragraphs: [
      "Los mensajes que envías y las respuestas que recibes se guardan para que la conversación siga ahí cuando vuelvas a abrir la app.",
      "Una solicitud al Coach puede incluir tu objetivo, medidas, fatiga, sesiones recientes, la sesión de Hoy, el sueño de ese día y tus totales de comida si ya registraste algo. OpenAI genera la respuesta a partir de esa solicitud.",
    ],
  },
  {
    heading: "Lo que no llega al servidor",
    paragraphs: [
      "La app no recopila fotos, voz, códigos de barras, contactos, ubicación, tarjetas de pago ni analítica de uso.",
      "Una copia del protocolo y algunas preferencias pueden quedar guardadas en el teléfono. Cerrar sesión termina la sesión en ese dispositivo.",
    ],
  },
  {
    heading: "Quién los procesa",
    paragraphs: [
      "Supabase aloja la autenticación, la base de datos y las funciones del servidor. Las filas de la base de datos están limitadas a tu id de usuario.",
      "RevenueCat procesa el estado de tu suscripción a Zync Premium. Recibe un id anónimo de la app y tus registros de compra de la App Store, no tu nombre ni tu tarjeta.",
      "OpenAI recibe la solicitud al Coach descrita arriba y devuelve el texto. Zync no trabaja con otros proveedores de publicidad ni de analítica.",
    ],
  },
  {
    heading: "Cuánto tiempo se guardan",
    paragraphs: [
      "Los datos de la cuenta se guardan hasta que la elimines. Perfil > Eliminar cuenta borra para siempre tu cuenta y todo lo asociado de nuestros servidores. También puedes escribir a hello@zyncprotocol.com para pedir la eliminación.",
      "Cerrar sesión solo borra la sesión en el dispositivo que estás usando.",
    ],
  },
  {
    heading: "Menores",
    paragraphs: [
      "Zync no está hecho para niños. No crees una cuenta para un menor.",
    ],
  },
];

const TERMS_SECTIONS_ES: LegalSection[] = [
  {
    heading: "El acuerdo",
    paragraphs: [
      "Al crear una cuenta aceptas estos términos y la política de privacidad. Si no estás de acuerdo, no crees una cuenta.",
      "La demo sin conexión se queda en este dispositivo y no es un servicio de pago.",
    ],
  },
  {
    heading: "No es consejo médico",
    paragraphs: [
      TRAINING_DISCLAIMER_ES,
      "Las metas de comida son estimaciones basadas en tu perfil, no una dieta prescrita. El Coach puede equivocarse. Tú decides qué levantar y qué comer.",
      "Entrenar puede causar lesiones. Detente si te lastimas y consulta a un profesional de la salud sobre lesiones y condiciones médicas.",
    ],
  },
  {
    heading: "Tu cuenta",
    paragraphs: [
      "Debes tener la edad suficiente para aceptar un contrato donde vives. Eres responsable de la actividad en tu cuenta.",
      "No hagas mal uso del servicio, no intentes entrar a otra cuenta ni envíes contenido que no tengas derecho a enviar.",
    ],
  },
  {
    heading: "Suscripciones y reembolsos",
    paragraphs: [
      "Zync Premium es una suscripción de renovación automática que se vende a través de la App Store, con cobro mensual o anual. Se renueva automáticamente a menos que la canceles al menos 24 horas antes de que termine el período actual. Puedes administrarla o cancelarla cuando quieras en los ajustes de tu Apple ID. Los reembolsos los gestiona Apple según sus propias reglas en reportaproblem.apple.com.",
    ],
  },
  {
    heading: "El servicio",
    paragraphs: [
      "La app puede cambiar, pausarse o dejar de funcionar. Los planes de entrenamiento y las respuestas del Coach se ofrecen como una herramienta, sin prometer un resultado específico de cuerpo, fuerza o salud.",
    ],
  },
];

export function privacySections(): LegalSection[] {
  return getLanguage() === "es" ? PRIVACY_SECTIONS_ES : PRIVACY_SECTIONS;
}

export function termsSections(): LegalSection[] {
  return getLanguage() === "es" ? TERMS_SECTIONS_ES : TERMS_SECTIONS;
}
