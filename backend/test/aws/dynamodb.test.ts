// REAL AWS: writes 3 items to your own table, changes them and deletes them again.
// Runs only with "npm run test:aws". Keep it at 5 items or fewer.
import { api } from '../support/app';
import { skip } from '../support/real-dynamodb';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { dynamodbRouter } from '../../src/routes/dynamodb.routes';
import { graphqlHandler } from '../../src/routes/graphql.routes';

const http = api({ '/dynamodb': dynamodbRouter, '/graphql': graphqlHandler });

describe('DynamoDB with the real table', { skip }, () => {
  const run = `test-${Date.now()}`;
  const ids = [`${run}-1`, `${run}-2`]; // the third id is chosen by the GraphQL lab

  /** Only our own items: what else is in the table is never touched or printed. */
  async function ourItems(): Promise<{ itemId: string; title: string; notes: string }[]> {
    const res = await http.get('/dynamodb/items');
    assert.equal(res.status, 200, 'the list could not be read');
    return res.body.items.filter((item: { itemId: string }) => ids.includes(item.itemId));
  }

  /** DynamoDB may show a change a moment later, so this looks up to 5 times. */
  async function waitForTitles(expected: string[]): Promise<void> {
    let titles: string[] = [];
    for (let look = 1; look <= 5; look++) {
      titles = (await ourItems()).map(item => item.title).sort();
      if (titles.join() === expected.join()) return;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.deepEqual(titles, expected);
  }

  async function ask(query: string, variables: object) {
    const { body } = await http.post('/graphql').send({ query, variables });
    assert.equal(body.errors, undefined, JSON.stringify(body.errors));
    return body.data;
  }

  // Also after a failure: nothing of ours stays in the table.
  after(async () => { for (const id of ids) await http.delete(`/dynamodb/item/${id}`); });

  it('1. inserts 3 items', async () => {
    for (const itemId of ids) {
      assert.equal((await http.post('/dynamodb/item').send({ itemId, title: 'new', notes: 'from a test' })).status, 201);
    }
    const { createDynamoItem } = await ask('mutation { createDynamoItem(title: "new", notes: "from a test") { itemId } }', {});
    ids.push(createDynamoItem.itemId);

    await waitForTitles(['new', 'new', 'new']);
  });

  it('2. updates them, and keeps the fields that were not changed', async () => {
    for (const id of ids) {
      const { updateDynamoItem } = await ask('mutation ($id: ID!) { updateDynamoItem(itemId: $id, title: "changed") { title notes } }', { id });
      assert.deepEqual(updateDynamoItem, { title: 'changed', notes: 'from a test' });
    }

    await waitForTitles(['changed', 'changed', 'changed']);
  });

  it('3. deletes them, and the table is as before', async () => {
    const [first, second, third] = ids;
    for (const id of [first, second]) assert.equal((await http.delete(`/dynamodb/item/${id}`)).status, 200);
    await ask('mutation ($id: ID!) { deleteDynamoItem(itemId: $id) }', { id: third });

    await waitForTitles([]);
  });
});
