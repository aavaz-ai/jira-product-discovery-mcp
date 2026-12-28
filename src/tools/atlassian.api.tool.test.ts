import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import atlassianApiTools from './atlassian.api.tool.js';
import { config } from '../utils/config.util.js';

/**
 * Provider refusals must reach the MCP client as tool errors with the real
 * HTTP status, or automations report the run as successful.
 */
describe('Jira API tools: provider responses', () => {
	const realFetch = global.fetch;
	const env: Record<string, string> = {
		ATLASSIAN_OAUTH_BEARER: 'test-bearer',
		ATLASSIAN_CLOUD_ID: 'test-cloud',
	};
	let client: Client;

	beforeEach(async () => {
		jest.spyOn(config, 'get').mockImplementation((key) => env[key]);
		const server = new McpServer({ name: 'test', version: '0.0.0' });
		atlassianApiTools.registerTools(server);
		client = new Client({ name: 'test-client', version: '0.0.0' });
		const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
		await server.connect(serverSide);
		await client.connect(clientSide);
	});

	afterEach(async () => {
		await client.close();
		global.fetch = realFetch;
		jest.restoreAllMocks();
	});

	function providerAnswers(status: number, body: unknown) {
		global.fetch = jest.fn(
			async () => new Response(JSON.stringify(body), { status }),
		) as unknown as typeof fetch;
	}

	it.each([401, 403, 404, 429])(
		'returns isError with status %i on a refusal',
		async (status) => {
			providerAnswers(status, { errorMessages: ['Refused'] });

			const result = await client.callTool({
				name: 'jira_get',
				arguments: { path: '/rest/api/3/issue/TEST-1' },
			});

			expect(result.isError).toBe(true);
			expect(result.structuredContent).toMatchObject({ status });
		},
	);

	it('returns isError with the status on a refused write', async () => {
		providerAnswers(403, { errorMessages: ['Refused'] });

		const result = await client.callTool({
			name: 'jira_post',
			arguments: { path: '/rest/api/3/issue', body: { fields: {} } },
		});

		expect(result.isError).toBe(true);
		expect(result.structuredContent).toMatchObject({ status: 403 });
	});

	it('does not set isError on a successful response', async () => {
		providerAnswers(200, { key: 'TEST-1' });

		const result = await client.callTool({
			name: 'jira_get',
			arguments: { path: '/rest/api/3/issue/TEST-1' },
		});

		expect(result.isError).toBeUndefined();
		expect(result.structuredContent).toBeUndefined();
	});
});
