import { createHandler } from 'graphql-http/lib/use/express';
import { buildSchema } from 'graphql';
import { PutCommand, ScanCommand, DeleteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { verifyToken } from '../auth/middleware';
import { getDocClient, tableName } from '../lib/dynamodb';

// ── Schema ─────────────────────────────────────────────────────────────────

const schema = buildSchema(`
  # In-memory post (no persistence)
  type Post {
    id: ID!
    author: String!
    content: String!
    timestamp: String!
  }

  # DynamoDB-backed item (persisted)
  type DynamoItem {
    itemId: ID!
    title: String!
    notes: String
    addedBy: String
    method: String
    timestamp: String!
  }

  type Query {
    ping: String!

    # In-memory
    posts: [Post!]!
    post(id: ID!): Post

    # DynamoDB
    dynamoItems: [DynamoItem!]!
    dynamoItem(itemId: ID!): DynamoItem
  }

  type Mutation {
    # In-memory
    createPost(author: String!, content: String!): Post!
    updatePost(id: ID!, author: String, content: String): Post!
    deletePost(id: ID!): Boolean!

    # DynamoDB
    createDynamoItem(title: String!, notes: String): DynamoItem!
    updateDynamoItem(itemId: ID!, title: String, notes: String): DynamoItem!
    deleteDynamoItem(itemId: ID!): Boolean!
  }
`);

// ── In-memory data ──────────────────────────────────────────────────────────

interface Post {
  id: string;
  author: string;
  content: string;
  timestamp: string;
}

const posts: Post[] = [
  { id: '1', author: 'Alice', content: 'GraphQL is just HTTP — one endpoint, typed schema.', timestamp: new Date().toISOString() },
  { id: '2', author: 'Bob',   content: 'Queries fetch data. Mutations change it. That is the whole model.', timestamp: new Date().toISOString() },
];

// ── DynamoDB item type ──────────────────────────────────────────────────────

interface DynamoItem {
  itemId: string;
  title: string;
  notes: string;
  addedBy: string;
  method: string;
  timestamp: string;
}

// ── Resolvers ───────────────────────────────────────────────────────────────

const root = {
  // ── Utility ──
  ping: () => 'pong',

  // ── In-memory queries ──
  posts: () => posts,
  post: ({ id }: { id: string }) => posts.find(p => p.id === id) ?? null,

  // ── In-memory mutations ──
  createPost: ({ author, content }: { author: string; content: string }): Post => {
    const post: Post = {
      id:        String(Date.now()),
      author:    author.trim(),
      content:   content.trim(),
      timestamp: new Date().toISOString(),
    };
    posts.push(post);
    return post;
  },

  updatePost: ({ id, author, content }: { id: string; author?: string; content?: string }): Post => {
    const post = posts.find(p => p.id === id);
    if (!post) throw new Error(`Post ${id} not found`);
    if (author  !== undefined) post.author  = author.trim();
    if (content !== undefined) post.content = content.trim();
    return post;
  },

  deletePost: ({ id }: { id: string }): boolean => {
    const idx = posts.findIndex(p => p.id === id);
    if (idx === -1) return false;
    posts.splice(idx, 1);
    return true;
  },

  // ── DynamoDB queries ──
  dynamoItems: async (): Promise<DynamoItem[]> => {
    const result = await getDocClient().send(new ScanCommand({ TableName: tableName() }));
    return (result.Items ?? []) as DynamoItem[];
  },

  dynamoItem: async ({ itemId }: { itemId: string }): Promise<DynamoItem | null> => {
    const result = await getDocClient().send(new ScanCommand({ TableName: tableName() }));
    const items = (result.Items ?? []) as DynamoItem[];
    return items.find(i => i.itemId === itemId) ?? null;
  },

  // ── DynamoDB mutations ──
  createDynamoItem: async ({ title, notes }: { title: string; notes?: string }): Promise<DynamoItem> => {
    const item: DynamoItem = {
      itemId:    String(Date.now()),
      title:     title.trim(),
      notes:     notes?.trim() ?? '',
      addedBy:   'graphql-mutation',
      method:    'graphql',
      timestamp: new Date().toISOString(),
    };
    await getDocClient().send(new PutCommand({ TableName: tableName(), Item: item }));
    return item;
  },

  updateDynamoItem: async ({ itemId, title, notes }: { itemId: string; title?: string; notes?: string }): Promise<DynamoItem> => {
    // Build update expression dynamically — only update fields that were provided.
    // ExpressionAttributeNames (#title) avoids collisions with reserved words;
    // ConditionExpression makes the call fail loudly if the item doesn't exist
    // instead of silently creating a new one.
    const updates: string[] = [];
    const names:  Record<string, string> = {};
    const values: Record<string, unknown> = {};

    if (title !== undefined) {
      updates.push('#title = :title');
      names['#title']  = 'title';
      values[':title'] = title.trim();
    }
    if (notes !== undefined) {
      updates.push('#notes = :notes');
      names['#notes']  = 'notes';
      values[':notes'] = notes.trim();
    }

    if (updates.length === 0) throw new Error('Provide at least one field to update (title or notes)');

    updates.push('#updatedAt = :updatedAt');
    names['#updatedAt']  = 'updatedAt';
    values[':updatedAt'] = new Date().toISOString();

    const result = await getDocClient().send(new UpdateCommand({
      TableName:                 tableName(),
      Key:                       { itemId },
      UpdateExpression:          `SET ${updates.join(', ')}`,
      ExpressionAttributeNames:  names,
      ExpressionAttributeValues: values,
      ConditionExpression:       'attribute_exists(itemId)',
      ReturnValues:              'ALL_NEW',
    }));

    return result.Attributes as DynamoItem;
  },

  deleteDynamoItem: async ({ itemId }: { itemId: string }): Promise<boolean> => {
    await getDocClient().send(
      new DeleteCommand({ TableName: tableName(), Key: { itemId } })
    );
    return true;
  },
};

// ── Exports ─────────────────────────────────────────────────────────────────

export const graphqlHandler = createHandler({ schema, rootValue: root });
export { verifyToken as graphqlAuth };
