import { Router, Request, Response } from 'express';
import { PutCommand, ScanCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { getDocClient, tableName } from '../lib/dynamodb';

export const dynamodbRouter = Router();

// GET /api/dynamodb/items — list all items
dynamodbRouter.get('/items', async (_req: Request, res: Response) => {
  const result = await getDocClient().send(new ScanCommand({ TableName: tableName() }));
  res.json({ items: result.Items ?? [] });
});

// POST /api/dynamodb/item — create item
dynamodbRouter.post('/item', async (req: Request, res: Response) => {
  const { itemId, title, notes } = req.body as Record<string, unknown>;

  if (
    typeof itemId !== 'string' || !itemId.trim() ||
    typeof title  !== 'string' || !title.trim()
  ) {
    res.status(400).json({ error: 'itemId and title are required strings.' });
    return;
  }

  const item = {
    itemId:    itemId.trim(),
    title:     title.trim(),
    notes:     typeof notes === 'string' ? notes.trim() : '',
    addedBy:   req.user?.['email'] ?? req.user?.['sub'] ?? 'unknown',
    method:    'backend-api',
    timestamp: new Date().toISOString(),
  };

  await getDocClient().send(new PutCommand({ TableName: tableName(), Item: item }));
  res.status(201).json({ success: true, item });
});

// DELETE /api/dynamodb/item/:itemId — delete item by partition key
dynamodbRouter.delete('/item/:itemId', async (req: Request, res: Response) => {
  const { itemId } = req.params;

  if (!itemId?.trim()) {
    res.status(400).json({ error: 'itemId is required.' });
    return;
  }

  await getDocClient().send(
    new DeleteCommand({ TableName: tableName(), Key: { itemId: itemId.trim() } })
  );

  res.json({ success: true });
});
