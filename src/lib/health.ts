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
			title: { en: 'Family Link: no Google account', de: 'Family Link: kein Google-Konto' },
			message: {
				en: 'Enter the Google account and the password of a parent in the settings of the instance.',
				de: 'Google-Konto und Passwort eines Elternteils in den Einstellungen der Instanz eintragen.',
			},
		});
		return findings;
	}
	if (!s.loggedIn && s.failedLogins >= 2) {
		findings.push({
			check: 'loginRejected',
			severity: 'error',
			lens: 'running',
			title: { en: 'Family Link: Google login fails', de: 'Family Link: Google-Anmeldung scheitert' },
			message: {
				en: `The login failed ${s.failedLogins} times in a row. Check the password, confirm the login on the phone when Google asks (state info.loginPageText) or start the login again with info.login.`,
				de: `Die Anmeldung ist ${s.failedLogins}-mal hintereinander gescheitert. Passwort prüfen, die Anmeldung auf dem Handy bestätigen, wenn Google fragt (Datenpunkt info.loginPageText), oder die Anmeldung mit info.login neu starten.`,
			},
		});
	}
	if (s.loggedIn && s.polled && s.children === 0) {
		findings.push({
			check: 'noChildren',
			severity: 'warning',
			lens: 'config',
			title: { en: 'Family Link: no supervised child', de: 'Family Link: kein betreutes Kind' },
			message: {
				en: 'Family Link lists no supervised child for this Google account. Use the account of a parent of the family group.',
				de: 'Family Link meldet für dieses Google-Konto kein betreutes Kind. Das Konto eines Elternteils der Familiengruppe verwenden.',
			},
		});
	}
	if (s.placesInstance && s.placesRows > 0 && !s.placesExists) {
		findings.push({
			check: 'placesMissing',
			severity: 'warning',
			lens: 'config',
			subject: `system.adapter.${s.placesInstance}`,
			title: { en: 'Family Link: places instance missing', de: 'Family Link: places-Instanz fehlt' },
			message: {
				en: `The locations go to ${s.placesInstance}, but this instance does not exist. Choose another instance in the settings or install places.`,
				de: `Die Standorte gehen an ${s.placesInstance}, diese Instanz gibt es aber nicht. In den Einstellungen eine andere Instanz wählen oder places installieren.`,
			},
		});
	}
	return findings;
}
