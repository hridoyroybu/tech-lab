import { api } from '../support/app';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import * as dynamo from '../../src/lib/dynamodb';
import { graphqlHandler } from '../../src/routes/graphql.routes';

const http = api({ '/graphql': graphqlHandler });
const ask = async (query: string, variables: object = {}) => (await http.post('/graphql').send({ query, variables })).body;
afterEach(() => mock.restoreAll());

describe('GraphQL posts', () => {
  it('returns only the fields that were asked for', async () => {
    const { data } = await ask('{ ping post(id: "1") { author } }');
    assert.deepEqual(data, { ping: 'pong', post: { author: 'Alice' } });
  });

  it('creates, changes and deletes a post', async () => {
    const { data } = await ask('mutation ($a: String!, $c: String!) { createPost(author: $a, content: $c) { id author } }', { a: ' Eva ', c: 'Hi' });
    const { id, author } = data.createPost;
    assert.equal(author, 'Eva');

    await ask('mutation ($id: ID!) { updatePost(id: $id, content: "Changed") { id } }', { id });
    assert.deepEqual((await ask('query ($id: ID!) { post(id: $id) { author content } }', { id })).data.post, { author: 'Eva', content: 'Changed' });

    const remove = async () => (await ask('mutation ($id: ID!) { deletePost(id: $id) }', { id })).data.deletePost;
    assert.deepEqual([await remove(), await remove()], [true, false]);
  });

  it('explains a mistake in the question', async () => {
    assert.match((await ask('{ posts { price } }')).errors[0].message, /Cannot query field "price"/);
    assert.match((await ask('mutation { updatePost(id: "nope", content: "x") { id } }')).errors[0].message, /not found/);
  });
});

describe('GraphQL items in DynamoDB', () => {
  it('changes only the fields that were given', async () => {
    let input: any;
    mock.method(dynamo, 'getDocClient', () => ({ send: async (c: { input: unknown }) => { input = c.input; return { Attributes: { itemId: '1', title: 'New', timestamp: 't' } }; } }));

    const { data } = await ask('mutation { updateDynamoItem(itemId: "1", title: " New ") { title } }');

    assert.equal(data.updateDynamoItem.title, 'New');
    assert.equal(input.UpdateExpression, 'SET #title = :title, #updatedAt = :updatedAt');
    assert.equal(input.ExpressionAttributeValues[':title'], 'New');
    assert.equal(input.ConditionExpression, 'attribute_exists(itemId)', 'never creates a new item by accident');
  });
});
