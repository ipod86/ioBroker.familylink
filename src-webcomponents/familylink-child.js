/* global ResizeObserver, document, window, Element, HTMLSelectElement, HTMLInputElement */
/*
 * Web component <iob-familylink-child>: one child of Google Family Link in AURA, vis-2, devices and admin.
 * Choose the child, done. Blocks and colors come from the settings of the widget itself; the instance
 * only gives the protection for all widgets (state <instance>.widget.settings: PIN, display only).
 * The component only reads and writes states of the adapter; it never sees the Google login.
 */
import { IobWebComponent, defineWebComponent } from '@iobroker/web-components/element';
import Leaflet from 'leaflet';
import leafletCss from 'leaflet/dist/leaflet.css';

/** Defaults, the same as in the manifest */
export const DEFAULTS = {
	showHeader: true,
	showRequests: true,
	showScreenTime: true,
	showWeek: true,
	showDevices: true,
	showTopApps: true,
	appIcons: true,
	topAppsCount: 5,
	showSchedule: true,
	showMap: false,
	mapHeight: 180,
	mapZoom: 15,
	showControl: false,
	showApps: false,
	readOnly: false,
	appsHeight: 260,
	fontScale: 100,
	theme: 'dark',
	bgColor: '#1e1e1e',
	textColor: '#ffffff',
	accentColor: '#4caf50',
	barColor: '#2196f3',
	compact: false,
	order: 'screenTime,week,devices,topApps,schedule,map,apps,notifications',
	bonusSteps: '15,30,60',
	hideDevices: '',
	warnColor: '#fb8c00',
	errColor: '#e53935',
	collapseWeek: false,
	collapseDevices: false,
	collapseTopApps: false,
	collapseSchedule: false,
	collapseMap: false,
	collapseApps: false,
	showNotifications: false,
	notificationsCount: 5,
	collapseNotifications: false,
};

/** Blocks below the header, in the default order */
const BLOCKS = ['screenTime', 'week', 'devices', 'topApps', 'schedule', 'map', 'apps', 'notifications'];

const CHILD_STATES = [
	'name',
	'notifications',
	'givenName',
	'birthday',
	'screenTimeToday',
	'appsToday',
	'settings.dailyLimitEnabled',
	'location.latitude',
	'location.longitude',
	'location.address',
	'location.timestamp',
	'location.battery',
	'location.placeName',
	'location.sourceDevice',
	'today.bedtimeEnabledToday',
	'today.bedtimeStart',
	'today.bedtimeEnd',
	'today.bedtimeActive',
	'today.schoolTimeEnabledToday',
	'today.schoolTimeStart',
	'today.schoolTimeEnd',
	'today.schoolTimeActive',
	'today.nextRestrictionStart',
	'today.nextRestrictionEnd',
	'requests.json',
	'history.week',
	'history.average7',
	'history.yesterday',
];
const DEVICE_STATES = [
	'name',
	'screenTimeToday',
	'usedToday',
	'usageDayStart',
	'dailyLimit',
	'dailyLimitEnabled',
	'remaining',
	'bonusRemaining',
	'locked',
	'battery',
	'dailyLimitReached',
	'apps',
	'capabilities',
];

const TXT = {
	en: {
		pick: 'Please choose a child in the settings.',
		loading: 'Loading …',
		offline: 'Not connected to Family Link',
		years: 'years',
		screenTime: 'Screen time today',
		noLimit: 'no daily limit',
		limit: 'Limit',
		left: 'left',
		perDevice: 'per device',
		limitDay: 'limit day from',
		reached: 'Limit reached',
		bonus: 'Bonus',
		locked: 'Locked',
		devices: 'Devices',
		topApps: 'Most used apps today',
		noApps: 'No app used today',
		notifications: 'Notifications',
		noNotifications: 'No notifications yet',
		bedtime: 'Bedtime',
		schoolTime: 'School time',
		off: 'off today',
		now: 'now',
		next: 'Next restriction',
		noRestriction: 'No restriction today',
		location: 'Location',
		ago: '{t} ago',
		refresh: 'Update now',
		justNow: 'just now',
		openMap: 'Open in OpenStreetMap',
		noLocation: 'No location',
		lock: 'Lock',
		unlock: 'Unlock',
		endBonus: 'End bonus',
		apps: 'Apps',
		allDevices: 'All devices',
		sortName: 'A–Z',
		sortLimit: 'Allowed time',
		sortStatus: 'Blocked first',
		search: 'Search app',
		allowed: 'Allowed',
		blocked: 'Blocked',
		noOwnLimit: 'No limit',
		unlimited: 'Unlimited',
		appliesTo: 'Applies to all devices of the child',
		min: 'min',
		h: 'h',
		sent: 'Sent',
		failed: 'Failed',
		requests: 'Requests',
		noRequests: 'No open requests',
		wants: 'wants',
		approve: 'Approve',
		deny: 'Deny',
		ring: 'Ring',
		pinTitle: 'Enter PIN',
		pinWrong: 'Wrong PIN',
		pinWait: 'Too many tries, please wait {n} min',
		cancel: 'Cancel',
		ok: 'OK',
		pinLock: 'Lock again',
		pinOpen: 'Unlock with PIN',
		expires: 'expires',
		answerInApp: 'Answer in the Family Link app',
		week: 'Last 7 days',
		avg: 'Ø',
		yesterday: 'yesterday',
		limitToday: 'Limit today',
	},
	de: {
		pick: 'Bitte in den Einstellungen ein Kind auswählen.',
		loading: 'Wird geladen …',
		offline: 'Nicht mit Family Link verbunden',
		years: 'Jahre',
		screenTime: 'Bildschirmzeit heute',
		noLimit: 'kein Tageslimit',
		limit: 'Limit',
		left: 'übrig',
		perDevice: 'pro Gerät',
		limitDay: 'Limit-Tag ab',
		reached: 'Limit erreicht',
		bonus: 'Bonus',
		locked: 'Gesperrt',
		devices: 'Geräte',
		topApps: 'Meistgenutzte Apps heute',
		noApps: 'Heute noch keine App genutzt',
		notifications: 'Meldungen',
		noNotifications: 'Noch keine Meldungen',
		bedtime: 'Schlafenszeit',
		schoolTime: 'Schulzeit',
		off: 'heute aus',
		now: 'jetzt',
		next: 'Nächste Einschränkung',
		noRestriction: 'Heute keine Einschränkung',
		location: 'Standort',
		ago: 'vor {t}',
		refresh: 'Jetzt aktualisieren',
		justNow: 'gerade eben',
		openMap: 'In OpenStreetMap öffnen',
		noLocation: 'Kein Standort',
		lock: 'Sperren',
		unlock: 'Entsperren',
		endBonus: 'Bonus beenden',
		apps: 'Apps',
		allDevices: 'Alle Geräte',
		sortName: 'A–Z',
		sortLimit: 'Erlaubte Zeit',
		sortStatus: 'Gesperrte zuerst',
		search: 'App suchen',
		allowed: 'Erlaubt',
		blocked: 'Gesperrt',
		noOwnLimit: 'Kein Limit',
		unlimited: 'Unbegrenzt',
		appliesTo: 'Gilt für alle Geräte des Kindes',
		min: 'min',
		h: 'Std.',
		sent: 'Gesendet',
		failed: 'Fehlgeschlagen',
		requests: 'Anfragen',
		noRequests: 'Keine offenen Anfragen',
		wants: 'möchte',
		approve: 'Genehmigen',
		deny: 'Ablehnen',
		ring: 'Klingeln',
		pinTitle: 'PIN eingeben',
		pinWrong: 'Falsche PIN',
		pinWait: 'Zu viele Versuche, bitte {n} Min. warten',
		cancel: 'Abbrechen',
		ok: 'OK',
		pinLock: 'Wieder sperren',
		pinOpen: 'Mit PIN entsperren',
		expires: 'läuft ab',
		answerInApp: 'In der Family-Link-App beantworten',
		week: 'Letzte 7 Tage',
		avg: 'Ø',
		yesterday: 'gestern',
		limitToday: 'Limit heute',
	},
	fr: {
		pick: 'Choisissez un enfant dans les réglages.',
		loading: 'Chargement …',
		offline: 'Non connecté à Family Link',
		years: 'ans',
		screenTime: "Temps d'écran aujourd'hui",
		noLimit: 'pas de limite quotidienne',
		limit: 'Limite',
		left: 'restant',
		perDevice: 'par appareil',
		limitDay: 'journée de limite dès',
		reached: 'Limite atteinte',
		bonus: 'Bonus',
		locked: 'Verrouillé',
		devices: 'Appareils',
		topApps: "Applis les plus utilisées aujourd'hui",
		noApps: "Aucune appli utilisée aujourd'hui",
		notifications: 'Notifications',
		noNotifications: 'Pas encore de notification',
		bedtime: 'Coucher',
		schoolTime: 'Temps scolaire',
		off: "désactivé aujourd'hui",
		now: 'maintenant',
		next: 'Prochaine restriction',
		noRestriction: "Aucune restriction aujourd'hui",
		location: 'Position',
		ago: 'il y a {t}',
		refresh: 'Actualiser maintenant',
		justNow: 'à l’instant',
		openMap: 'Ouvrir dans OpenStreetMap',
		noLocation: 'Pas de position',
		lock: 'Verrouiller',
		unlock: 'Déverrouiller',
		endBonus: 'Terminer le bonus',
		apps: 'Applis',
		allDevices: 'Tous les appareils',
		sortName: 'A–Z',
		sortLimit: 'Temps autorisé',
		sortStatus: "Bloquées d'abord",
		search: 'Rechercher une appli',
		allowed: 'Autorisée',
		blocked: 'Bloquée',
		noOwnLimit: 'Pas de limite',
		unlimited: 'Illimité',
		appliesTo: "S'applique à tous les appareils de l'enfant",
		min: 'min',
		h: 'h',
		sent: 'Envoyé',
		failed: 'Échec',
		requests: 'Demandes',
		noRequests: 'Aucune demande en attente',
		wants: 'souhaite',
		approve: 'Approuver',
		deny: 'Refuser',
		ring: 'Faire sonner',
		pinTitle: 'Saisir le code PIN',
		pinWrong: 'Code PIN incorrect',
		pinWait: "Trop d'essais, patientez {n} min",
		cancel: 'Annuler',
		ok: 'OK',
		pinLock: 'Verrouiller',
		pinOpen: 'Déverrouiller avec le PIN',
		expires: 'expire',
		answerInApp: "Répondre dans l'appli Family Link",
		week: '7 derniers jours',
		avg: 'Ø',
		yesterday: 'hier',
		limitToday: "Limite aujourd'hui",
	},
	es: {
		pick: 'Elija un niño en los ajustes.',
		loading: 'Cargando …',
		offline: 'Sin conexión con Family Link',
		years: 'años',
		screenTime: 'Tiempo de pantalla hoy',
		noLimit: 'sin límite diario',
		limit: 'Límite',
		left: 'restante',
		perDevice: 'por dispositivo',
		limitDay: 'día de límite desde',
		reached: 'Límite alcanzado',
		bonus: 'Bonificación',
		locked: 'Bloqueado',
		devices: 'Dispositivos',
		topApps: 'Apps más usadas hoy',
		noApps: 'Ninguna app usada hoy',
		notifications: 'Notificaciones',
		noNotifications: 'Aún no hay notificaciones',
		bedtime: 'Hora de dormir',
		schoolTime: 'Horario escolar',
		off: 'desactivado hoy',
		now: 'ahora',
		next: 'Próxima restricción',
		noRestriction: 'Sin restricciones hoy',
		location: 'Ubicación',
		ago: 'hace {t}',
		refresh: 'Actualizar ahora',
		justNow: 'ahora mismo',
		openMap: 'Abrir en OpenStreetMap',
		noLocation: 'Sin ubicación',
		lock: 'Bloquear',
		unlock: 'Desbloquear',
		endBonus: 'Terminar bonificación',
		apps: 'Apps',
		allDevices: 'Todos los dispositivos',
		sortName: 'A–Z',
		sortLimit: 'Tiempo permitido',
		sortStatus: 'Bloqueadas primero',
		search: 'Buscar app',
		allowed: 'Permitida',
		blocked: 'Bloqueada',
		noOwnLimit: 'Sin límite',
		unlimited: 'Ilimitado',
		appliesTo: 'Se aplica a todos los dispositivos del niño',
		min: 'min',
		h: 'h',
		sent: 'Enviado',
		failed: 'Error',
		requests: 'Solicitudes',
		noRequests: 'No hay solicitudes pendientes',
		wants: 'quiere',
		approve: 'Aprobar',
		deny: 'Rechazar',
		ring: 'Hacer sonar',
		pinTitle: 'Introducir PIN',
		pinWrong: 'PIN incorrecto',
		pinWait: 'Demasiados intentos, espere {n} min',
		cancel: 'Cancelar',
		ok: 'OK',
		pinLock: 'Bloquear de nuevo',
		pinOpen: 'Desbloquear con PIN',
		expires: 'caduca',
		answerInApp: 'Responder en la app Family Link',
		week: 'Últimos 7 días',
		avg: 'Ø',
		yesterday: 'ayer',
		limitToday: 'Límite hoy',
	},
	it: {
		pick: 'Scegli un bambino nelle impostazioni.',
		loading: 'Caricamento …',
		offline: 'Non connesso a Family Link',
		years: 'anni',
		screenTime: 'Tempo di utilizzo oggi',
		noLimit: 'nessun limite giornaliero',
		limit: 'Limite',
		left: 'rimanente',
		perDevice: 'per dispositivo',
		limitDay: 'giorno del limite dalle',
		reached: 'Limite raggiunto',
		bonus: 'Bonus',
		locked: 'Bloccato',
		devices: 'Dispositivi',
		topApps: 'App più usate oggi',
		noApps: 'Nessuna app usata oggi',
		notifications: 'Notifiche',
		noNotifications: 'Ancora nessuna notifica',
		bedtime: 'Ora di dormire',
		schoolTime: 'Orario scolastico',
		off: 'disattivato oggi',
		now: 'ora',
		next: 'Prossima limitazione',
		noRestriction: 'Nessuna limitazione oggi',
		location: 'Posizione',
		ago: '{t} fa',
		refresh: 'Aggiorna ora',
		justNow: 'proprio ora',
		openMap: 'Apri in OpenStreetMap',
		noLocation: 'Nessuna posizione',
		lock: 'Blocca',
		unlock: 'Sblocca',
		endBonus: 'Termina bonus',
		apps: 'App',
		allDevices: 'Tutti i dispositivi',
		sortName: 'A–Z',
		sortLimit: 'Tempo consentito',
		sortStatus: 'Prima le bloccate',
		search: 'Cerca app',
		allowed: 'Consentita',
		blocked: 'Bloccata',
		noOwnLimit: 'Nessun limite',
		unlimited: 'Illimitato',
		appliesTo: 'Vale per tutti i dispositivi del bambino',
		min: 'min',
		h: 'h',
		sent: 'Inviato',
		failed: 'Non riuscito',
		requests: 'Richieste',
		noRequests: 'Nessuna richiesta aperta',
		wants: 'vuole',
		approve: 'Approva',
		deny: 'Rifiuta',
		ring: 'Fai squillare',
		pinTitle: 'Inserisci PIN',
		pinWrong: 'PIN errato',
		pinWait: 'Troppi tentativi, attendi {n} min',
		cancel: 'Annulla',
		ok: 'OK',
		pinLock: 'Blocca di nuovo',
		pinOpen: 'Sblocca con PIN',
		expires: 'scade',
		answerInApp: "Rispondi nell'app Family Link",
		week: 'Ultimi 7 giorni',
		avg: 'Ø',
		yesterday: 'ieri',
		limitToday: 'Limite oggi',
	},
	nl: {
		pick: 'Kies een kind in de instellingen.',
		loading: 'Laden …',
		offline: 'Niet verbonden met Family Link',
		years: 'jaar',
		screenTime: 'Schermtijd vandaag',
		noLimit: 'geen daglimiet',
		limit: 'Limiet',
		left: 'over',
		perDevice: 'per apparaat',
		limitDay: 'limietdag vanaf',
		reached: 'Limiet bereikt',
		bonus: 'Bonus',
		locked: 'Vergrendeld',
		devices: 'Apparaten',
		topApps: 'Meest gebruikte apps vandaag',
		noApps: 'Vandaag nog geen app gebruikt',
		notifications: 'Meldingen',
		noNotifications: 'Nog geen meldingen',
		bedtime: 'Bedtijd',
		schoolTime: 'Schooltijd',
		off: 'vandaag uit',
		now: 'nu',
		next: 'Volgende beperking',
		noRestriction: 'Vandaag geen beperking',
		location: 'Locatie',
		ago: '{t} geleden',
		refresh: 'Nu bijwerken',
		justNow: 'zojuist',
		openMap: 'Openen in OpenStreetMap',
		noLocation: 'Geen locatie',
		lock: 'Vergrendelen',
		unlock: 'Ontgrendelen',
		endBonus: 'Bonus beëindigen',
		apps: 'Apps',
		allDevices: 'Alle apparaten',
		sortName: 'A–Z',
		sortLimit: 'Toegestane tijd',
		sortStatus: 'Geblokkeerd eerst',
		search: 'App zoeken',
		allowed: 'Toegestaan',
		blocked: 'Geblokkeerd',
		noOwnLimit: 'Geen limiet',
		unlimited: 'Onbeperkt',
		appliesTo: 'Geldt voor alle apparaten van het kind',
		min: 'min',
		h: 'u',
		sent: 'Verzonden',
		failed: 'Mislukt',
		requests: 'Verzoeken',
		noRequests: 'Geen openstaande verzoeken',
		wants: 'wil',
		approve: 'Goedkeuren',
		deny: 'Weigeren',
		ring: 'Laten overgaan',
		pinTitle: 'Pincode invoeren',
		pinWrong: 'Verkeerde pincode',
		pinWait: 'Te veel pogingen, wacht {n} min',
		cancel: 'Annuleren',
		ok: 'OK',
		pinLock: 'Weer vergrendelen',
		pinOpen: 'Ontgrendelen met pincode',
		expires: 'verloopt',
		answerInApp: 'Beantwoorden in de Family Link-app',
		week: 'Laatste 7 dagen',
		avg: 'Ø',
		yesterday: 'gisteren',
		limitToday: 'Limiet vandaag',
	},
	pt: {
		pick: 'Escolha uma criança nas definições.',
		loading: 'A carregar …',
		offline: 'Sem ligação ao Family Link',
		years: 'anos',
		screenTime: 'Tempo de ecrã hoje',
		noLimit: 'sem limite diário',
		limit: 'Limite',
		left: 'restante',
		perDevice: 'por dispositivo',
		limitDay: 'dia do limite a partir das',
		reached: 'Limite atingido',
		bonus: 'Bónus',
		locked: 'Bloqueado',
		devices: 'Dispositivos',
		topApps: 'Apps mais usadas hoje',
		noApps: 'Nenhuma app usada hoje',
		notifications: 'Notificações',
		noNotifications: 'Ainda sem notificações',
		bedtime: 'Hora de dormir',
		schoolTime: 'Horário escolar',
		off: 'desativado hoje',
		now: 'agora',
		next: 'Próxima restrição',
		noRestriction: 'Sem restrições hoje',
		location: 'Localização',
		ago: 'há {t}',
		refresh: 'Atualizar agora',
		justNow: 'agora mesmo',
		openMap: 'Abrir no OpenStreetMap',
		noLocation: 'Sem localização',
		lock: 'Bloquear',
		unlock: 'Desbloquear',
		endBonus: 'Terminar bónus',
		apps: 'Apps',
		allDevices: 'Todos os dispositivos',
		sortName: 'A–Z',
		sortLimit: 'Tempo permitido',
		sortStatus: 'Bloqueados primeiro',
		search: 'Procurar app',
		allowed: 'Permitida',
		blocked: 'Bloqueada',
		noOwnLimit: 'Sem limite',
		unlimited: 'Ilimitado',
		appliesTo: 'Aplica-se a todos os dispositivos da criança',
		min: 'min',
		h: 'h',
		sent: 'Enviado',
		failed: 'Falhou',
		requests: 'Pedidos',
		noRequests: 'Sem pedidos pendentes',
		wants: 'quer',
		approve: 'Aprovar',
		deny: 'Recusar',
		ring: 'Tocar',
		pinTitle: 'Introduzir PIN',
		pinWrong: 'PIN errado',
		pinWait: 'Demasiadas tentativas, aguarde {n} min',
		cancel: 'Cancelar',
		ok: 'OK',
		pinLock: 'Bloquear de novo',
		pinOpen: 'Desbloquear com PIN',
		expires: 'expira',
		answerInApp: 'Responder na app Family Link',
		week: 'Últimos 7 dias',
		avg: 'Ø',
		yesterday: 'ontem',
		limitToday: 'Limite hoje',
	},
	pl: {
		pick: 'Wybierz dziecko w ustawieniach.',
		loading: 'Ładowanie …',
		offline: 'Brak połączenia z Family Link',
		years: 'lat',
		screenTime: 'Czas ekranowy dzisiaj',
		noLimit: 'brak limitu dziennego',
		limit: 'Limit',
		left: 'pozostało',
		perDevice: 'na urządzenie',
		limitDay: 'dzień limitu od',
		reached: 'Limit osiągnięty',
		bonus: 'Bonus',
		locked: 'Zablokowane',
		devices: 'Urządzenia',
		topApps: 'Najczęściej używane aplikacje dzisiaj',
		noApps: 'Dzisiaj nie użyto żadnej aplikacji',
		notifications: 'Powiadomienia',
		noNotifications: 'Brak powiadomień',
		bedtime: 'Pora snu',
		schoolTime: 'Czas szkolny',
		off: 'dziś wyłączone',
		now: 'teraz',
		next: 'Następne ograniczenie',
		noRestriction: 'Dzisiaj bez ograniczeń',
		location: 'Lokalizacja',
		ago: '{t} temu',
		refresh: 'Odśwież teraz',
		justNow: 'przed chwilą',
		openMap: 'Otwórz w OpenStreetMap',
		noLocation: 'Brak lokalizacji',
		lock: 'Zablokuj',
		unlock: 'Odblokuj',
		endBonus: 'Zakończ bonus',
		apps: 'Aplikacje',
		allDevices: 'Wszystkie urządzenia',
		sortName: 'A–Z',
		sortLimit: 'Dozwolony czas',
		sortStatus: 'Najpierw zablokowane',
		search: 'Szukaj aplikacji',
		allowed: 'Dozwolona',
		blocked: 'Zablokowana',
		noOwnLimit: 'Bez limitu',
		unlimited: 'Bez ograniczeń',
		appliesTo: 'Dotyczy wszystkich urządzeń dziecka',
		min: 'min',
		h: 'godz.',
		sent: 'Wysłano',
		failed: 'Niepowodzenie',
		requests: 'Prośby',
		noRequests: 'Brak otwartych próśb',
		wants: 'chce',
		approve: 'Zatwierdź',
		deny: 'Odrzuć',
		ring: 'Zadzwoń',
		pinTitle: 'Wpisz PIN',
		pinWrong: 'Błędny PIN',
		pinWait: 'Za dużo prób, poczekaj {n} min',
		cancel: 'Anuluj',
		ok: 'OK',
		pinLock: 'Zablokuj ponownie',
		pinOpen: 'Odblokuj PIN-em',
		expires: 'wygasa',
		answerInApp: 'Odpowiedz w aplikacji Family Link',
		week: 'Ostatnie 7 dni',
		avg: 'Ø',
		yesterday: 'wczoraj',
		limitToday: 'Limit dzisiaj',
	},
	ru: {
		pick: 'Выберите ребёнка в настройках.',
		loading: 'Загрузка …',
		offline: 'Нет подключения к Family Link',
		years: 'лет',
		screenTime: 'Экранное время сегодня',
		noLimit: 'без дневного лимита',
		limit: 'Лимит',
		left: 'осталось',
		perDevice: 'на устройство',
		limitDay: 'день лимита с',
		reached: 'Лимит достигнут',
		bonus: 'Бонус',
		locked: 'Заблокировано',
		devices: 'Устройства',
		topApps: 'Самые используемые приложения сегодня',
		noApps: 'Сегодня приложения не использовались',
		notifications: 'Уведомления',
		noNotifications: 'Пока нет уведомлений',
		bedtime: 'Время сна',
		schoolTime: 'Школьное время',
		off: 'сегодня выкл.',
		now: 'сейчас',
		next: 'Следующее ограничение',
		noRestriction: 'Сегодня без ограничений',
		location: 'Местоположение',
		ago: '{t} назад',
		refresh: 'Обновить сейчас',
		justNow: 'только что',
		openMap: 'Открыть в OpenStreetMap',
		noLocation: 'Нет местоположения',
		lock: 'Заблокировать',
		unlock: 'Разблокировать',
		endBonus: 'Завершить бонус',
		apps: 'Приложения',
		allDevices: 'Все устройства',
		sortName: 'А–Я',
		sortLimit: 'Разрешённое время',
		sortStatus: 'Сначала заблокированные',
		search: 'Поиск приложения',
		allowed: 'Разрешено',
		blocked: 'Заблокировано',
		noOwnLimit: 'Без лимита',
		unlimited: 'Без ограничений',
		appliesTo: 'Действует на всех устройствах ребёнка',
		min: 'мин',
		h: 'ч',
		sent: 'Отправлено',
		failed: 'Ошибка',
		requests: 'Запросы',
		noRequests: 'Нет открытых запросов',
		wants: 'хочет',
		approve: 'Одобрить',
		deny: 'Отклонить',
		ring: 'Позвонить',
		pinTitle: 'Введите PIN',
		pinWrong: 'Неверный PIN',
		pinWait: 'Слишком много попыток, подождите {n} мин',
		cancel: 'Отмена',
		ok: 'OK',
		pinLock: 'Заблокировать снова',
		pinOpen: 'Разблокировать PIN-кодом',
		expires: 'истекает',
		answerInApp: 'Ответьте в приложении Family Link',
		week: 'Последние 7 дней',
		avg: 'Ø',
		yesterday: 'вчера',
		limitToday: 'Лимит сегодня',
	},
	uk: {
		pick: 'Виберіть дитину в налаштуваннях.',
		loading: 'Завантаження …',
		offline: "Немає з'єднання з Family Link",
		years: 'років',
		screenTime: 'Екранний час сьогодні',
		noLimit: 'без денного ліміту',
		limit: 'Ліміт',
		left: 'залишилось',
		perDevice: 'на пристрій',
		limitDay: 'день ліміту з',
		reached: 'Ліміт досягнуто',
		bonus: 'Бонус',
		locked: 'Заблоковано',
		devices: 'Пристрої',
		topApps: 'Найуживаніші застосунки сьогодні',
		noApps: 'Сьогодні застосунки не використовувалися',
		notifications: 'Сповіщення',
		noNotifications: 'Ще немає сповіщень',
		bedtime: 'Час сну',
		schoolTime: 'Шкільний час',
		off: 'сьогодні вимкн.',
		now: 'зараз',
		next: 'Наступне обмеження',
		noRestriction: 'Сьогодні без обмежень',
		location: 'Місцезнаходження',
		ago: '{t} тому',
		refresh: 'Оновити зараз',
		justNow: 'щойно',
		openMap: 'Відкрити в OpenStreetMap',
		noLocation: 'Немає місцезнаходження',
		lock: 'Заблокувати',
		unlock: 'Розблокувати',
		endBonus: 'Завершити бонус',
		apps: 'Застосунки',
		allDevices: 'Усі пристрої',
		sortName: 'А–Я',
		sortLimit: 'Дозволений час',
		sortStatus: 'Спочатку заблоковані',
		search: 'Пошук застосунку',
		allowed: 'Дозволено',
		blocked: 'Заблоковано',
		noOwnLimit: 'Без ліміту',
		unlimited: 'Без обмежень',
		appliesTo: 'Діє на всіх пристроях дитини',
		min: 'хв',
		h: 'год',
		sent: 'Надіслано',
		failed: 'Помилка',
		requests: 'Запити',
		noRequests: 'Немає відкритих запитів',
		wants: 'хоче',
		approve: 'Схвалити',
		deny: 'Відхилити',
		ring: 'Подзвонити',
		pinTitle: 'Введіть PIN',
		pinWrong: 'Неправильний PIN',
		pinWait: 'Забагато спроб, зачекайте {n} хв',
		cancel: 'Скасувати',
		ok: 'OK',
		pinLock: 'Заблокувати знову',
		pinOpen: 'Розблокувати PIN-кодом',
		expires: 'спливає',
		answerInApp: 'Дайте відповідь у застосунку Family Link',
		week: 'Останні 7 днів',
		avg: 'Ø',
		yesterday: 'учора',
		limitToday: 'Ліміт сьогодні',
	},
	'zh-cn': {
		pick: '请在设置中选择一个孩子。',
		loading: '加载中 …',
		offline: '未连接到 Family Link',
		years: '岁',
		screenTime: '今日屏幕使用时间',
		noLimit: '无每日限制',
		limit: '限制',
		left: '剩余',
		perDevice: '每台设备',
		limitDay: '限制日起始于',
		reached: '已达限制',
		bonus: '奖励时间',
		locked: '已锁定',
		devices: '设备',
		topApps: '今日最常用的应用',
		noApps: '今日未使用应用',
		notifications: '通知',
		noNotifications: '暂无通知',
		bedtime: '就寝时间',
		schoolTime: '上学时间',
		off: '今日关闭',
		now: '进行中',
		next: '下一个限制',
		noRestriction: '今日无限制',
		location: '位置',
		ago: '{t}前',
		refresh: '立即更新',
		justNow: '刚刚',
		openMap: '在 OpenStreetMap 中打开',
		noLocation: '无位置',
		lock: '锁定',
		unlock: '解锁',
		endBonus: '结束奖励时间',
		apps: '应用',
		allDevices: '所有设备',
		sortName: '名称',
		sortLimit: '允许时间',
		sortStatus: '已阻止优先',
		search: '搜索应用',
		allowed: '已允许',
		blocked: '已屏蔽',
		noOwnLimit: '无限制',
		unlimited: '不限时',
		appliesTo: '适用于孩子的所有设备',
		min: '分钟',
		h: '小时',
		sent: '已发送',
		failed: '失败',
		requests: '请求',
		noRequests: '没有待处理的请求',
		wants: '想要',
		approve: '批准',
		deny: '拒绝',
		ring: '响铃',
		pinTitle: '输入 PIN',
		pinWrong: 'PIN 错误',
		pinWait: '尝试次数过多，请等待 {n} 分钟',
		cancel: '取消',
		ok: '确定',
		pinLock: '重新锁定',
		pinOpen: '用 PIN 解锁',
		expires: '到期',
		answerInApp: '请在 Family Link 应用中回复',
		week: '最近 7 天',
		avg: '平均',
		yesterday: '昨天',
		limitToday: '今日限制',
	},
};

/**
 * An open request of the child (state requests.json of the adapter): id goes to requests.approve / .deny,
 * canAnswer is false if it can only be answered in the Family Link app.
 *
 */

const LIMITS = [15, 30, 45, 60, 90, 120, 180];
const BONUS = [15, 30, 60];

/**
 * @param {unknown} text comma, semicolon or space separated list
 * @returns {string[]} the entries
 */
const splitList = text =>
	String(text || '')
		.split(/[,;\s]+/)
		.map(x => x.trim())
		.filter(Boolean);

/**
 * @param {unknown} text bonus steps from the settings, e.g. "10, 30, 60"
 * @returns {number[]} 1 to 4 steps of 1 to 240 minutes, the default ones if none is valid
 */
const bonusSteps = text => {
	const steps = [
		...new Set(
			splitList(text)
				.map(Number)
				.filter(n => Number.isInteger(n) && n >= 1 && n <= 240),
		),
	].slice(0, 4);
	return steps.length ? steps : BONUS;
};

/**
 * @param {unknown} text order of the blocks from the settings, e.g. "devices, screenTime"
 * @returns {string[]} every block once: the named ones first, the others in the default order behind them
 */
const blockOrder = text => {
	const named = splitList(text).filter(k => BLOCKS.includes(k));
	return [...new Set([...named, ...BLOCKS])];
};

const esc = s =>
	String(s == null ? '' : s).replace(
		/[&<>"']/g,
		c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
	);

const parse = (v, d) => {
	if (v && typeof v === 'object') {
		return v;
	}
	try {
		return typeof v === 'string' && v ? JSON.parse(v) : d;
	} catch {
		return d;
	}
};

/**
 * @param {number} minutes minutes
 * @returns {string} h:mm
 */
const hm = minutes => {
	const m = Math.max(0, Math.round(Number(minutes) || 0));
	return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

/**
 * @param {unknown} ts time in ms
 * @returns {string} HH:MM
 */
const clock = ts => {
	const d = new Date(Number(ts));
	return Number.isFinite(d.getTime())
		? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
		: '';
};

/**
 * @param {string} hex #rrggbb
 * @returns {boolean} true if the color is dark
 */
const isDark = hex => {
	const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || '');
	if (!m) {
		return false;
	}
	const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16));
	return 0.299 * r + 0.587 * g + 0.114 * b < 128;
};

const ICON = {
	ring: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11a6 6 0 0 0-5-5.9V4a1 1 0 0 0-2 0v1.1A6 6 0 0 0 6 11v5l-2 2v1h16v-1l-2-2zM7.6 3.6 6.2 2.2A10 10 0 0 0 2 10h2a8 8 0 0 1 3.6-6.4zM20 10h2a10 10 0 0 0-4.2-7.8l-1.4 1.4A8 8 0 0 1 20 10z"/></svg>',
	lockOpen:
		'<svg class="ic" viewBox="0 0 24 24"><path d="M18 8h-1V6a5 5 0 0 0-9.9-1l1.9.6A3 3 0 0 1 15 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zm-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/></svg>',
	battery:
		'<svg class="ic" viewBox="0 0 24 24"><path d="M16 4h-1.5V2h-5v2H8a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z"/></svg>',
	phone: '<svg class="ic" viewBox="0 0 24 24"><path d="M16 1H8a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm-4 21a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm4-4H8V4h8v14z"/></svg>',
	tablet: '<svg class="ic" viewBox="0 0 24 24"><path d="M19 1H5a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm-7 21a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm7-3H5V4h14v15z"/></svg>',
	lock: '<svg class="ic" viewBox="0 0 24 24"><path d="M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zM9 6a3 3 0 0 1 6 0v2H9V6z"/></svg>',
	moon: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/></svg>',
	school: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 3 1 9l11 6 9-4.9V17h2V9L12 3zM5 13.2v4L12 21l7-3.8v-4L12 17l-7-3.8z"/></svg>',
	bell: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11a6 6 0 0 0-5-5.9V4a1 1 0 0 0-2 0v1.1A6 6 0 0 0 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>',
	pin: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>',
};

const STYLE = `
:host { display: block; width: 100%; height: 100%; overflow: hidden; }
:host([auto-height]) { height: auto; }
* { box-sizing: border-box; }
.wrap { position: relative; container-type: inline-size; width: 100%; padding: .75em; display: flex; flex-direction: column; gap: .75em; color: var(--fl-text); background: var(--fl-bg); border-radius: var(--iob-border-radius, 4px); font-family: var(--iob-font-family, inherit); font-size: calc(var(--fl-scale, 1) * 14px); line-height: 1.3; }
.wrap.edit { pointer-events: none; }
.msg { padding: 1em; opacity: .7; text-align: center; }
.sec { display: flex; flex-direction: column; gap: .45em; }
.sec > .ttl { font-size: .78em; text-transform: uppercase; letter-spacing: .06em; opacity: .65; }
.head { display: flex; align-items: center; gap: .75em; min-width: 0; }
.avatar { flex: none; width: 2.6em; height: 2.6em; border-radius: 50%; background: var(--fl-accent); color: var(--fl-on-accent); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 1.1em; }
.head .n { flex: 0 1 auto; min-width: 4.5em; }
.head .bell { margin-left: auto; }
button.avatar { padding: 0; border: none; cursor: pointer; }
.avatar.busy { animation: fl-pulse 1s ease-in-out infinite; }
@keyframes fl-pulse { 50% { opacity: .45; } }
button.upd { display: block; padding: 0; border: none; background: none; opacity: .6; font-size: .75em; text-align: left; }
button.upd.busy { animation: fl-pulse 1s ease-in-out infinite; }
.head .name { font-size: 1.2em; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
.sub { opacity: .7; font-size: .85em; }
/* the device name in the battery gives way first, the percentage never */
.head .bat { flex: 1 1 0; min-width: auto; justify-content: flex-end; }
.bat .pct { flex: none; }
.bat { display: inline-flex; align-items: center; gap: .15em; white-space: nowrap; }
.bsrc { flex: 1 1 0; width: 0; overflow: hidden; text-overflow: ellipsis; text-align: right; }
/* the device name stands before the battery symbol, so no gap opens between symbol and percentage */
.bat svg { order: 1; }
.bat .pct { order: 2; }
/* only the own icons: Leaflet draws the marker into an svg of its own size */
.ic { width: 1.1em; height: 1.1em; fill: currentColor; flex: none; }
.big { font-size: 2em; font-weight: 700; line-height: 1.1; }
.big small { font-size: .45em; font-weight: 400; opacity: .7; margin-left: .25em; }
.bar { height: .5em; border-radius: .25em; background: var(--fl-track); overflow: hidden; }
.bar > i { display: block; height: 100%; border-radius: .25em; background: var(--fl-bar); }
.bar.over > i { background: var(--fl-err); }
.row { display: flex; align-items: center; gap: .5em; min-width: 0; }
.row .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dev .row { flex-wrap: wrap; row-gap: .25em; }
.dev .row .grow { white-space: normal; overflow-wrap: anywhere; min-width: 5em; }
.lr { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 .6em; }
.ctl1 { display: flex; flex-wrap: wrap; gap: .35em; align-items: center; }
.ctl1 > button { flex: 1 1 auto; }
.bon { display: flex; gap: .3em; align-items: center; }
.bon .lbl { font-size: .8em; opacity: .7; margin-right: .1em; }
.bon button { flex: 1; min-width: 0; padding: .3em .2em; font-variant-numeric: tabular-nums; }
button.lockb { background: transparent; color: var(--fl-err); border-color: var(--fl-err); }
.dev { padding: .5em .6em; border-radius: calc(var(--iob-border-radius, 4px) * 1.5); background: var(--fl-card); display: flex; flex-direction: column; gap: .35em; }
.chip { font-size: .75em; padding: .1em .55em; border-radius: 1em; background: var(--fl-track); white-space: nowrap; }
.chip.warn { background: var(--fl-warn); color: var(--fl-on-warn); }
.chip.err { background: var(--fl-err); color: var(--fl-on-err); }
.chip.ok { background: var(--fl-accent); color: var(--fl-on-accent); }
.an { display: flex; align-items: center; gap: .45em; min-width: 0; }
.an > .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aic { width: 1.5em; height: 1.5em; flex: none; border-radius: .35em; object-fit: cover; background: var(--fl-track); }
.app { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .1em .5em; align-items: center; font-size: .92em; }
.app .bar { grid-column: 1 / 3; height: .35em; }
.sched { display: flex; align-items: center; gap: .5em; }
.week { display: flex; gap: .3em; align-items: flex-end; }
.wd { flex: 1; display: flex; flex-direction: column; align-items: center; gap: .2em; min-width: 0; font-size: .75em; opacity: .75; }
.wd.today { opacity: 1; font-weight: 600; }
.wv { font-weight: inherit; font-size: .9em; white-space: nowrap; font-variant-numeric: tabular-nums; }
.wb { width: 100%; height: 3.5em; display: flex; align-items: flex-end; border-radius: .25em; background: var(--fl-track); overflow: hidden; }
.wb > i { display: block; width: 100%; border-radius: .25em .25em 0 0; background: var(--fl-bar); }
.wd.today .wb > i { background: var(--fl-accent); }
select.day { margin-left: auto; }
.sched .grow { flex: 1; }
.map { width: 100%; border-radius: calc(var(--iob-border-radius, 4px) * 1.5); overflow: hidden; background: var(--fl-track); }
a { color: var(--fl-accent); }
.btns { display: flex; flex-wrap: wrap; gap: .35em; }
button, select, input { font: inherit; font-size: .9em; color: inherit; background: var(--fl-card); border: 1px solid var(--fl-line); border-radius: var(--iob-border-radius, 4px); padding: .3em .6em; }
button { cursor: pointer; }
button.pri { background: var(--fl-accent); color: var(--fl-on-accent); border-color: transparent; }
button.err { background: var(--fl-err); color: var(--fl-on-err); border-color: transparent; }
button:disabled { opacity: .5; cursor: default; }
select option { color: #000; }
.tools { display: flex; gap: .35em; }
.tools > * { flex: 1; min-width: 0; }
.list { overflow-y: auto; display: flex; flex-direction: column; gap: .3em; padding-right: .2em; }
.ai { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .2em .4em; align-items: center; padding: .35em .45em; border-radius: var(--iob-border-radius, 4px); background: var(--fl-card); }
.ai .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai .ctl { display: flex; gap: .3em; align-items: center; }
.ai .ctl select { max-width: 9em; }
.ai .sub { grid-column: 1 / 3; }
.tg { padding: .2em .6em; border-radius: 1em; white-space: nowrap; }
/* allowed/blocked is a choice: a small arrow like the select next to it */
select.tg { appearance: none; -webkit-appearance: none; cursor: pointer; padding-right: 1.7em; }
.tgw { position: relative; display: inline-flex; }
.tgw::after { content: ''; position: absolute; right: .75em; top: 50%; width: .32em; height: .32em; border-right: 2px solid; border-bottom: 2px solid; transform: translateY(-70%) rotate(45deg); pointer-events: none; }
.tgw.on::after { color: var(--fl-on-accent); }
.tgw.blk::after { color: var(--fl-on-err); }
.tg.on { background-color: var(--fl-accent); color: var(--fl-on-accent); border-color: transparent; }
.tg.blk { background-color: var(--fl-err); color: var(--fl-on-err); border-color: transparent; }
.note { font-size: .8em; opacity: .7; }
.toast { font-size: .85em; opacity: .85; text-align: center; }
.bell { position: relative; flex: none; background: transparent; border: none; padding: .25em; font-size: 1.6em; line-height: 0; opacity: .55; }
.bell.has { opacity: 1; color: var(--fl-accent); }
.bell .cnt { position: absolute; top: -.1em; right: -.15em; min-width: 1.35em; height: 1.35em; padding: 0 .3em; border-radius: .7em; background: var(--fl-err); color: var(--fl-on-err); font-size: .5em; font-weight: 700; line-height: 1.35em; text-align: center; }
.bellrow { display: flex; justify-content: flex-end; align-items: center; }
.pinb { flex: none; background: transparent; border: none; padding: .25em; font-size: 1.3em; line-height: 0; opacity: .55; }
.pinb.open { opacity: 1; color: var(--fl-accent); }
.head .pinb { margin-left: auto; }
.head .bell + .pinb { margin-left: 0; }
.pinov { position: absolute; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .55); padding: 1em; }
.pinbox { width: min(17em, 100%); background: var(--fl-solid); color: var(--fl-text); border-radius: calc(var(--iob-border-radius, 4px) * 2); padding: 1em; display: flex; flex-direction: column; gap: .6em; box-shadow: 0 4px 24px rgba(0, 0, 0, .4); }
.pinbox .ttl { font-weight: 600; }
.pinbox input { width: 100%; font-size: 1.2em; letter-spacing: .3em; text-align: center; }
.pinbox .err { color: var(--fl-err); min-height: 1.2em; font-size: .85em; }
.pinbox .btns { justify-content: flex-end; }
.req { padding: .5em .6em; border-radius: calc(var(--iob-border-radius, 4px) * 1.5); background: var(--fl-card); display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .35em .6em; align-items: center; }
.req img, .req .noimg { width: 2.4em; height: 2.4em; border-radius: .5em; object-fit: cover; background: var(--fl-track); }
.req .what { min-width: 0; }
.req .what b { font-weight: 600; }
.req .btns { grid-column: 1 / 3; justify-content: flex-end; }
button:not(:disabled):active { transform: scale(.94); }
/* the wide header of a collapsible block must not shrink: its arrow would move away under the finger */
button.tgl:active { transform: none; opacity: .6; }
button.fx-busy { opacity: .6; }
button.fx-ok { background: var(--iob-success, #43a047); color: #fff; border-color: transparent; }
button.fx-err { background: var(--fl-err); color: var(--fl-on-err); border-color: transparent; }
/* compact view: less space, no block titles */
.wrap.compact { padding: .5em; gap: .5em; }
.compact .sec { gap: .3em; }
.compact .sec > .ttl { display: none; }
.ntfs { display: grid; grid-template-columns: auto 1fr; gap: .45em .7em; align-items: baseline; font-size: .9em; line-height: 1.3; }
.ntfs .nt { white-space: nowrap; font-variant-numeric: tabular-nums; }
.ntfs .nx { min-width: 0; overflow-wrap: anywhere; }
.sec > .ttl.tgl { display: flex; align-items: center; gap: .5em; width: calc(100% + 1em); margin: -.35em -.5em; min-height: 2.6em; background: transparent; border: none; padding: .35em .5em; color: inherit; font: inherit; font-size: .78em; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.compact .sec > .ttl.tgl { display: flex; }
.tgl .chev { flex: none; pointer-events: none; margin: 0 .35em 0 auto; width: .55em; height: .55em; border-right: 2px solid; border-bottom: 2px solid; transform: rotate(-45deg); transition: transform .15s; }
.tgl.open .chev { transform: rotate(45deg) translate(-.15em, -.15em); }
.compact .avatar { width: 2.1em; height: 2.1em; font-size: 1em; }
.compact .big { font-size: 1.6em; }
.compact .dev { padding: .35em .5em; gap: .25em; }
.compact .wb { height: 2.4em; }
/* app management: the name gets its own line when the tile is too narrow for name and controls side by side */
@container (max-width: 26em) {
	.ai { grid-template-columns: minmax(0, 1fr); }
	.ai .nm { white-space: normal; overflow-wrap: anywhere; }
	.ai .ctl { justify-content: flex-end; }
	.ai .ctl select:not(.tg) { flex: 1; max-width: none; }
	.ai .sub { grid-column: 1; }
}
/* narrow tiles */
@container (max-width: 16em) {
	.avatar { width: 2.1em; height: 2.1em; font-size: 1em; }
	.head { gap: .5em; }
	.bell { font-size: 1.35em; }
	.bon .lbl { display: none; }
	.bsrc { display: none; }
	.wv { font-size: .8em; }
}
@container (max-width: 13.5em) {
	.head .bat { display: none; }
}
.leaflet-container { font: inherit; }
`;

class FamilyLinkChild extends IobWebComponent {
	constructor() {
		super();
		this.attachShadow({ mode: 'open' });
		this._devices = [];
		this._devicesFor = '';
		this._appKeys = new Map();
		this._appKeysFor = '';
		this._appDevice = '';
		this._appSearch = '';
		/** sort order of the app list: name, limit or status */
		this._appSort = 'name';
		this._pending = new Map();
		this._toast = '';
		this._flash = { key: '', state: '' };
		this._reqOpen = false;
		this._unlockUntil = 0;
		// last command carried out and when (one tap, one action)
		this._actKey = '';
		this._actAt = 0;
		this._pinDlg = null;
		// collapsible blocks that the user opened (they start collapsed)
		this._open = new Set();
		this._pinMsg = '';
		this._pinVal = '';
		this._reqHidden = new Map();
		this._appsRetryAt = 0;
		this._map = null;
		this._mapEl = null;
	}

	/** @returns {Record<string, string>} texts in the system language */
	get t() {
		return TXT[this.systemLang] || TXT.en;
	}

	/** @returns {string} object id of the child, e.g. familylink.0.children.Name */
	get child() {
		const c = String((this.settings || {}).child || '');
		return /^familylink\.\d+\.children\.[^.]+$/.test(c) ? c : '';
	}

	/** @returns {string} the adapter instance of the child */
	get inst() {
		return this.child.split('.').slice(0, 2).join('.');
	}

	/** @returns {typeof DEFAULTS & {follow: boolean}} effective settings: own ones or those of the instance */
	get cfg() {
		const s = this.settings || {};
		// own settings; an older widget with the source "adapter" simply gets the defaults
		const src = s;
		const out = { ...DEFAULTS };
		for (const k of Object.keys(DEFAULTS)) {
			const v = src[k];
			if (v !== undefined && v !== null && v !== '' && typeof v === typeof DEFAULTS[k]) {
				out[k] = v;
			} else if (typeof DEFAULTS[k] === 'number' && v !== '' && v !== null && Number.isFinite(Number(v))) {
				out[k] = Number(v);
			}
		}
		out.follow = s.follow !== false;
		// "display only" of the instance applies to every widget, also to those with own settings
		const inst = parse(this.val(`${this.inst}.widget.settings`), {});
		if (inst && inst.readOnly === true) {
			out.readOnly = true;
		}
		return out;
	}

	/**
	 * @param {Record<string, unknown>} _settings settings
	 * @returns {string[]} the states the widget shows
	 */
	getStateIds(_settings) {
		const c = this.child;
		if (!c) {
			return [];
		}
		if (this._devicesFor !== c) {
			void this._discover();
		}
		const ids = [`${this.inst}.widget.settings`, `${this.inst}.info.connection`, `${this.inst}.info.lastUpdate`];
		ids.push(...CHILD_STATES.map(s => `${c}.${s}`));
		for (const d of this._devices) {
			ids.push(...DEVICE_STATES.map(s => `${c}.devices.${d}.${s}`));
		}
		return ids;
	}

	/** Finds the device channels of the child; subscribes their states afterwards */
	async _discover() {
		const c = this.child;
		if (!this.socket || !c || this._discovering === c) {
			return;
		}
		this._discovering = c;
		try {
			const view = await this.socket.getObjectViewSystem('channel', `${c}.devices.`, `${c}.devices.香`);
			const devices = Object.keys(view || {})
				.map(id => id.slice(c.length + 9))
				.filter(k => k && !k.includes('.'))
				.sort();
			const changed = devices.join() !== this._devices.join() || this._devicesFor !== c;
			this._devices = devices;
			this._devicesFor = c;
			if (changed) {
				// the base class subscribes what getStateIds names when the settings are set again
				this.settings = { ...this.settings };
			}
		} catch {
			this._devicesFor = c;
		} finally {
			this._discovering = '';
		}
	}

	/** Reads which object key each app has (apps.<key>, native.packageName), needed for the commands */
	async _discoverApps() {
		const c = this.child;
		if (!this.socket || !c || this._appKeysFor === c || this._appsLoading || Date.now() < this._appsRetryAt) {
			return;
		}
		this._appsLoading = true;
		try {
			const view = await this.socket.getObjectViewSystem('channel', `${c}.apps.`, `${c}.apps.香`);
			const map = new Map();
			for (const [id, obj] of Object.entries(view || {})) {
				const pkg = obj && obj.native && obj.native.packageName;
				const key = id.slice(c.length + 6);
				if (pkg && key && !key.includes('.')) {
					map.set(pkg, key);
				}
			}
			this._appKeys = map;
			this._appKeysFor = c;
		} catch {
			// try again in 30 s, not on every render
			this._appsRetryAt = Date.now() + 30000;
			setTimeout(() => this.render(), 30000);
		} finally {
			this._appsLoading = false;
			this.render();
		}
	}

	/**
	 * @param {string} id full state id
	 * @returns {unknown} value of a subscribed state
	 */
	val(id) {
		const s = this.states[id];
		return s ? s.val : null;
	}

	/**
	 * @param {string} rel id below the child
	 * @returns {unknown} value
	 */
	cv(rel) {
		return this.val(`${this.child}.${rel}`);
	}

	/**
	 * @param {string} dev device key
	 * @param {string} rel id below the device
	 * @returns {unknown} value
	 */
	dv(dev, rel) {
		return this.val(`${this.child}.devices.${dev}.${rel}`);
	}

	/**
	 * Writes a command state and shows a short note
	 *
	 * @param {string} id full state id
	 * @param {ioBroker.StateValue} value value
	 * @param {string} [pendingKey] key of an optimistic value shown until the adapter confirms
	 * @param {string} [flashKey] key of the pressed button that shows the result
	 * @returns {Promise<boolean>} true if the command was written
	 */
	async _send(id, value, pendingKey, flashKey) {
		if (this.editMode) {
			return;
		}
		if (this.cfg.readOnly || !(await this._unlock())) {
			// show the old value again (a selection already shows the new one)
			this._lastHtml = '';
			this.render();
			return false;
		}
		if (pendingKey) {
			this._pending.set(pendingKey, { value, at: Date.now() });
		}
		flashKey && this._setFlash(flashKey, 'busy');
		let ok = false;
		try {
			await this.setState(id, value);
			this._note(this.t.sent);
			flashKey && this._setFlash(flashKey, 'ok');
			ok = true;
		} catch (e) {
			pendingKey && this._pending.delete(pendingKey);
			this._note(`${this.t.failed}: ${e && e.message ? e.message : e}`);
			flashKey && this._setFlash(flashKey, 'err');
		}
		this.render();
		return ok;
	}

	/** Asks the adapter to read everything now; no PIN needed, it changes nothing */
	async _refresh() {
		const last = Number(this.val(`${this.inst}.info.lastUpdate`)) || 0;
		const now = Date.now();
		// the adapter does nothing while the data is younger than 20 s or an update was just asked for: neither do we
		if (this.editMode || this._refreshing || now - last < 20000 || now - (this._refreshAt || 0) < 20000) {
			return;
		}
		this._refreshing = last || 1;
		this._refreshAt = now;
		clearTimeout(this._refreshTimer);
		// another widget may have asked a moment ago, then no update follows: stop after 30 s at the latest
		this._refreshTimer = setTimeout(() => {
			this._refreshing = 0;
			this.render();
		}, 30000);
		this.render();
		try {
			await this.setState(`${this.inst}.info.refresh`, true);
		} catch (e) {
			this._refreshing = 0;
			clearTimeout(this._refreshTimer);
			this._note(`${this.t.failed}: ${e && e.message ? e.message : e}`);
			this.render();
		}
	}

	/** @returns {{on: boolean, minutes: number}} whether the instance asks for a PIN, and how long it stays unlocked */
	_pinCfg() {
		const s = parse(this.val(`${this.inst}.widget.settings`), {});
		return { on: !!s && s.pin === true, minutes: Math.min(60, Math.max(1, Number(s && s.pinMinutes) || 2)) };
	}

	/**
	 * @param {typeof DEFAULTS} cfg settings
	 * @returns {string} lock button in the header while a PIN is set: open = unlocked, tap locks again
	 */
	_pinButton(cfg) {
		if (cfg.readOnly || !this._pinCfg().on) {
			return '';
		}
		const open = Date.now() < this._unlockUntil;
		return open
			? `<button class="pinb open" data-cmd="pinLock" title="${esc(this.t.pinLock)}">${ICON.lockOpen}</button>`
			: `<button class="pinb" data-cmd="pinOpen" title="${esc(this.t.pinOpen)}">${ICON.lock}</button>`;
	}

	/** @returns {string} the PIN dialog */
	_pinDialog() {
		const t = this.t;
		return `<div class="pinov"><div class="pinbox"><div class="ttl">${esc(t.pinTitle)}</div><input type="password" inputmode="numeric" autocomplete="off" data-cmd="pin"><div class="err">${esc(this._pinMsg)}</div><div class="btns"><button data-cmd="pinCancel">${esc(t.cancel)}</button><button class="pri" data-cmd="pinOk">${esc(t.ok)}</button></div></div></div>`;
	}

	/**
	 * Asks for the PIN if the instance has one and the widget is not unlocked
	 *
	 * @returns {Promise<boolean>} true if the change may be sent
	 */
	_unlock() {
		const pin = this._pinCfg();
		if (!pin.on || Date.now() < this._unlockUntil) {
			return Promise.resolve(true);
		}
		if (this._pinDlg) {
			return this._pinDlg.promise;
		}
		let resolve = () => undefined;
		const promise = new Promise(r => (resolve = r));
		this._pinDlg = { resolve, promise };
		this._pinMsg = '';
		this._pinVal = '';
		this.render();
		return promise;
	}

	/** Lets the adapter check the PIN */
	async _pinSubmit() {
		if (!this._pinDlg || this._pinBusy) {
			return;
		}
		this._pinBusy = true;
		try {
			const res = await this.socket.sendTo(this.inst, 'checkPin', { pin: this._pinVal });
			if (res && res.ok) {
				const minutes = this._pinCfg().minutes;
				this._unlockUntil = Date.now() + minutes * 60000;
				clearTimeout(this._pinTimer);
				// lock again when the time is over
				this._pinTimer = setTimeout(() => this.render(), minutes * 60000 + 500);
				this._pinClose(true);
				return;
			}
			this._pinVal = '';
			this._pinMsg =
				res && res.wait ? this.t.pinWait.replace('{n}', String(Math.ceil(res.wait / 60))) : this.t.pinWrong;
		} catch (e) {
			this._pinMsg = `${this.t.failed}: ${e && e.message ? e.message : e}`;
		} finally {
			this._pinBusy = false;
		}
		this._lastHtml = '';
		this.render();
	}

	/** @param {boolean} ok result for the waiting change */
	_pinClose(ok) {
		const dlg = this._pinDlg;
		this._pinDlg = null;
		this._pinVal = '';
		this._pinMsg = '';
		this.render();
		dlg && dlg.resolve(ok);
	}

	/**
	 * Feedback on the pressed button itself: dimmed while sending, then green (or red) for a moment, same size.
	 *
	 * @param {string} key button key
	 * @param {'busy'|'ok'|'err'} state state to show
	 */
	_setFlash(key, state) {
		this._flash = { key, state };
		clearTimeout(this._flashTimer);
		this.render();
		if (state !== 'busy') {
			this._flashTimer = setTimeout(() => {
				this._flash = { key: '', state: '' };
				this.render();
			}, 2000);
		}
	}

	/**
	 * @param {string} key button key
	 * @param {string} label normal label (HTML)
	 * @param {string} attrs data attributes
	 * @returns {string} button HTML with feedback state
	 */
	_fxButton(key, label, attrs) {
		const fx = this._fx(key, label);
		return `<button class="${fx.cls}" ${attrs}>${fx.label}</button>`;
	}

	/**
	 * @param {string} key button key
	 * @param {string} label normal label (HTML)
	 * @returns {{cls: string, label: string}} class and label for the button
	 */
	_fx(key, label) {
		if (this._flash.key !== key || !this._flash.state) {
			return { cls: '', label };
		}
		// only the color changes, so the button keeps its size and the row does not wrap differently
		return { cls: `fx-${this._flash.state}`, label };
	}

	/** @param {string} text note shown for a few seconds */
	_note(text) {
		this._toast = text;
		clearTimeout(this._toastTimer);
		this._toastTimer = setTimeout(() => {
			this._toast = '';
			this.render();
		}, 4000);
	}

	render() {
		const t = this.t;
		const cfg = this.cfg;
		// the update asked for has arrived
		if (
			this._refreshing &&
			(Number(this.val(`${this.inst}.info.lastUpdate`)) !== this._refreshing ||
				Date.now() - this._refreshAt > 30000)
		) {
			this._refreshing = 0;
			clearTimeout(this._refreshTimer);
		}
		if (cfg.readOnly) {
			cfg.showControl = false;
		}
		const c = this.child;
		this._applyColors(cfg);
		if (!c) {
			return this._paint(`<div class="msg">${esc(t.pick)}</div>`, cfg);
		}
		if (this.val(`${c}.name`) === null && !this._devicesFor) {
			return this._paint(`<div class="msg">${esc(t.loading)}</div>`, cfg);
		}
		if (cfg.showApps && this._appKeysFor !== c) {
			void this._discoverApps();
		}
		const parts = [];
		if (this.val(`${this.inst}.info.connection`) === false) {
			parts.push(`<div class="chip warn">${esc(t.offline)}</div>`);
		}
		const requests = cfg.showRequests ? this._requestList() : [];
		const pinBtn = this._pinButton(cfg);
		if (cfg.showHeader) {
			parts.push(this._header((cfg.showRequests ? this._bell(requests) : '') + pinBtn));
		} else if (requests.length || pinBtn) {
			parts.push(`<div class="bellrow">${requests.length ? this._bell(requests) : ''}${pinBtn}</div>`);
		}
		cfg.showRequests && this._reqOpen && parts.push(this._requestPanel(requests, cfg.readOnly));
		const blocks = {
			screenTime: () => cfg.showScreenTime && this._screenTime(),
			week: () => cfg.showWeek && this._week(),
			devices: () => cfg.showDevices && this._shownDevices(cfg).length && this._deviceList(cfg),
			topApps: () => cfg.showTopApps && this._topApps(cfg),
			schedule: () => cfg.showSchedule && this._schedule(),
			map: () => cfg.showMap && this._mapBlock(cfg),
			apps: () => cfg.showApps && this._apps(cfg),
			notifications: () => cfg.showNotifications && this._notifications(cfg),
		};
		for (const key of blockOrder(cfg.order)) {
			const fold = cfg[`collapse${key.charAt(0).toUpperCase()}${key.slice(1)}`] === true;
			if (!fold) {
				const html = blocks[key]();
				html && parts.push(html);
				continue;
			}
			const shown = {
				week: cfg.showWeek,
				devices: cfg.showDevices && this._shownDevices(cfg).length,
				topApps: cfg.showTopApps,
				schedule: cfg.showSchedule,
				map: cfg.showMap,
				apps: cfg.showApps,
				notifications: cfg.showNotifications,
			}[key];
			if (!shown) {
				continue;
			}
			const titles = {
				week: t.week,
				devices: t.devices,
				topApps: t.topApps,
				schedule: `${t.bedtime} / ${t.schoolTime}`,
				map: t.location,
				apps: t.apps,
				notifications: t.notifications,
			};
			const open = this._open.has(key);
			const btn = title =>
				`<button class="ttl tgl${open ? ' open' : ''}" data-cmd="fold" data-blk="${key}">${title}<span class="chev"></span></button>`;
			if (!open) {
				// collapsed: only the title, the block itself is not built (no map, no app list)
				parts.push(`<div class="sec">${btn(esc(titles[key]))}</div>`);
				continue;
			}
			const html = blocks[key]();
			if (html) {
				// the own title of the block becomes the button, a block without title gets one
				const m = /^<div class="sec"><div class="ttl">([\s\S]*?)<\/div>/.exec(html);
				parts.push(
					m
						? `<div class="sec">${btn(m[1])}${html.slice(m[0].length)}`
						: html.replace(/^<div class="sec">/, `<div class="sec">${btn(esc(titles[key]))}`),
				);
			}
		}
		this._toast && parts.push(`<div class="toast">${esc(this._toast)}</div>`);
		this._pinDlg && parts.push(this._pinDialog());
		this._paint(parts.join(''), cfg);
	}

	/**
	 * Devices of the child without the ones hidden in the settings (by object key or name)
	 *
	 * @param {typeof DEFAULTS} cfg settings
	 * @returns {string[]} device keys
	 */
	_shownDevices(cfg) {
		const hide = splitList(cfg.hideDevices).map(x => x.toLowerCase());
		if (!hide.length) {
			return this._devices;
		}
		return this._devices.filter(
			d => !hide.includes(d.toLowerCase()) && !hide.includes(String(this.dv(d, 'name') || '').toLowerCase()),
		);
	}

	/** @param {typeof DEFAULTS & {follow: boolean}} cfg settings */
	_applyColors(cfg) {
		let bg;
		let text;
		let accent;
		let bar;
		let warn = DEFAULTS.warnColor;
		let err = DEFAULTS.errColor;
		if (cfg.follow) {
			bg = 'transparent';
			text = 'var(--iob-text, currentColor)';
			accent = 'var(--iob-primary, #1976d2)';
			bar = 'var(--iob-primary, #1976d2)';
		} else if (cfg.theme === 'custom') {
			({
				bgColor: bg,
				textColor: text,
				accentColor: accent,
				barColor: bar,
				warnColor: warn,
				errColor: err,
			} = cfg);
		} else if (cfg.theme === 'light') {
			bg = '#ffffff';
			text = '#1b1b1b';
			accent = DEFAULTS.accentColor;
			bar = DEFAULTS.barColor;
		} else {
			bg = DEFAULTS.bgColor;
			text = DEFAULTS.textColor;
			accent = DEFAULTS.accentColor;
			bar = DEFAULTS.barColor;
		}
		const accentHex = cfg.follow ? (this.theme && this.theme.primary) || '#1976d2' : accent;
		this.style.setProperty('--fl-bg', bg);
		// the PIN dialog needs a solid background, also when the widget itself is transparent
		this.style.setProperty('--fl-solid', bg === 'transparent' ? 'var(--iob-paper, #fff)' : bg);
		this.style.setProperty('--fl-text', text);
		this.style.setProperty('--fl-accent', accent);
		this.style.setProperty('--fl-bar', bar);
		// warning (limit reached) and error (lock, blocked): the colors of the visualization or the own ones
		this.style.setProperty('--fl-warn', cfg.follow ? `var(--iob-warning, ${warn})` : warn);
		this.style.setProperty('--fl-err', cfg.follow ? `var(--iob-error, ${err})` : err);
		this.style.setProperty('--fl-on-warn', cfg.follow || !isDark(warn) ? '#1f1400' : '#fff');
		this.style.setProperty('--fl-on-err', cfg.follow || isDark(err) ? '#fff' : '#111');
		this.style.setProperty('--fl-on-accent', isDark(accentHex) ? '#fff' : '#111');
		this.style.setProperty('--fl-track', `color-mix(in srgb, ${text} 14%, transparent)`);
		this.style.setProperty('--fl-card', `color-mix(in srgb, ${text} 7%, transparent)`);
		this.style.setProperty('--fl-line', `color-mix(in srgb, ${text} 25%, transparent)`);
		this.style.setProperty('--fl-scale', String(Math.min(2, Math.max(0.5, cfg.fontScale / 100))));
	}

	/** @param {string} bell HTML of the bell button, empty if none */
	_header(bell) {
		const t = this.t;
		// first name only: givenName from Google, else the first word of the display name
		const full = String(this.cv('name') || this.child.split('.').pop());
		const name =
			String(this.cv('givenName') || full)
				.trim()
				.split(/\s+/)[0] || full;
		const initials = name
			.split(/[\s-]+/)
			.filter(Boolean)
			.slice(0, 2)
			.map(p => p[0].toUpperCase())
			.join('');
		const subs = [];
		const bd = String(this.cv('birthday') || '');
		const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bd);
		if (m) {
			const now = new Date();
			let age = now.getFullYear() - Number(m[1]);
			if (
				now.getMonth() + 1 < Number(m[2]) ||
				(now.getMonth() + 1 === Number(m[2]) && now.getDate() < Number(m[3]))
			) {
				age--;
			}
			subs.push(`${age} ${t.years}`);
		}
		const place = this.cv('location.placeName');
		place && subs.push(String(place));
		// with the device list shown, every device has its own battery: no ambiguous child battery here.
		// Without it, show the battery of the device that provided the location, with its name.
		const bat = this.cfg.showDevices ? null : this.cv('location.battery');
		const src = String(this.cv('location.sourceDevice') || '');
		const batTitle = src ? ` title="${esc(src)}"` : '';
		const batLabel = src ? `<span class="bsrc">${esc(src)} · </span>` : '';
		// tap the avatar or the time of the last update: the adapter reads everything again
		const last = Number(this.val(`${this.inst}.info.lastUpdate`));
		const busy = this._refreshing ? ' busy' : '';
		const tip = ` title="${esc(t.refresh)}"`;
		const upd =
			last > 0
				? `<button class="upd${busy}" data-cmd="refresh"${tip}>↻ ${esc(this._ago(last, true))}</button>`
				: '';
		return `<div class="head"><button class="avatar${busy}" data-cmd="refresh"${tip}>${esc(initials)}</button><div class="n"><div class="name">${esc(name)}</div>${
			subs.length ? `<div class="sub">${esc(subs.join(' · '))}</div>` : ''
		}${upd}</div>${typeof bat === 'number' ? `<span class="bat"${batTitle}>${ICON.battery}${batLabel}<span class="pct">${bat} %</span></span>` : ''}${bell}</div>`;
	}

	/** @returns {FlRequest[]} open requests of the child, without those just answered */
	_requestList() {
		const list = parse(this.cv('requests.json'), []);
		const ids = new Set();
		const out = [];
		for (const r of Array.isArray(list) ? list : []) {
			if (r && r.id) {
				ids.add(r.id);
				const hidden = this._reqHidden.get(r.id);
				// answered here: hidden until Google no longer lists it (at most 10 minutes)
				if (!hidden || Date.now() - hidden > 600000) {
					out.push(r);
				}
			}
		}
		for (const id of [...this._reqHidden.keys()]) {
			ids.has(id) || this._reqHidden.delete(id);
		}
		return out;
	}

	/**
	 * @param {FlRequest[]} list open requests
	 * @returns {string} bell button with the number of open requests
	 */
	_bell(list) {
		const n = list.length;
		return `<button class="bell${n ? ' has' : ''}" data-cmd="bell" title="${esc(this.t.requests)}">${ICON.bell}${
			n ? `<span class="cnt">${n}</span>` : ''
		}</button>`;
	}

	/**
	 * @param {unknown} ts time in ms
	 * @returns {string} HH:MM today, else weekday and HH:MM
	 */
	_when(ts) {
		const d = new Date(Number(ts));
		if (!Number.isFinite(d.getTime())) {
			return '';
		}
		if (d.toDateString() === new Date().toDateString()) {
			return clock(ts);
		}
		return `${d.toLocaleDateString(this.systemLang || undefined, { weekday: 'short' })} ${clock(ts)}`;
	}

	/**
	 * @param {FlRequest[]} list open requests
	 * @param {boolean} readOnly without the buttons to answer
	 * @returns {string} the requests with approve and deny
	 */
	_requestPanel(list, readOnly) {
		const t = this.t;
		const full = String(this.cv('givenName') || this.cv('name') || '');
		const who = full.trim().split(/\s+/)[0] || full;
		if (!list.length) {
			return `<div class="sec"><div class="ttl">${esc(t.requests)}</div><div class="sub">${esc(t.noRequests)}</div></div>`;
		}
		const rows = list.map(r => {
			const img = r.icon
				? `<img src="${esc(r.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
				: '<span class="noimg"></span>';
			const meta = [r.detail, this._when(r.time), r.expires ? `${t.expires} ${this._when(r.expires)}` : '']
				.filter(Boolean)
				.join(' · ');
			const deny = this._fx(`req|${r.id}|deny`, esc(t.deny));
			const approve = this._fx(`req|${r.id}|approve`, esc(t.approve));
			const btns = readOnly
				? ''
				: r.canAnswer
					? `<div class="btns row"><button class="err ${deny.cls}" data-cmd="reqDeny" data-id="${esc(r.id)}">${deny.label}</button><button class="pri ${approve.cls}" data-cmd="reqApprove" data-id="${esc(r.id)}">${approve.label}</button></div>`
					: `<div class="btns sub">${esc(t.answerInApp)}</div>`;
			return `<div class="req">${img}<div class="what"><div>${esc(who)} ${esc(t.wants)} <b>${esc(r.name || r.title)}</b></div><div class="sub">${esc(meta)}</div></div>${btns}</div>`;
		});
		return `<div class="sec"><div class="ttl">${esc(t.requests)}</div>${rows.join('')}</div>`;
	}

	_screenTime() {
		const t = this.t;
		const total = Number(this.cv('screenTimeToday')) || 0;
		// the limit counts per device over Google's usage day (e.g. 6:00 to 6:00), not per calendar day:
		// show the device that is closest to its limit
		let limit = 0;
		let left = null;
		let pctMax = 0;
		for (const d of this._shownDevices(this.cfg)) {
			const dl = Number(this.dv(d, 'dailyLimit')) || 0;
			if (this.dv(d, 'dailyLimitEnabled') === true && dl > 0) {
				limit = Math.max(limit, dl);
				const r = this.dv(d, 'remaining');
				if (typeof r === 'number') {
					left = left === null ? r : Math.min(left, r);
				}
				pctMax = Math.max(pctMax, this._limitUsed(d, dl) / dl);
			}
		}
		let html = `<div class="sec"><div class="ttl">${esc(t.screenTime)}</div><div class="big">${hm(total)}<small>${esc(t.h)}</small></div>`;
		if (limit) {
			const pct = Math.min(100, pctMax * 100);
			html += `<div class="bar${pctMax >= 1 || left === 0 ? ' over' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div><div class="sub">${esc(t.limit)} ${hm(limit)} ${esc(t.h)} ${esc(t.perDevice)}${
				left !== null ? ` · ${hm(left)} ${esc(t.left)}` : ''
			}</div>`;
		} else {
			html += `<div class="sub">${esc(t.noLimit)}</div>`;
		}
		return `${html}</div>`;
	}

	/** @returns {string} screen time of the last 7 days as bars, today on the right */
	_week() {
		const t = this.t;
		const days = parse(this.cv('history.week'), []).filter(d => d && typeof d.date === 'string');
		if (!days.length) {
			return '';
		}
		const max = Math.max(1, ...days.map(d => Number(d.minutes) || 0));
		const lang = this.systemLang || undefined;
		const cols = days.map((d, i) => {
			const min = Number(d.minutes) || 0;
			const date = new Date(`${d.date}T12:00:00`);
			const day = date.toLocaleDateString(lang, { weekday: 'short' }).replace(/\.$/, '');
			const tip = `${date.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'numeric' })}: ${hm(min)} ${t.h}`;
			const h = min ? Math.max(4, (min / max) * 100) : 0;
			// the time above every bar: a tooltip alone does not work on touch screens
			return `<div class="wd${i === days.length - 1 ? ' today' : ''}" title="${esc(tip)}"><b class="wv">${min ? hm(min) : '–'}</b><div class="wb"><i style="height:${h.toFixed(1)}%"></i></div><span>${esc(day)}</span></div>`;
		});
		// the same numbers as the states: average of the 7 days before today, yesterday
		const avg = Number(this.cv('history.average7')) || 0;
		const yesterday = Number(this.cv('history.yesterday')) || 0;
		return `<div class="sec"><div class="ttl">${esc(t.week)}</div><div class="week">${cols.join('')}</div><div class="sub">${esc(t.avg)} ${hm(avg)} · ${esc(t.yesterday)} ${hm(yesterday)} ${esc(t.h)}</div></div>`;
	}

	/**
	 * Minutes that count against the daily limit of a device: Google's own counter for the usage day,
	 * which leaves out always allowed apps. Falls back to the calendar day screen time.
	 *
	 * @param {string} d device key
	 * @param {number} limit daily limit in minutes
	 * @returns {number} minutes
	 */
	_limitUsed(d, limit) {
		const used = this.dv(d, 'usedToday');
		if (typeof used === 'number') {
			return used;
		}
		const r = this.dv(d, 'remaining');
		return typeof r === 'number' ? Math.max(0, limit - r) : Number(this.dv(d, 'screenTimeToday')) || 0;
	}

	/** @param {typeof DEFAULTS} cfg settings */
	_deviceList(cfg) {
		const t = this.t;
		const steps = bonusSteps(cfg.bonusSteps);
		const rows = this._shownDevices(cfg).map(d => {
			const name = String(this.dv(d, 'name') || d.replace(/_/g, ' '));
			const icon = /tab|pad/i.test(name) ? ICON.tablet : ICON.phone;
			const used = Number(this.dv(d, 'screenTimeToday')) || 0;
			const limitOn = this.dv(d, 'dailyLimitEnabled') === true;
			const limit = Number(this.dv(d, 'dailyLimit')) || 0;
			const bonus = Number(this.dv(d, 'bonusRemaining')) || 0;
			const pend = this._pending.get(`lock|${d}`);
			const lockedState = this.dv(d, 'locked') === true;
			const locked =
				pend && Date.now() - pend.at < 20000 && pend.value !== lockedState ? pend.value : lockedState;
			const bat = this.dv(d, 'battery');
			const chips = [];
			locked && chips.push(`<span class="chip err">${ICON.lock} ${esc(t.locked)}</span>`);
			this.dv(d, 'dailyLimitReached') === true && chips.push(`<span class="chip warn">${esc(t.reached)}</span>`);
			bonus > 0 && chips.push(`<span class="chip ok">${esc(t.bonus)} ${hm(bonus)}</span>`);
			const start = Number(this.dv(d, 'usageDayStart'));
			// Google's usage day (e.g. 6:00 to 6:00) as a tooltip: it explains why the limit counter differs
			const from =
				start > 0
					? ` title="${esc(t.limitDay)} ${esc(new Date(start).toLocaleTimeString(this.systemLang || undefined, { hour: '2-digit', minute: '2-digit' }))}"`
					: '';
			let html = `<div class="dev"${from}><div class="row">${icon}<span class="grow">${esc(name)}</span>${chips.join('')}${
				typeof bat === 'number' ? `<span class="bat sub">${ICON.battery}${bat} %</span>` : ''
			}</div>`;
			if (limitOn && limit > 0) {
				const r = this.dv(d, 'remaining');
				const counted = this._limitUsed(d, limit);
				const over = counted >= limit || r === 0;
				html += `<div class="bar${over ? ' over' : ''}"><i style="width:${over ? 100 : Math.min(100, (counted / limit) * 100).toFixed(1)}%"></i></div><div class="sub lr"><span>${hm(counted)} / ${hm(limit)} ${esc(t.h)}</span>${
					typeof r === 'number' ? `<span>${hm(r)} ${esc(t.left)}</span>` : ''
				}</div>`;
			} else {
				html += `<div class="sub">${hm(used)} ${esc(t.h)} · ${esc(t.noLimit)}</div>`;
			}
			if (cfg.showControl) {
				// row 1: lock and today's limit, row 2: the bonus steps side by side
				html += `<div class="ctl1">${
					locked
						? `<button class="pri" data-cmd="lock" data-dev="${esc(d)}" data-val="0">${esc(t.unlock)}</button>`
						: `<button class="lockb" data-cmd="lock" data-dev="${esc(d)}" data-val="1">${ICON.lock} ${esc(t.lock)}</button>`
				}${limitOn ? this._dayLimit(d, limit) : ''}${
					String(this.dv(d, 'capabilities') || '').includes('capabilityRing')
						? this._fxButton(
								`ring|${d}`,
								`${ICON.ring} ${esc(t.ring)}`,
								`data-cmd="ring" data-dev="${esc(d)}"`,
							)
						: ''
				}${
					bonus > 0 || this._flash.key === `endBonus|${d}`
						? this._fxButton(`endBonus|${d}`, esc(t.endBonus), `data-cmd="endBonus" data-dev="${esc(d)}"`)
						: ''
				}</div><div class="bon"><span class="lbl">${esc(t.bonus)}</span>${steps
					.map(b => {
						const fx = this._fx(`bonus|${d}|${b}`, `+${b}`);
						return `<button class="${fx.cls}" data-cmd="bonus" data-dev="${esc(d)}" data-val="${b}" title="+${b} ${esc(t.min)}">${fx.label}</button>`;
					})
					.join('')}</div>`;
			}
			return `${html}</div>`;
		});
		return `<div class="sec"><div class="ttl">${esc(t.devices)}</div>${rows.join('')}</div>`;
	}

	/**
	 * Select for the daily limit of today of one device
	 *
	 * @param {string} d device key
	 * @param {number} limit current limit of today in minutes
	 * @returns {string} html
	 */
	_dayLimit(d, limit) {
		const pend = this._pending.get(`day|${d}`);
		const cur = pend && Date.now() - pend.at < 60000 && pend.value !== limit ? pend.value : limit;
		const opts = [...new Set([...LIMITS, cur])]
			.filter(m => m > 0)
			.sort((a, b) => a - b)
			.map(m => `<option value="${m}"${m === cur ? ' selected' : ''}>${hm(m)} ${esc(this.t.h)}</option>`)
			.join('');
		return `<select class="day" data-cmd="dayLimit" data-dev="${esc(d)}" title="${esc(this.t.limitToday)}">${opts}</select>`;
	}

	/** @param {typeof DEFAULTS} cfg settings */
	/**
	 * @param {typeof DEFAULTS} cfg settings
	 * @param {{icon?: string}} a app entry
	 * @returns {string} icon of the app (loaded from Google), an empty square if it has none, or nothing
	 */
	_appIcon(cfg, a) {
		if (!cfg.appIcons) {
			return '';
		}
		return a.icon && /^https:\/\//.test(a.icon)
			? `<img class="aic" src="${esc(a.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
			: '<span class="aic"></span>';
	}

	_topApps(cfg) {
		const t = this.t;
		const list = parse(this.cv('appsToday'), [])
			.filter(a => a && Number(a.minutes) > 0)
			.sort((a, b) => b.minutes - a.minutes)
			.slice(0, Math.max(1, cfg.topAppsCount));
		if (!list.length) {
			return `<div class="sec"><div class="ttl">${esc(t.topApps)}</div><div class="sub">${esc(t.noApps)}</div></div>`;
		}
		const max = list[0].minutes || 1;
		return `<div class="sec"><div class="ttl">${esc(t.topApps)}</div>${list
			.map(
				a =>
					`<div class="app"><span class="an">${this._appIcon(cfg, a)}<span class="nm">${esc(a.name || a.app)}</span></span><span class="sub">${hm(a.minutes)}</span><div class="bar"><i style="width:${((a.minutes / max) * 100).toFixed(1)}%"></i></div></div>`,
			)
			.join('')}</div>`;
	}

	/**
	 * @param {typeof DEFAULTS} cfg settings
	 * @returns {string} the last notifications about the child (arrived, left, new app, …)
	 */
	_notifications(cfg) {
		const t = this.t;
		const list = parse(this.cv('notifications'), [])
			.filter(n => n && n.title && Number.isFinite(Number(n.time)))
			.slice(0, Math.max(1, Math.min(50, Number(cfg.notificationsCount) || 5)));
		if (!list.length) {
			return `<div class="sec"><div class="ttl">${esc(t.notifications)}</div><div class="sub">${esc(t.noNotifications)}</div></div>`;
		}
		const lang = this.systemLang || undefined;
		const when = ts => {
			const d = new Date(Number(ts));
			return d.toDateString() === new Date().toDateString()
				? clock(ts)
				: `${d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' })} ${clock(ts)}`;
		};
		return `<div class="sec"><div class="ttl">${esc(t.notifications)}</div><div class="ntfs">${list
			.map(n => {
				// Google's text often only repeats the time ("Dec 21 at 07:40")
				const text = n.text && !String(n.text).includes(clock(n.time)) ? n.text : '';
				return `<span class="sub nt">${esc(when(n.time))}</span><span class="nx">${esc(n.title)}${text ? `<span class="sub"> · ${esc(text)}</span>` : ''}</span>`;
			})
			.join('')}</div></div>`;
	}

	_schedule() {
		const t = this.t;
		const line = (icon, label, prefix) => {
			const on = this.cv(`today.${prefix}EnabledToday`) === true;
			const start = this.cv(`today.${prefix}Start`);
			const end = this.cv(`today.${prefix}End`);
			const active = this.cv(`today.${prefix}Active`) === true;
			const when = on && start ? `${clock(start)}–${clock(end)}` : t.off;
			return `<div class="sched">${icon}<span class="grow">${esc(label)}</span><span class="sub">${esc(when)}</span>${
				active ? `<span class="chip warn">${esc(t.now)}</span>` : ''
			}</div>`;
		};
		const next = this.cv('today.nextRestrictionStart');
		const nextText =
			typeof next === 'number' && next > 0
				? `${t.next}: ${new Date(next).toDateString() === new Date().toDateString() ? '' : `${new Date(next).toLocaleDateString(this.systemLang, { weekday: 'short' })} `}${clock(next)}`
				: t.noRestriction;
		return `<div class="sec">${line(ICON.moon, t.bedtime, 'bedtime')}${line(ICON.school, t.schoolTime, 'schoolTime')}<div class="sub">${esc(nextText)}</div></div>`;
	}

	/** @param {typeof DEFAULTS} cfg settings */
	_mapBlock(cfg) {
		const t = this.t;
		const lat = Number(this.cv('location.latitude'));
		const lon = Number(this.cv('location.longitude'));
		if (!Number.isFinite(lat) || !Number.isFinite(lon) || (!lat && !lon)) {
			return `<div class="sec"><div class="ttl">${esc(t.location)}</div><div class="sub">${esc(t.noLocation)}</div></div>`;
		}
		const ts = Number(this.cv('location.timestamp'));
		const age = ts ? this._ago(ts) : '';
		const addr = String(this.cv('location.placeName') || this.cv('location.address') || '');
		const link = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${cfg.mapZoom}/${lat}/${lon}`;
		return `<div class="sec"><div class="ttl">${esc(t.location)}</div><div class="map" id="map" style="height:${Math.round(cfg.mapHeight)}px"></div><div class="row sub">${ICON.pin}<span class="grow">${esc(addr)}${age ? ` · ${esc(age)}` : ''}</span><a href="${esc(link)}" target="_blank" rel="noopener">${esc(t.openMap)}</a></div></div>`;
	}

	/**
	 * @param {number} ts time in ms
	 * @param {boolean} [hours] whole hours from 60 minutes on ("2 h" instead of "2:05 h")
	 * @returns {string} e.g. "vor 5 min" / "5 min ago"
	 */
	_ago(ts, hours) {
		const min = Math.max(0, Math.round((Date.now() - ts) / 60000));
		if (min < 1) {
			return this.t.justNow;
		}
		const text =
			min < 60
				? `${min} ${this.t.min}`
				: min < 1440
					? `${hours ? Math.floor(min / 60) : hm(min)} ${this.t.h}`
					: new Date(ts).toLocaleDateString(this.systemLang);
		if (min >= 1440) {
			return text;
		}
		return this.t.ago.replace('{t}', text);
	}

	/** @param {typeof DEFAULTS} cfg settings */
	_apps(cfg) {
		const t = this.t;
		const devs = this._shownDevices(cfg);
		if (this._appDevice && !devs.includes(this._appDevice)) {
			this._appDevice = '';
		}
		// all apps of the child: merged from the lists of the devices. A device filter only hides apps
		// that are not installed on that device; the row still names every device the app is on, because
		// a change applies to the whole child.
		const apps = new Map();
		for (const d of devs) {
			for (const a of parse(this.dv(d, 'apps'), [])) {
				if (!a || !a.app) {
					continue;
				}
				const minutes = Number(a.minutesToday) || 0;
				const prev = apps.get(a.app);
				if (prev) {
					prev.minutesAll += minutes;
					prev.byDevice[d] = minutes;
					prev.on.push(d);
				} else {
					apps.set(a.app, { ...a, minutesAll: minutes, byDevice: { [d]: minutes }, on: [d] });
				}
			}
		}
		for (const [key, a] of apps) {
			if (this._appDevice && !a.on.includes(this._appDevice)) {
				apps.delete(key);
			} else {
				a.minutesToday = this._appDevice ? a.byDevice[this._appDevice] || 0 : a.minutesAll;
			}
		}
		const q = this._appSearch.trim().toLowerCase();
		const list = [...apps.values()]
			.filter(a => !q || String(a.name).toLowerCase().includes(q) || a.app.toLowerCase().includes(q))
			.sort((a, b) => {
				const byName = String(a.name || a.app).localeCompare(
					String(b.name || b.app),
					this.systemLang || undefined,
					{
						sensitivity: 'base',
					},
				);
				if (this._appSort === 'status') {
					return (b.blocked === true) - (a.blocked === true) || byName;
				}
				if (this._appSort === 'limit') {
					// most allowed first: always allowed, no own limit, own limits from long to short, blocked last
					const rank = x =>
						x.blocked === true
							? -1
							: x.alwaysAllowed
								? 1e9
								: typeof x.dailyLimit === 'number'
									? x.dailyLimit
									: 1e8;
					return rank(b) - rank(a) || byName;
				}
				return byName;
			});
		const devName = d => String(this.dv(d, 'name') || d.replace(/_/g, ' '));
		const rows = list.map(a => {
			const pb = this._pending.get(`blk|${a.app}`);
			const blocked = pb && Date.now() - pb.at < 60000 && pb.value !== a.blocked ? pb.value : a.blocked === true;
			const pl = this._pending.get(`lim|${a.app}`);
			// -2 = always allowed (does not count, stays usable when the daily limit is used up),
			// -1 = no own limit (counts against the daily limit), >= 0 = own limit in minutes
			const limit =
				pl && Date.now() - pl.at < 60000
					? pl.value
					: a.alwaysAllowed
						? -2
						: typeof a.dailyLimit === 'number'
							? a.dailyLimit
							: -1;
			const key = this._appKeys.get(a.app);
			const dis = key ? '' : ' disabled';
			const opts = [
				`<option value="-2"${limit === -2 ? ' selected' : ''}>${esc(t.unlimited)}</option>`,
				`<option value="-1"${limit === -1 ? ' selected' : ''}>${esc(t.noOwnLimit)}</option>`,
			]
				.concat(
					[...new Set([...LIMITS, ...(limit >= 0 ? [limit] : [])])]
						.sort((x, y) => x - y)
						.map(
							m => `<option value="${m}"${m === limit ? ' selected' : ''}>${hm(m)} ${esc(t.h)}</option>`,
						),
				)
				.join('');
			const sub = [];
			a.minutesToday && sub.push(`${hm(a.minutesToday)} ${t.h}`);
			devs.length > 1 && sub.push(a.on.map(devName).join(', '));
			return `<div class="ai"><span class="an" title="${esc(a.app)}">${this._appIcon(cfg, a)}<span class="nm">${esc(a.name || a.app)}</span></span>${
				cfg.readOnly
					? `<span class="ctl"><span class="chip ${blocked ? 'err' : 'ok'}">${esc(blocked ? t.blocked : t.allowed)}</span>${
							limit >= 0 ? `<span class="sub">${hm(limit)} ${esc(t.h)}</span>` : ''
						}</span>`
					: `<span class="ctl"><span class="tgw ${blocked ? 'blk' : 'on'}"><select class="tg ${blocked ? 'blk' : 'on'}" data-cmd="block" data-app="${esc(a.app)}"${dis}><option value="0"${blocked ? '' : ' selected'}>${esc(t.allowed)}</option><option value="1"${blocked ? ' selected' : ''}>${esc(t.blocked)}</option></select></span><select data-cmd="limit" data-app="${esc(a.app)}"${dis || (blocked ? ' disabled' : '')}>${opts}</select></span>`
			}${sub.length ? `<span class="sub">${esc(sub.join(' · '))}</span>` : ''}</div>`;
		});
		const devSel =
			devs.length > 1
				? `<select data-cmd="appDevice"><option value="">${esc(t.allDevices)}</option>${devs
						.map(
							d =>
								`<option value="${esc(d)}"${d === this._appDevice ? ' selected' : ''}>${esc(devName(d))}</option>`,
						)
						.join('')}</select>`
				: '';
		return `<div class="sec"><div class="ttl">${esc(t.apps)} (${list.length})</div><div class="tools">${devSel}<select data-cmd="appSort">${[
			'name',
			'limit',
			'status',
		]
			.map(
				k =>
					`<option value="${k}"${k === this._appSort ? ' selected' : ''}>${esc(t[`sort${k[0].toUpperCase()}${k.slice(1)}`])}</option>`,
			)
			.join(
				'',
			)}</select><input type="search" data-cmd="search" placeholder="${esc(t.search)}" value="${esc(this._appSearch)}"></div><div class="note">${esc(t.appliesTo)}${
			devs.length > 1 ? `: ${esc(devs.map(devName).join(', '))}` : ''
		}</div><div class="list" style="max-height:${Math.round(cfg.appsHeight)}px">${rows.join('')}</div></div>`;
	}

	/**
	 * Puts the HTML into the shadow root; keeps the map and the focus of the search field
	 *
	 * @param {string} body inner HTML
	 * @param {typeof DEFAULTS & {follow: boolean}} cfg settings
	 */
	_paint(body, cfg) {
		const root = this.shadowRoot;
		if (!root.querySelector('style')) {
			const style = document.createElement('style');
			style.textContent = `${leafletCss}\n${STYLE}`;
			root.appendChild(style);
		}
		const html = `<div class="wrap${this.editMode ? ' edit' : ''}${cfg.compact ? ' compact' : ''}">${body}</div>`;
		if (html === this._lastHtml) {
			return;
		}
		this._lastHtml = html;
		const active = root.activeElement;
		const searchFocused = active && active.dataset && active.dataset.cmd === 'search';
		const caret = searchFocused ? active.selectionStart : 0;
		const listEl = root.querySelector('.list');
		const listScroll = listEl ? listEl.scrollTop : 0;
		const oldWrap = root.querySelector('.wrap');
		// the map element survives re-rendering, Leaflet keeps its state
		const mapEl = this._mapEl;
		mapEl && mapEl.remove();
		oldWrap && oldWrap.remove();
		const tpl = document.createElement('template');
		tpl.innerHTML = html;
		root.appendChild(tpl.content);
		const wrap = root.querySelector('.wrap');
		this._bind(wrap);
		const listNew = root.querySelector('.list');
		listNew && (listNew.scrollTop = listScroll);
		const pinInput = root.querySelector('input[data-cmd="pin"]');
		if (pinInput) {
			pinInput.value = this._pinVal;
			pinInput.focus();
		}
		if (searchFocused) {
			const input = root.querySelector('input[data-cmd="search"]');
			if (input) {
				input.focus();
				input.setSelectionRange(caret, caret);
			}
		}
		this._placeMap(cfg);
		this._ro && wrap && this._ro.observe(wrap);
		this._fit();
	}

	/** @param {typeof DEFAULTS} cfg settings */
	_placeMap(cfg) {
		const slot = this.shadowRoot.getElementById('map');
		if (!slot) {
			this._removeMap();
			return;
		}
		const lat = Number(this.cv('location.latitude'));
		const lon = Number(this.cv('location.longitude'));
		if (!this._mapEl) {
			this._mapEl = document.createElement('div');
			this._mapEl.style.width = '100%';
			this._mapEl.style.height = '100%';
		}
		slot.appendChild(this._mapEl);
		const color = this._markerColor();
		if (!this._map) {
			this._map = Leaflet.map(this._mapEl, {
				zoomControl: true,
				attributionControl: true,
				dragging: !this.editMode,
				scrollWheelZoom: false,
			});
			Leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
				maxZoom: 19,
				attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
			}).addTo(this._map);
			this._marker = Leaflet.circleMarker([lat, lon], {
				radius: 9,
				weight: 3,
				color: '#fff',
				fillColor: color,
				fillOpacity: 1,
			}).addTo(this._map);
			this._map.setView([lat, lon], cfg.mapZoom);
			// The map may be created while its box has no size yet (first layout, autoHeight, zoom):
			// Leaflet then sizes the SVG layer of the marker to 0 and the marker stays invisible.
			// Whenever the box gets a real size, measure again and redraw the view.
			if (typeof ResizeObserver !== 'undefined') {
				this._mapRo = new ResizeObserver(() => this._refreshMap());
				this._mapRo.observe(this._mapEl);
			}
		} else if (this._mapPos !== `${lat},${lon},${cfg.mapZoom}`) {
			this._marker.setLatLng([lat, lon]);
			this._map.setView([lat, lon], cfg.mapZoom);
		}
		this._marker.setStyle({ fillColor: color });
		this._mapPos = `${lat},${lon},${cfg.mapZoom}`;
		this._mapView = { center: [lat, lon], zoom: cfg.mapZoom };
		setTimeout(() => this._refreshMap(), 0);
	}

	/** Re-measures the map and redraws view and marker once its box has a size */
	_refreshMap() {
		const map = this._map;
		const el = this._mapEl;
		if (!map || !el || !el.isConnected || !el.clientWidth || !el.clientHeight) {
			return;
		}
		const size = `${el.clientWidth}x${el.clientHeight}`;
		if (size === this._mapSize) {
			return;
		}
		this._mapSize = size;
		map.invalidateSize({ pan: false });
		const view = this._mapView;
		view && map.setView(view.center, view.zoom, { reset: true });
	}

	/** @returns {string} fill color of the marker: a real color, SVG attributes take no CSS variables */
	_markerColor() {
		const cfg = this.cfg;
		if (cfg.follow) {
			return (this.theme && this.theme.primary) || '#1976d2';
		}
		return cfg.theme === 'custom' ? cfg.accentColor : DEFAULTS.accentColor;
	}

	/** @param {HTMLElement} wrap the content */
	_bind(wrap) {
		if (!wrap) {
			return;
		}
		/** @param {HTMLElement} btn the button whose command is carried out */
		const act = btn => {
			if (btn.disabled || this.editMode || !btn.isConnected) {
				return;
			}
			// one tap, one action: the pointerup fallback below and the click must not both act
			const key = JSON.stringify(btn.dataset);
			if (this._actKey === key && Date.now() - this._actAt < 400) {
				return;
			}
			this._actKey = key;
			this._actAt = Date.now();
			const { cmd, dev, val } = btn.dataset;
			const base = `${this.child}.devices.${dev}`;
			if (cmd === 'lock') {
				void this._send(`${base}.locked`, val === '1', `lock|${dev}`);
			} else if (cmd === 'bonus') {
				void this._send(`${base}.addBonus`, Number(val), undefined, `bonus|${dev}|${val}`);
			} else if (cmd === 'endBonus') {
				void this._send(`${base}.cancelBonus`, true, undefined, `endBonus|${dev}`);
			} else if (cmd === 'ring') {
				void this._send(`${base}.ring`, true, undefined, `ring|${dev}`);
			} else if (cmd === 'refresh') {
				void this._refresh();
			} else if (cmd === 'pinOk') {
				void this._pinSubmit();
			} else if (cmd === 'pinCancel') {
				this._pinClose(false);
			} else if (cmd === 'pinLock') {
				this._unlockUntil = 0;
				this.render();
			} else if (cmd === 'pinOpen') {
				void this._unlock();
			} else if (cmd === 'fold') {
				const blk = btn.dataset.blk || '';
				this._open.has(blk) ? this._open.delete(blk) : this._open.add(blk);
				this.render();
			} else if (cmd === 'bell') {
				this._reqOpen = !this._reqOpen;
				this.render();
			} else if (cmd === 'reqApprove' || cmd === 'reqDeny') {
				const id = btn.dataset.id || '';
				const which = cmd === 'reqApprove' ? 'approve' : 'deny';
				void this._send(`${this.child}.requests.${which}`, id, undefined, `req|${id}|${which}`).then(ok => {
					if (ok) {
						// keep the green button for a moment, then hide the answered request
						setTimeout(() => {
							this._reqHidden.set(id, Date.now());
							this.render();
						}, 1200);
					}
				});
			}
		};
		wrap.addEventListener('click', e => {
			const btn = e.target instanceof Element ? e.target.closest('button[data-cmd]') : null;
			if (btn) {
				act(btn);
			}
		});
		// Hosts like AURA shrink the tile a little while it is pressed: a button at the edge then moves away under
		// the finger and the browser sends no click for it. A short tap that started on a button counts for it.
		wrap.addEventListener('pointerdown', e => {
			const btn = e.target instanceof Element ? e.target.closest('button[data-cmd]') : null;
			if (!btn) {
				return;
			}
			const x = e.clientX;
			const y = e.clientY;
			const start = Date.now();
			window.addEventListener(
				'pointerup',
				u => {
					// touch keeps the pointer captured on the button: ask what is really under the finger now
					const under = this.shadowRoot && this.shadowRoot.elementFromPoint(u.clientX, u.clientY);
					const onBtn = !!under && btn.contains(under);
					if (!onBtn && Date.now() - start < 800 && Math.hypot(u.clientX - x, u.clientY - y) < 12) {
						act(btn);
					}
				},
				{ once: true },
			);
		});
		wrap.addEventListener('change', e => {
			const el = e.target;
			if (!(el instanceof HTMLSelectElement) || this.editMode) {
				return;
			}
			if (el.dataset.cmd === 'dayLimit') {
				const dev = el.dataset.dev;
				void this._send(`${this.child}.devices.${dev}.dailyLimit`, Number(el.value), `day|${dev}`);
			} else if (el.dataset.cmd === 'appDevice') {
				this._appDevice = el.value;
				this.render();
			} else if (el.dataset.cmd === 'appSort') {
				this._appSort = el.value;
				this.render();
			} else if (el.dataset.cmd === 'block') {
				const app = el.dataset.app || '';
				const key = this._appKeys.get(app);
				key && void this._send(`${this.child}.apps.${key}.blocked`, el.value === '1', `blk|${app}`);
			} else if (el.dataset.cmd === 'limit') {
				const key = this._appKeys.get(el.dataset.app);
				const minutes = Number(el.value);
				const base = `${this.child}.apps.${key}`;
				if (!key) {
					return;
				}
				if (minutes === -2) {
					const pendingKey = `lim|${el.dataset.app}`;
					this._pending.set(pendingKey, { value: -2, at: Date.now() });
					void this._send(`${base}.alwaysAllowed`, true).then(ok => {
						if (ok === false) {
							// PIN cancelled or write failed: show the real value again
							this._pending.delete(pendingKey);
							this._lastHtml = '';
							this.render();
						}
					});
				} else {
					// -1 clears every restriction of the app (also "always allowed"); a limit replaces it
					void this._send(`${base}.dailyLimit`, minutes, `lim|${el.dataset.app}`);
				}
			}
		});
		wrap.addEventListener('input', e => {
			const el = e.target;
			if (el instanceof HTMLInputElement && el.dataset.cmd === 'search') {
				this._appSearch = el.value;
				this.render();
			} else if (el instanceof HTMLInputElement && el.dataset.cmd === 'pin') {
				this._pinVal = el.value;
			}
		});
		wrap.addEventListener('keydown', e => {
			const el = e.target;
			if (el instanceof HTMLInputElement && el.dataset.cmd === 'pin') {
				if (e.key === 'Enter') {
					void this._pinSubmit();
				} else if (e.key === 'Escape') {
					this._pinClose(false);
				}
			}
		});
	}

	/**
	 * The host gives a fixed area (unless autoHeight): content that is higher is scaled down as a whole
	 * (min. 50 %) instead of showing a scroll bar. Only the app list scrolls inside.
	 */
	_fit() {
		const wrap = this.shadowRoot.querySelector('.wrap');
		if (!wrap) {
			return;
		}
		wrap.style.zoom = '';
		if (this.autoHeight) {
			return;
		}
		const avail = this.getBoundingClientRect().height;
		const need = wrap.scrollHeight;
		if (need > avail + 1 && avail > 20) {
			wrap.style.zoom = String(Math.max(0.5, avail / need));
		}
		this._mapSize = '';
		this._refreshMap();
	}

	connectedCallback() {
		super.connectedCallback && super.connectedCallback();
		if (!this._ro && typeof ResizeObserver !== 'undefined') {
			let timer = null;
			this._ro = new ResizeObserver(() => {
				clearTimeout(timer);
				timer = setTimeout(() => this._fit(), 50);
			});
		}
		this._ro && this._ro.observe(this);
		// devices appear or vanish rarely: look again every 15 minutes
		// "vor x min" of the last update goes on counting
		clearInterval(this._tick);
		this._tick = setInterval(() => this.render(), 60000);
		clearInterval(this._rediscover);
		this._rediscover = setInterval(() => {
			this._devicesFor = '';
			this._appKeysFor = '';
			void this._discover();
		}, 15 * 60000);
	}

	disconnectedCallback() {
		super.disconnectedCallback && super.disconnectedCallback();
		this._ro && this._ro.disconnect();
		clearInterval(this._rediscover);
		clearInterval(this._tick);
		clearTimeout(this._refreshTimer);
		clearTimeout(this._toastTimer);
		clearTimeout(this._flashTimer);
		clearTimeout(this._pinTimer);
		this._removeMap();
	}

	/** Removes the map and its observer */
	_removeMap() {
		this._mapRo && this._mapRo.disconnect();
		this._mapRo = null;
		this._map && this._map.remove();
		this._map = null;
		this._mapEl = null;
		this._mapSize = '';
	}
}

defineWebComponent('iob-familylink-child', FamilyLinkChild);
