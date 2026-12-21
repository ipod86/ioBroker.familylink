/** A web server instance (web or admin) that can deliver files of the ioBroker file storage. */
export interface FileServer {
	/** "web" serves files at /<namespace>/<file>, "admin" at /files/<namespace>/<file> */
	adapter: 'web' | 'admin';
	/** https instead of http */
	secure: boolean;
	/** port of the server */
	port: number;
	/** address the server listens on */
	bind: string;
}

/**
 * Full link to a file of the ioBroker file storage, so the user can open the login screenshot in a browser.
 * A web instance is preferred, admin is the fallback.
 *
 * @param servers - enabled web and admin instances
 * @param hostIp - IPv4 address of this host, used when a server listens on all addresses
 * @param namespace - namespace of the instance, e.g. familylink.0
 * @param file - file in the storage of the instance
 */
export function fileUrl(servers: FileServer[], hostIp: string, namespace: string, file: string): string {
	const server = servers.find(s => s.adapter === 'web') ?? servers.find(s => s.adapter === 'admin');
	if (!server) {
		return '';
	}
	const any = !server.bind || server.bind === '0.0.0.0' || server.bind === '::';
	const host = any ? hostIp || 'localhost' : server.bind;
	const path = server.adapter === 'web' ? `/${namespace}/${file}` : `/files/${namespace}/${file}`;
	return `${server.secure ? 'https' : 'http'}://${host}:${server.port}${path}`;
}
