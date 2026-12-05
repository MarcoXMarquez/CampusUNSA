export interface OnboardingSlide {
  readonly id: number;
  readonly title: string;
  readonly description: string;
  readonly imageSrc: string;
  readonly imageAlt: string;
  readonly ctaLabel: string;
}

export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    id: 1,
    title: "CampusUNSA",
    description:
      "Tu espacio integral de bienestar universitario: gestiona tus cursos, salud estudiantil, actividades extracurriculares y vida en el campus en un solo lugar.",
    imageSrc: "/images/onboarding/step-1-welcome.webp",
    imageAlt: "Mascota pingüino estudiante UNSA dando la bienvenida",
    ctaLabel: "SIGUIENTE",
  },
  {
    id: 2,
    title: "Centraliza tus cursos y apuntes",
    description:
      "Accede al instante a Classroom, Aula Virtual y tus materiales académicos en una sola plataforma.",
    imageSrc: "/images/onboarding/step-2-courses.webp",
    imageAlt: "Estudiante pingüino repasando apuntes y libros universitarios",
    ctaLabel: "SIGUIENTE",
  },
  {
    id: 3,
    title: "Recordatorios y horarios al día",
    description:
      "No te pierdas ninguna entrega de tarea ni fecha de examen con notificaciones inteligentes sincronizadas.",
    imageSrc: "/images/onboarding/step-3-schedule.webp",
    imageAlt: "Mascota pingüino con campana de notificaciones y calendario",
    ctaLabel: "SIGUIENTE",
  },
  {
    id: 4,
    title: "¡Todo listo para empezar!",
    description:
      "Conéctate con tu cuenta institucional y lleva el control total de tu vida universitaria.",
    imageSrc: "/images/onboarding/step-4-ready.webp",
    imageAlt: "Mascota pingüino universitario listo para comenzar con su diploma",
    ctaLabel: "COMENZAR",
  },
] as const;

export const AUTH_MESSAGES = {
  authenticationError: "Error de autenticación",
  signInError: "Error al iniciar sesión",
  googleUnavailable: "Google OAuth no está configurado en este entorno",
  googleSdkLoadingError: "El servicio de Google aún está cargando. Reintenta en un momento.",
  googlePopupBlockedError:
    "Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta nuevamente.",
  welcomeBadge: "CAMPUS UNSA",
  welcomeTitle: "CampusUNSA",
  welcomeSubtitle:
    "Tu espacio integral de bienestar universitario: gestiona tus cursos, salud estudiantil, actividades extracurriculares y vida en el campus en un solo lugar.",
  welcomeNextButton: "SIGUIENTE",
  welcomeStartButton: "COMENZAR",
  skipButton: "Saltar",
  backButton: "Atrás",
  cancelButton: "Cancelar",
  signInGreeting: "¡Bienvenido de nuevo!",
  signUpGreeting: "Crea tu cuenta agustina",
  signInTitle: "Iniciar sesión",
  signUpTitle: "Crear cuenta",
  signInSubtitle: "Ingresa a tu portal académico para continuar",
  signUpSubtitle: "Verifica primero tu correo @unsa.edu.pe con Google para crear tu cuenta",
  signUpVerificationTitle: "Registro verificado en 2 pasos",
  signUpVerificationStep1: "1. Verifica que eres dueño de tu cuenta @unsa.edu.pe con Google.",
  signUpVerificationStep2: "2. Asigna un usuario y contraseña para poder entrar cuando quieras, con o sin Google.",
  fullNameLabel: "Nombre completo",
  fullNamePlaceholder: "Ej. Marco Márquez",
  emailLabel: "Usuario o correo institucional",
  emailPlaceholder: "usuario o correo@unsa.edu.pe",
  passwordLabel: "Contraseña",
  passwordPlaceholder: "Ingresa tu contraseña",
  rememberMeLabel: "Recordarme",
  forgotPasswordLink: "¿Olvidaste tu contraseña?",
  signInSubmit: "Iniciar sesión",
  signUpSubmit: "Crear cuenta",
  submitting: "Procesando...",
  dividerText: "O continúa con",
  googleButton: "Continuar con Google",
  switchToSignUpPrompt: "¿No tienes una cuenta?",
  switchToSignUpAction: "Regístrate aquí",
  switchToSignInPrompt: "¿Ya tienes una cuenta?",
  switchToSignInAction: "Inicia sesión",
  missingFieldsError: "Completa tu usuario o correo institucional y contraseña.",
  invalidDomainError: "Usa exclusivamente tu correo institucional @unsa.edu.pe.",
  securityNotice: "Acceso Seguro UNSA · Exclusivo comunidad agustina",
  setupCredentialsTitle: "Crea tu usuario y contraseña",
  setupCredentialsSubtitle:
    "Tu correo institucional fue verificado con Google. Asigna un usuario y contraseña para iniciar sesión sin Google cuando prefieras.",
  setupCredentialsVerifiedPrefix: "Cuenta verificada:",
  usernameLabel: "Nombre de usuario",
  usernamePlaceholder: "Ej. marco.marquez",
  usernameHelper: "Usa entre 3 y 32 caracteres: letras, números, puntos, guiones o guion bajo.",
  confirmPasswordLabel: "Confirmar contraseña",
  confirmPasswordPlaceholder: "Repite tu contraseña",
  setupCredentialsSubmit: "Guardar y continuar",
  setupCredentialsSignOut: "Usar otra cuenta",
  invalidUsernameError:
    "El usuario debe tener entre 3 y 32 caracteres (solo letras, números, punto, guion o guion bajo).",
  weakPasswordError: "La contraseña debe tener al menos 8 caracteres.",
  passwordMismatchError: "Las contraseñas no coinciden.",
  setupCredentialsError: "No se pudieron guardar tus credenciales. Intenta nuevamente.",
  sessionLoadingLabel: "Cargando sesión...",
} as const;
