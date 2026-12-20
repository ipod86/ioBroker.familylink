/** What the adapter knows about its state, for the system health of admin */
export interface HealthInput {
	/** A Google account is configured. */
	hasAccount: boolean;
	/** Failed logins in a row. */
	failedLogins: number;
	/** The adapter is logged in. */
	loggedIn: boolean;
	/** At least one poll was done since the login. */
	polled: boolean;
	/** Chrome for the login is missing. */
	browserMissing: boolean;
	/** Library of the system that Chrome cannot load (e.g. in Docker), empty = none. */
	browserLibrary: string;
	/** Number of supervised children found. */
	children: number;
	/** The places instance of the settings, empty = none. */
	placesInstance: string;
	/** Active rows of the places table. */
	placesRows: number;
	/** The places instance exists. */
	placesExists: boolean;
}

/** A finding of getHealth (like ioBroker.HealthFinding, declared here for older typings) */
export interface HealthFinding {
	/** Kind of finding, stable between versions. */
	check: string;
	/** How bad it is. */
	severity: 'error' | 'warning' | 'info';
	/** Area of the score. */
	lens?: 'running' | 'config' | 'devices' | 'security' | 'recovery' | 'tidy';
	/** What it is about. */
	subject?: string;
	/** Heading, translated. */
	title: Record<string, string>;
	/** What is wrong, translated. */
	message: Record<string, string>;
	/** Where it is repaired. */
	link?: string;
}

/** Texts of the findings in all languages of ioBroker; {n} and {instance} are filled in */
const TEXTS: Record<string, { title: Record<string, string>; message: Record<string, string> }> = {
	accountMissing: {
		title: {
			en: 'Family Link: no Google account',
			de: 'Family Link: kein Google-Konto',
			ru: 'Family Link: нет аккаунта Google',
			pt: 'Family Link: sem conta Google',
			nl: 'Family Link: geen Google-account',
			fr: 'Family Link : aucun compte Google',
			it: 'Family Link: nessun account Google',
			es: 'Family Link: sin cuenta de Google',
			pl: 'Family Link: brak konta Google',
			uk: 'Family Link: немає облікового запису Google',
			'zh-cn': 'Family Link：没有 Google 账号',
		},
		message: {
			en: 'Enter the Google account and the password of a parent in the settings of the instance.',
			de: 'Google-Konto und Passwort eines Elternteils in den Einstellungen der Instanz eintragen.',
			ru: 'Укажите аккаунт Google и пароль одного из родителей в настройках экземпляра.',
			pt: 'Introduza a conta Google e a palavra-passe de um dos pais nas definições da instância.',
			nl: 'Vul het Google-account en het wachtwoord van een ouder in bij de instellingen van de instantie.',
			fr: "Saisissez le compte Google et le mot de passe d'un parent dans les réglages de l'instance.",
			it: "Inserisci l'account Google e la password di un genitore nelle impostazioni dell'istanza.",
			es: 'Introduzca la cuenta de Google y la contraseña de un padre o madre en los ajustes de la instancia.',
			pl: 'Wpisz konto Google i hasło rodzica w ustawieniach instancji.',
			uk: 'Укажіть обліковий запис Google і пароль одного з батьків у налаштуваннях екземпляра.',
			'zh-cn': '请在实例设置中输入家长的 Google 账号和密码。',
		},
	},
	browserLibrary: {
		title: {
			en: 'Family Link: Chrome cannot start, a system library is missing',
			de: 'Family Link: Chrome startet nicht, eine Systembibliothek fehlt',
			ru: 'Family Link: Chrome не запускается, нет системной библиотеки',
			pt: 'Family Link: o Chrome não inicia, falta uma biblioteca do sistema',
			nl: 'Family Link: Chrome start niet, er ontbreekt een systeembibliotheek',
			fr: 'Family Link : Chrome ne démarre pas, une bibliothèque système manque',
			it: 'Family Link: Chrome non si avvia, manca una libreria di sistema',
			es: 'Family Link: Chrome no arranca, falta una biblioteca del sistema',
			pl: 'Family Link: Chrome się nie uruchamia, brakuje biblioteki systemowej',
			uk: 'Family Link: Chrome не запускається, бракує системної бібліотеки',
			'zh-cn': 'Family Link：Chrome 无法启动，缺少系统库',
		},
		message: {
			en: 'Chrome for the Google login cannot load the library {lib} of the system. This is typical for Docker containers and minimal systems: install the libraries Chrome needs with the package manager of the system (see the section Docker in the README), or enter the path of a Chrome or Chromium of the system in the instance settings.',
			de: 'Chrome für die Google-Anmeldung kann die Systembibliothek {lib} nicht laden. Das ist typisch für Docker-Container und schlanke Systeme: die Bibliotheken, die Chrome braucht, über die Paketverwaltung des Systems installieren (siehe Abschnitt Docker in der README) oder in den Instanz-Einstellungen den Pfad zu einem Chrome oder Chromium des Systems eintragen.',
			ru: 'Chrome для входа в Google не может загрузить системную библиотеку {lib}. Это типично для контейнеров Docker и минимальных систем: установите нужные Chrome библиотеки через менеджер пакетов системы (см. раздел Docker в README) или укажите в настройках экземпляра путь к системному Chrome или Chromium.',
			pt: 'O Chrome para o início de sessão no Google não consegue carregar a biblioteca do sistema {lib}. Isto é típico de contentores Docker e sistemas mínimos: instale as bibliotecas de que o Chrome precisa com o gestor de pacotes do sistema (ver a secção Docker no README) ou indique nas definições da instância o caminho de um Chrome ou Chromium do sistema.',
			nl: 'Chrome voor het aanmelden bij Google kan de systeembibliotheek {lib} niet laden. Dat is typisch voor Docker-containers en minimale systemen: installeer de bibliotheken die Chrome nodig heeft met het pakketbeheer van het systeem (zie de sectie Docker in de README) of vul in de instantie-instellingen het pad naar een Chrome of Chromium van het systeem in.',
			fr: "Chrome pour la connexion à Google ne peut pas charger la bibliothèque système {lib}. C'est typique des conteneurs Docker et des systèmes minimaux : installez les bibliothèques dont Chrome a besoin avec le gestionnaire de paquets du système (voir la section Docker du README) ou indiquez dans les réglages de l'instance le chemin d'un Chrome ou Chromium du système.",
			it: "Chrome per l'accesso a Google non riesce a caricare la libreria di sistema {lib}. È tipico dei container Docker e dei sistemi minimi: installa le librerie di cui Chrome ha bisogno con il gestore pacchetti del sistema (vedi la sezione Docker nel README) oppure inserisci nelle impostazioni dell'istanza il percorso di un Chrome o Chromium di sistema.",
			es: 'Chrome para iniciar sesión en Google no puede cargar la biblioteca del sistema {lib}. Es típico de contenedores Docker y sistemas mínimos: instale las bibliotecas que necesita Chrome con el gestor de paquetes del sistema (ver la sección Docker del README) o indique en los ajustes de la instancia la ruta de un Chrome o Chromium del sistema.',
			pl: 'Chrome do logowania w Google nie może załadować biblioteki systemowej {lib}. To typowe dla kontenerów Docker i minimalnych systemów: zainstaluj biblioteki potrzebne Chrome menedżerem pakietów systemu (zob. sekcję Docker w README) lub wpisz w ustawieniach instancji ścieżkę do systemowego Chrome lub Chromium.',
			uk: 'Chrome для входу в Google не може завантажити системну бібліотеку {lib}. Це типово для контейнерів Docker і мінімальних систем: встановіть потрібні Chrome бібліотеки менеджером пакетів системи (див. розділ Docker у README) або вкажіть у налаштуваннях екземпляра шлях до системного Chrome або Chromium.',
			'zh-cn':
				'用于 Google 登录的 Chrome 无法加载系统库 {lib}。这在 Docker 容器和精简系统中很常见：请使用系统的包管理器安装 Chrome 所需的库（参见 README 中的 Docker 部分），或在实例设置中填写系统中 Chrome 或 Chromium 的路径。',
		},
	},
	browserMissing: {
		title: {
			en: 'Family Link: Chrome for the login is missing',
			de: 'Family Link: Chrome für die Anmeldung fehlt',
			ru: 'Family Link: нет Chrome для входа',
			pt: 'Family Link: falta o Chrome para o início de sessão',
			nl: 'Family Link: Chrome voor het aanmelden ontbreekt',
			fr: 'Family Link : Chrome pour la connexion est absent',
			it: "Family Link: manca Chrome per l'accesso",
			es: 'Family Link: falta Chrome para iniciar sesión',
			pl: 'Family Link: brak Chrome do logowania',
			uk: 'Family Link: немає Chrome для входу',
			'zh-cn': 'Family Link：缺少用于登录的 Chrome',
		},
		message: {
			en: 'The adapter needs Chrome to log in to Google and could not start it. Chrome is installed together with the adapter: install the adapter again, or enter the path of a Chrome or Chromium of the system in the instance settings (needed on 32-bit ARM, e.g. Raspberry Pi OS 32-bit).',
			de: 'Der Adapter braucht Chrome für die Google-Anmeldung und konnte es nicht starten. Chrome wird zusammen mit dem Adapter installiert: den Adapter neu installieren oder in den Instanz-Einstellungen den Pfad zu einem Chrome oder Chromium des Systems eintragen (nötig auf 32-Bit-ARM, z. B. Raspberry Pi OS 32-Bit).',
			ru: 'Адаптеру нужен Chrome для входа в Google, но его не удалось запустить. Chrome устанавливается вместе с адаптером: переустановите адаптер или укажите в настройках экземпляра путь к системному Chrome или Chromium (нужно на 32-битном ARM, например Raspberry Pi OS 32-bit).',
			pt: 'O adaptador precisa do Chrome para iniciar sessão no Google e não o conseguiu iniciar. O Chrome é instalado com o adaptador: reinstale o adaptador ou indique nas definições da instância o caminho de um Chrome ou Chromium do sistema (necessário em ARM de 32 bits, p. ex. Raspberry Pi OS 32 bits).',
			nl: 'De adapter heeft Chrome nodig om bij Google aan te melden en kon het niet starten. Chrome wordt samen met de adapter geïnstalleerd: installeer de adapter opnieuw of vul in de instantie-instellingen het pad naar een Chrome of Chromium van het systeem in (nodig op 32-bit ARM, bijv. Raspberry Pi OS 32-bit).',
			fr: "L'adaptateur a besoin de Chrome pour se connecter à Google et n'a pas pu le démarrer. Chrome est installé avec l'adaptateur : réinstallez l'adaptateur ou indiquez dans les réglages de l'instance le chemin d'un Chrome ou Chromium du système (nécessaire sur ARM 32 bits, p. ex. Raspberry Pi OS 32 bits).",
			it: "L'adattatore ha bisogno di Chrome per accedere a Google e non è riuscito ad avviarlo. Chrome viene installato insieme all'adattatore: reinstalla l'adattatore oppure inserisci nelle impostazioni dell'istanza il percorso di un Chrome o Chromium di sistema (necessario su ARM a 32 bit, ad es. Raspberry Pi OS a 32 bit).",
			es: 'El adaptador necesita Chrome para iniciar sesión en Google y no pudo iniciarlo. Chrome se instala junto con el adaptador: reinstale el adaptador o indique en los ajustes de la instancia la ruta de un Chrome o Chromium del sistema (necesario en ARM de 32 bits, p. ej. Raspberry Pi OS de 32 bits).',
			pl: 'Adapter potrzebuje Chrome do logowania w Google i nie mógł go uruchomić. Chrome instaluje się razem z adapterem: zainstaluj adapter ponownie lub wpisz w ustawieniach instancji ścieżkę do systemowego Chrome lub Chromium (potrzebne na 32-bitowym ARM, np. Raspberry Pi OS 32-bit).',
			uk: 'Адаптеру потрібен Chrome для входу в Google, але його не вдалося запустити. Chrome встановлюється разом з адаптером: перевстановіть адаптер або вкажіть у налаштуваннях екземпляра шлях до системного Chrome або Chromium (потрібно на 32-бітному ARM, напр. Raspberry Pi OS 32-bit).',
			'zh-cn':
				'适配器需要 Chrome 才能登录 Google，但无法启动它。Chrome 随适配器一起安装：请重新安装适配器，或在实例设置中填写系统中 Chrome 或 Chromium 的路径（32 位 ARM 上需要，例如 32 位 Raspberry Pi OS）。',
		},
	},
	loginRejected: {
		title: {
			en: 'Family Link: Google login fails',
			de: 'Family Link: Google-Anmeldung scheitert',
			ru: 'Family Link: вход в Google не удаётся',
			pt: 'Family Link: o início de sessão no Google falha',
			nl: 'Family Link: aanmelden bij Google mislukt',
			fr: 'Family Link : la connexion à Google échoue',
			it: "Family Link: l'accesso a Google non riesce",
			es: 'Family Link: falla el inicio de sesión en Google',
			pl: 'Family Link: logowanie do Google się nie udaje',
			uk: 'Family Link: вхід у Google не вдається',
			'zh-cn': 'Family Link：Google 登录失败',
		},
		message: {
			en: 'The login failed {n} times in a row. Check the password, confirm the login on the phone when Google asks (state info.loginPageText) or start the login again with info.login.',
			de: 'Die Anmeldung ist {n}-mal hintereinander gescheitert. Passwort prüfen, die Anmeldung auf dem Handy bestätigen, wenn Google fragt (Datenpunkt info.loginPageText), oder die Anmeldung mit info.login neu starten.',
			ru: 'Вход не удался {n} раз подряд. Проверьте пароль, подтвердите вход на телефоне, когда Google спросит (состояние info.loginPageText), или начните вход заново через info.login.',
			pt: 'O início de sessão falhou {n} vezes seguidas. Verifique a palavra-passe, confirme o início de sessão no telemóvel quando o Google pedir (estado info.loginPageText) ou reinicie-o com info.login.',
			nl: 'Het aanmelden is {n} keer achter elkaar mislukt. Controleer het wachtwoord, bevestig het aanmelden op de telefoon als Google erom vraagt (state info.loginPageText) of start het aanmelden opnieuw met info.login.',
			fr: 'La connexion a échoué {n} fois de suite. Vérifiez le mot de passe, confirmez la connexion sur le téléphone quand Google le demande (état info.loginPageText) ou relancez la connexion avec info.login.',
			it: "L'accesso non è riuscito {n} volte di seguito. Controlla la password, conferma l'accesso sul telefono quando Google lo chiede (stato info.loginPageText) oppure riavvia l'accesso con info.login.",
			es: 'El inicio de sesión ha fallado {n} veces seguidas. Compruebe la contraseña, confirme el inicio de sesión en el teléfono cuando Google lo pida (estado info.loginPageText) o reinícielo con info.login.',
			pl: 'Logowanie nie powiodło się {n} razy z rzędu. Sprawdź hasło, potwierdź logowanie na telefonie, gdy Google o to poprosi (stan info.loginPageText), lub uruchom logowanie ponownie przez info.login.',
			uk: 'Вхід не вдався {n} разів поспіль. Перевірте пароль, підтвердьте вхід на телефоні, коли Google попросить (стан info.loginPageText), або почніть вхід знову через info.login.',
			'zh-cn':
				'登录已连续失败 {n} 次。请检查密码，在 Google 要求时在手机上确认登录（状态 info.loginPageText），或通过 info.login 重新登录。',
		},
	},
	noChildren: {
		title: {
			en: 'Family Link: no supervised child',
			de: 'Family Link: kein betreutes Kind',
			ru: 'Family Link: нет детей под контролем',
			pt: 'Family Link: nenhuma criança supervisionada',
			nl: 'Family Link: geen kind onder toezicht',
			fr: 'Family Link : aucun enfant supervisé',
			it: 'Family Link: nessun bambino supervisionato',
			es: 'Family Link: ningún niño supervisado',
			pl: 'Family Link: brak nadzorowanego dziecka',
			uk: 'Family Link: немає дитини під наглядом',
			'zh-cn': 'Family Link：没有受监管的孩子',
		},
		message: {
			en: 'Family Link lists no supervised child for this Google account. Use the account of a parent of the family group.',
			de: 'Family Link meldet für dieses Google-Konto kein betreutes Kind. Das Konto eines Elternteils der Familiengruppe verwenden.',
			ru: 'Family Link не показывает детей под контролем для этого аккаунта Google. Используйте аккаунт одного из родителей семейной группы.',
			pt: 'O Family Link não indica nenhuma criança supervisionada para esta conta Google. Use a conta de um dos pais do grupo familiar.',
			nl: 'Family Link toont voor dit Google-account geen kind onder toezicht. Gebruik het account van een ouder uit de gezinsgroep.',
			fr: "Family Link n'indique aucun enfant supervisé pour ce compte Google. Utilisez le compte d'un parent du groupe familial.",
			it: "Family Link non indica alcun bambino supervisionato per questo account Google. Usa l'account di un genitore del gruppo famiglia.",
			es: 'Family Link no muestra ningún niño supervisado para esta cuenta de Google. Use la cuenta de un padre o madre del grupo familiar.',
			pl: 'Family Link nie pokazuje żadnego nadzorowanego dziecka dla tego konta Google. Użyj konta rodzica z grupy rodzinnej.',
			uk: 'Family Link не показує дітей під наглядом для цього облікового запису Google. Використайте обліковий запис одного з батьків сімейної групи.',
			'zh-cn': 'Family Link 未列出此 Google 账号下受监管的孩子。请使用家庭群组中家长的账号。',
		},
	},
	placesMissing: {
		title: {
			en: 'Family Link: places instance missing',
			de: 'Family Link: places-Instanz fehlt',
			ru: 'Family Link: нет экземпляра places',
			pt: 'Family Link: falta a instância places',
			nl: 'Family Link: places-instantie ontbreekt',
			fr: "Family Link : l'instance places est absente",
			it: "Family Link: manca l'istanza places",
			es: 'Family Link: falta la instancia de places',
			pl: 'Family Link: brak instancji places',
			uk: 'Family Link: немає екземпляра places',
			'zh-cn': 'Family Link：缺少 places 实例',
		},
		message: {
			en: 'The locations go to {instance}, but this instance does not exist. Choose another instance in the settings or install places.',
			de: 'Die Standorte gehen an {instance}, diese Instanz gibt es aber nicht. In den Einstellungen eine andere Instanz wählen oder places installieren.',
			ru: 'Местоположения передаются в {instance}, но такого экземпляра нет. Выберите другой экземпляр в настройках или установите places.',
			pt: 'As localizações vão para {instance}, mas esta instância não existe. Escolha outra instância nas definições ou instale o places.',
			nl: 'De locaties gaan naar {instance}, maar deze instantie bestaat niet. Kies een andere instantie in de instellingen of installeer places.',
			fr: "Les positions vont vers {instance}, mais cette instance n'existe pas. Choisissez une autre instance dans les réglages ou installez places.",
			it: "Le posizioni vanno a {instance}, ma questa istanza non esiste. Scegli un'altra istanza nelle impostazioni o installa places.",
			es: 'Las ubicaciones van a {instance}, pero esta instancia no existe. Elija otra instancia en los ajustes o instale places.',
			pl: 'Lokalizacje trafiają do {instance}, ale ta instancja nie istnieje. Wybierz inną instancję w ustawieniach lub zainstaluj places.',
			uk: 'Місцезнаходження надходять до {instance}, але такого екземпляра немає. Виберіть інший екземпляр у налаштуваннях або встановіть places.',
			'zh-cn': '位置会发送到 {instance}，但该实例不存在。请在设置中选择其他实例或安装 places。',
		},
	},
};

/**
 * Title and message of a finding in all languages.
 *
 * @param check - kind of finding
 * @param values - placeholders
 */
function texts(check: string, values: Record<string, string> = {}): Pick<HealthFinding, 'title' | 'message'> {
	const fill = (text: string): string => text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
	const t = TEXTS[check];
	return {
		title: { ...t.title },
		message: Object.fromEntries(Object.entries(t.message).map(([lang, text]) => [lang, fill(text)])),
	};
}

/**
 * Lasting problems only the adapter knows (admin sees info.connection itself).
 *
 * @param s - what the adapter knows
 * @returns the findings, empty if everything is fine
 */
export function healthFindings(s: HealthInput): HealthFinding[] {
	const findings: HealthFinding[] = [];
	if (!s.hasAccount) {
		findings.push({
			check: 'accountMissing',
			severity: 'error',
			lens: 'config',
			...texts('accountMissing'),
		});
		return findings;
	}
	if (s.browserLibrary) {
		findings.push({
			check: 'browserLibrary',
			severity: 'error',
			lens: 'running',
			...texts('browserLibrary', { lib: s.browserLibrary }),
		});
	} else if (s.browserMissing) {
		findings.push({
			check: 'browserMissing',
			severity: 'error',
			lens: 'running',
			...texts('browserMissing'),
		});
	}
	if (!s.loggedIn && s.failedLogins >= 2) {
		findings.push({
			check: 'loginRejected',
			severity: 'error',
			lens: 'running',
			...texts('loginRejected', { n: String(s.failedLogins) }),
		});
	}
	if (s.loggedIn && s.polled && s.children === 0) {
		findings.push({
			check: 'noChildren',
			severity: 'warning',
			lens: 'config',
			...texts('noChildren'),
		});
	}
	if (s.placesInstance && s.placesRows > 0 && !s.placesExists) {
		findings.push({
			check: 'placesMissing',
			severity: 'warning',
			lens: 'config',
			subject: `system.adapter.${s.placesInstance}`,
			...texts('placesMissing', { instance: s.placesInstance }),
		});
	}
	return findings;
}
