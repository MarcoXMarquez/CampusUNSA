export const pushMessages = {
  sectionTitle: "Notificaciones en este dispositivo",
  rowTitle: "Alertas nativas de entregas",
  rowSubtitleActive: "Recibirás avisos 24 h, 1 h y 15 min antes de cada entrega.",
  rowSubtitleInactive: "Activa notificaciones push en tu celular sin depender de bots.",
  statusActive: "Activo",
  statusInactive: "Inactivo",
  statusBlocked: "Bloqueado",
  enableAction: "Activar alertas",
  disableAction: "Desactivar",
  testAction: "Probar notificación",
  enabling: "Activando...",
  disabling: "Desactivando...",
  testing: "Enviando...",
  iosInstallHint:
    "En iPhone, instala CampusUNSA desde Compartir -> Añadir a pantalla de inicio y ábrela desde el ícono para activar notificaciones.",
  unsupportedHint:
    "Este navegador no admite notificaciones Web Push.",
  unconfiguredHint:
    "Las notificaciones push del servidor aún no están configuradas.",
  deniedHint:
    "Permiso bloqueado en el navegador. Habilita notificaciones para CampusUNSA en los ajustes del dispositivo.",
  offlineHint: "Sin conexión · conéctate para cambiar las notificaciones.",
  signInHint: "Inicia sesión con tu cuenta @unsa.edu.pe para activar alertas.",
  enabledSuccess: "Alertas nativas activadas en este dispositivo.",
  disabledSuccess: "Alertas desactivadas en este dispositivo.",
  testSentSuccess: "Notificación de prueba enviada. Revisa la barra de tu dispositivo.",
  testNoneSent: "No se encontraron dispositivos activos para enviar la prueba.",
  genericError: "No se pudo actualizar la configuración de notificaciones.",
} as const;
