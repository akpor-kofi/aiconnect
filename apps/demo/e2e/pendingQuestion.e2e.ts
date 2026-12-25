// A question asked before the visitor's AI is connected waits for the connection, and a second question stays in
// the question box with Send held until the first one goes out, so it never takes the first one's place. A played
// wallet holds its connect until the test approves it, as the wallet's window does while the visitor reads it.

import { expect, test } from '@playwright/test';

interface Played {
  messages: { content: unknown }[];
}

interface PlayedWindow extends Window {
  approve: () => void;
  asked: string[];
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const link = { connected: true, providerName: 'Claude', model: 'claude-test' };
    const asked: string[] = [];
    let approve: () => void = () => undefined;
    const approved = new Promise<typeof link>((resolve) => {
      approve = () => resolve(link);
    });
    const answers = ['The first answer.', 'The second answer.'];
    Object.assign(window, {
      asked,
      approve: () => approve(),
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: (listener: (value: typeof link) => void) => {
          void approved.then(listener);
          return () => undefined;
        },
        request: async (method: string, params: Played, onEvent?: (event: unknown) => void) => {
          if (method === 'status') {
            return { connected: false };
          }
          if (method === 'connect') {
            return approved;
          }
          if (method !== 'chat') {
            return {};
          }
          asked.push(JSON.stringify(params.messages.at(-1)?.content));
          const content = answers[asked.length - 1];
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: content });
          return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  });
  await page.goto('/?module=inline');
});

test('a reload during wallet approval brings the question back for the visitor to send', async ({ page }) => {
  const field = page.locator('.aic-field-input');
  await field.fill('When is the book due?');
  await field.press('Enter');
  await expect(page.getByText('Continue in AI Wallet')).toBeVisible();
  await page.reload();
  await expect(field).toBeVisible();
  await page.evaluate(() => (window as unknown as PlayedWindow).approve());
  await expect(page.locator('.aic-account')).toContainText('Answers with Claude');
  await expect(field).toHaveValue('When is the book due?');
  expect(await page.evaluate(() => (window as unknown as PlayedWindow).asked)).toEqual([]);

  await field.fill('When is Dune due?');
  await field.press('Enter');
  await expect(page.locator('.aic-answer')).toHaveText('The first answer.');
  const asked = await page.evaluate(() => (window as unknown as PlayedWindow).asked);
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('When is Dune due?');
  await page.reload();
  await expect(field).toHaveValue('');
});

test('a second chat with the same instructions leaves no question for the first chat', async ({ page }) => {
  await page.goto('/elements.html');
  const chats = page.locator('aiconnect-chat[variant="inline"]');
  await expect(chats.first().locator('.aic-field-input')).toBeVisible();
  await chats.first().evaluate((chat) => chat.after(chat.cloneNode(false)));
  const second = chats.nth(1);
  const field = second.locator('.aic-field-input');
  await field.fill('Only in the second chat');
  await field.press('Enter');
  await expect(second.getByText('Continue in AI Wallet')).toBeVisible();
  await page.reload();
  await page.evaluate(() => (window as unknown as PlayedWindow).approve());
  await expect(chats.locator('.aic-account')).toContainText('Answers with Claude');
  await expect(chats.locator('.aic-field-input')).toHaveValue('');
});

test('a reload that misses the chat leaves no draft for a later reload', async ({ page }) => {
  const field = page.locator('.aic-field-input');
  await field.fill('When is the book due?');
  await field.press('Enter');
  await expect(page.getByText('Continue in AI Wallet')).toBeVisible();
  await page.route(page.url(), (route) => route.fulfill({ contentType: 'text/html', body: 'Back soon' }), { times: 1 });
  await page.reload();
  await expect(page.getByText('Back soon')).toBeVisible();
  await page.reload();
  await page.evaluate(() => (window as unknown as PlayedWindow).approve());
  await expect(page.locator('.aic-account')).toContainText('Answers with Claude');
  await expect(field).toHaveValue('');
});

test('following a link during wallet approval leaves no question in tab storage', async ({ page }) => {
  const field = page.locator('.aic-field-input');
  await field.fill('Left the bookshop');
  await field.press('Enter');
  await expect(page.getByText('Continue in AI Wallet')).toBeVisible();
  await page.route('**/elements.html', (route) => route.fulfill({ contentType: 'text/html', body: 'Another page' }));
  await page.getByRole('link', { name: 'Web Components page' }).click();
  await expect(page.getByText('Another page')).toBeVisible();
  expect(await page.evaluate(() => Object.values(sessionStorage).join(''))).not.toContain('Left the bookshop');
});

test('a second question before the connection stays in the box until the first one is answered', async ({ page }) => {
  const field = page.locator('.aic-field-input');
  const send = page.getByRole('button', { name: 'Send' });
  const questions = page.locator('.aic-question');
  await field.fill('hello');
  await field.press('Enter');
  await expect(questions).toHaveText('Your question: hello');

  await field.fill('hi');
  await expect(send).toBeDisabled();
  await field.press('Enter');
  await expect(questions).toHaveText('Your question: hello');
  await expect(field).toHaveValue('hi');

  await page.evaluate(() => (window as unknown as PlayedWindow).approve());
  await expect(page.locator('.aic-answer')).toHaveText('The first answer.');
  await expect(field).toHaveValue('hi');
  await send.click();
  await expect(questions).toHaveText(['Your question: hello', 'Your question: hi']);
  await expect(page.locator('.aic-answer')).toHaveText(['The first answer.', 'The second answer.']);
  const asked = await page.evaluate(() => (window as unknown as PlayedWindow).asked);
  expect(asked).toHaveLength(2);
  expect(asked[0]).toContain('hello');
  expect(asked[1]).toContain('hi');
});
