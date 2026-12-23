/** Languages of ioBroker */
export type Language = 'en' | 'de' | 'ru' | 'pt' | 'nl' | 'fr' | 'it' | 'es' | 'pl' | 'uk' | 'zh-cn';

type Texts = Record<Language, string>;

/** Texts of info.loginStatus, {0} is replaced by a detail (number to choose, failed step) */
export const LOGIN_STATUS = {
	running: {
		en: 'Login running …',
		de: 'Anmeldung läuft …',
		ru: 'Выполняется вход …',
		pt: 'Login em andamento …',
		nl: 'Bezig met aanmelden …',
		fr: 'Connexion en cours …',
		it: 'Accesso in corso …',
		es: 'Iniciando sesión …',
		pl: 'Trwa logowanie …',
		uk: 'Виконується вхід …',
		'zh-cn': '正在登录 …',
	},
	phone: {
		en: 'Confirm the login on your phone {0}',
		de: 'Bitte die Anmeldung am Handy bestätigen {0}',
		ru: 'Подтвердите вход на телефоне {0}',
		pt: 'Confirme o login no seu telefone {0}',
		nl: 'Bevestig de aanmelding op je telefoon {0}',
		fr: 'Confirmez la connexion sur votre téléphone {0}',
		it: "Conferma l'accesso sul telefono {0}",
		es: 'Confirma el inicio de sesión en tu teléfono {0}',
		pl: 'Potwierdź logowanie na telefonie {0}',
		uk: 'Підтвердіть вхід на телефоні {0}',
		'zh-cn': '请在手机上确认登录 {0}',
	},
	code: {
		en: 'Google wants a security code (g.co/sc, SMS or authenticator app): enter it in the field below and press "Send code"',
		de: 'Google will einen Sicherheitscode (g.co/sc, SMS oder Authenticator-App): unten im Feld eingeben und „Code senden“ drücken',
		ru: 'Google запрашивает код безопасности (g.co/sc, SMS или приложение-аутентификатор): введите его в поле ниже и нажмите «Отправить код»',
		pt: 'O Google pede um código de segurança (g.co/sc, SMS ou app autenticador): digite-o no campo abaixo e pressione "Enviar código"',
		nl: 'Google vraagt een beveiligingscode (g.co/sc, sms of authenticator-app): vul deze hieronder in en druk op "Stuur code"',
		fr: "Google demande un code de sécurité (g.co/sc, SMS ou application d'authentification) : saisissez-le dans le champ ci-dessous et appuyez sur « Envoyer le code »",
		it: 'Google chiede un codice di sicurezza (g.co/sc, SMS o app di autenticazione): inseriscilo nel campo qui sotto e premi "Invia codice"',
		es: 'Google pide un código de seguridad (g.co/sc, SMS o app de autenticación): introdúcelo en el campo de abajo y pulsa "Enviar código"',
		pl: 'Google wymaga kodu bezpieczeństwa (g.co/sc, SMS lub aplikacja uwierzytelniająca): wpisz go w polu poniżej i naciśnij „Wyślij kod”',
		uk: 'Google запитує код безпеки (g.co/sc, SMS або застосунок-автентифікатор): введіть його в поле нижче й натисніть «Надіслати код»',
		'zh-cn': 'Google 需要安全码（g.co/sc、短信或身份验证器应用）：请在下方输入框中输入，然后按"发送代码"',
	},
	unknownPage: {
		en: 'Google shows an unexpected page (e.g. unknown e-mail). Look at the picture below and operate it by hand, or correct the settings.',
		de: 'Google zeigt eine unerwartete Seite (z. B. E-Mail unbekannt). Bild unten ansehen und selbst bedienen oder die Einstellungen korrigieren.',
		ru: 'Google показывает неожиданную страницу (например, неизвестный e-mail). Посмотрите на изображение ниже и управляйте вручную или исправьте настройки.',
		pt: 'O Google mostra uma página inesperada (ex.: e-mail desconhecido). Veja a imagem abaixo e opere manualmente, ou corrija as configurações.',
		nl: 'Google toont een onverwachte pagina (bijv. onbekend e-mailadres). Bekijk de afbeelding hieronder en bedien die zelf, of corrigeer de instellingen.',
		fr: "Google affiche une page inattendue (p. ex. e-mail inconnu). Regardez l'image ci-dessous et utilisez-la à la main, ou corrigez les paramètres.",
		it: "Google mostra una pagina inattesa (ad es. e-mail sconosciuta). Guarda l'immagine qui sotto e gestiscila a mano, oppure correggi le impostazioni.",
		es: 'Google muestra una página inesperada (p. ej., correo desconocido). Mira la imagen de abajo y manéjala a mano, o corrige la configuración.',
		pl: 'Google pokazuje nieoczekiwaną stronę (np. nieznany e-mail). Spójrz na obraz poniżej i obsłuż go ręcznie albo popraw ustawienia.',
		uk: 'Google показує неочікувану сторінку (наприклад, невідомий e-mail). Перегляньте зображення нижче й керуйте вручну або виправте налаштування.',
		'zh-cn': 'Google 显示了意外的页面（例如未知的电子邮件）。请查看下方图片并手动操作，或更正设置。',
	},
	noLoginRunning: {
		en: 'No login is running, the code was not sent. Press "Log in now" first.',
		de: 'Keine Anmeldung aktiv, der Code wurde nicht gesendet. Zuerst „Jetzt anmelden“ drücken.',
		ru: 'Вход не выполняется, код не отправлен. Сначала нажмите «Войти сейчас».',
		pt: 'Nenhum login em andamento, o código não foi enviado. Pressione "Faça login agora" primeiro.',
		nl: 'Er loopt geen aanmelding, de code is niet verzonden. Druk eerst op "Meld u nu aan".',
		fr: "Aucune connexion en cours, le code n'a pas été envoyé. Appuyez d'abord sur « Connectez-vous maintenant ».",
		it: 'Nessun accesso in corso, il codice non è stato inviato. Premi prima "Accedi ora".',
		es: 'No hay ningún inicio de sesión en curso, el código no se envió. Pulsa primero "Inicia sesión ahora".',
		pl: 'Logowanie nie trwa, kod nie został wysłany. Najpierw naciśnij „Zaloguj się teraz”.',
		uk: 'Вхід не виконується, код не надіслано. Спочатку натисніть «Увійдіть зараз».',
		'zh-cn': '当前没有进行中的登录，代码未发送。请先按"立即登录"。',
	},
	pressButton: {
		en: 'Not logged in yet. Press "Log in now" and confirm the login on your phone.',
		de: 'Noch nicht angemeldet. „Jetzt anmelden“ drücken und die Anmeldung am Handy bestätigen.',
		ru: 'Вход ещё не выполнен. Нажмите «Войти сейчас» и подтвердите вход на телефоне.',
		pt: 'Ainda não conectado. Pressione "Faça login agora" e confirme o login no seu telefone.',
		nl: 'Nog niet aangemeld. Druk op "Meld u nu aan" en bevestig de aanmelding op je telefoon.',
		fr: 'Pas encore connecté. Appuyez sur « Connectez-vous maintenant » et confirmez la connexion sur votre téléphone.',
		it: 'Non ancora connesso. Premi "Accedi ora" e conferma l\'accesso sul telefono.',
		es: 'Aún no has iniciado sesión. Pulsa "Inicia sesión ahora" y confirma el inicio de sesión en tu teléfono.',
		pl: 'Jeszcze nie zalogowano. Naciśnij „Zaloguj się teraz” i potwierdź logowanie na telefonie.',
		uk: 'Вхід ще не виконано. Натисніть «Увійдіть зараз» і підтвердіть вхід на телефоні.',
		'zh-cn': '尚未登录。请按"立即登录"并在手机上确认登录。',
	},
	codeSent: {
		en: 'Code sent, waiting for Google …',
		de: 'Code gesendet, warte auf Google …',
		ru: 'Код отправлен, ожидание Google …',
		pt: 'Código enviado, aguardando o Google …',
		nl: 'Code verzonden, wachten op Google …',
		fr: 'Code envoyé, en attente de Google …',
		it: 'Codice inviato, in attesa di Google …',
		es: 'Código enviado, esperando a Google …',
		pl: 'Kod wysłany, oczekiwanie na Google …',
		uk: 'Код надіслано, очікування Google …',
		'zh-cn': '代码已发送，正在等待 Google …',
	},
	ok: {
		en: 'Logged in ✓',
		de: 'Angemeldet ✓',
		ru: 'Вход выполнен ✓',
		pt: 'Conectado ✓',
		nl: 'Aangemeld ✓',
		fr: 'Connecté ✓',
		it: 'Connesso ✓',
		es: 'Sesión iniciada ✓',
		pl: 'Zalogowano ✓',
		uk: 'Вхід виконано ✓',
		'zh-cn': '已登录 ✓',
	},
	timeout: {
		en: 'Not confirmed in time. Press "Log in now" again.',
		de: 'Nicht rechtzeitig bestätigt. Bitte erneut „Jetzt anmelden“ drücken.',
		ru: 'Не подтверждено вовремя. Нажмите «Войти сейчас» ещё раз.',
		pt: 'Não confirmado a tempo. Pressione "Faça login agora" novamente.',
		nl: 'Niet op tijd bevestigd. Druk opnieuw op "Meld u nu aan".',
		fr: 'Pas confirmé à temps. Appuyez de nouveau sur « Connectez-vous maintenant ».',
		it: 'Non confermato in tempo. Premi di nuovo "Accedi ora".',
		es: 'No se confirmó a tiempo. Pulsa de nuevo "Inicia sesión ahora".',
		pl: 'Nie potwierdzono na czas. Naciśnij ponownie „Zaloguj się teraz”.',
		uk: 'Не підтверджено вчасно. Натисніть «Увійдіть зараз» ще раз.',
		'zh-cn': '未及时确认。请再次按"立即登录"。',
	},
	noCredentials: {
		en: 'Enter e-mail and password, save, then press "Log in now".',
		de: 'E-Mail und Passwort eintragen, speichern, dann „Jetzt anmelden“ drücken.',
		ru: 'Введите e-mail и пароль, сохраните, затем нажмите «Войти сейчас».',
		pt: 'Digite e-mail e senha, salve e pressione "Faça login agora".',
		nl: 'Vul e-mail en wachtwoord in, sla op en druk dan op "Meld u nu aan".',
		fr: "Saisissez l'e-mail et le mot de passe, enregistrez, puis appuyez sur « Connectez-vous maintenant ».",
		it: 'Inserisci e-mail e password, salva, poi premi "Accedi ora".',
		es: 'Introduce el correo y la contraseña, guarda y pulsa "Inicia sesión ahora".',
		pl: 'Wpisz e-mail i hasło, zapisz, a następnie naciśnij „Zaloguj się teraz”.',
		uk: 'Введіть e-mail і пароль, збережіть, потім натисніть «Увійдіть зараз».',
		'zh-cn': '请输入电子邮件和密码并保存，然后按"立即登录"。',
	},
	notParent: {
		en: 'Logged in, but Family Link refuses the account. Is it a parent account?',
		de: 'Angemeldet, aber Family Link lehnt das Konto ab. Ist es ein Eltern-Konto?',
		ru: 'Вход выполнен, но Family Link отклоняет аккаунт. Это аккаунт родителя?',
		pt: 'Conectado, mas o Family Link recusa a conta. É uma conta de pai ou mãe?',
		nl: 'Aangemeld, maar Family Link weigert het account. Is het een ouderaccount?',
		fr: 'Connecté, mais Family Link refuse le compte. Est-ce un compte parent ?',
		it: "Connesso, ma Family Link rifiuta l'account. È un account genitore?",
		es: 'Sesión iniciada, pero Family Link rechaza la cuenta. ¿Es una cuenta de padre o madre?',
		pl: 'Zalogowano, ale Family Link odrzuca konto. Czy to konto rodzica?',
		uk: 'Вхід виконано, але Family Link відхиляє обліковий запис. Це обліковий запис батьків?',
		'zh-cn': '已登录，但 Family Link 拒绝了该帐号。这是家长帐号吗？',
	},
	failed: {
		en: 'Login failed (step: {0}). See the log.',
		de: 'Anmeldung fehlgeschlagen (Schritt: {0}). Siehe Log.',
		ru: 'Ошибка входа (шаг: {0}). См. журнал.',
		pt: 'Falha no login (etapa: {0}). Veja o log.',
		nl: 'Aanmelden mislukt (stap: {0}). Zie het logboek.',
		fr: 'Échec de la connexion (étape : {0}). Voir le journal.',
		it: 'Accesso non riuscito (passo: {0}). Vedi il log.',
		es: 'Error al iniciar sesión (paso: {0}). Consulta el registro.',
		pl: 'Logowanie nie powiodło się (krok: {0}). Zobacz log.',
		uk: 'Помилка входу (крок: {0}). Дивіться журнал.',
		'zh-cn': '登录失败（步骤：{0}）。请查看日志。',
	},
	autoStopped: {
		en: 'Automatic login stopped after several failed attempts. Press "Log in now".',
		de: 'Automatische Anmeldung nach mehreren Fehlversuchen gestoppt. „Jetzt anmelden“ drücken.',
		ru: 'Автоматический вход остановлен после нескольких неудачных попыток. Нажмите «Войти сейчас».',
		pt: 'Login automático interrompido após várias tentativas falhas. Pressione "Faça login agora".',
		nl: 'Automatisch aanmelden gestopt na meerdere mislukte pogingen. Druk op "Meld u nu aan".',
		fr: 'Connexion automatique arrêtée après plusieurs échecs. Appuyez sur « Connectez-vous maintenant ».',
		it: 'Accesso automatico interrotto dopo diversi tentativi falliti. Premi "Accedi ora".',
		es: 'Inicio de sesión automático detenido tras varios intentos fallidos. Pulsa "Inicia sesión ahora".',
		pl: 'Automatyczne logowanie zatrzymane po kilku nieudanych próbach. Naciśnij „Zaloguj się teraz”.',
		uk: 'Автоматичний вхід зупинено після кількох невдалих спроб. Натисніть «Увійдіть зараз».',
		'zh-cn': '多次失败后已停止自动登录。请按"立即登录"。',
	},
} satisfies Record<string, Texts>;

/** Detail of the phone prompt when Google shows a number to choose, {0} is the number */
const CHOOSE_NUMBER: Texts = {
	en: '(choose {0})',
	de: '(Zahl {0} wählen)',
	ru: '(выберите {0})',
	pt: '(escolha {0})',
	nl: '(kies {0})',
	fr: '(choisissez {0})',
	it: '(scegli {0})',
	es: '(elige {0})',
	pl: '(wybierz {0})',
	uk: '(виберіть {0})',
	'zh-cn': '（选择 {0}）',
};

/** Help text next to the login browser in the instance settings */
const SCREEN_HELP: Texts = {
	en: 'Login browser: use it only if the automatic login does not work. While Google waits, click into the picture to operate the browser by hand (e.g. "Try another way").',
	de: 'Anmelde-Browser: nur verwenden, falls die automatische Anmeldung nicht klappt. Solange Google wartet, kann man ins Bild klicken und den Browser selbst bedienen (z. B. „Andere Option wählen“).',
	ru: 'Браузер входа: используйте его, только если автоматический вход не работает. Пока Google ждёт, нажимайте на изображение, чтобы управлять браузером вручную (например, «Другой способ»).',
	pt: 'Navegador de login: use-o só se o login automático não funcionar. Enquanto o Google espera, clique na imagem para operar o navegador manualmente (ex.: "Tentar de outra forma").',
	nl: 'Aanmeldbrowser: gebruik deze alleen als het automatisch aanmelden niet lukt. Zolang Google wacht, klik je in de afbeelding om de browser zelf te bedienen (bijv. "Probeer het op een andere manier").',
	fr: "Navigateur de connexion : à utiliser seulement si la connexion automatique échoue. Tant que Google attend, cliquez dans l'image pour piloter le navigateur à la main (p. ex. « Essayer une autre méthode »).",
	it: 'Browser di accesso: usalo solo se l\'accesso automatico non funziona. Mentre Google attende, fai clic sull\'immagine per usare il browser a mano (ad es. "Prova un altro metodo").',
	es: 'Navegador de inicio de sesión: úsalo solo si el inicio automático no funciona. Mientras Google espera, haz clic en la imagen para manejar el navegador a mano (p. ej. "Probar otra manera").',
	pl: 'Przeglądarka logowania: używaj jej tylko, gdy automatyczne logowanie nie działa. Gdy Google czeka, klikaj w obraz, aby obsługiwać przeglądarkę ręcznie (np. „Wypróbuj inny sposób”).',
	uk: 'Браузер входу: використовуйте його, лише якщо автоматичний вхід не працює. Поки Google чекає, натискайте на зображення, щоб керувати браузером вручну (наприклад, «Інший спосіб»).',
	'zh-cn': '登录浏览器：仅在自动登录失败时使用。在 Google 等待期间，可点击图片手动操作浏览器（例如"尝试其他方式"）。',
};

/**
 * The language to use for a system language; unknown languages fall back to English.
 *
 * @param lang - system language of ioBroker
 */
export function toLanguage(lang: string | undefined): Language {
	return lang && lang in CHOOSE_NUMBER ? (lang as Language) : 'en';
}

/**
 * Text of a login status.
 *
 * @param key - status key
 * @param lang - language
 * @param detail - replaces {0}
 */
export function loginStatusText(key: keyof typeof LOGIN_STATUS, lang: Language, detail = ''): string {
	return LOGIN_STATUS[key][lang].replace('{0}', detail);
}

/**
 * Detail of the phone prompt for a number to choose.
 *
 * @param lang - language
 * @param number - number shown by Google
 */
export function chooseNumberText(lang: Language, number: string): string {
	return CHOOSE_NUMBER[lang].replace('{0}', number);
}

/**
 * Help text next to the login browser.
 *
 * @param lang - language
 */
export function screenHelpText(lang: Language): string {
	return SCREEN_HELP[lang];
}
